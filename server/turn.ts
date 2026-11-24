import type { IncomingMessage, ServerResponse } from "node:http"
import { textBubbles } from "../src/bubbles"
import { PLAYER_ID, personById } from "../src/people"
import { asMood, clockAfterPass, formatClock, isPhase, slotLabel, type Bond, type PeerBond, type Phase, type PostKind, type ThreadKind } from "../src/types"
import { geminiJson, isBusyError, isQuotaError, keyStatus, saveApiSettings } from "./gemini"
import { type Beat, type BondNote } from "./plot"
import { cluesHeard, matchClue, missingClues } from "../src/clues"
import { assignLocations, nextPlace, samePlace } from "../src/places"
import { buildScenario, type Scenario } from "../src/scenario"
import { generateScenario } from "./generate"
import { maybeRevisePlot } from "./revise"
import { beatAfter, personFrom, worldFor, type World } from "./world"

type Recent = { id: string; speakerId: string; text: string }
type WireReaction = { messageId: string; icon: string; from: string }
type WireThread = {
  id: string
  kind: ThreadKind
  title: string
  memberIds: string[]
  recent: Recent[]
  archived?: boolean
}
type WirePost = { authorId: string; timeLabel: string; body: string; kind: string }
type WireState = {
  chapter: number
  day: number
  phase: Phase
  pass: number
  minute: number
  place: string
  status: string
  outreachMinute: number
  summary: string
  bonds: Bond[]
  peers: PeerBond[]
  casebook: string
  deaths: string[]
  posts: WirePost[]
  threads: WireThread[]
  actions: string[]
  foundClues: string[]
  bodyFinders: string[]
  locations: Record<string, string>
  scenario: Scenario | null
}

const KINDS = new Set<PostKind>(["announcement", "rumor", "notice", "observation"])
const BOND_LABELS = new Set(["Stranger", "Acquaintance", "Friendly", "Close", "Tense", "Suspicious", "Grieving"])
const REACTION_ICONS = new Set(["heart", "thumbs-up", "thumbs-down", "question", "face-laugh"])
const PLAYER = personById(PLAYER_ID)
const FIRST = PLAYER?.name.split(" ")[0] || "Suzu"

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader("Content-Type", "application/json")
  res.end(JSON.stringify(body))
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null
}

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""
}

function cleanLine(value: unknown, max: number, world?: World): string {
  const text = clip(value, max).replace(/^["“”']+|["“”']+$/g, "").trim()
  if (!text) return ""
  if (/as an ai|language model|i am an ai|i'm an ai/i.test(text)) return ""
  const names = world ? world.people.map((person) => person.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") : `${FIRST}|${PLAYER?.name || "Suzu Kanda"}`
  if (new RegExp(`^(${names}|rowan(\\s+vale)?)\\s*:`, "i").test(text)) return ""
  return text
}

function readBonds(value: unknown, world: World): Bond[] {
  if (!Array.isArray(value)) return []
  const bonds: Bond[] = []
  for (const item of value) {
    const record = asRecord(item)
    if (!record) continue
    const id = clip(record.id, 40)
    const note = cleanLine(record.note, 180, world)
    const label = clip(record.label, 24)
    if (!id || id === world.playerId || id === "monokuma" || !world.people.some((person) => person.id === id) || !note) continue
    bonds.push({ id, label: BOND_LABELS.has(label) ? label : "Acquaintance", note })
  }
  return bonds
}

function readState(value: unknown): WireState | null {
  const record = asRecord(value)
  if (!record || typeof record.day !== "number") return null
  const phase = record.phase
  if (!isPhase(phase)) return null
  let scenario: Scenario | null = null
  if (record.scenario) {
    try {
      scenario = buildScenario(record.scenario)
    } catch {
      return null
    }
  }
  const world = worldFor(scenario)
  const deaths = Array.isArray(record.deaths) ? record.deaths.filter((id): id is string => typeof id === "string" && world.known.has(id)) : []
  const threads = Array.isArray(record.threads)
    ? record.threads.flatMap((item) => {
        const thread = asRecord(item)
        if (!thread || typeof thread.id !== "string") return []
        const kind: ThreadKind = thread.kind === "dm" || thread.kind === "side" || thread.kind === "main" ? thread.kind : "side"
        const memberIds = Array.isArray(thread.memberIds)
          ? thread.memberIds.filter((id): id is string => typeof id === "string" && world.known.has(id))
          : []
        const recent = Array.isArray(thread.recent)
          ? thread.recent.flatMap((line) => {
              const message = asRecord(line)
              if (!message) return []
              const text = cleanLine(message.text, 280, world)
              const speakerId = clip(message.speakerId, 40)
              const id = clip(message.id, 40)
              if (!text || !speakerId) return []
              return [{ id, speakerId, text }]
            }).slice(-12)
          : []
        return [{ id: thread.id.slice(0, 40), kind, title: clip(thread.title, 60) || "Thread", memberIds, recent, archived: thread.archived === true }]
      })
    : []
  if (!threads.length) return null
  const posts = Array.isArray(record.posts)
    ? record.posts.flatMap((item) => {
        const post = asRecord(item)
        if (!post) return []
        const body = cleanLine(post.body, 400, world)
        const authorId = clip(post.authorId, 40)
        if (!body || !authorId) return []
        const kind = typeof post.kind === "string" && KINDS.has(post.kind as PostKind) ? post.kind : "observation"
        return [{ authorId, timeLabel: clip(post.timeLabel, 48), body, kind }]
      }).slice(-8)
    : []
  return {
    chapter: typeof record.chapter === "number" ? Math.max(1, Math.min(6, Math.round(record.chapter))) : 1,
    day: Math.max(1, Math.min(30, Math.round(record.day))),
    phase,
    pass: typeof record.pass === "number" ? Math.max(0, Math.round(record.pass)) : 0,
    minute: typeof record.minute === "number" ? Math.max(0, Math.min(1439, Math.round(record.minute))) : 7 * 60 + 12,
    place: clip(record.place, 40) || "Gymnasium",
    status: asMood(phase, clip(record.status, 40)),
    outreachMinute: typeof record.outreachMinute === "number" ? Math.max(0, Math.min(1439, Math.round(record.outreachMinute))) : 0,
    summary: clip(record.summary, 900),
    bonds: readBonds(record.bonds, world),
    peers: readPeers(record.peers, world),
    casebook: clip(record.casebook, 1800),
    deaths,
    posts,
    threads,
    actions: Array.isArray(record.actions)
      ? record.actions.flatMap((item) => {
          const text = cleanLine(item, 280, world)
          return text ? [text] : []
        }).slice(-8)
      : [],
    foundClues: Array.isArray(record.foundClues)
      ? record.foundClues.filter((id): id is string => typeof id === "string" && world.clues.some((clue) => clue.id === id))
      : [],
    bodyFinders: Array.isArray(record.bodyFinders)
      ? [...new Set(record.bodyFinders.filter((id): id is string => typeof id === "string" && world.known.has(id) && id !== "monokuma"))]
      : [],
    locations: readLocations(record.locations, world),
    scenario,
  }
}

function readLocations(value: unknown, world: World): Record<string, string> {
  const row = asRecord(value)
  const locations: Record<string, string> = {}
  if (!row) return locations
  for (const [id, place] of Object.entries(row)) {
    if (world.known.has(id) && typeof place === "string" && place.trim()) locations[id] = place.trim().slice(0, 40)
  }
  return locations
}

function phaseLocations(state: WireState, world: World, day: number, phase: string, deaths: string[]): Record<string, string> {
  const locations = assignLocations(world.people.map((person) => person.id), world.playerId, state.place, day, phase)
  const scenario = state.scenario
  if (!scenario) return locations
  if (deaths.includes(scenario.victimId)) locations[scenario.victimId] = scenario.bodyPlace
  const murder = world.beats?.find((beat) => beat.phase !== "execution" && beat.deaths.includes(scenario.victimId))
  if (murder && murder.day === day && murder.phase === phase) {
    locations[scenario.victimId] = scenario.bodyPlace
    locations[scenario.killerId] = scenario.bodyPlace
  }
  locations[world.playerId] = state.place
  return locations
}

function locationNote(locations: Record<string, string>, world: World, playerPlace: string): string {
  const lines = world.people
    .filter((person) => person.id !== world.playerId)
    .map((person) => `${person.name} (${person.id}): ${locations[person.id] || "unknown"}`)
  const company = world.people.filter((person) => person.id !== world.playerId && samePlace(locations[person.id] || "", playerPlace)).map((person) => person.name)
  return `Hidden rooms. ${world.first} cannot see this list. Do not say where someone is unless that person says it in their own words.\n${lines.join("\n")}\nIn the room with ${world.first}: ${company.length ? company.join(", ") : "nobody else"}. People in that room may start a conversation or a small group. People elsewhere text only when something cannot wait.`
}

function sawBody(text: string, victimName: string, place: string): boolean {
  const hay = text.toLowerCase()
  const first = victimName.split(" ")[0]?.toLowerCase() || ""
  const foundWord = /\b(found|body|dead|corpse|lying|slumped)\b/.test(hay)
  if (!foundWord) return false
  return (first.length > 2 && hay.includes(first)) || (place.length > 3 && hay.includes(place.toLowerCase())) || /\bthe body\b/.test(hay)
}

function searching(state: WireState, world: World): { victimId: string; victimName: string; place: string } | null {
  const scenario = state.scenario
  if (!scenario || !state.deaths.includes(scenario.victimId)) return null
  if (state.phase === "discovery" || state.phase === "investigation" || state.phase === "trial" || state.phase === "execution") return null
  const victim = world.people.find((person) => person.id === scenario.victimId)
  return { victimId: scenario.victimId, victimName: victim?.name || scenario.victimId, place: scenario.bodyPlace || "" }
}

function collectFinders(state: WireState, world: World, lines: { id: string; text: string }[]): string[] {
  const search = searching(state, world)
  const have = new Set(state.bodyFinders)
  if (!search) return [...have]
  for (const line of lines) {
    if (!line.id || line.id === "monokuma" || line.id === search.victimId || state.deaths.includes(line.id)) continue
    if (!world.known.has(line.id)) continue
    if (sawBody(line.text, search.victimName, search.place)) have.add(line.id)
  }
  return [...have]
}

function bodyStep(state: WireState, world: World, lines: { id: string; text: string }[]) {
  const finders = collectFinders(state, world, lines)
  const opened = Boolean(searching(state, world) && state.bodyFinders.length < 3 && finders.length >= 3)
  return { finders, advance: opened ? openInvestigation(state, world, finders) : undefined }
}

function openInvestigation(state: WireState, world: World, finders: string[]) {
  const discovery = world.beats?.find((beat) => beat.phase === "discovery")
  const investigation = world.beats?.find((beat) => beat.chapter === 1 && beat.phase === "investigation")
  const label = slotLabel(1, 3, "investigation")
  const posts: { authorId: string; timeLabel: string; body: string; kind: PostKind }[] = []
  if (discovery?.fallbackPost) posts.push({ ...discovery.fallbackPost, timeLabel: label })
  else if (discovery) posts.push({ authorId: "monokuma", timeLabel: label, body: discovery.publicFact.slice(0, 320), kind: "announcement" as const })
  if (investigation?.fallbackPost) posts.push({ ...investigation.fallbackPost, timeLabel: label })
  const messages = (investigation?.fallbackChat || discovery?.fallbackChat || []).flatMap((line) => {
    const text = cleanLine(line.text, 280, world)
    return text ? [{ threadId: "main", speakerId: line.speakerId, text }] : []
  })
  return {
    chapter: 1,
    day: 3,
    phase: "investigation" as const,
    pass: state.pass + 1,
    timeline: "",
    deaths: state.deaths,
    summary: remember(discovery?.publicFact, state.summary, 900),
    bonds: state.bonds,
    peers: state.peers,
    reactions: [],
    casebook: appendCasebook(appendCasebook(state.casebook, discovery?.publicFact || ""), investigation?.publicFact || ""),
    posts,
    messages,
    newThreads: investigation?.ensureSide ? [{
      id: investigation.ensureSide.id,
      kind: "side" as const,
      title: investigation.ensureSide.title,
      memberIds: investigation.ensureSide.memberIds,
      messages: [{ speakerId: investigation.ensureSide.speakerId, text: investigation.ensureSide.text }],
    }] : [],
    finders,
  }
}

function roster(world: World, deaths: string[]): string {
  return world.people.map((person) => {
    const voice = world.voices[person.id]
    const status = deaths.includes(person.id) ? "DEAD. Cannot speak or post." : "alive."
    return `${person.name} (${person.id}), ${person.title}, ${person.pronouns}. ${status} ${voice?.personality || ""} Speech: ${voice?.speech || ""} Secret, never stated outright: ${voice?.secret || ""}`
  }).join("\n")
}

function transcript(lines: Recent[], world: World): string {
  if (!lines.length) return "- none"
  return lines
    .map((line) => {
      const person = personFrom(world, line.speakerId)
      const name = person?.name || line.speakerId
      return `[${line.id || "?"}] ${name}: ${line.text}`
    })
    .join("\n")
}

function bondBlock(bonds: Bond[]): string {
  if (!bonds.length) return "- just met"
  return bonds.map((bond) => `${bond.id}: ${bond.label}. ${bond.note}`).join("\n")
}

function pairOf(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a]
}

function readPeers(value: unknown, world: World): PeerBond[] {
  if (!Array.isArray(value)) return []
  const peers: PeerBond[] = []
  for (const item of value) {
    const peer = asRecord(item)
    if (!peer) continue
    const left = clip(peer.a, 40)
    const right = clip(peer.b, 40)
    if (!world.known.has(left) || !world.known.has(right) || left === right || left === world.playerId || right === world.playerId || left === "monokuma" || right === "monokuma") continue
    const [a, b] = pairOf(left, right)
    const label = clip(peer.label, 24)
    const note = clip(peer.note, 80)
    if (!note) continue
    peers.push({ a, b, label: BOND_LABELS.has(label) ? label : "Acquaintance", note })
  }
  return peers
}

function mergePeers(existing: PeerBond[], incoming: unknown, world: World): PeerBond[] {
  const map = new Map(existing.map((peer) => [`${peer.a}|${peer.b}`, peer]))
  for (const peer of readPeers(incoming, world)) map.set(`${peer.a}|${peer.b}`, peer)
  return [...map.values()]
}

function readReactions(value: unknown, recent: Recent[], allowed: Set<string>, world: World): WireReaction[] {
  if (!Array.isArray(value)) return []
  const speakers = new Map(recent.filter((line) => line.id).map((line) => [line.id, line.speakerId]))
  const reactions: WireReaction[] = []
  for (const item of value) {
    const reaction = asRecord(item)
    if (!reaction) continue
    const messageId = clip(reaction.messageId, 40)
    const icon = clip(reaction.icon, 24)
    const from = clip(reaction.from, 40)
    const author = speakers.get(messageId)
    if (!author || !REACTION_ICONS.has(icon) || !allowed.has(from) || from === world.playerId || from === author) continue
    if (reactions.some((entry) => entry.messageId === messageId && entry.icon === icon && entry.from === from)) continue
    reactions.push({ messageId, icon, from })
    if (reactions.length >= 4) break
  }
  return reactions
}

function worldBlock(state: WireState, world: World): string {
  const dead = state.deaths.length ? state.deaths.map((id) => personFrom(world, id)?.name || id).join(", ") : "nobody"
  return `Chapter ${state.chapter}, day ${state.day}, ${state.phase}. Clock ${formatClock(state.minute)}. ${world.first} is at ${state.place} (${state.status}). Lost students: ${dead}.
Public casebook:
${state.casebook || "- nothing logged"}
Compact memory:
${state.summary || "- the first morning"}
Relationships with ${world.first}, which ${world.subject} can see:
${bondBlock(state.bonds)}
Hidden relationships between other students. ${world.first} cannot see these. Update them only when the chat actually shifts them, and never mention the change:
${state.peers.length ? state.peers.map((peer) => `${peer.a}↔${peer.b}: ${peer.label}. ${peer.note}`).join("\n") : "- none yet"}
${locationNote(Object.keys(state.locations).length ? state.locations : phaseLocations(state, world, state.day, state.phase, state.deaths), world, state.place)}
Recent handbook feed:
${state.posts.map((post) => `- ${post.authorId} (${post.kind}): ${post.body}`).join("\n") || "- none"}
What ${world.first} wrote in ${world.possessive} notebook after the last time skip. These already happened. People may have seen ${world.objectPronoun}, missed ${world.objectPronoun}, or joined ${world.objectPronoun} because of them. Do not contradict them, and do not write ${world.possessive} next action:
${state.actions.length ? state.actions.map((action) => `- ${action}`).join("\n") : `- ${world.subject} has not written one yet`}
Investigation notes already gathered, which are the only facts the trial may add to the body discovery:
${state.foundClues.length ? state.foundClues.map((id) => world.clues.find((clue) => clue.id === id)?.fact || id).join("\n") : "- none yet"}
Students:
${roster(world, state.deaths)}
Monokuma (monokuma), headmaster, not a student, cannot die. Cheerful, cruel, puns, upupupu. He posts rules, motives, body discoveries, trials, and punishments.`
}

function resolveId(raw: unknown, world: World): string | null {
  const text = clip(raw, 80).toLowerCase().replace(/^@/, "")
  if (!text) return null
  if (world.known.has(text)) return text
  if (text === "host" || text === "headmaster" || text === "bear") return "monokuma"
  const person = world.people.find((item) => item.name.toLowerCase() === text || item.name.toLowerCase().startsWith(text))
  return person?.id || null
}

function allowedSpeakers(thread: WireThread, deaths: string[], world: World, extraDead: string[] = []): Set<string> {
  const dead = new Set([...deaths, ...extraDead])
  const allowed = new Set<string>()
  const pool = thread.kind === "main" ? world.people.map((person) => person.id) : thread.memberIds
  for (const id of pool) {
    if (id === world.playerId || dead.has(id)) continue
    allowed.add(id)
  }
  if (thread.kind === "main") allowed.add("monokuma")
  return allowed
}

function burst(speakerId: string, text: string, max = 4): { speakerId: string; text: string }[] {
  return textBubbles(text)
    .slice(0, max)
    .map((line) => ({ speakerId, text: line }))
}

function takeMessages(value: unknown, allowed: Set<string>, limit: number, world: World): { speakerId: string; text: string }[] {
  const record = asRecord(value)
  const rows = record && Array.isArray(record.messages) ? record.messages : []
  const used = new Map<string, number>()
  const messages: { speakerId: string; text: string }[] = []
  for (const row of rows) {
    const item = asRecord(row)
    if (!item) continue
    const speakerId = resolveId(item.speakerId, world)
    const text = cleanLine(item.text, 500, world)
    if (!speakerId || !text || !allowed.has(speakerId)) continue
    for (const line of burst(speakerId, text)) {
      const count = used.get(speakerId) || 0
      if (count >= 4) break
      used.set(speakerId, count + 1)
      messages.push(line)
      if (messages.length >= limit) return messages
    }
  }
  return messages
}

function publicError(error: unknown): string {
  const message = error instanceof Error ? error.message : "The handbook didn't answer."
  if (message === "NO_KEY") {
    return "GEMINI_API_KEY is not set on the server. Add it in .env.local or in Aigram's env file, then restart."
  }
  if (isQuotaError(error) || /per day/i.test(message)) {
    return "The free Gemini limit is used up until the reset."
  }
  if (message === "BUSY" || isBusyError(error)) {
    return "Gemini is crowded. Try again in a minute."
  }
  return message.slice(0, 280)
}

function appendCasebook(existing: string, fact: string): string {
  const next = `${existing.trim()}\n${fact}`.trim()
  return next.length > 1800 ? next.slice(next.length - 1800) : next
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24)
}

type Placed = {
  messages: { threadId: string; speakerId: string; text: string }[]
  newThreads: {
    id: string
    kind: "dm" | "side"
    title: string
    memberIds: string[]
    messages: { speakerId: string; text: string }[]
  }[]
}

function placeLine(state: WireState, placed: Placed, speakerId: string, text: string, mode: "dm" | "side", title: string, memberIds: string[], world: World) {
  const id = mode === "dm" ? `dm-${speakerId}` : `side-${slug(title) || speakerId}`
  const existing = state.threads.some((thread) => thread.id === id) || placed.newThreads.some((thread) => thread.id === id)
  const lines = burst(speakerId, text)
  if (!lines.length) return
  if (existing) {
    for (const line of lines) placed.messages.push({ threadId: id, ...line })
    return
  }
  const members = [...new Set([world.playerId, ...memberIds.filter((member) => member !== "monokuma")])]
  placed.newThreads.push({
    id,
    kind: mode,
    title,
    memberIds: members,
    messages: lines,
  })
}

function placeDm(state: WireState, placed: Placed, value: unknown, deaths: string[], world: World) {
  const record = asRecord(value)
  if (!record) return
  const speakerId = resolveId(record.speakerId, world)
  const text = cleanLine(record.text, 220, world)
  if (!speakerId || speakerId === world.playerId || speakerId === "monokuma" || !text || deaths.includes(speakerId)) return
  const person = personFrom(world, speakerId)
  if (!person) return
  placeLine(state, placed, speakerId, text, "dm", person.name, [speakerId], world)
}

function placeSide(state: WireState, placed: Placed, value: unknown, deaths: string[], world: World, forcedId?: string) {
  const record = asRecord(value)
  if (!record) return
  const speakerId = resolveId(record.speakerId, world)
  const text = cleanLine(record.text, 220, world)
  const title = clip(record.title, 40)
  if (!speakerId || !text || !title || deaths.includes(speakerId) || speakerId === world.playerId) return
  const memberIds = Array.isArray(record.memberIds)
    ? record.memberIds.flatMap((id) => {
        const resolved = resolveId(id, world)
        return resolved && resolved !== "monokuma" ? [resolved] : []
      })
    : []
  if (!memberIds.includes(speakerId)) memberIds.push(speakerId)
  if (!memberIds.includes(world.playerId)) memberIds.push(world.playerId)
  const living = memberIds.filter((id) => id === world.playerId || !deaths.includes(id))
  if (living.filter((id) => id !== world.playerId).length < 2) return
  const id = forcedId || `side-${slug(title)}`
  const lines = burst(speakerId, text)
  if (!lines.length) return
  if (state.threads.some((thread) => thread.id === id) || placed.newThreads.some((thread) => thread.id === id)) {
    for (const line of lines) placed.messages.push({ threadId: id, ...line })
    return
  }
  placed.newThreads.push({ id, kind: "side", title, memberIds: living, messages: lines })
}

function remember(value: unknown, fallback: string, max: number): string {
  const text = clip(value, max)
  return text.length >= 40 ? text : fallback
}

function mergeBonds(existing: Bond[], incoming: unknown, scripted: BondNote[] | undefined, deaths: string[], world: World): Bond[] {
  const map = new Map(existing.map((bond) => [bond.id, bond]))
  for (const bond of readBonds(incoming, world)) {
    if (deaths.includes(bond.id) && map.get(bond.id)?.label === "Grieving") continue
    map.set(bond.id, bond)
  }
  for (const bond of scripted || []) {
    if (!bond.note) continue
    map.set(bond.id, { id: bond.id, label: BOND_LABELS.has(bond.label) ? bond.label : "Acquaintance", note: bond.note })
  }
  return world.people.filter((person) => person.id !== world.playerId).map((person) => map.get(person.id) || { id: person.id, label: "Stranger", note: "You have not spoken with them yet." })
}

async function runChat(state: WireState, threadId: string, text: string) {
  const world = worldFor(state.scenario)
  const thread = state.threads.find((item) => item.id === threadId)
  const playerText = cleanLine(text, 1200, world)
  if (!thread || !playerText) throw new Error("That message had nowhere to land.")
  if (thread.archived) throw new Error("That chat is archived.")
  if (!thread.memberIds.includes(world.playerId) && thread.kind !== "main") throw new Error("You are not in that chat.")
  const allowed = allowedSpeakers(thread, state.deaths, world)
  if (!allowed.size) throw new Error("No one in that chat can answer.")
  const main = state.threads.find((item) => item.id === "main")
  const mode = thread.kind === "dm" ? "private message" : thread.kind === "side" ? "small group" : "class chat"
  const social = `,"reactions":[{"messageId":"","icon":"heart","from":""}],"bonds":[{"id":"","label":"Friendly","note":""}],"peers":[{"a":"","b":"","label":"Tense","note":""}]}`
  const shape =
    thread.kind === "dm"
      ? `{"messages":[{"speakerId":"${[...allowed][0]}","text":""}]${social}`
      : `{"messages":[{"speakerId":"","text":""}],"dm":null,"sideGroup":null${social}`
  const forwarded = /forwarded a saved/i.test(playerText)
  const rules =
    thread.kind === "dm"
      ? "Write 1 to 4 texts from that one student only. If they have two or three sentences, those are separate messages in a row with the same speakerId."
      : thread.kind === "side"
        ? `Write 2 to 6 texts from living members of this group, never ${world.first}. The same person may send up to 3 messages in a row. Set dm and sideGroup to null.`
        : `Write 4 to 8 texts from living students, never ${world.first}. The same person may send up to 3 messages in a row. They answer what ${world.subject} just said, this phase, and the known facts. Monokuma speaks only if ${world.first} asked about the rules, a motive, a body, or a trial, and then once. dm and sideGroup are usually null. At most one of them, and only if ${world.possessive} message clearly earns a private warning or a small group.`
  const savedRule = forwarded
    ? ` ${world.first} forwarded a saved post or message. ${world.subjectCap} did not write the saved words. Every reply must acknowledge that ${world.subject} sent something ${world.subject} saved, then they may react to the contents or ${world.possessive} note.`
    : ""
  const player = personFrom(world, world.playerId)
  const unheard = state.phase === "investigation" ? world.clues.filter((clue) => !state.foundClues.includes(clue.id)) : []
  const investigationTalk = unheard.length
    ? ` The player is still gathering. These details are known to some living students. If the player's message is about that subject, one reply may state that one detail in the student's own words. Do not mention a detail they did not ask about. Do not say that more remains, and do not count the details. Do not name a culprit.\n${unheard.map((clue) => `- ${clue.fact}`).join("\n")}`
    : ""
  const system = `You write in-character texts for a killing game at Hope's Peak Academy, told through the student handbook. Japanese high school students with Ultimate talents. Monokuma is the headmaster. Original case only. Do not quote or reconstruct scenes from published games.
The player is ${world.playerName}, the ${player?.title || "Ultimate student"}. Other students know ${world.subject} is here and may address ${world.objectPronoun} as ${world.first}. Never write ${world.possessive} lines or decide ${world.possessive} actions.
Talk from this cast and this casebook only. Do not import names, rooms, or clues from any other class.
This turn is the ${mode}. ${rules}${savedRule}${state.phase === "trial" || thread.id === "trial-chat" ? " The trial room is locked. Nobody may leave, open a door, or fetch a new fact. Use only the casebook and the investigation notes already gathered. If a red herring comes up, one reply settles it with a gathered fact and the next message moves on. Do not circle." : ""}${investigationTalk}
reactions: up to 3 taps on messages already in the transcript. icon is heart, thumbs-up, thumbs-down, question, or face-laugh. from is someone in this chat, never ${world.first}, and never the author of that message. messageId is the id in brackets. React to ${world.first} and to other students when a classmate actually would. bonds: only students whose relationship with ${world.first} changed. peers: only pairs of other students whose private relationship changed. Never mention a label or that a relationship changed.
They text like themselves in a normal high school group chat. Contractions, plain words, and a direct reply to the last message. One sentence per message. A second or third bubble from the same person is how they keep talking, not a new speech. No riddles, no aphorisms, no metaphors standing in for a personality, no stage directions, no second-person speeches, no quotable closers. They can be scared, rude, kind, or funny the way a classmate is. Each text is one sentence under 25 words.
No asterisks, no narration, no hashtags.
Return JSON only: ${shape}`
  const user = `${worldBlock(state, world)}

Thread: ${thread.title}
Recent messages:
${transcript(thread.recent, world)}
${thread.kind !== "main" && main ? `\nRecent class chat:\n${transcript(main.recent, world)}` : ""}

${world.first} just sent:
${playerText}

Reply to that. Speakers must be ids from: ${[...allowed].join(", ")}.`
  const parsed = await geminiJson(system, user, thread.kind === "main" ? 8000 : 4000)
  const messages = takeMessages(parsed, allowed, thread.kind === "dm" ? 6 : 14, world)
  if (!messages.length) throw new Error("Nobody answered. Try once more.")
  const placed: Placed = {
    messages: messages.map((message) => ({ threadId: thread.id, ...message })),
    newThreads: [],
  }
  if (thread.kind === "main") {
    const record = asRecord(parsed)
    if (record?.dm) placeDm(state, placed, record.dm, state.deaths, world)
    else if (record?.sideGroup) placeSide(state, placed, record.sideGroup, state.deaths, world)
  }
  const record = asRecord(parsed)
  const reactions = readReactions(record?.reactions, thread.recent, allowed, world)
  const heard = state.phase === "investigation"
    ? cluesHeard(world.clues, placed.messages.map((message) => message.text).join("\n"), state.foundClues)
    : []
  return {
    messages: placed.messages,
    newThreads: placed.newThreads.slice(0, 1),
    reactions,
    bonds: mergeBonds(state.bonds, record?.bonds, undefined, state.deaths, world),
    peers: mergePeers(state.peers, record?.peers, world),
    clueIds: heard.map((clue) => clue.id),
    ...bodyStep(state, world, [{ id: world.playerId, text: playerText }, ...placed.messages.map((message) => ({ id: message.speakerId, text: message.text }))]),
    ...(await takenPlot(state, `${playerText}\n${placed.messages.map((message) => message.text).join("\n")}`)),
  }
}

function takePosts(value: unknown, deaths: string[], label: string, world: World) {
  const record = asRecord(value)
  const rows = record && Array.isArray(record.posts) ? record.posts : []
  const posts: { authorId: string; timeLabel: string; body: string; kind: PostKind }[] = []
  for (const row of rows) {
    const item = asRecord(row)
    if (!item) continue
    const authorId = resolveId(item.authorId, world)
    const body = cleanLine(item.body, 320, world)
    const kind = typeof item.kind === "string" && KINDS.has(item.kind as PostKind) ? (item.kind as PostKind) : "observation"
    if (!authorId || authorId === world.playerId || !body || deaths.includes(authorId)) continue
    posts.push({ authorId, timeLabel: clip(item.timeLabel, 48) || label, body, kind })
    if (posts.length >= 5) break
  }
  return posts
}

function applyBeatAnchors(state: WireState, beat: Beat, parsed: unknown, deaths: string[], label: string, world: World) {
  const posts = takePosts(parsed, [...deaths, ...beat.deaths], label, world)
  const needsBear = beat.deaths.length > 0 || beat.phase === "motive" || beat.phase === "trial" || beat.phase === "execution"
  if (!posts.length && beat.fallbackPost) posts.push({ ...beat.fallbackPost, timeLabel: label })
  if (needsBear && beat.fallbackPost?.authorId === "monokuma" && !posts.some((post) => post.authorId === "monokuma")) {
    posts.unshift({ ...beat.fallbackPost, timeLabel: label })
  }
  if (!posts.length && beat.publicFact) {
    posts.push({ authorId: "monokuma", timeLabel: label, body: beat.publicFact.slice(0, 320), kind: "notice" })
  }
  if (!posts.length) throw new Error("The handbook feed came back empty. Try passing time again.")
  const main = state.threads.find((thread) => thread.id === "main") || state.threads[0]
  const allowed = allowedSpeakers(main, deaths, world, beat.deaths)
  const chat = takeMessages(parsed, allowed, 14, world)
  const spoken = chat.length
    ? chat
    : (beat.fallbackChat || []).flatMap((line) => {
        const text = cleanLine(line.text, 400, world)
        return text && allowed.has(line.speakerId) ? burst(line.speakerId, text) : []
      })
  const placed: Placed = {
    messages: spoken.map((message) => ({ threadId: main.id, ...message })),
    newThreads: [],
  }
  const record = asRecord(parsed)
  const deadNow = [...deaths, ...beat.deaths]
  const fallbackDm = beat.fallbackDm
  if (record?.dm) placeDm(state, placed, record.dm, deadNow, world)
  else if (fallbackDm && !placed.newThreads.some((thread) => thread.id === `dm-${fallbackDm.speakerId}`)) {
    placeDm(state, placed, fallbackDm, deadNow, world)
  }
  if (record?.sideGroup) {
    const side = asRecord(record.sideGroup)
    const title = clip(side?.title, 40)
    const forced = beat.ensureSide && title && beat.ensureSide.title.toLowerCase() === title.toLowerCase() ? beat.ensureSide.id : undefined
    placeSide(state, placed, record.sideGroup, deadNow, world, forced)
  }
  if (beat.ensureSide && !placed.newThreads.some((thread) => thread.id === beat.ensureSide?.id) && !state.threads.some((thread) => thread.id === beat.ensureSide?.id)) {
    placeSide(state, placed, { ...beat.ensureSide, memberIds: beat.ensureSide.memberIds }, deadNow, world, beat.ensureSide.id)
  }
  if (beat.phase === "trial") {
    const id = "trial-chat"
    const deathsNow = [...deaths, ...beat.deaths]
    const memberIds = world.people.filter((person) => person.id === world.playerId || !deathsNow.includes(person.id)).map((person) => person.id)
    placed.messages = placed.messages.map((message) => (message.threadId === main.id ? { ...message, threadId: id } : message))
    if (!state.threads.some((thread) => thread.id === id) && !placed.newThreads.some((thread) => thread.id === id)) {
      placed.newThreads.unshift({
        id,
        kind: "side",
        title: "Trial chat",
        memberIds,
        messages: [{ speakerId: "monokuma", text: world.trialLine }],
      })
    }
  }
  const trialThread = placed.newThreads.filter((thread) => thread.id === "trial-chat")
  const others = placed.newThreads.filter((thread) => thread.id !== "trial-chat").slice(0, 2)
  return { posts: posts.slice(0, 5), messages: placed.messages, newThreads: [...trialThread, ...others] }
}

async function runAction(state: WireState, text: string) {
  const world = worldFor(state.scenario)
  const clean = clip(text, 280)
  if (!clean) throw new Error("Write what you do first.")
  if (state.phase === "investigation") {
    if (!missingClues(world.clues, state.foundClues).length) throw new Error("There is nothing new to check.")
    const clue = matchClue(world.clues, clean, state.foundClues)
    if (!clue) {
      return { outcome: "Nothing there added to what you already know.", place: state.place, clueId: "", mood: "Uncertain" }
    }
    return { outcome: clue.outcome, place: nextPlace(state.place, clue.place, clean, clue.outcome), clueId: clue.id, mood: "Alert" }
  }
  const search = searching(state, world)
  const system = `You resolve one action ${world.playerName} just wrote in ${world.possessive} notebook at Hope's Peak Academy. Japanese students with Ultimate talents. Monokuma is the headmaster. Do not quote or reconstruct scenes from published games.
Return JSON only: {"outcome":"","place":"","mood":""}
outcome is a short account of what happened, 2 or 3 sentences, past tense, only what ${world.first} could see, hear, or be told. Concrete and plain. No dialogue quotes, no second person, no culprit, no secret, no new death, and no verdict. If a door is locked, a room is closed, or the person is dead, the outcome is that ${world.subject} could not do it and why. place is the room ${world.subject} is in when it ends, or an empty string if ${world.subject} stays put. mood is one to three words for how ${world.first} feels afterward, with no sentence and no description of what ${world.subject} did.${search ? ` If ${world.subject} finds ${search.victimName.split(" ")[0]} or the body in ${search.place}, say that plainly. Do not call a body discovery for the whole class.` : ""}`
  const user = `${worldBlock(state, world)}

${world.first} writes this as what ${world.subject} does now:
${clean}

Resolve only this action. Do not write handbook posts, chat messages, or ${world.possessive} next plan. Dead students cannot answer or appear alive. Do not name who killed anyone.`
  const parsed = await geminiJson(system, user, 2000)
  const record = asRecord(parsed)
  const outcome = clip(record?.outcome, 500)
  if (!outcome) throw new Error("The notebook didn't come back with an outcome.")
  const place = clip(record?.place, 40)
  const stood = nextPlace(state.place, place, clean, outcome)
  const saw = state.scenario && state.deaths.includes(state.scenario.victimId) && samePlace(stood, state.scenario.bodyPlace) ? ` found the body in ${state.scenario.bodyPlace}` : ""
  return { outcome, place: stood, clueId: "", mood: asMood(state.phase, clip(record?.mood, 40)), ...bodyStep(state, world, [{ id: world.playerId, text: `${clean} ${outcome}${saw}` }]), ...(await takenPlot(state, `${clean} What happened: ${outcome}`)) }
}

async function takenPlot(state: WireState, event: string) {
  const scenario = await maybeRevisePlot(state, event)
  return scenario ? { scenario } : {}
}

async function runPass(state: WireState) {
  if (state.phase === "investigation" && missingClues(worldFor(state.scenario).clues, state.foundClues).length) {
    throw new Error("You are not ready to move on.")
  }
  const revised = await maybeRevisePlot(state, `Time is about to pass. Recent actions:\n${state.actions.join("\n") || "none"}`)
  if (revised) state = { ...state, scenario: revised }
  const world = worldFor(state.scenario)
  const foundBodies = state.scenario && state.deaths.includes(state.scenario.victimId) ? state.bodyFinders.length : 0
  const beat = beatAfter(world, state.chapter, state.day, state.phase, state.deaths, foundBodies)
  const label = slotLabel(beat.chapter, beat.day, beat.phase)
  const deathsAfter = [...new Set([...state.deaths, ...beat.deaths])]
  const system = `You write the next Hope's Peak handbook feed for an original killing game, plus a few in-character texts. Japanese students with Ultimate talents. Monokuma is the headmaster. Do not quote or reconstruct scenes from published games.
Posts are short forum posts, not chapters. Students text like themselves. Never write as ${world.playerName}. Dead students stay silent. Do not import names or clues from any other class. During a trial, students are locked in the trial room and may use only facts already in the casebook. If a red herring is raised, one reply settles it and the talk moves on.
Do not name a culprit before the punishment beat. On the punishment beat, Monokuma may name the blackened the beat already names.
Return JSON only:
{"posts":[{"authorId":"","timeLabel":"","body":"","kind":"announcement"}],"messages":[{"speakerId":"","text":""}],"dm":null,"sideGroup":null,"summary":"","reactions":[{"messageId":"","icon":"heart","from":""}],"bonds":[{"id":"","label":"Friendly","note":""}],"peers":[{"a":"","b":"","label":"Tense","note":""}]}
kind is announcement, rumor, notice, or observation. 4 posts, each under 45 words. 4 to 8 class-chat texts from living students. One sentence per text, under 25 words. The same student may send two or three texts in a row. They text like high school classmates: contractions and a direct reply. No riddles, aphorisms, or one-line speeches. summary under 120 words. reactions tap existing class-chat ids in brackets, never from ${world.first} and never from the message's author. bonds: only students whose relationship with ${world.first} changed. peers: only other students' private relationships with each other. label one of Stranger, Acquaintance, Friendly, Close, Tense, Suspicious, Grieving. note under 30 words. Never mention a label in the texts.`
  const nextMinute = clockAfterPass(state.minute, state.day, beat.day, beat.phase, state.pass + 1)
  const locations = phaseLocations(state, world, beat.day, beat.phase, deathsAfter)
  const user = `${worldBlock(state, world)}

Where people are once time reaches ${label}:
${locationNote(locations, world, state.place)}

Advance to ${label}. The clock moves from ${formatClock(state.minute)} to ${formatClock(nextMinute)}. If that gap is short, several public events are close together, so do not write as if hours vanished between them. A long gap is only a quiet stretch, such as an uneventful night that opens on the next morning.
Beat: ${beat.instruction}
Public fact this phase must support: ${beat.publicFact}
Recent class chat:
${transcript(state.threads.find((thread) => thread.id === "main")?.recent || [], world)}
${world.continuity}

Author ids and speaker ids must match the roster or monokuma. timeLabel should be "${label}".${searching(state, world) && beat.phase !== "investigation" ? "\nThe victim is dead, but fewer than three people have found the body. Do not write a body-discovery announcement, and do not start the investigation or the trial. A student who personally found the body may say so once." : ""}`
  const parsed = await geminiJson(system, user, 12000)
  const anchored = applyBeatAnchors(state, beat, parsed, state.deaths, label, world)
  const finderLines = [
    ...anchored.posts.map((post) => ({ id: post.authorId, text: post.body })),
    ...anchored.messages.map((message) => ({ id: message.speakerId, text: message.text })),
    ...anchored.newThreads.flatMap((thread) => thread.messages.map((message) => ({ id: message.speakerId, text: message.text }))),
  ]
  let finders = collectFinders(state, world, finderLines)
  const bodyHere = Boolean(state.scenario && deathsAfter.includes(state.scenario.victimId) && samePlace(state.place, state.scenario.bodyPlace))
  if (bodyHere && !finders.includes(world.playerId)) finders = [...finders, world.playerId]
  const seenBody = bodyHere && !state.bodyFinders.includes(world.playerId) ? state.place : ""
  if (searching({ ...state, deaths: deathsAfter }, world) && finders.length >= 3 && beat.phase !== "investigation") {
    return { ...openInvestigation({ ...state, deaths: deathsAfter }, world, finders), locations, seenBody, ...(revised ? { scenario: revised } : {}) }
  }
  let posts = anchored.posts
  if ((searching(state, world) || bodyHere) && finders.length < 3) {
    posts = posts.filter((post) => !(post.authorId === "monokuma" && /body discovery|found dead|a body has been|been discovered/i.test(post.body)))
  }
  if (bodyHere && !finders.includes(world.playerId)) {
    posts = posts.filter((post) => !(/body discovery|found dead|been discovered|\ba body\b/i.test(post.body) && samePlace(post.body, state.place)))
  }
  if (beat.phase === "motive") {
    const motive = (beat.fallbackPost?.body || beat.publicFact).slice(0, 320)
    if (motive && !posts.some((post) => post.authorId === "monokuma" && /motive/i.test(post.body))) {
      posts = [{ authorId: "monokuma", timeLabel: label, body: motive, kind: "announcement" }, ...posts]
    }
  }
  if (state.scenario && beat.phase === "investigation" && state.phase !== "investigation") {
    const discovery = world.beats?.find((item) => item.phase === "discovery")
    if (discovery?.fallbackPost && !posts.some((post) => post.body === discovery.fallbackPost?.body)) {
      posts = [{ ...discovery.fallbackPost, timeLabel: label }, ...posts]
    }
  }
  const record = asRecord(parsed)
  const casebook = appendCasebook(state.casebook, beat.publicFact)
  const alive = world.people.filter((person) => person.id !== world.playerId && !state.deaths.includes(person.id)).map((person) => person.id)
  const ballots = world.ballot.filter((vote) => alive.includes(vote.from) && alive.includes(vote.choice))
  const poll = state.phase === "trial" && beat.phase === "execution" && beat.chapter === 1 && ballots.length
    ? { prompt: "Vote for the blackened. One vote each.", options: alive, votes: ballots }
    : undefined
  let timeline = ""
  try {
    const sources = [
      ...anchored.posts.map((post) => `Feed, ${post.authorId}: ${post.body}`),
      ...anchored.messages.map((message) => `Message, ${message.speakerId}: ${message.text}`),
      ...anchored.newThreads.flatMap((thread) => thread.messages.map((message) => `${thread.title}, ${message.speakerId}: ${message.text}`)),
    ].join("\n")
    const notes = await summarizeSlots([{ label, sources }])
    timeline = notes[0]?.text || ""
  } catch {
    timeline = ""
  }
  return {
    chapter: beat.chapter,
    day: beat.day,
    phase: beat.phase,
    pass: state.pass + 1,
    timeline,
    deaths: deathsAfter,
    summary: remember(record?.summary, `${state.summary} ${beat.publicFact}`.trim(), 900),
    bonds: mergeBonds(state.bonds, record?.bonds, beat.bondNotes, deathsAfter, world),
    peers: mergePeers(state.peers, record?.peers, world),
    reactions: readReactions(record?.reactions, state.threads.find((thread) => thread.id === "main")?.recent || [], allowedSpeakers(state.threads.find((thread) => thread.id === "main") || state.threads[0], deathsAfter, world), world),
    casebook,
    posts,
    messages: anchored.messages,
    newThreads: anchored.newThreads,
    poll,
    finders,
    locations,
    seenBody,
    ...(revised ? { scenario: revised } : {}),
  }
}

async function runOutreach(state: WireState) {
  const world = worldFor(state.scenario)
  const gap = (state.minute - state.outreachMinute + 1440) % 1440
  if (gap < 40) return { accepted: false, messages: [], newThreads: [] }
  const allowed = allowedSpeakers(state.threads.find((thread) => thread.id === "main") || state.threads[0], state.deaths, world)
  const locations = Object.keys(state.locations).length ? state.locations : phaseLocations(state, world, state.day, state.phase, state.deaths)
  const company = world.people.filter((person) => person.id !== world.playerId && !state.deaths.includes(person.id) && samePlace(locations[person.id] || "", state.place))
  const system = `You decide whether a Hope's Peak student texts ${world.playerName} on their own, or pulls ${world.objectPronoun} into a small group. Original cast only. Do not quote published games.
Return {"dm":null,"sideGroup":null} when nothing would happen.
If someone is in the same room as ${world.first}, they usually start a conversation: a dm from one of them, or a sideGroup of the people in that room. If nobody shares the room, write a dm only when a student elsewhere has something that cannot wait. Never both. Never write ${world.first}'s reply. One sentence under 25 words. Do not name a room unless the speaker says where they are. No poems, no riddles.
dm is {"speakerId":"","text":""} or null. sideGroup is {"speakerId":"","title":"","memberIds":["",""],"text":""} or null. memberIds are living student ids and may omit ${world.first}; ${world.subject} is added for you.`
  const user = `${worldBlock({ ...state, locations }, world)}
People sharing ${world.first}'s room right now: ${company.length ? company.map((person) => person.id).join(", ") : "nobody"}. A sideGroup from this room should use those ids.

Recent class chat:
${transcript(state.threads.find((thread) => thread.id === "main")?.recent || [], world)}

Existing chats: ${state.threads.map((thread) => thread.title).join(", ") || "Class Chat"}
Speakers must be ids from: ${[...allowed].join(", ")}.`
  let parsed: unknown
  try {
    parsed = await geminiJson(system, user, 1200)
  } catch (error) {
    if (isQuotaError(error) || isBusyError(error)) return { accepted: false, messages: [], newThreads: [] }
    throw error
  }
  const placed: Placed = { messages: [], newThreads: [] }
  const record = asRecord(parsed)
  if (record?.dm) placeDm(state, placed, record.dm, state.deaths, world)
  else if (record?.sideGroup) placeSide(state, placed, record.sideGroup, state.deaths, world)
  return {
    accepted: true,
    messages: placed.messages,
    newThreads: placed.newThreads.slice(0, 1),
    locations,
  }
}

async function summarizeSlots(slots: { label: string; sources: string }[]): Promise<{ label: string; text: string }[]> {
  const clean = slots
    .flatMap((slot) => {
      const label = clip(slot?.label, 80)
      const sources = clip(slot?.sources, 7000)
      return label && sources ? [{ label, sources }] : []
    })
    .slice(0, 8)
  if (!clean.length) return []
  const system = `You write timeline notes for one student's handbook at Hope's Peak Academy. Each note summarizes one time slot and nothing else.
Return JSON only: {"notes":[{"label":"","text":""}]}
Use the same label text you were given. text is one or two sentences, under 45 words, past tense. No quotation marks, no dialogue, and no copied sentence from the sources.
Include only events the sources state already happened. A question, a rumor, a guess, or a plan is not an event. Do not add a death, a missing person, a motive, a trial, or a culprit unless the sources say that event occurred.`
  const user = clean.map((slot, index) => `Slot ${index + 1} label: ${slot.label}\n${slot.sources}`).join("\n\n")
  const parsed = await geminiJson(system, user, 1400)
  const notes = Array.isArray(asRecord(parsed)?.notes) ? (asRecord(parsed)?.notes as unknown[]) : []
  const drafted = clean.flatMap((slot, index) => {
    const row = asRecord(notes[index])
    const text = clip(typeof row?.text === "string" ? row.text.replace(/[“”"]/g, "") : "", 360).replace(/\s+/g, " ").trim()
    return text ? [{ label: slot.label, sources: slot.sources, text }] : []
  })
  if (!drafted.length) return []
  const checkSystem = `You check timeline notes against their sources. Return JSON only: {"notes":[{"label":"","text":""}]}
Keep a claim only when the sources state it already finished. Delete a claim when someone only plans it, offers it, asks about it, or says they are going to do it. "I'm going to", "I'll", and "as soon as" are not finished events. Do not add events. No quotation marks. One or two sentences, under 45 words.`
  const checkUser = drafted.map((note, index) => `Slot ${index + 1} label: ${note.label}\nSources:\n${note.sources}\nDraft:\n${note.text}`).join("\n\n")
  const checked = await geminiJson(checkSystem, checkUser, 1400)
  const rows = Array.isArray(asRecord(checked)?.notes) ? (asRecord(checked)?.notes as unknown[]) : []
  return drafted.flatMap((note, index) => {
    const row = asRecord(rows[index])
    const text = clip(typeof row?.text === "string" ? row.text.replace(/[“”"]/g, "") : "", 360).replace(/\s+/g, " ").trim()
    return text ? [{ label: note.label, text }] : []
  })
}

export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: string,
  readBody: () => Promise<string>,
): Promise<void> {
  if (req.method === "GET" && url === "/api/health") {
    send(res, 200, keyStatus())
    return
  }
  if (req.method === "POST" && url === "/api/settings") {
    let body: unknown
    try {
      body = JSON.parse(await readBody()) as unknown
    } catch {
      send(res, 400, { error: "The settings could not be read." })
      return
    }
    const record = asRecord(body)
    try {
      send(res, 200, saveApiSettings({
        apiKey: typeof record?.apiKey === "string" ? record.apiKey : undefined,
        model: typeof record?.model === "string" ? record.model : undefined,
        clearKey: record?.clearKey === true,
      }))
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : "The settings could not be saved." })
    }
    return
  }
  if (req.method === "POST" && url === "/api/timeline") {
    let body: unknown
    try {
      body = JSON.parse(await readBody()) as unknown
    } catch {
      send(res, 400, { error: "The timeline could not be read." })
      return
    }
    const slots = asRecord(body)?.slots
    try {
      const notes = await summarizeSlots(Array.isArray(slots) ? slots.flatMap((slot) => {
        const row = asRecord(slot)
        return row ? [{ label: clip(row.label, 80), sources: clip(row.sources, 7000) }] : []
      }) : [])
      send(res, 200, { notes })
    } catch (error) {
      send(res, 502, { error: publicError(error) })
    }
    return
  }
  if (req.method === "POST" && url === "/api/scenario") {
    try {
      send(res, 200, await generateScenario())
    } catch (error) {
      send(res, 502, { error: publicError(error) })
    }
    return
  }
  if (req.method !== "POST" || (url !== "/api/chat" && url !== "/api/pass" && url !== "/api/outreach" && url !== "/api/action")) {
    send(res, 404, { error: "No such page." })
    return
  }
  let body: unknown
  try {
    body = JSON.parse(await readBody()) as unknown
  } catch {
    send(res, 400, { error: "The handbook sent a bad save." })
    return
  }
  const record = asRecord(body)
  const state = readState(record?.state)
  if (!state) {
    send(res, 400, { error: "The handbook sent a bad save." })
    return
  }
  try {
    if (url === "/api/chat") {
      send(res, 200, await runChat(state, clip(record?.threadId, 40), clip(record?.text, 1200)))
      return
    }
    if (url === "/api/outreach") {
      send(res, 200, await runOutreach(state))
      return
    }
    if (url === "/api/action") {
      send(res, 200, await runAction(state, clip(record?.text, 280)))
      return
    }
    send(res, 200, await runPass(state))
  } catch (error) {
    send(res, 502, { error: publicError(error) })
  }
}
