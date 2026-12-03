import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import { textBubbles } from "./bubbles"
import { checkKey, commentOnPost, outreach, passTime, requestScenario, resolveAction, saveApiSettings, sendChat, summarizeTimeline, type ChatResponse, type KeyStatus, type PassResponse, type WireMessage, type WireReaction, type WireThread } from "./api"
import { AcademyMap } from "./AcademyMap"
import { Avatar, Icon } from "./Avatar"
import { currentClues, installClues } from "./clues"
import { blankSeat, lockSeats, type CastBrief, type SeatDraft } from "./cast"
import { evidenceFrom } from "./evidence"
import { bondFor, installCast, personById, PLAYER_ID, roster } from "./people"
import { nextPlace } from "./places"
import { ensureSystem, revealFor, scenarioClues, scenarioPeople, scenarioState, shownPlayerNote } from "./scenario"
import { asMood, clockAfterPass, formatClock, isPhase, minuteFromLabel, moodFor, phaseTitle, placeFor, shortSlot, slotLabel, type Bond, type GameState, type Message, type NotebookEntry, type Phase, type ReactionMark, type ReplyRef, type SavedItem, type SavedQuote, type Thread } from "./types"
const STORAGE_KEY = "hope-handbook-v5"
const TIMELINE_REV = 2
type Tab = "home" | "chats" | "contacts" | "notebook" | "profile"

const SLOT_ORDER = ["Morning", "Free Time", "Night Time", "Motive", "Body Discovery", "Investigation", "Class Trial", "Punishment"]

function slotRank(label: string): number {
  const chapter = Number(/Ch(?:apter)?\s+(\d+)/i.exec(label)?.[1] || 1)
  const day = Number(/Day\s+(\d+)/i.exec(label)?.[1] || 1)
  const phase = SLOT_ORDER.findIndex((name) => label.includes(name))
  return chapter * 100 + day * 10 + (phase < 0 ? 0 : phase)
}

function firstName(id: string): string {
  if (id === PLAYER_ID) return "You"
  return personById(id)?.name.split(" ")[0] || "Someone"
}

type TimelineRow = {
  id: string
  sort: number
  atLabel: string
  clock: string
  kind: "summary" | "saved" | "action" | "wake"
  title?: string
  text: string
  note?: string
}

function happenedBefore(label: string, game: GameState): boolean {
  return slotRank(label) < slotRank(slotLabel(game.chapter, game.day, game.phase))
}

function messageMinute(message: Message): number | undefined {
  return typeof message.minute === "number" ? message.minute : minuteFromLabel(message.atLabel)
}

function messageClock(message: Message): string {
  const minute = messageMinute(message)
  const slot = shortSlot(message.atLabel)
  return typeof minute === "number" ? `${slot} · ${formatClock(minute)}` : slot
}

function timeKey(message: Message): string {
  return `${shortSlot(message.atLabel)}|${messageMinute(message) ?? ""}`
}

function slotClock(game: GameState, label: string): string {
  let minute: number | undefined
  for (const thread of game.threads) {
    for (const message of thread.messages) {
      if (message.speakerId === "marker" || shortSlot(message.atLabel || "") !== label) continue
      if (typeof message.minute === "number") minute = message.minute
    }
  }
  const value = minute ?? minuteFromLabel(label)
  return typeof value === "number" ? formatClock(value) : ""
}

function pastLabels(game: GameState): string[] {
  const labels = new Set<string>()
  for (const post of game.posts) {
    const label = shortSlot(post.timeLabel || "")
    if (label && happenedBefore(label, game)) labels.add(label)
  }
  for (const thread of game.threads) {
    for (const message of thread.messages) {
      if (message.speakerId === "marker") continue
      const label = shortSlot(message.atLabel || "")
      if (label && happenedBefore(label, game)) labels.add(label)
    }
  }
  for (const entry of game.notebook || []) {
    const label = shortSlot(entry.atLabel || "")
    if (label && happenedBefore(label, game)) labels.add(label)
  }
  return [...labels]
}

function slotSources(game: GameState, label: string): string {
  const lines: string[] = []
  for (const post of game.posts) {
    if (shortSlot(post.timeLabel || "") !== label) continue
    lines.push(`Feed, ${firstName(post.authorId)}: ${post.body}`)
  }
  for (const thread of game.threads) {
    for (const message of thread.messages) {
      if (message.speakerId === "marker" || shortSlot(message.atLabel || "") !== label) continue
      lines.push(`${thread.title}, ${firstName(message.speakerId)}: ${message.text}`)
    }
  }
  for (const entry of game.notebook || []) {
    if (shortSlot(entry.atLabel || "") !== label) continue
    if (entry.kind === "event") lines.push(`Notebook: ${entry.text}`)
    if (entry.kind === "action" && entry.outcome) lines.push(`Player action. Asked: ${entry.text} Result: ${entry.outcome}`)
  }
  return lines.join("\n").slice(0, 7000)
}

function rememberTimeline(game: GameState, label: string, text?: string): GameState {
  const clean = (text || "").replace(/[“”"]/g, "").replace(/\s+/g, " ").trim()
  if (!label || !clean) return game
  const prior = (game.timelineNotes || []).filter((note) => note.label !== label)
  return { ...game, timelineNotes: [...prior, { label, text: clean, rev: TIMELINE_REV }] }
}

function timelineRows(game: GameState): TimelineRow[] {
  const rows: TimelineRow[] = pastLabels(game).map((label) => ({
    id: `slot-${label}`,
    sort: slotRank(label) * 1000,
    atLabel: label,
    clock: slotClock(game, label),
    kind: "summary" as const,
    text: (game.timelineNotes || []).find((note) => note.label === label && note.rev === TIMELINE_REV)?.text || "",
  }))
  for (const entry of game.notebook || []) {
    if (entry.kind !== "action" || !entry.outcome?.trim()) continue
    const label = shortSlot(entry.atLabel || "")
    rows.push({
      id: entry.id,
      sort: slotRank(label) * 1000 + 900 + Math.min(entry.minute || 0, 99),
      atLabel: label,
      clock: entry.minute > 0 ? formatClock(entry.minute) : "",
      kind: "action",
      note: entry.text,
      text: entry.outcome,
    })
  }
  for (const item of game.saved || []) {
    if ((item.kind !== "post" && item.kind !== "message" && item.kind !== "object") || !item.text?.trim()) continue
    const label = shortSlot(item.atLabel || "")
    rows.push({
      id: `saved-${item.kind}-${item.id}`,
      sort: (label ? slotRank(label) : slotRank(slotLabel(game.chapter, game.day, game.phase))) * 1000 + (item.kind === "object" ? 860 : 820),
      atLabel: label || shortSlot(slotLabel(game.chapter, game.day, game.phase)),
      clock: "",
      kind: "saved",
      title: item.title,
      note: item.kind === "object" ? "Evidence" : item.kind === "post" ? "Saved post" : "Saved message",
      text: item.text,
    })
  }
  return rows.sort((a, b) => b.sort - a.sort || b.atLabel.localeCompare(a.atLabel))
}

function nid(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

function readSaved(value: unknown): GameState["saved"] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const row = item as SavedItem
    if ((row.kind !== "post" && row.kind !== "message" && row.kind !== "object") || typeof row.text !== "string" || !row.text.trim()) return []
    return [{
      id: typeof row.id === "string" ? row.id : nid(),
      kind: row.kind,
      authorId: typeof row.authorId === "string" ? row.authorId : "",
      title: typeof row.title === "string" && row.title.trim() ? row.title : "Saved",
      text: row.text.replace(/\s+/g, " ").trim().slice(0, 280),
      atLabel: typeof row.atLabel === "string" ? row.atLabel : "",
    }]
  })
}

function localEvidence(game: GameState, request: string, extra: string[] = []): { name: string; description: string } | null {
  if (game.phase === "trial" || game.phase === "execution") return null
  const sources = [
    ...extra,
    ...game.threads.flatMap((thread) => thread.messages.map((message) => message.text)),
    ...(game.notebook || []).flatMap((entry) => [entry.text, entry.outcome || ""]),
  ]
  const held = (game.saved || []).flatMap((item) => (item.kind === "object" ? [item.title] : []))
  return evidenceFrom(request, sources, held)
}

function keepEvidence(game: GameState, item?: { name: string; description: string } | null): GameState {
  if (!item?.name || !item.description || item.description.trim().length < 12) return game
  const saved = game.saved || []
  if (saved.some((entry) => entry.kind === "object" && entry.title.toLowerCase() === item.name.toLowerCase())) return game
  return {
    ...game,
    saved: [{
      id: nid(),
      kind: "object",
      authorId: game.scenario?.playerId || PLAYER_ID,
      title: item.name,
      text: item.description.replace(/\s+/g, " ").trim().slice(0, 280),
      atLabel: stamp(game),
    }, ...saved],
  }
}

function movedMinute(game: GameState, day: number, phase: Phase, pass: number) {
  if (game.scenario && (phase === "discovery" || phase === "investigation" || phase === "trial")) return Math.min(game.minute + 15, 23 * 60 + 50)
  return clockAfterPass(game.minute, game.day, day, phase, pass)
}

function stamp(game: GameState): string {
  return slotLabel(game.chapter, game.day, game.phase)
}

function wakeFields(parsed: GameState): Pick<GameState, "minute" | "place" | "status" | "outreachMinute"> {
  const phase = isPhase(parsed.phase) ? parsed.phase : "morning"
  const landed = placeFor(phase)
  const rawPlace = typeof parsed.place === "string" ? parsed.place : ""
  const rawStatus = typeof parsed.status === "string" ? parsed.status : ""
  const rawMinute = typeof parsed.minute === "number" ? parsed.minute : 7 * 60 + 12
  const staleWake = phase !== "morning" && (!rawPlace || (rawPlace === "Gymnasium" && (!rawStatus || rawStatus === "Just woke up")))
  return {
    minute: staleWake ? clockAfterPass(rawMinute, parsed.day, parsed.day, phase) : rawMinute,
    place: staleWake ? landed.place : rawPlace || landed.place,
    status: asMood(phase, staleWake ? landed.status : rawStatus || landed.status),
    outreachMinute: typeof parsed.outreachMinute === "number" ? parsed.outreachMinute : rawMinute,
  }
}

function normalizeReactions(value: Message["reactions"] | string[]): ReactionMark[] | undefined {
  if (!Array.isArray(value)) return undefined
  const marks = value.flatMap((item) => {
    if (typeof item === "string") return [{ icon: item, from: PLAYER_ID }]
    if (item && typeof item.icon === "string" && typeof item.from === "string") return [{ icon: item.icon, from: item.from }]
    return []
  })
  return marks.length ? marks : undefined
}

function readNotebook(parsed: GameState): NotebookEntry[] {
  if (Array.isArray(parsed.notebook) && parsed.notebook.length) {
    return parsed.notebook.flatMap((entry) => {
      if (!entry || (entry.kind !== "event" && entry.kind !== "action") || typeof entry.text !== "string" || !entry.text.trim()) return []
      return [{
        id: typeof entry.id === "string" ? entry.id : nid(),
        kind: entry.kind,
        text: entry.text,
        outcome: typeof entry.outcome === "string" ? entry.outcome : undefined,
        atLabel: typeof entry.atLabel === "string" ? shortSlot(entry.atLabel) : "",
        minute: typeof entry.minute === "number" ? entry.minute : 0,
        chapter: typeof entry.chapter === "number" ? entry.chapter : parsed.chapter,
        day: typeof entry.day === "number" ? entry.day : parsed.day,
      }]
    })
  }
  const fromPosts: NotebookEntry[] = (parsed.posts || []).map((post) => ({
    id: `nb-${post.id}`,
    kind: "event" as const,
    text: `${personById(post.authorId)?.name || "Someone"} posted: ${post.body}`,
    atLabel: shortSlot(post.timeLabel || ""),
    minute: 0,
    chapter: parsed.chapter,
    day: parsed.day,
  }))
  return [
    {
      id: "note-wake",
      kind: "event",
      text: "The packet said classroom 2-C. The handbook moved roll to the gym, and the street doors wouldn't open.",
      atLabel: "Ch 1 · Day 1 · Morning",
      minute: 7 * 60 + 12,
      chapter: 1,
      day: 1,
    },
    ...fromPosts,
  ]
}

const CANNED_REPLIES = new Set([
  "I read it. I still don't remember the door.",
  "ok, putting this with the other stuff that doesn't add up.",
  "writing this down. don't add anything that wasn't in the post.",
  "this doesn't explain how we got here.",
  "thanks for posting it. I was going to ask.",
])

function waitingGame(): GameState {
  return {
    chapter: 1,
    day: 1,
    phase: "morning",
    pass: 0,
    summary: "",
    bonds: [],
    peers: [],
    readCounts: {},
    playedIntro: true,
    minute: 7 * 60 + 12,
    place: "Hope's Peak Academy",
    status: "Wary",
    outreachMinute: 7 * 60 + 12,
    casebook: "",
    deaths: [],
    posts: [],
    threads: [{ id: "main", kind: "main", title: "Class Chat", memberIds: [], messages: [] }],
    activeThreadId: "main",
    saved: [],
    notebook: [],
    actionForPass: 0,
    foundClues: [],
  }
}

function loadGame(): GameState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return waitingGame()
    const parsed = JSON.parse(raw) as GameState
    const scenario = parsed.scenario
    if (!scenario?.students?.length || !parsed.threads?.some((thread) => thread.id === "main") || typeof parsed.chapter !== "number" || !Array.isArray(parsed.bonds)) {
      installCast(null)
      installClues(null)
      return waitingGame()
    }
    installCast(scenarioPeople(scenario), scenario.playerId)
    installClues(scenarioClues(scenario))
    const withFeed: GameState = {
      ...parsed,
      saved: readSaved(parsed.saved),
      notebook: readNotebook(parsed),
      actionForPass: typeof parsed.actionForPass === "number" ? parsed.actionForPass : 0,
      foundClues: Array.isArray(parsed.foundClues) ? parsed.foundClues.filter((id) => typeof id === "string") : [],
      bodyFinders: Array.isArray(parsed.bodyFinders) ? parsed.bodyFinders.filter((id) => typeof id === "string") : [],
      unavailable: Array.isArray(parsed.unavailable) ? parsed.unavailable.filter((id) => typeof id === "string") : [],
      hiding: Array.isArray(parsed.hiding) ? parsed.hiding.filter((id) => typeof id === "string") : [],
      bodyRoom: typeof parsed.bodyRoom === "string" ? parsed.bodyRoom : "",
      bodyChapter: typeof parsed.bodyChapter === "number" ? parsed.bodyChapter : 0,
      locations: parsed.locations && typeof parsed.locations === "object" ? Object.fromEntries(Object.entries(parsed.locations).filter((entry): entry is [string, string] => typeof entry[0] === "string" && typeof entry[1] === "string")) : {},
      called: parsed.called && typeof parsed.called === "object" ? Object.fromEntries(Object.entries(parsed.called).filter((entry): entry is [string, string] => typeof entry[0] === "string" && typeof entry[1] === "string")) : {},
      gameOver: typeof parsed.gameOver === "string" ? parsed.gameOver : null,
      timelineNotes: Array.isArray(parsed.timelineNotes)
        ? parsed.timelineNotes.flatMap((note) => (note && note.rev === TIMELINE_REV && typeof note.label === "string" && typeof note.text === "string" && note.text.trim() ? [{ label: note.label, text: note.text.replace(/[“”"]/g, "").trim(), rev: TIMELINE_REV }] : []))
        : [],
      peers: Array.isArray(parsed.peers) ? parsed.peers : [],
      readCounts: parsed.readCounts && typeof parsed.readCounts === "object" ? parsed.readCounts : {},
      playedIntro: parsed.playedIntro === true,
      ...wakeFields(parsed),
      posts: parsed.posts.map((post) => ({
        ...post,
        likes: Array.isArray(post.likes) ? post.likes : [],
        comments: (Array.isArray(post.comments) ? post.comments : []).filter((comment) => !CANNED_REPLIES.has(comment.text)),
      })),
    }
    return ensureSystem(ensureTrialChat({
      ...withFeed,
      threads: withFeed.threads.map((thread) => ({
        ...thread,
        messages: thread.messages.flatMap((message) => {
          if (message.speakerId === "marker") return [message]
          const parts = textBubbles(message.text)
          if (parts.length <= 1) return [{ ...message, reactions: normalizeReactions(message.reactions) }]
          return parts.map((part, index) => ({
            ...message,
            id: `${message.id}-${index}`,
            text: part,
            replyTo: index === 0 ? message.replyTo : undefined,
            savedFrom: index === 0 ? message.savedFrom : undefined,
            reactions: index === parts.length - 1 ? normalizeReactions(message.reactions) : undefined,
          }))
        }),
      })),
    }))
  } catch {
    return waitingGame()
  }
}

function persist(game: GameState) {
  const slim: GameState = {
    ...game,
    posts: game.posts.slice(-60),
    threads: game.threads.map((thread) => ({ ...thread, messages: thread.messages.slice(-100) })),
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(slim))
}

function trialOpening(line: string | undefined): string {
  const text = line?.trim() || ""
  if (/trial|vote|bolt|notes|locked/i.test(text)) return text
  return "The bolts are in. Use the notes you already took. The vote stays shut."
}

function ensureTrialChat(game: GameState): GameState {
  if (game.phase !== "trial" || game.gameOver) return game
  const text = trialOpening(game.scenario?.trialLine)
  const existing = game.threads.find((thread) => thread.id === "trial-chat")
  if (existing) {
    const only = existing.messages.length === 1 && existing.messages[0]?.speakerId === "monokuma"
    if (!only || existing.messages[0].text === text || /trial|vote|bolt|notes|locked/i.test(existing.messages[0].text)) return game
    return {
      ...game,
      threads: game.threads.map((thread) =>
        thread.id === "trial-chat" ? { ...thread, messages: [{ ...thread.messages[0], text }] } : thread,
      ),
    }
  }
  const memberIds = roster()
    .map((person) => person.id)
    .filter((id) => id === PLAYER_ID || !game.deaths.includes(id))
  const thread: Thread = {
    id: "trial-chat",
    kind: "side",
    title: "Trial chat",
    memberIds,
    messages: [{ id: nid(), speakerId: "monokuma", text, atLabel: stamp(game), minute: game.minute }],
  }
  return { ...game, activeThreadId: "trial-chat", threads: [...game.threads, thread] }
}

function shellThreads(threads: Thread[], incoming: WireThread[]): Thread[] {
  let next = threads
  for (const thread of incoming) {
    if (next.some((item) => item.id === thread.id)) continue
    next = [...next, { id: thread.id, kind: thread.kind, title: thread.title, memberIds: thread.memberIds, messages: [] }]
  }
  return next
}

const REACTION_SET = new Set(["heart", "thumbs-up", "thumbs-down", "question", "face-laugh"])

function applyReactions(threads: Thread[], reactions: WireReaction[] | undefined): Thread[] {
  if (!reactions?.length) return threads
  return threads.map((thread) => ({
    ...thread,
    messages: thread.messages.map((message) => {
      const extra = reactions.filter((reaction) => reaction.messageId === message.id && REACTION_SET.has(reaction.icon))
      if (!extra.length) return message
      const current = message.reactions || []
      const merged = [...current]
      for (const reaction of extra) {
        if (reaction.from === message.speakerId) continue
        if (!merged.some((mark) => mark.icon === reaction.icon && mark.from === reaction.from)) {
          merged.push({ icon: reaction.icon, from: reaction.from })
        }
      }
      return merged.length === current.length ? message : { ...message, reactions: merged.slice(0, 8) }
    }),
  }))
}

type QueuedLine = { threadId: string; message: Message }

function burstWire(at: string, messages: WireMessage[], threads: WireThread[], minute?: number): QueuedLine[] {
  const lines: QueuedLine[] = []
  const push = (threadId: string, speakerId: string, text: string) => {
    const parts = textBubbles(text)
    for (const part of parts) {
      lines.push({ threadId, message: { id: nid(), speakerId, text: part, atLabel: at, minute } })
    }
  }
  for (const message of messages) push(message.threadId, message.speakerId, message.text)
  for (const thread of threads) {
    for (const message of thread.messages) push(thread.id, message.speakerId, message.text)
  }
  return lines
}

function appendLine(threads: Thread[], threadId: string, message: Message): Thread[] {
  return threads.map((thread) =>
    thread.id === threadId ? { ...thread, touched: Date.now(), messages: [...thread.messages, message] } : thread,
  )
}

function presence(game: GameState, id: string): "dead" | "away" | "here" {
  const known = game.phase === "discovery" || game.phase === "investigation" || game.phase === "trial" || game.phase === "execution"
  if (game.deaths.includes(id) && known) return "dead"
  if (game.deaths.includes(id) || (game.unavailable || []).includes(id)) return "away"
  return "here"
}

function activityRank(thread: Thread): number {
  const message = [...thread.messages].reverse().find((item) => item.speakerId !== "marker")
  if (!message) return 0
  return slotRank(message.atLabel) * 10000 + (messageMinute(message) ?? 0)
}

function markedBody(game: GameState, chapter: number, seenBody?: string, announced?: boolean): Pick<GameState, "bodyRoom" | "bodyChapter"> {
  const room = (seenBody || (announced ? game.scenario?.bodyPlace : "") || "").trim()
  if (!room) return { bodyRoom: game.bodyRoom, bodyChapter: game.bodyChapter }
  return { bodyRoom: room, bodyChapter: chapter }
}

function withScenario(game: GameState, scenario?: GameState["scenario"]): GameState {
  if (!scenario) return game
  const ids = new Set(scenario.clues.map((clue) => clue.id))
  return { ...game, scenario, foundClues: (game.foundClues || []).filter((id) => ids.has(id)) }
}

function applyChat(game: GameState, result: ChatResponse): GameState {
  const heard = game.phase === "investigation" ? currentClues().filter((clue) => (result.clueIds || []).includes(clue.id) && !(game.foundClues || []).includes(clue.id)) : []
  const foundClues = [...new Set([...(game.foundClues || []), ...heard.map((clue) => clue.id)])]
  const casebook = heard.reduce((book, clue) => (book.includes(clue.fact) ? book : `${book}\n${clue.fact}`.trim()), game.casebook)
  const done = game.phase === "investigation" && foundClues.length >= currentClues().length
    const moved = result.place || ""
    const locations = result.locations ? { ...(game.locations || {}), ...result.locations } : game.locations
    return withScenario({
    ...game,
    place: moved || game.place,
    bonds: result.bonds?.length ? result.bonds : game.bonds,
    peers: result.peers || game.peers,
    threads: applyReactions(shellThreads(game.threads, result.newThreads), result.reactions),
    foundClues,
    casebook,
    bodyFinders: result.finders?.length ? [...new Set([...(game.bodyFinders || []), ...result.finders])] : game.bodyFinders,
    unavailable: Array.isArray(result.unavailable) ? result.unavailable : game.unavailable,
    hiding: Array.isArray(result.hiding) ? result.hiding : game.hiding,
    locations: moved ? { ...(locations || {}), [PLAYER_ID]: moved } : locations,
    called: result.called ? { ...(game.called || {}), ...result.called } : game.called,
    actionForPass: done ? game.pass : game.actionForPass,
  }, result.scenario)
}

function applyPass(game: GameState, result: PassResponse): GameState {
  const bonds: Bond[] = result.bonds?.length ? result.bonds : game.bonds
  const threads = applyReactions(shellThreads(game.threads, result.newThreads), result.reactions)
  const next = withScenario({
    ...game,
    chapter: result.chapter,
    day: result.day,
    phase: result.phase,
    pass: result.pass,
    summary: result.summary,
    bonds,
    peers: result.peers || game.peers,
    casebook: result.casebook,
    deaths: result.deaths,
    bodyFinders: result.finders?.length ? [...new Set([...(game.bodyFinders || []), ...result.finders])] : game.bodyFinders,
    unavailable: Array.isArray(result.unavailable) ? result.unavailable : game.unavailable,
    hiding: Array.isArray(result.hiding) ? result.hiding : game.hiding,
    ...markedBody(game, result.chapter, result.seenBody, result.bodyAnnouncement),
    locations: result.locations && Object.keys(result.locations).length ? { ...result.locations, [PLAYER_ID]: game.place } : game.locations,
    called: result.called ? result.called : result.locations && Object.keys(result.locations).length ? {} : game.called,
    notebook: result.seenBody
      ? [...(game.notebook || []), { id: nid(), kind: "event" as const, text: `I found a body in ${result.seenBody}.`, atLabel: stamp(game), minute: game.minute, chapter: game.chapter, day: game.day }]
      : game.notebook,
    posts: [
      ...game.posts,
      ...result.posts.map((post) => ({
        id: nid(),
        authorId: post.authorId,
        timeLabel: post.timeLabel,
        body: post.body,
        kind: post.kind,
        likes: [],
        comments: (post.comments || []).map((comment) => ({
          id: nid(),
          authorId: comment.authorId,
          text: comment.text,
          atLabel: post.timeLabel,
        })),
      })),
    ],
    threads,
  }, result.scenario)
  return next.phase === "trial" ? ensureTrialChat(next) : next
}

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 860px)").matches)
  useEffect(() => {
    const query = window.matchMedia("(min-width: 860px)")
    const onChange = () => setWide(query.matches)
    query.addEventListener("change", onChange)
    return () => query.removeEventListener("change", onChange)
  }, [])
  return wide
}

function verdictOf(game: GameState): { id: string; name: string; title: string; count: number; total: number } | null {
  const poll = game.threads.flatMap((item) => item.messages).find((message) => message.poll?.closed)?.poll
  if (!poll) return null
  const counts = new Map<string, number>()
  for (const vote of poll.votes) counts.set(vote.choice, (counts.get(vote.choice) || 0) + 1)
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])
  if (!top.length) return null
  if (top.length > 1 && top[0][1] === top[1][1]) {
    return { id: "tie", name: "No majority", title: "a split vote", count: top[0][1], total: poll.votes.length }
  }
  const named = personById(top[0][0])
  if (!named) return null
  return { id: named.id, name: named.name, title: named.title, count: top[0][1], total: poll.votes.length }
}

function lastPreview(thread: Thread): string {
  const message = [...thread.messages].reverse().find((item) => item.speakerId !== "marker")
  if (!message) return "No messages yet"
  if (message.poll) return `Monokuma: ${message.poll.prompt}`
  const person = personById(message.speakerId)
  const who = message.speakerId === PLAYER_ID ? "You" : person?.name.split(" ")[0] || "Someone"
  return `${who}: ${message.text}`
}

const REACTIONS = ["heart", "thumbs-up", "thumbs-down", "question", "face-laugh"] as const

function reactionGroups(marks: ReactionMark[]): [string, string[]][] {
  const groups = new Map<string, string[]>()
  for (const mark of marks) {
    const list = groups.get(mark.icon) || []
    list.push(mark.from)
    groups.set(mark.icon, list)
  }
  return [...groups]
}

type FailedRequest = { kind: "pass" } | { kind: "send"; threadId: string; outbound: string; at: string } | { kind: "action"; text: string }

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "home", label: "Home", icon: "house" },
  { id: "chats", label: "Chats", icon: "comments" },
  { id: "contacts", label: "Contacts", icon: "address-book" },
  { id: "notebook", label: "Notebook", icon: "book-open" },
  { id: "profile", label: "Profile", icon: "user" },
]

function Confession({ lines, speakerId, onDone }: { lines: string[]; speakerId: string; onDone: () => void }) {
  const person = personById(speakerId)
  const [count, setCount] = useState(1)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced || lines.length <= 1) {
      setCount(lines.length)
      onDoneRef.current()
      return
    }
    let cancelled = false
    let index = 0
    let timer = 0
    let generation = 0
    const synth = window.speechSynthesis
    const advance = () => {
      if (cancelled) return
      index += 1
      if (index >= lines.length) {
        onDoneRef.current()
        return
      }
      setCount(index + 1)
      speak()
    }
    const finishLine = (mine: number, started: number) => {
      if (cancelled || mine !== generation) return
      generation += 1
      window.clearTimeout(timer)
      const words = lines[index].trim().split(/\s+/).length
      const wait = Math.max(0, Math.max(4200, words * 340) - (Date.now() - started))
      timer = window.setTimeout(advance, wait)
    }
    const speak = () => {
      const mine = ++generation
      const started = Date.now()
      window.clearTimeout(timer)
      timer = window.setTimeout(() => finishLine(mine, started), 24000)
      if (!synth) return
      const utter = new SpeechSynthesisUtterance(lines[index])
      utter.rate = 0.96
      const voice = synth.getVoices().find((item) => /en(-|_)?(US|GB)/i.test(item.lang) && /female|samantha|victoria|zira|karen/i.test(item.name))
      if (voice) utter.voice = voice
      const settle = () => finishLine(mine, started)
      utter.onend = settle
      utter.onerror = settle
      synth.cancel()
      synth.speak(utter)
    }
    const start = () => {
      if (cancelled || index > 0) return
      speak()
    }
    if (synth && synth.getVoices().length === 0) synth.addEventListener("voiceschanged", start, { once: true })
    start()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      synth?.cancel()
    }
  }, [lines])

  useEffect(() => {
    document.querySelector(".confession .line:last-of-type")?.scrollIntoView({ block: "nearest" })
  }, [count])

  return (
    <div className="confession" aria-live="polite" data-total={lines.length}>
      <Avatar icon={person?.icon || "user"} color={person?.color || "#d1432f"} />
      <div className="lines">
        <p className="who">{person?.name || "Confession"}</p>
        {lines.slice(0, count).map((line) => (
          <p className="line" key={line}>{line}</p>
        ))}
      </div>
    </div>
  )
}

function SeatFields({ seat, onChange, onRemove }: { seat: SeatDraft; onChange: (next: SeatDraft) => void; onRemove?: () => void }) {
  return (
    <div className="cast-row">
      <label>
        Name
        <input value={seat.name} autoComplete="off" placeholder="Given Family" onChange={(event) => onChange({ ...seat, name: event.target.value })} />
      </label>
      <label>
        Ultimate
        <input value={seat.talent} autoComplete="off" placeholder="Nurse" onChange={(event) => onChange({ ...seat, talent: event.target.value })} />
      </label>
      <label>
        Pronouns
        <select value={seat.pronouns} onChange={(event) => onChange({ ...seat, pronouns: event.target.value })}>
          <option value="">Any</option>
          <option value="she/her">she/her</option>
          <option value="he/him">he/him</option>
          <option value="they/them">they/them</option>
        </select>
      </label>
      {onRemove ? (
        <button type="button" className="texty remove" onClick={onRemove}>
          Remove
        </button>
      ) : (
        <span />
      )}
    </div>
  )
}

export function App() {
  const [game, setGame] = useState<GameState>(() => loadGame())
  installCast(game.scenario ? scenarioPeople(game.scenario) : null, game.scenario?.playerId || "suzu")
  installClues(game.scenario ? scenarioClues(game.scenario) : null)
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState<"send" | "pass" | "action" | "scenario" | null>(null)
  const busyRef = useRef(busy)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<FailedRequest | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [bearToast, setBearToast] = useState<{ body: string } | null>(null)
  const [keyInfo, setKeyInfo] = useState<KeyStatus | null>(null)
  const [apiKeyDraft, setApiKeyDraft] = useState("")
  const [modelDraft, setModelDraft] = useState("")
  const [settingsNote, setSettingsNote] = useState<string | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [hero, setHero] = useState<SeatDraft>(blankSeat)
  const [classmates, setClassmates] = useState<SeatDraft[]>([blankSeat()])
  const [tab, setTab] = useState<Tab>("home")
  const [pane, setPane] = useState<"list" | "thread">("thread")
  const [fresh, setFresh] = useState<string[]>([])
  const [contactId, setContactId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [replying, setReplying] = useState<ReplyRef | null>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({})
  const [savedOpen, setSavedOpen] = useState(false)
  const [membersOpen, setMembersOpen] = useState(false)
  const [forwarding, setForwarding] = useState<SavedItem | null>(null)
  const [actionDraft, setActionDraft] = useState("")
  const [ceremony, setCeremony] = useState<"start" | "verdict" | null>(null)
  const [bodyOpen, setBodyOpen] = useState(false)
  const [shortOpen, setShortOpen] = useState(false)
  const [timelineBusy, setTimelineBusy] = useState(false)
  const [confessionDone, setConfessionDone] = useState(false)
  const wide = useWide()
  const endRef = useRef<HTMLDivElement>(null)
  const queueRef = useRef<QueuedLine[]>([])
  const pumping = useRef(false)
  const [typing, setTyping] = useState<{ threadId: string; speakerId: string } | null>(null)
  const gameRef = useRef(game)
  gameRef.current = game
  busyRef.current = busy
  const player = personById(PLAYER_ID)!

  function enqueue(lines: QueuedLine[]) {
    if (!lines.length) return
    queueRef.current.push(...lines)
    drain()
  }

  function watchIncoming(lines: QueuedLine[], prefer?: string) {
    const counts = new Map<string, number>()
    for (const line of lines) {
      if (line.message.speakerId === "marker") continue
      counts.set(line.threadId, (counts.get(line.threadId) || 0) + 1)
    }
    const threadId = prefer || [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
    if (threadId) setGame((current) => ({ ...current, activeThreadId: threadId }))
    setTab("chats")
    setPane("thread")
  }

  function drain() {
    if (pumping.current) return
    const next = queueRef.current.shift()
    if (!next) {
      setTyping(null)
      return
    }
    pumping.current = true
    if (next.message.speakerId !== "marker") setTyping({ threadId: next.threadId, speakerId: next.message.speakerId })
    window.setTimeout(() => {
      setGame((current) => ({ ...current, threads: appendLine(current.threads, next.threadId, next.message) }))
      setTyping(null)
      pumping.current = false
      window.setTimeout(drain, next.message.speakerId === "marker" ? 40 : 420)
    }, next.message.speakerId === "marker" ? 160 : 1100)
  }

  useEffect(() => persist(game), [game])

  useEffect(() => {
    if (game.phase !== "trial" || game.gameOver) return
    const next = ensureTrialChat(game)
    if (next === game) return
    setGame(next)
    if (!game.threads.some((thread) => thread.id === "trial-chat")) {
      setTab("chats")
      setPane("thread")
    }
  }, [game.phase, game.gameOver, game.threads])

  useEffect(() => {
    if (!bearToast) return
    const timer = window.setTimeout(() => setBearToast(null), 8000)
    return () => window.clearTimeout(timer)
  }, [bearToast])

  useEffect(() => {
    const missing = pastLabels(game).filter((label) => !(game.timelineNotes || []).some((note) => note.label === label && note.text && note.rev === TIMELINE_REV))
    const slots = missing.map((label) => ({ label, sources: slotSources(game, label) })).filter((slot) => slot.sources.trim())
    if (!slots.length) return
    let cancel = false
    setTimelineBusy(true)
    void summarizeTimeline(slots)
      .then((result) => {
        if (cancel) return
        setGame((current) => result.notes.reduce((next, note) => rememberTimeline(next, note.label, note.text), current))
      })
      .catch((timelineError) => {
        if (cancel) return
        setError(timelineError instanceof Error ? timelineError.message : "The timeline could not be written.")
      })
      .finally(() => {
        if (!cancel) setTimelineBusy(false)
      })
    return () => {
      cancel = true
    }
  }, [game.chapter, game.day, game.phase, game.pass, game.posts.length, game.threads.length, (game.timelineNotes || []).map((note) => note.label).join("|")])
  useEffect(() => {
    const handle = window.setInterval(() => {
      const current = gameRef.current
      if (busyRef.current) return
      const gap = (current.minute - current.outreachMinute + 1440) % 1440
      if (gap < 40 || !current.playedIntro) return
      void outreach(current)
        .then((result) => {
          if (!result.accepted) return
          const at = stamp(gameRef.current)
          setGame((game) => ({
            ...applyChat(game, result),
            outreachMinute: game.minute,
            locations: result.locations && Object.keys(result.locations).length ? result.locations : game.locations,
          }))
          if (result.newThreads.length) {
            setFresh((items) => [...items, ...result.newThreads.map((thread) => thread.id)])
          }
          enqueue(burstWire(at, result.messages, result.newThreads, gameRef.current.minute))
        })
        .catch(() => {})
    }, 20000)
    return () => window.clearInterval(handle)
  }, [])
  useEffect(() => {
    const current = gameRef.current
    const intro = current.scenario?.intro || []
    const main = current.threads.find((item) => item.id === "main")
    if (!intro.length || !main || queueRef.current.length || pumping.current) return
    const all = intro.flatMap((item) => textBubbles(item.text).map((text) => ({ speakerId: item.speakerId, text })))
    const have = main.messages.filter((message) => message.speakerId !== "marker")
    if (have.length >= all.length) return
    const prefix = have.every((message, index) => message.text === all[index]?.text && message.speakerId === all[index]?.speakerId)
    if (!prefix) return
    const at = "Ch 1 · Day 1 · Morning"
    enqueue(
      all.slice(have.length).map((item) => ({
        threadId: "main",
        message: { id: nid(), speakerId: item.speakerId, text: item.text, atLabel: at, minute: 7 * 60 + 10 },
      })),
    )
  }, [game.scenario, game.threads])
  const scenarioBoot = useRef(false)
  useEffect(() => {
    if (game.scenario || scenarioBoot.current || keyInfo?.hasKey !== true) return
    scenarioBoot.current = true
    void writeScenario()
  }, [game.scenario, keyInfo])
  useEffect(() => {
    void checkKey().then((result) => {
      setKeyInfo(result)
      setModelDraft(result.model)
    })
  }, [])

  const thread = game.threads.find((item) => item.id === game.activeThreadId) || game.threads[0]
  const timeline = useMemo(() => timelineRows(game), [game])

  const ordered = useMemo(() => {
    const pinTrial = game.phase === "trial"
    const pin = (item: Thread) => {
      if (pinTrial && item.id === "trial-chat" && !item.archived) return 3
      if (item.id === "main") return 2
      if (item.id === "system") return 1
      return 0
    }
    return [...game.threads].sort(
      (a, b) => pin(b) - pin(a) || activityRank(b) - activityRank(a) || (b.touched || 0) - (a.touched || 0) || a.title.localeCompare(b.title),
    )
  }, [game.threads, game.phase])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" })
  }, [thread.messages.length, thread.id, busy, tab, typing])

  const chatOpen = tab === "chats" && (wide || pane === "thread")
  useEffect(() => {
    if (!chatOpen) return
    const count = thread.messages.length
    setGame((current) => {
      if ((current.readCounts[thread.id] || 0) >= count) return current
      return { ...current, readCounts: { ...current.readCounts, [thread.id]: count } }
    })
  }, [chatOpen, thread.id, thread.messages.length])

  const unreadIds = ordered.filter((item) => {
    if (chatOpen && item.id === thread.id) return false
    return item.messages.length > (game.readCounts[item.id] || 0)
  }).map((item) => item.id)

  const trialTheme = game.phase === "trial" || ceremony !== null
  const verdict = verdictOf(game)
  const reveal = useMemo(() => (verdict && game.chapter === 1 ? revealFor(game.scenario, verdict.id) : null), [verdict?.id, game.chapter, game.scenario])
  const foundClues = game.foundClues || []
  const clueGap = game.phase === "investigation" ? Math.max(0, currentClues().length - foundClues.length) : 0
  const investigating = game.phase === "investigation" && !game.gameOver
  useEffect(() => {
    const voteClosed = game.threads.some((item) => item.messages.some((message) => message.poll?.closed))
    if (game.phase === "trial" && game.heldPass && voteClosed) setCeremony("verdict")
  }, [])
  useEffect(() => {
    if (trialTheme) document.body.dataset.theme = "trial"
    else delete document.body.dataset.theme
    return () => {
      delete document.body.dataset.theme
    }
  }, [trialTheme])

  const living = roster().filter((person) => presence(game, person.id) !== "dead").length
  const lost = roster().length - living
  const chatOther = thread.memberIds.map((id) => personById(id)).find((person) => person && person.id !== PLAYER_ID)
  const otherIcon = chatOther?.icon || "user"
  const otherColor = chatOther?.color || "#5d7f9a"
  const archivedChat = thread.archived === true
  const others = thread.memberIds.filter((id) => id !== PLAYER_ID)
  const silenced = archivedChat || (thread.kind !== "main" && others.length > 0 && others.every((id) => presence(game, id) !== "here"))
  const contacts = roster().filter((person) => person.id !== PLAYER_ID).filter((person) => {
    const hay = `${person.name} ${person.title}`.toLowerCase()
    return hay.includes(query.trim().toLowerCase())
  })
  const contact = contactId ? personById(contactId) : undefined

  function openThread(id: string) {
    setGame((current) => ({ ...current, activeThreadId: id }))
    setFresh((current) => current.filter((item) => item !== id))
    setTab("chats")
    setPane("thread")
    setReplying(null)
    setMenuFor(null)
    setMembersOpen(false)
  }

  function clearRun() {
    queueRef.current = []
    pumping.current = false
    setTyping(null)
    setDraft("")
    setError(null)
    setFailed(null)
    setFresh([])
    setContactId(null)
    setReplying(null)
    setForwarding(null)
    setMenuFor(null)
    setCeremony(null)
    setBodyOpen(false)
    setResetOpen(false)
    setTab("home")
    setPane("list")
  }

  function beginScenario(scenario: ReturnType<typeof scenarioState>["scenario"]) {
    if (!scenario) return
    installCast(scenarioPeople(scenario), scenario.playerId)
    installClues(scenarioClues(scenario))
    clearRun()
    const opening = scenario.intro.flatMap((item) =>
      textBubbles(item.text).map((part) => ({
        threadId: "main",
        message: { id: nid(), speakerId: item.speakerId, text: part, atLabel: "Ch 1 · Day 1 · Morning", minute: 7 * 60 + 10 },
      })),
    )
    setGame(scenarioState(scenario))
    watchIncoming(opening, "main")
    enqueue(opening)
  }

  function replayScenario() {
    beginScenario(gameRef.current.scenario)
  }

  async function writeScenario(brief?: CastBrief) {
    if (busyRef.current) return
    if (brief) {
      const locked = lockSeats(brief)
      if (locked.error) {
        setError(locked.error)
        return
      }
    }
    setBusy("scenario")
    setError(null)
    try {
      beginScenario(await requestScenario(brief))
      setCustomOpen(false)
    } catch (scenarioError) {
      setError(scenarioError instanceof Error ? scenarioError.message : "Gemini could not write a new class.")
      if (!brief) setResetOpen(false)
    } finally {
      setBusy(null)
    }
  }

  function openCustom() {
    setError(null)
    setCustomOpen(true)
  }

  function toggleReaction(messageId: string, icon: string) {
    setGame((current) => ({
      ...current,
      threads: current.threads.map((item) =>
        item.id !== thread.id
          ? item
          : {
              ...item,
              messages: item.messages.map((message) => {
                if (message.id !== messageId) return message
                const currentReactions = message.reactions || []
                const mine = currentReactions.some((mark) => mark.icon === icon && mark.from === PLAYER_ID)
                const reactions = mine
                  ? currentReactions.filter((mark) => !(mark.icon === icon && mark.from === PLAYER_ID))
                  : [...currentReactions, { icon, from: PLAYER_ID }]
                return { ...message, reactions }
              }),
            },
      ),
    }))
  }

  function savedItems(): SavedItem[] {
    return game.saved || []
  }

  function isSaved(kind: SavedItem["kind"], id: string): boolean {
    return savedItems().some((item) => item.kind === kind && item.id === id)
  }

  function toggleSave(item: SavedItem) {
    setGame((current) => {
      const saved = current.saved || []
      const exists = saved.some((entry) => entry.kind === item.kind && entry.id === item.id)
      return {
        ...current,
        saved: exists ? saved.filter((entry) => !(entry.kind === item.kind && entry.id === item.id)) : [item, ...saved],
      }
    })
  }

  function savedQuote(item: SavedItem): SavedQuote {
    return { authorId: item.authorId, title: item.title, text: item.text, kind: item.kind }
  }

  function popBear(posts: { authorId: string; kind: string; body: string }[]) {
    const post = posts.find((item) => item.authorId === "monokuma" && item.kind === "announcement")
    if (post) setBearToast({ body: post.body })
  }

  function revealBody(advance: PassResponse) {
    const at = slotLabel(advance.chapter, advance.day, advance.phase)
    const here = placeFor(advance.phase)
    const minute = gameRef.current.minute
    setGame((current) => rememberTimeline({
      ...applyPass(current, advance),
      minute,
      place: current.scenario && advance.phase !== "trial" && advance.phase !== "execution" ? current.place : here.place,
      status: here.status,
    }, at, advance.timeline))
    const lines = [
      { threadId: "main", message: { id: nid(), speakerId: "marker", text: `${at} · ${formatClock(minute)}`, atLabel: at, minute } },
      ...burstWire(at, advance.messages, advance.newThreads, minute),
    ]
    enqueue(lines)
    watchIncoming(lines, "main")
    popBear(advance.posts)
    setBodyOpen(true)
  }

  async function deliver(text: string, quote: ReplyRef | null, saved: SavedItem | null) {
    const clean = text.trim()
    if ((!clean && !saved) || busy) return
    const at = stamp(game)
    const threadId = thread.id
    const parts = clean ? textBubbles(clean) : [""]
    let withMine = game
    setGame((current) => {
      let threads = current.threads
      parts.forEach((part, index) => {
        threads = appendLine(threads, threadId, {
          id: nid(),
          speakerId: PLAYER_ID,
          text: part,
          atLabel: at,
          minute: game.minute,
          replyTo: index === 0 && !saved ? quote || undefined : undefined,
          savedFrom: index === 0 && saved ? savedQuote(saved) : undefined,
        })
      })
      withMine = { ...current, threads }
      return withMine
    })
    const quotedName = quote ? personById(quote.speakerId)?.name || "someone" : ""
    const me = personById(PLAYER_ID)?.name.split(" ")[0] || "You"
    const outbound = saved
      ? saved.kind === "object"
        ? `${me} holds up ${saved.title} as evidence. The only description of how it looks is: "${saved.text.replace(/\s+/g, " ").slice(0, 280)}".${clean ? ` ${me} adds: ${clean}` : " They add nothing else."} Replies may use only that description.`
        : `${me} forwarded a saved ${saved.kind} by ${saved.title}. She did not write the saved words. Everyone who replies must acknowledge that she sent something she saved. Saved text: "${saved.text.replace(/\s+/g, " ").slice(0, 280)}".${clean ? ` Her note: ${clean}` : " She added no note."}`
      : quote
        ? `${me} is replying to ${quotedName}, who said "${quote.text.slice(0, 140)}". Her reply: ${clean}`
        : clean
    if (draft.trim() === clean) setDraft("")
    setReplying(null)
    setForwarding(null)
    setSavedOpen(false)
    setBusy("send")
    setError(null)
    setFailed(null)
    setNotice(null)
    const job: FailedRequest = { kind: "send", threadId, outbound, at }
    try {
      const result = await sendChat(withMine, threadId, outbound)
      const picked = result.evidence || localEvidence(withMine, clean)
      setNotice(result.note || (picked ? `Kept ${picked.name}.` : null))
      const known = new Set(withMine.threads.map((item) => item.id))
      setFresh(result.newThreads.map((item) => item.id).filter((id) => !known.has(id)))
      setGame((current) => keepEvidence(applyChat(current, result), picked))
      enqueue(burstWire(at, result.messages, result.newThreads, game.minute))
      if (result.advance) revealBody(result.advance)
    } catch (sendError) {
      setFailed(job)
      setError(sendError instanceof Error ? sendError.message : "The handbook didn't answer.")
    } finally {
      setBusy(null)
    }
  }

  async function resend(job: Extract<FailedRequest, { kind: "send" }>) {
    if (busyRef.current) return
    setBusy("send")
    setError(null)
    setNotice(null)
    try {
      const result = await sendChat(gameRef.current, job.threadId, job.outbound)
      const picked = result.evidence || null
      setFailed(null)
      setNotice(result.note || (picked ? `Kept ${picked.name}.` : null))
      const known = new Set(gameRef.current.threads.map((item) => item.id))
      setFresh(result.newThreads.map((item) => item.id).filter((id) => !known.has(id)))
      setGame((current) => keepEvidence(applyChat(current, result), picked))
      enqueue(burstWire(job.at, result.messages, result.newThreads, gameRef.current.minute))
      if (result.advance) revealBody(result.advance)
    } catch (sendError) {
      setFailed(job)
      setError(sendError instanceof Error ? sendError.message : "The handbook didn't answer.")
    } finally {
      setBusy(null)
    }
  }

  function onSend(event: FormEvent) {
    event.preventDefault()
    void deliver(draft, forwarding ? null : replying, forwarding)
  }

  function onRetry() {
    if (!failed || busyRef.current) return
    if (failed.kind === "pass") {
      void onPass()
      return
    }
    if (failed.kind === "action") {
      void commitAction(failed.text)
      return
    }
    void resend(failed)
  }

  async function onPass(force?: boolean) {
    if (busy || gameRef.current.gameOver) return
    const skipGate = force === true
    if (!skipGate && gameRef.current.phase === "investigation" && (gameRef.current.foundClues || []).length < currentClues().length) {
      setShortOpen(true)
      return
    }
    setBusy("pass")
    setError(null)
    setFailed(null)
    setNotice(null)
    try {
      const result = await passTime(gameRef.current, skipGate)
      if (result.note && /crowded|free Gemini limit/i.test(result.note)) {
        throw new Error(result.note)
      }
      setNotice(result.note || null)
      const known = new Set(gameRef.current.threads.map((item) => item.id))
      setFresh(result.newThreads.map((item) => item.id).filter((id) => !known.has(id)))
      const at = slotLabel(result.chapter, result.day, result.phase)
      const here = placeFor(result.phase)
      const minute = movedMinute(gameRef.current, result.day, result.phase, result.pass)
      if (result.poll && gameRef.current.phase === "trial") {
        const { poll, ...held } = result
        const pollMessage: Message = {
          id: nid(),
          speakerId: "monokuma",
          text: poll.prompt,
          atLabel: stamp(gameRef.current),
          minute: gameRef.current.minute,
          poll: { prompt: poll.prompt, options: poll.options, votes: poll.votes },
        }
        setGame((current) => {
          const threads = current.threads.some((item) => item.id === "trial-chat")
            ? current.threads
            : [
                ...current.threads,
                {
                  id: "trial-chat",
                  kind: "side" as const,
                  title: "Trial chat",
                  memberIds: poll.options.includes(PLAYER_ID) ? poll.options : [...poll.options, PLAYER_ID],
                  messages: [],
                },
              ]
          return {
            ...current,
            heldPass: held,
            activeThreadId: "trial-chat",
            threads: appendLine(threads, "trial-chat", pollMessage),
          }
        })
        setTab("chats")
        setPane("thread")
        return
      }
      const startingTrial = result.phase === "trial" && gameRef.current.phase !== "trial"
      setGame((current) => rememberTimeline({
        ...applyPass(current, result),
        minute,
        place: current.scenario && result.phase !== "trial" && result.phase !== "execution" ? current.place : here.place,
        status: here.status,
        activeThreadId: startingTrial ? "trial-chat" : current.activeThreadId,
        heldPass: null,
      }, at, result.timeline))
      const lines = [
        { threadId: "main", message: { id: nid(), speakerId: "marker", text: `${at} · ${formatClock(minute)}`, atLabel: at, minute } },
        ...burstWire(at, result.messages, result.newThreads, minute),
        ...(result.system
          ? [{ threadId: "system", message: { id: nid(), speakerId: "monokuma", text: result.system, atLabel: at, minute } }]
          : []),
      ]
      enqueue(lines)
      watchIncoming(lines, startingTrial ? "trial-chat" : undefined)
      popBear(result.posts)
      const alreadyIn = ["investigation", "trial", "execution"].includes(gameRef.current.phase)
      if (result.bodyAnnouncement && !alreadyIn) setBodyOpen(true)
      if (startingTrial) setCeremony("start")
      setActionDraft("")
    } catch (passError) {
      const message = passError instanceof Error ? passError.message : "Time didn't pass."
      if (/not ready to move on/i.test(message)) {
        setShortOpen(true)
        setError(null)
        setFailed(null)
      } else {
        setFailed({ kind: "pass" })
        setError(message)
      }
    } finally {
      setBusy(null)
    }
  }

  function castVote(messageId: string, choice: string) {
    const message = game.threads.flatMap((item) => item.messages).find((item) => item.id === messageId)
    if (!message?.poll || message.poll.closed || message.poll.votes.some((vote) => vote.from === PLAYER_ID)) return
    setGame((current) => ({
      ...current,
      threads: current.threads.map((item) => ({
        ...item,
        messages: item.messages.map((entry) => {
          if (entry.id !== messageId || !entry.poll || entry.poll.closed) return entry
          return { ...entry, poll: { ...entry.poll, closed: true, votes: [...entry.poll.votes, { from: PLAYER_ID, choice }] } }
        }),
      })),
    }))
    setCeremony("verdict")
  }

  function finishTrial() {
    const current = gameRef.current
    const verdictNow = verdictOf(current)
    const revealNow = verdictNow && current.chapter === 1 ? revealFor(current.scenario, verdictNow.id) : null
    if (revealNow && !revealNow.killer) {
      setGame((game) => ({
        ...game,
        heldPass: null,
        gameOver: "The vote was wrong. The student you named walks free, and Monokuma ends the rest of the class. The handbook stops.",
      }))
      setCeremony(null)
      setPane("list")
      return
    }
    const held = current.heldPass
    if (!held) {
      setCeremony(null)
      return
    }
    const at = slotLabel(held.chapter, held.day, held.phase)
    const here = placeFor(held.phase)
    const minute = movedMinute(gameRef.current, held.day, held.phase, held.pass)
    setGame((current) => {
      const next = applyPass({ ...current, heldPass: null }, held)
      return rememberTimeline({
        ...next,
        minute,
        place: here.place,
        status: here.status,
        heldPass: null,
        threads: next.threads.map((item) => (item.id === "trial-chat" ? { ...item, archived: true } : item)),
        activeThreadId: "main",
      }, at, held.timeline)
    })
    const lines = [
      { threadId: "main", message: { id: nid(), speakerId: "marker", text: `${at} · ${formatClock(minute)}`, atLabel: at, minute } },
      ...burstWire(at, held.messages, held.newThreads, minute),
    ]
    enqueue(lines)
    watchIncoming(lines, "main")
    popBear(held.posts)
    setCeremony(null)
    setActionDraft("")
  }

  async function onSaveSettings(event: FormEvent) {
    event.preventDefault()
    if (savingSettings) return
    setSavingSettings(true)
    setSettingsNote(null)
    try {
      const result = await saveApiSettings({
        apiKey: apiKeyDraft.trim() || undefined,
        model: modelDraft.trim(),
      })
      setKeyInfo(result)
      setModelDraft(result.model)
      setApiKeyDraft("")
      setSettingsNote(result.hasKey ? "Saved. The class can use this key." : "Saved, but there is still no key.")
    } catch (settingsError) {
      setSettingsNote(settingsError instanceof Error ? settingsError.message : "The settings could not be saved.")
    } finally {
      setSavingSettings(false)
    }
  }

  async function onClearKey() {
    if (savingSettings) return
    setSavingSettings(true)
    setSettingsNote(null)
    try {
      const result = await saveApiSettings({ clearKey: true, model: modelDraft.trim() })
      setKeyInfo(result)
      setModelDraft(result.model)
      setApiKeyDraft("")
      setSettingsNote(result.source === "env" ? "The saved key is gone. The server key is in use." : "The saved key is gone.")
    } catch (settingsError) {
      setSettingsNote(settingsError instanceof Error ? settingsError.message : "The settings could not be saved.")
    } finally {
      setSavingSettings(false)
    }
  }

  async function commitAction(clean: string) {
    if (busyRef.current) return
    setBusy("action")
    setError(null)
    setFailed(null)
    setNotice(null)
    try {
      const result = await resolveAction(gameRef.current, clean)
      const outcome = result.outcome.replace(/\s+/g, " ").trim()
      if (!outcome) throw new Error("The notebook didn't come back with an outcome.")
      const clue = currentClues().find((item) => item.id === result.clueId)
      const place = nextPlace(gameRef.current.place, result.place, clean, outcome)
      const picked = result.evidence || localEvidence(gameRef.current, clean, [outcome])
      if (picked) setNotice(`Kept ${picked.name}.`)
      setGame((current) => {
        const found = clue ? [...new Set([...(current.foundClues || []), clue.id])] : current.foundClues || []
        const casebook = clue && !current.casebook.includes(clue.fact) ? `${current.casebook}\n${clue.fact}`.trim() : current.casebook
        return keepEvidence(withScenario({
          ...current,
          place: place || current.place,
          locations: { ...(current.locations || {}), ...(result.locations || {}), [(current.scenario?.playerId || PLAYER_ID)]: place || current.place },
          called: result.called ? { ...(current.called || {}), ...result.called } : current.called,
          status: asMood(current.phase, result.mood || moodFor(current.phase)),
          actionForPass: current.phase === "investigation" ? current.actionForPass : current.pass,
          foundClues: found,
          casebook,
          bodyFinders: result.finders?.length ? [...new Set([...(current.bodyFinders || []), ...result.finders])] : current.bodyFinders,
          unavailable: Array.isArray(result.unavailable) ? result.unavailable : current.unavailable,
          hiding: Array.isArray(result.hiding) ? result.hiding : current.hiding,
          ...(result.seenBody ? markedBody(current, current.chapter, result.seenBody, false) : {}),
          threads: shellThreads(current.threads, result.newThreads || []),
          notebook: [
            ...(current.notebook || []),
            {
              id: nid(),
              kind: "action" as const,
              text: clean.slice(0, 280),
              outcome: outcome.slice(0, 500),
              atLabel: stamp(current),
              minute: current.minute,
              chapter: current.chapter,
              day: current.day,
            },
          ],
        }, result.scenario), picked)
      })
      setActionDraft("")
      const at = stamp(gameRef.current)
      const minute = gameRef.current.minute
      const lines = burstWire(at, result.messages || [], result.newThreads || [], minute)
      if (lines.length) {
        enqueue(lines)
        watchIncoming(lines)
      }
      if (result.advance) revealBody(result.advance)
    } catch (actionError) {
      setFailed({ kind: "action", text: clean })
      setError(actionError instanceof Error ? actionError.message : "The notebook didn't come back with an outcome.")
    } finally {
      setBusy(null)
    }
  }

  function writeAction(event: FormEvent) {
    event.preventDefault()
    const clean = actionDraft.replace(/\s+/g, " ").trim()
    if (!clean || busyRef.current) return
    void commitAction(clean)
  }

  function toggleLike(postId: string) {
    setGame((current) => ({
      ...current,
      posts: current.posts.map((post) => {
        if (post.id !== postId) return post
        const likes = post.likes || []
        return {
          ...post,
          likes: likes.includes(PLAYER_ID) ? likes.filter((id) => id !== PLAYER_ID) : [...likes, PLAYER_ID],
        }
      }),
    }))
  }

  async function addComment(postId: string) {
    const text = (commentDrafts[postId] || "").trim()
    if (!text || busyRef.current) return
    const post = game.posts.find((item) => item.id === postId)
    if (!post) return
    const at = stamp(game)
    setGame((current) => ({
      ...current,
      posts: current.posts.map((item) =>
        item.id === postId
          ? {
              ...item,
              comments: [...(item.comments || []), { id: nid(), authorId: PLAYER_ID, text, atLabel: at }],
            }
          : item,
      ),
    }))
    setCommentDrafts((current) => ({ ...current, [postId]: "" }))
    setBusy("send")
    setError(null)
    try {
      const result = await commentOnPost(gameRef.current, post.authorId, post.body, text)
      const replyAt = stamp(gameRef.current)
      setGame((current) => ({
        ...current,
        posts: current.posts.map((item) =>
          item.id === postId
            ? {
                ...item,
                comments: [
                  ...(item.comments || []),
                  ...result.comments.map((comment) => ({ id: nid(), authorId: comment.authorId, text: comment.text, atLabel: replyAt })),
                ],
              }
            : item,
        ),
      }))
    } catch (commentError) {
      setError(commentError instanceof Error ? commentError.message : "Nobody answered that comment.")
    } finally {
      setBusy(null)
    }
  }

  function messagePerson(id: string) {
    if (presence(game, id) !== "here") return
    const person = personById(id)
    if (!person) return
    const existing = game.threads.find((item) => item.kind === "dm" && item.memberIds.includes(id))
    if (existing) {
      openThread(existing.id)
      return
    }
    const created: Thread = {
      id: `dm-${id}`,
      kind: "dm",
      title: person.name,
      memberIds: [id, PLAYER_ID],
      messages: [],
    }
    setGame((current) => ({ ...current, threads: [...current.threads, created], activeThreadId: created.id }))
    setTab("chats")
    setPane("thread")
  }

  return (
    <div className="frame" data-theme={trialTheme ? "trial" : "handbook"} data-chat={!wide && tab === "chats" && pane === "thread" ? "open" : "closed"}>
      {!game.scenario && !customOpen && (
        <div className="ceremony" role="dialog" aria-modal="true" aria-labelledby="fresh-title">
          <p className="kicker">Student Handbook</p>
          <h2 id="fresh-title">{busy === "scenario" ? "Writing a new class…" : "A new class"}</h2>
          <p>Gemini writes the students, the case, and the first morning from scratch.</p>
          {error && <p>{error}</p>}
          {keyInfo?.hasKey === false && (
            <form className="settings" onSubmit={onSaveSettings}>
              <label>
                Gemini API key
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={apiKeyDraft}
                  placeholder="Paste a Gemini API key"
                  onChange={(event) => setApiKeyDraft(event.target.value)}
                />
              </label>
              {settingsNote && <p className="settings-note">{settingsNote}</p>}
              <button type="submit" className="pass" disabled={savingSettings || !apiKeyDraft.trim()}>
                {savingSettings ? "Saving…" : "Save key"}
              </button>
            </form>
          )}
          {keyInfo?.hasKey && (
            <>
              <button type="button" className="pass" disabled={busy !== null} onClick={() => void writeScenario()}>
                {busy === "scenario" ? "Writing a new class…" : "Write a class"}
              </button>
              <button type="button" className="texty" disabled={busy !== null} onClick={openCustom}>
                Custom class
              </button>
            </>
          )}
          {keyInfo === null && <p>Checking the key…</p>}
        </div>
      )}
      {bearToast && (
        <div className="bear-toast" role="status">
          <Avatar icon="paw" color="#ff4d8d" size="sm" />
          <div className="copy">
            <strong>Monokuma</strong>
            <p>{bearToast.body}</p>
          </div>
          <button type="button" className="dismiss" aria-label="Dismiss announcement" onClick={() => setBearToast(null)}>
            <Icon name="xmark" />
          </button>
        </div>
      )}
      <header className="top">
        <div className="brand">
          <h1>{game.place}</h1>
          <p className="where">
            {asMood(game.phase, game.status)} · {formatClock(game.minute)}
          </p>
        </div>
        <div className="phase">
          <strong>{stamp(game)}</strong>
          <p className="count">
            {phaseTitle(game.phase)} · {living} alive{lost ? ` · ${lost} lost` : ""}
          </p>
        </div>
        <div className="actions">
          {busy && <span className="status">{busy === "pass" ? "Passing time…" : busy === "action" ? "Working out what happens…" : busy === "scenario" ? "Writing a new class…" : "Writing…"}</span>}
          <button type="button" className={busy === "pass" ? "pass spinning" : "pass"} onClick={() => void onPass()} disabled={busy !== null || game.heldPass != null || Boolean(game.gameOver)}>
            <Icon name="hourglass-half" />
            <span className="words">{busy === "pass" ? "Passing…" : "Pass time"}</span>
          </button>
        </div>
      </header>

      {game.phase === "trial" && !game.gameOver && (
        <p className="banner" role="status">
          The trial room is locked. The class can use only what the investigation gathered. Hold up a saved object from the bookmark when you want it seen.
        </p>
      )}
      {keyInfo?.hasKey === false && (
        <p className="banner" role="status">
          The class cannot answer yet. Add a Gemini key in Profile.
        </p>
      )}
      {notice && (
        <p className="banner" role="status">
          {notice}
        </p>
      )}
      {error && (
        <div className="alert" role="alert">
          <p>{error}</p>
          {failed && (
            <button type="button" onClick={onRetry} disabled={busy !== null}>
              <Icon name="rotate-left" /> Retry
            </button>
          )}
        </div>
      )}

      <div className="shell">
        {tab === "home" && (
          <section className="page home">
            <div className="feed">
              {busy === "pass" && <p className="typing">New posts are going up…</p>}
              {(() => {
                const newestFirst = [...game.posts].reverse()
                const now = stamp(game)
                const pinned = newestFirst.filter(
                  (post) => post.authorId === "monokuma" && post.kind === "announcement" && shortSlot(post.timeLabel) === now,
                )
                const pinnedIds = new Set(pinned.map((post) => post.id))
                const rest = newestFirst.filter((post) => !pinnedIds.has(post.id))
                const renderPost = (post: (typeof game.posts)[number], pinnedPost: boolean) => {
                  const author = personById(post.authorId)
                  const bear = post.authorId === "monokuma"
                  const likes = post.likes || []
                  const comments = post.comments || []
                  const liked = likes.includes(PLAYER_ID)
                  return (
                    <article key={post.id} className={bear ? "forum bear" : "forum"}>
                      <header className="feed-top">
                        <div className="feed-id">
                          <Avatar icon={author?.icon || "paw"} color={bear ? "#ff4d8d" : author?.color || "#111"} size="sm" />
                          <strong>{author?.name || "Monitor"}</strong>
                        </div>
                        <span className={`pill ${post.kind}`}>{post.kind}</span>
                        {pinnedPost && (
                          <span className="pin" aria-label="Pinned">
                            <Icon name="thumbtack" />
                          </span>
                        )}
                        <time>{shortSlot(post.timeLabel)}</time>
                      </header>
                      <p className="body">{post.body}</p>
                      <div className="feed-actions">
                        <button type="button" className={liked ? "on" : ""} aria-pressed={liked} onClick={() => toggleLike(post.id)}>
                          <Icon name="heart" />
                          {likes.length}
                        </button>
                        <button
                          type="button"
                          onClick={() => document.getElementById(`comment-${post.id}`)?.focus()}
                        >
                          <Icon name="comment" />
                          {comments.length}
                        </button>
                        <button
                          type="button"
                          className={isSaved("post", post.id) ? "on" : ""}
                          aria-pressed={isSaved("post", post.id)}
                          aria-label={isSaved("post", post.id) ? "Unsave post" : "Save post"}
                          onClick={() =>
                            toggleSave({
                              id: post.id,
                              kind: "post",
                              authorId: post.authorId,
                              title: author?.name || "Post",
                              text: post.body,
                              atLabel: post.timeLabel,
                            })
                          }
                        >
                          <Icon name="bookmark" />
                        </button>
                      </div>
                      <div className="comments">
                        {comments.map((comment) => {
                          const who = personById(comment.authorId)
                          return (
                            <div key={comment.id} className="comment">
                              <div className="comment-name">
                                <Avatar icon={who?.icon || "user"} color={who?.id === "monokuma" ? "#ff4d8d" : who?.color || "#111"} size="sm" />
                                <strong>{who?.name || "Student"}</strong>
                                {comment.mention && <span className="mention">@{comment.mention}</span>}
                              </div>
                              <p>{comment.text}</p>
                              <time>{shortSlot(comment.atLabel)}</time>
                            </div>
                          )
                        })}
                        <form
                          className="comment-form"
                          onSubmit={(event) => {
                            event.preventDefault()
                            addComment(post.id)
                          }}
                        >
                          <input
                            id={`comment-${post.id}`}
                            value={commentDrafts[post.id] || ""}
                            placeholder="Comment"
                            aria-label={`Comment on ${author?.name || "post"}`}
                            onChange={(event) => setCommentDrafts((current) => ({ ...current, [post.id]: event.target.value }))}
                          />
                          <button type="submit" aria-label="Post comment" disabled={busy !== null || !(commentDrafts[post.id] || "").trim()}>
                            <Icon name="arrow-up" />
                          </button>
                        </form>
                      </div>
                    </article>
                  )
                }
                const ordered = [...pinned, ...rest]
                let previousSlot = ""
                return (
                  <>
                    {ordered.map((post) => {
                      const slot = shortSlot(post.timeLabel)
                      const showSlot = slot !== previousSlot
                      previousSlot = slot
                      return (
                        <Fragment key={post.id}>
                          {showSlot && <p className="marker">{slot}</p>}
                          {renderPost(post, pinnedIds.has(post.id))}
                        </Fragment>
                      )
                    })}
                  </>
                )
              })()}
            </div>
          </section>
        )}

        {tab === "chats" && (
          <div className="chats" data-pane={wide ? "wide" : pane}>
            <aside className="list">
              <p className="kicker">Chats</p>
              {[ordered.filter((item) => !item.archived), ordered.filter((item) => item.archived)].map((group, groupIndex) => {
                if (!group.length) return null
                return (
                  <div key={groupIndex === 0 ? "open" : "archived"}>
                    {groupIndex === 1 && <p className="kicker">Archived</p>}
                    {group.map((item) => {
                      const other = item.memberIds.map((id) => personById(id)).find((person) => person && person.id !== PLAYER_ID && person.id !== "monokuma")
                      const trialChat = item.id === "trial-chat"
                      const systemChat = item.id === "system"
                      const pinned = systemChat || item.id === "main" || (game.phase === "trial" && trialChat && !item.archived)
                      const icon = systemChat ? "paw" : item.kind === "side" ? "user-group" : item.kind === "main" ? "comments" : other?.icon || "user"
                      const color = systemChat ? "#e2186a" : item.kind === "side" ? "#6d4a8a" : item.kind === "main" ? "#e2186a" : other?.color || "#e2186a"
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`${item.id === thread.id ? "thread on" : "thread"}${item.archived ? " archived" : ""}${pinned ? " pinned" : ""}`}
                          aria-current={item.id === thread.id ? "true" : undefined}
                          onClick={() => openThread(item.id)}
                        >
                          <Avatar icon={icon} color={color} />
                          <span>
                            <strong>
                              {item.title}
                              <span className="thread-marks">
                                {pinned && (
                                  <span className="pin-mark" title="Pinned">
                                    <Icon name="thumbtack" />
                                  </span>
                                )}
                                {(fresh.includes(item.id) || unreadIds.includes(item.id)) && <i>new</i>}
                              </span>
                            </strong>
                            <small>{lastPreview(item)}</small>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </aside>
            <main className="conversation">
              <div className="conv-head">
                <button type="button" className="back" onClick={() => setPane("list")} aria-label="Back to chats">
                  <Icon name="arrow-left" />
                </button>
                <Avatar icon={thread.id === "system" ? "paw" : thread.kind === "side" ? "user-group" : thread.kind === "main" ? "comments" : otherIcon} color={thread.id === "system" ? "#e2186a" : thread.kind === "side" ? "#6d4a8a" : thread.kind === "main" ? "#5d7f9a" : otherColor} size="sm" />
                <div>
                  <h2>{thread.title}</h2>
                  {thread.archived ? (
                    <p>Archived</p>
                  ) : thread.id === "system" ? (
                    <p>Monokuma</p>
                  ) : thread.kind === "side" ? (
                    <p>
                      <button
                        type="button"
                        className="member-count"
                        aria-expanded={membersOpen}
                        onClick={() => setMembersOpen((open) => !open)}
                      >
                        {thread.memberIds.length} {thread.memberIds.length === 1 ? "member" : "members"}
                      </button>
                    </p>
                  ) : (
                    <p>
                      {thread.kind === "main"
                        ? `${living} alive`
                        : chatOther && presence(game, chatOther.id) === "dead"
                          ? "Deceased"
                          : chatOther && presence(game, chatOther.id) === "away"
                            ? "Unavailable"
                            : chatOther?.title || "Private"}
                    </p>
                  )}
                </div>
              </div>
              {membersOpen && thread.kind === "side" && (
                <ul className="members">
                  {thread.memberIds.map((id) => {
                    const person = personById(id)
                    if (!person) return null
                    const state = presence(game, person.id)
                    return (
                      <li key={person.id} className={state === "dead" ? "dead" : undefined}>
                        <Avatar icon={person.icon} color={person.color} dead={state === "dead"} size="sm" />
                        <span>
                          <strong>{person.name}</strong>
                          <em>{person.title}</em>
                        </span>
                        {state === "dead" && <b>Deceased</b>}
                        {state === "away" && <b>Unavailable</b>}
                      </li>
                    )
                  })}
                </ul>
              )}
              <div className="log">
                {menuFor && <button type="button" className="menu-backdrop" aria-label="Close menu" onClick={() => setMenuFor(null)} />}
                {thread.messages.map((message, index) => {
                  if (message.speakerId === "marker") {
                    return (
                      <p key={message.id} className="marker">
                        {messageClock(message)}
                      </p>
                    )
                  }
                  const person = personById(message.speakerId)
                  const mine = message.speakerId === PLAYER_ID
                  const bear = message.speakerId === "monokuma"
                  const previous = thread.messages[index - 1]
                  const next = thread.messages[index + 1]
                  const timeBreak = !previous || previous.speakerId === "marker" ? false : timeKey(previous) !== timeKey(message)
                  const sameBefore = previous?.speakerId === message.speakerId && previous.speakerId !== "marker" && !timeBreak
                  const showName = !mine && !sameBefore
                  const nextBreak = next && next.speakerId !== "marker" && timeKey(next) !== timeKey(message)
                  const endOfRun = !next || next.speakerId !== message.speakerId || next.speakerId === "marker" || nextBreak
                  const dead = person ? presence(game, person.id) === "dead" : false
                  const quoted = message.replyTo ? personById(message.replyTo.speakerId) : undefined
                  return (
                    <div key={message.id} className="turn">
                      {timeBreak && <p className="marker">{messageClock(message)}</p>}
                      <article className={`${mine ? "msg mine" : bear ? "msg bear" : "msg"}${sameBefore ? " follow" : ""}`}>
                        {showName && person && (
                          <p className={dead && thread.kind !== "dm" ? "who dead" : "who"} style={dead && thread.kind !== "dm" ? undefined : { color: bear ? "#111" : person.color }}>
                            {dead && thread.kind !== "dm" ? <span>{person.name}</span> : person.name}
                            {dead && <b>deceased</b>}
                          </p>
                        )}
                        <div className="bubble-row">
                          {endOfRun && person ? (
                            <Avatar icon={person.icon} color={bear ? "#ff4d8d" : person.color} dead={dead} size="sm" />
                          ) : (
                            <span className="ava-gap" />
                          )}
                          <div className="bubble-wrap">
                            {menuFor === message.id && (
                              <div className="react-menu" role="menu">
                                {!!message.reactions?.length && (
                                  <ul className="who-reacted">
                                    {reactionGroups(message.reactions).map(([icon, froms]) => (
                                      <li key={icon}>
                                        <Icon name={icon} />
                                        <span>{froms.map((id) => (id === PLAYER_ID ? "You" : personById(id)?.name || "Someone")).join(", ")}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                <div className="react-actions">
                                {REACTIONS.map((icon) => (
                                  <button
                                    key={icon}
                                    type="button"
                                    className={message.reactions?.some((mark) => mark.icon === icon && mark.from === PLAYER_ID) ? "on" : ""}
                                    aria-label={icon.replace("-", " ")}
                                    aria-pressed={message.reactions?.some((mark) => mark.icon === icon && mark.from === PLAYER_ID) || false}
                                    onClick={() => toggleReaction(message.id, icon)}
                                  >
                                    <Icon name={icon} />
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  className="reply-action"
                                  disabled={silenced}
                                  onClick={() => {
                                    setReplying({ id: message.id, speakerId: message.speakerId, text: message.text })
                                    setForwarding(null)
                                    setMenuFor(null)
                                  }}
                                >
                                  <Icon name="reply" />
                                  Reply
                                </button>
                                <button
                                  type="button"
                                  className={isSaved("message", message.id) ? "on" : ""}
                                  aria-label={isSaved("message", message.id) ? "Unsave message" : "Save message"}
                                  aria-pressed={isSaved("message", message.id)}
                                  onClick={() =>
                                    toggleSave({
                                      id: message.id,
                                      kind: "message",
                                      authorId: message.speakerId,
                                      title: person?.name || "Message",
                                      text: message.text,
                                      atLabel: message.atLabel,
                                    })
                                  }
                                >
                                  <Icon name="bookmark" />
                                </button>
                                </div>
                              </div>
                            )}
                            <button
                              type="button"
                              className="bubble"
                              onClick={() => setMenuFor((current) => (current === message.id ? null : message.id))}
                            >
                              {message.savedFrom && (
                                <blockquote className="quote saved">
                                  <strong>
                                    <Icon name="bookmark" /> {message.savedFrom.title}
                                  </strong>
                                  <p>{message.savedFrom.text}</p>
                                </blockquote>
                              )}
                              {message.replyTo && (
                                <blockquote className="quote">
                                  <strong>{quoted?.name || "Message"}</strong>
                                  <p>{message.replyTo.text}</p>
                                </blockquote>
                              )}
                              {message.text}
                            </button>
                            {message.poll && (
                              <div className="poll" role="group" aria-label={message.poll.prompt}>
                                {message.poll.options.map((id) => {
                                  const option = personById(id)
                                  if (!option) return null
                                  const count = message.poll?.votes.filter((vote) => vote.choice === id).length || 0
                                  const mine = message.poll?.votes.some((vote) => vote.from === PLAYER_ID && vote.choice === id)
                                  return (
                                    <button
                                      key={id}
                                      type="button"
                                      className={mine ? "choice mine" : "choice"}
                                      disabled={message.poll?.closed === true || message.poll?.votes.some((vote) => vote.from === PLAYER_ID)}
                                      onClick={() => castVote(message.id, id)}
                                    >
                                      <span>{option.name}</span>
                                      {message.poll?.closed && <b>{count}</b>}
                                    </button>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                        {endOfRun && <p className="when">{messageClock(message)}</p>}
                        {!!message.reactions?.length && (
                          <div className="reacts">
                            {reactionGroups(message.reactions).map(([icon, froms]) => (
                              <button
                                key={icon}
                                type="button"
                                className={froms.includes(PLAYER_ID) ? "on" : ""}
                                aria-label={`${icon.replace("-", " ")} from ${froms.map((id) => personById(id)?.name || id).join(", ")}`}
                                onClick={() => toggleReaction(message.id, icon)}
                              >
                                <Icon name={icon} />
                                {froms.length > 1 ? froms.length : ""}
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    </div>
                  )
                })}
                {(typing?.threadId === thread.id || (busy === "send" && !typing)) && (
                  <div className="typing-row">
                    {typing?.threadId === thread.id && typing.speakerId !== "marker" ? (
                      <Avatar
                        icon={personById(typing.speakerId)?.icon || "user"}
                        color={typing.speakerId === "monokuma" ? "#ff4d8d" : personById(typing.speakerId)?.color || "#111"}
                        size="sm"
                      />
                    ) : (
                      <span className="ava-gap" />
                    )}
                    <div className="typing-who">
                      {typing?.threadId === thread.id && typing.speakerId !== "marker" && (
                        <strong>{personById(typing.speakerId)?.name || "Someone"}</strong>
                      )}
                      <p className="typing-dots" aria-label={typing?.threadId === thread.id ? `${personById(typing.speakerId)?.name || "Someone"} is typing` : "Typing"}>
                        <span />
                        <span />
                        <span />
                      </p>
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>
              <form className="composer" onSubmit={onSend}>
                {savedOpen && (
                  <div className="saved-tray">
                    {savedItems().length === 0 && <p>Nothing saved yet. Save a post or a message, or pick up something you were shown.</p>}
                    {savedItems().map((item) => (
                      <button
                        key={`${item.kind}-${item.id}`}
                        type="button"
                        disabled={silenced || busy !== null}
                        onClick={() => {
                          setForwarding(item)
                          setReplying(null)
                          setSavedOpen(false)
                          document.getElementById("composer-text")?.focus()
                        }}
                      >
                        <strong>{item.title}</strong>
                        <span>{item.text}</span>
                      </button>
                    ))}
                  </div>
                )}
                {forwarding && (
                  <div className="replying saved-forward">
                    <div>
                      <strong>{forwarding.kind === "object" ? `Evidence: ${forwarding.title}` : `Saved from ${forwarding.title}`}</strong>
                      <p>{forwarding.text}</p>
                    </div>
                    <button type="button" className="back" onClick={() => setForwarding(null)} aria-label="Cancel saved item">
                      <Icon name="xmark" />
                    </button>
                  </div>
                )}
                {replying && (
                  <div className="replying">
                    <div>
                      <strong>Reply to {personById(replying.speakerId)?.name || "message"}</strong>
                      <p>{replying.text}</p>
                    </div>
                    <button type="button" className="back" onClick={() => setReplying(null)} aria-label="Cancel reply">
                      <Icon name="xmark" />
                    </button>
                  </div>
                )}
                {thread.id === "trial-chat" && game.phase === "trial" && !game.gameOver && (
                  <p className="trial-lock">Locked in. Hold up something you already saved. A settled lead does not get another round.</p>
                )}
                <div className="composer-row">
                  <button
                    type="button"
                    className={savedOpen ? "saved-toggle on" : "saved-toggle"}
                    aria-label="Saved items"
                    aria-pressed={savedOpen}
                    onClick={() => setSavedOpen((open) => !open)}
                  >
                    <Icon name="bookmark" />
                  </button>
                  <textarea
                    id="composer-text"
                    aria-label="Message"
                    rows={1}
                    value={draft}
                    placeholder={game.gameOver ? "The handbook is closed." : archivedChat ? "This chat is archived." : silenced ? "They can't be reached." : forwarding ? "Add a note (optional)" : replying ? "Reply..." : "Message..."}
                    disabled={silenced || busy !== null || Boolean(game.gameOver)}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault()
                        event.currentTarget.form?.requestSubmit()
                      }
                    }}
                  />
                  <button type="submit" disabled={silenced || busy !== null || Boolean(game.gameOver) || (!draft.trim() && !forwarding)} aria-label="Send">
                    <Icon name="arrow-up" />
                  </button>
                </div>
              </form>
            </main>
          </div>
        )}

        {tab === "contacts" && (
          <section className="page contacts" data-open={contact ? "yes" : "no"}>
            <div className="roster-pane">
              <div className="page-head">
                <h2>Contacts</h2>
                <p>Classmates and how they stand with you.</p>
              </div>
              <input
                className="search"
                value={query}
                placeholder="Search students"
                aria-label="Search students"
                onChange={(event) => setQuery(event.target.value)}
              />
              <ul className="roster">
                {contacts.map((person) => {
                  const state = presence(game, person.id)
                  const bond = bondFor(game.bonds, person.id)
                  const label = state === "dead" ? "Deceased" : state === "away" ? "Unavailable" : bond.label
                  return (
                    <li key={person.id}>
                      <button
                        type="button"
                        className={`person${contactId === person.id ? " on" : ""}${state === "dead" ? " dead" : state === "away" ? " away" : ""}`}
                        onClick={() => setContactId(person.id)}
                      >
                        <Avatar icon={person.icon} color={person.color} dead={state === "dead"} />
                        <span>
                          <strong>{person.name}</strong>
                          <em>{person.title}</em>
                        </span>
                        <b className={state === "here" ? "" : "gone"}>{label}</b>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
            {contact && contact.id !== PLAYER_ID && (
              <article className={`detail student-file${presence(game, contact.id) === "dead" ? " dead" : presence(game, contact.id) === "away" ? " away" : ""}`}>
                <div className="file-banner" style={{ background: `linear-gradient(160deg, ${contact.color}, #1b1b1b 140%)` }}>
                  <button type="button" className="back" onClick={() => setContactId(null)} aria-label="All students">
                    <Icon name="arrow-left" />
                  </button>
                </div>
                <Avatar icon={contact.icon} color={contact.color} dead={presence(game, contact.id) === "dead"} size="lg" />
                <h2>{contact.name}</h2>
                <p className="ultimate">{contact.title}</p>
                <p className="pronouns">{contact.pronouns}</p>
                <p className="blurb">{contact.blurb}</p>
                {contact.bio && (
                  <dl className="bio">
                    <div>
                      <dt>Birthday</dt>
                      <dd>{contact.bio.birthday}</dd>
                    </div>
                    <div>
                      <dt>Height</dt>
                      <dd>{contact.bio.height}</dd>
                    </div>
                    <div className="wide">
                      <dt>Hometown</dt>
                      <dd>{contact.bio.hometown}</dd>
                    </div>
                    <div>
                      <dt>Likes</dt>
                      <dd>{contact.bio.likes}</dd>
                    </div>
                    <div>
                      <dt>Dislikes</dt>
                      <dd>{contact.bio.dislikes}</dd>
                    </div>
                  </dl>
                )}
                <div className="bond">
                  <span className="pill">{presence(game, contact.id) === "dead" ? "Deceased" : presence(game, contact.id) === "away" ? "Unavailable" : bondFor(game.bonds, contact.id).label}</span>
                  <p>{bondFor(game.bonds, contact.id).note}</p>
                </div>
                <button type="button" className="pass" disabled={presence(game, contact.id) !== "here"} onClick={() => messagePerson(contact.id)}>
                  <Icon name="comments" />
                  Message
                </button>
              </article>
            )}
          </section>
        )}

        {tab === "notebook" && (
          <section className="page notebook">
            <AcademyMap game={game} />
            {(investigating || (game.pass > (game.actionForPass || 0) && !game.gameOver)) && (
              <form className="action-box" onSubmit={writeAction}>
                <h2>What do you do next?</h2>
                <p>
                  {investigating
                    ? clueGap > 0
                      ? "Look around as much as you need. Pass time stays off until you have what you need."
                      : "Look around as much as you need. Pass time when you are ready."
                    : "What you do is resolved, and a summary of what happened is added to the timeline."}
                </p>
                <textarea
                  value={actionDraft}
                  rows={2}
                  placeholder={investigating ? "I pick up the cracked cup." : "I check the greenhouse before breakfast."}
                  disabled={busy === "action"}
                  onChange={(event) => setActionDraft(event.target.value)}
                />
                <button type="submit" className="pass" disabled={!actionDraft.trim() || busy !== null}>
                  {busy === "action" ? "Working it out…" : "Write it down"}
                </button>
              </form>
            )}
            <div className="note-block">
              {timeline.length === 0 && <p className="meta">Nothing earlier to write down yet.</p>}
              <ol className="timeline">
                {timeline.map((entry) => (
                  <li key={entry.id} className={entry.kind}>
                    <p className="when">
                      {entry.atLabel}
                      {entry.clock ? ` · ${entry.clock}` : ""}
                      {entry.kind === "action" ? " · You" : entry.kind === "saved" ? " · Saved" : ""}
                    </p>
                    {entry.title && (
                      <p className="saved-title">
                        <Icon name="bookmark" /> {entry.title}
                      </p>
                    )}
                    {entry.note && <p className="intent">{entry.note}</p>}
                    <p>{entry.text || (entry.kind === "summary" && timelineBusy ? "Writing this down…" : entry.kind === "summary" ? "This part of the timeline isn't written yet." : "")}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}

        {tab === "profile" && (
          <section className="page profile">
            <article className="detail self">
              <Avatar icon={player.icon} color={player.color} size="lg" />
              <p className="mark">Your file</p>
              <h2>{player.name}</h2>
              <p className="ultimate">{player.title}</p>
              <p className="pronouns">{player.pronouns}</p>
              <dl>
                <div>
                  <dt>School</dt>
                  <dd>Hope's Peak Academy</dd>
                </div>
                <div>
                  <dt>Term</dt>
                  <dd>{stamp(game)}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>Alive · participant</dd>
                </div>
                <div>
                  <dt>Talent</dt>
                  <dd>{player.blurb}</dd>
                </div>
                <div>
                  <dt>Private note</dt>
                  <dd>{game.scenario ? shownPlayerNote(game.scenario) : "Nothing written down yet."}</dd>
                </div>
              </dl>
            </article>
            <form className="settings" onSubmit={onSaveSettings}>
              <h3>
                <Icon name="gear" /> Settings
              </h3>
              <p className="settings-status">
                {keyInfo === null
                  ? "Checking the key…"
                  : keyInfo.source === "settings"
                    ? `Using a key saved here${keyInfo.keyHint ? ` (${keyInfo.keyHint})` : ""}.`
                    : keyInfo.source === "env"
                      ? `Using the key already on this computer${keyInfo.keyHint ? ` (${keyInfo.keyHint})` : ""}.`
                      : "No key yet. Paste one to let the class answer."}
              </p>
              <label>
                Gemini API key
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={apiKeyDraft}
                  placeholder={keyInfo?.hasKey ? "Paste a new key to replace it" : "Paste a Gemini API key"}
                  onChange={(event) => setApiKeyDraft(event.target.value)}
                />
              </label>
              <label>
                Model
                <input
                  value={modelDraft}
                  spellCheck={false}
                  placeholder="gemini-4-hydrogen"
                  onChange={(event) => setModelDraft(event.target.value)}
                />
              </label>
              {settingsNote && <p className="settings-note">{settingsNote}</p>}
              <div className="settings-actions">
                <button type="submit" className="pass" disabled={savingSettings}>
                  {savingSettings ? "Saving…" : "Save"}
                </button>
                {keyInfo?.source === "settings" && (
                  <button type="button" className="texty" disabled={savingSettings} onClick={() => void onClearKey()}>
                    Forget saved key
                  </button>
                )}
                <button type="button" className="texty" onClick={() => setResetOpen(true)}>
                  <Icon name="rotate-left" /> Start again
                </button>
              </div>
            </form>
          </section>
        )}
      </div>

      {resetOpen && !customOpen && (
        <div className="ceremony" role="dialog" aria-modal="true" aria-labelledby="reset-title">
          <p className="kicker">Start again</p>
          <h2 id="reset-title">How should the next morning begin?</h2>
          <p>Play this class over, or ask Gemini for a new cast, a new case, and new lines. The current game is replaced only after that comes back.</p>
          <div className="settings-actions">
            <button type="button" className="pass" disabled={busy !== null} onClick={replayScenario}>
              This class again
            </button>
            <button type="button" className="pass" disabled={busy !== null} onClick={() => void writeScenario()}>
              {busy === "scenario" ? "Writing a new class…" : "New scenario"}
            </button>
            <button type="button" className="texty" disabled={busy !== null} onClick={openCustom}>
              Custom class
            </button>
            <button type="button" className="texty" disabled={busy !== null} onClick={() => setResetOpen(false)}>
              Stay
            </button>
          </div>
        </div>
      )}
      {customOpen && (
        <div className="ceremony" role="dialog" aria-modal="true" aria-labelledby="custom-title">
          <p className="kicker">Custom class</p>
          <h2 id="custom-title">Who is in this class?</h2>
          <p>Name the protagonist and anyone else you want seated. Leave a name, an ultimate, or the pronouns blank and that part is filled in. A blank ultimate comes from the talent list. The class still has 16 students.</p>
          {error && <p>{error}</p>}
          <form
            className="cast-form"
            onSubmit={(event) => {
              event.preventDefault()
              const brief: CastBrief = {
                protagonist: hero,
                classmates: classmates.filter((seat) => seat.name.trim() || seat.talent.trim() || seat.pronouns),
              }
              void writeScenario(brief)
            }}
          >
            <h3>Protagonist</h3>
            <SeatFields seat={hero} onChange={setHero} />
            <h3>Classmates</h3>
            {classmates.map((seat, index) => (
              <SeatFields
                key={index}
                seat={seat}
                onChange={(next) => setClassmates((rows) => rows.map((item, itemIndex) => (itemIndex === index ? next : item)))}
                onRemove={classmates.length > 1 ? () => setClassmates((rows) => rows.filter((_, itemIndex) => itemIndex !== index)) : undefined}
              />
            ))}
            <button type="button" className="texty" disabled={classmates.length >= 15 || busy !== null} onClick={() => setClassmates((rows) => [...rows, blankSeat()])}>
              Add a classmate
            </button>
            <div className="settings-actions">
              <button type="submit" className="pass" disabled={busy !== null}>
                {busy === "scenario" ? "Writing a new class…" : "Write this class"}
              </button>
              <button type="button" className="texty" disabled={busy !== null} onClick={() => { setError(null); setCustomOpen(false) }}>
                Back
              </button>
            </div>
          </form>
        </div>
      )}
      {shortOpen && !game.gameOver && (
        <div className="ceremony" role="dialog" aria-modal="true" aria-labelledby="short-title">
          <p className="kicker">Investigation</p>
          <h2 id="short-title">Not enough yet</h2>
          <p>You do not have enough to move on. Keep looking and keep talking, or go on without it.</p>
          <div className="settings-actions">
            <button type="button" className="pass" onClick={() => setShortOpen(false)}>
              Keep looking
            </button>
            <button
              type="button"
              className="texty"
              disabled={busy !== null}
              onClick={() => {
                setShortOpen(false)
                void onPass(true)
              }}
            >
              Continue anyway
            </button>
          </div>
        </div>
      )}
      {bodyOpen && !game.gameOver && (
        <div className="ceremony" role="dialog" aria-modal="true" aria-labelledby="body-title">
          <p className="kicker">Body discovery</p>
          <h2 id="body-title">A body has been discovered</h2>
          <p>The investigation has begun.</p>
          <button type="button" className="pass" onClick={() => setBodyOpen(false)}>
            Begin the investigation
          </button>
        </div>
      )}
      {game.gameOver && !customOpen && (
        <div className="ceremony verdict" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
          <p className="kicker">Game over</p>
          <h2 id="gameover-title">The handbook closes</h2>
          <p>{game.gameOver}</p>
          {error && <p>{error}</p>}
          <button type="button" className="pass" disabled={busy !== null} onClick={() => void writeScenario()}>
            {busy === "scenario" ? "Writing a new class…" : "Start again"}
          </button>
          <button type="button" className="texty" disabled={busy !== null} onClick={openCustom}>
            Custom class
          </button>
        </div>
      )}
      {ceremony && (
        <div className={`ceremony${ceremony === "verdict" ? " verdict" : ""}`} role="dialog" aria-modal="true" aria-labelledby="ceremony-title">
          {ceremony === "start" ? (
            <>
              <p className="kicker">Class trial</p>
              <h2 id="ceremony-title">A class trial is starting</h2>
              <p>Everyone still alive is locked in the trial chat. Argue from the evidence you already gathered. Nobody can leave the room to look again. The vote is not open yet.</p>
              <button
                type="button"
                className="pass"
                onClick={() => {
                  setCeremony(null)
                  openThread("trial-chat")
                }}
              >
                Enter the trial
              </button>
            </>
          ) : (
            <>
              <p className="kicker">Vote closed</p>
              <h2 id="ceremony-title">{verdict?.name || "No verdict"}</h2>
              <p>
                {verdict
                  ? `The class named ${verdict.name}, the ${verdict.title}. ${verdict.count} of ${verdict.total} votes.`
                  : "The vote did not name anyone."}
              </p>
              {reveal && (
                <div className="beats">
                  <section>
                    <h3>The killer?</h3>
                    <p className="answer">{reveal.killer ? "Yes." : "No."}</p>
                  </section>
                  {reveal.killer && reveal.confession && verdict && (
                    <Confession lines={reveal.confession} speakerId={verdict.id} onDone={() => setConfessionDone(true)} />
                  )}
                  {(!reveal.killer || !reveal.confession || confessionDone) && (
                    <>
                      <section>
                        <h3>How</h3>
                        <p>{reveal.how}</p>
                      </section>
                      <section>
                        <h3>Execution</h3>
                        <p>{reveal.execution}</p>
                      </section>
                    </>
                  )}
                </div>
              )}
              <button type="button" className="pass" onClick={finishTrial}>
                {reveal?.killer ? "Continue" : "The game is over"}
              </button>
            </>
          )}
        </div>
      )}

      <nav className="tabs" aria-label="Handbook">
        {TABS.map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? "on" : ""} aria-current={tab === item.id ? "page" : undefined} onClick={() => setTab(item.id)}>
            <Icon name={item.icon} />
            {item.label}
            {item.id === "chats" && unreadIds.length > 0 && (
              <span className="tab-badge" aria-label={`${unreadIds.length} unread chats`}>
                {unreadIds.length}
              </span>
            )}
          </button>
        ))}
      </nav>
    </div>
  )
}
