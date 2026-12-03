import { textBubbles } from "../src/bubbles"
import { asMood, clockAfterPass, formatClock, isPhase, slotLabel, type Bond, type PeerBond, type Phase, type PostKind, type ThreadKind } from "../src/types"
import { geminiJson, isBusyError, isQuotaError, keyStatus, saveApiSettings } from "./gemini"
import { type Beat, type BondNote } from "./plot"
import { cluesHeard, matchClue, missingClues } from "../src/clues"
import { agreed, inTransit, inviteForPlayer, invitedRoom, outcomeBrought } from "../src/arrivals"
import { confirmsBody, sawBody, witnessIds } from "../src/bodyTalk"
import { citesRecord, evidenceFrom, type HeldEvidence } from "../src/evidence"
import { aliasPlace, assignLocations, nextPlace, samePlace } from "../src/places"
import { spokenMotive } from "../src/motiveLine"
import { buildScenario, type Scenario } from "../src/scenario"
import { readCast, lockSeats } from "../src/cast"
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
  unavailable: string[]
  hiding: string[]
  priorLines: { speakerId: string; text: string }[]
  locations: Record<string, string>
  scenario: Scenario | null
  evidence: HeldEvidence[]
}

const KINDS = new Set<PostKind>(["announcement", "rumor", "notice", "observation"])
const BOND_LABELS = new Set(["Stranger", "Acquaintance", "Friendly", "Close", "Tense", "Suspicious", "Grieving"])
const REACTION_ICONS = new Set(["heart", "thumbs-up", "thumbs-down", "question", "face-laugh"])
type NodeResponse = { statusCode: number; setHeader(name: string, value: string): void; end(body: string): void }

function send(res: NodeResponse, status: number, body: unknown) {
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
  const names = world?.people.map((person) => person.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") || ""
  if (names && new RegExp(`^(${names}|rowan(\\s+vale)?)\\s*:`, "i").test(text)) return ""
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
  if (!record.scenario) return null
  let scenario: Scenario
  try {
    scenario = buildScenario(record.scenario)
  } catch {
    return null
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
            }).slice(-30)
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
    unavailable: readUnavailable(record.unavailable, world, deaths),
    hiding: readUnavailable(record.hiding, world, deaths),
    priorLines: readPriorLines(record.spoken).length
      ? readPriorLines(record.spoken)
      : [
          ...posts.map((post) => ({ speakerId: post.authorId, text: post.body })),
          ...threads.flatMap((thread) => thread.recent.map((message) => ({ speakerId: message.speakerId, text: message.text }))),
        ].slice(-80),
    locations: readLocations(record.locations, world),
    scenario,
    evidence: readEvidence(record.evidence),
  }
}

function readEvidence(value: unknown): HeldEvidence[] {
  if (!Array.isArray(value)) return []
  const held: HeldEvidence[] = []
  for (const item of value) {
    const row = asRecord(item)
    const name = clip(row?.name, 60)
    const description = clip(row?.description, 280)
    if (!name || description.length < 12) continue
    if (held.some((entry) => entry.name.toLowerCase() === name.toLowerCase())) continue
    held.push({ name, description })
  }
  return held.slice(0, 12)
}

function readUnavailable(value: unknown, world: World, deaths: string[]): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((id): id is string => typeof id === "string" && world.known.has(id) && id !== world.playerId && id !== "monokuma" && !deaths.includes(id)))]
}

function nextUnavailable(current: string[], unreachable: unknown, reachable: unknown, world: World, deaths: string[], spoken: string[] = [], allowMissing = true): string[] {
  if (!allowMissing) return []
  const listed = Array.isArray(unreachable) ? readUnavailable(unreachable, world, deaths) : []
  const back = new Set(Array.isArray(reachable) ? readUnavailable(reachable, world, deaths) : [])
  for (const id of [...back]) {
    const name = personFrom(world, id)?.name
    if (name && spoken.some((line) => claimsPresent(line, [name]))) back.delete(id)
  }
  const kept = current.filter((id) => !deaths.includes(id) && !back.has(id))
  return [...new Set([...kept, ...listed])]
}

function nextHiding(current: string[], value: unknown, world: World, deaths: string[]): string[] {
  if (!Array.isArray(value)) return current.filter((id) => world.known.has(id) && !deaths.includes(id))
  return readUnavailable(value, world, deaths)
}

function announcesDiscovery(text: string): boolean {
  return /\b(?:a\s+body\s+has\s+been\s+discovered|a\s+body\s+was\s+discovered|body\s+discovery|discovered\s+a\s+body)\b/i.test(text)
}

function monokumaAnnounced(lines: { id: string; text: string }[]): boolean {
  return lines.some((line) => line.id === "monokuma" && announcesDiscovery(line.text))
}

function claimsPresent(text: string, names: string[]): boolean {
  return names.some((name) => {
    const first = name.split(" ")[0] || ""
    if (first.length < 3) return false
    const n = first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const negative = new RegExp(String.raw`\b(?:not|n't|never|missing|unaccounted|haven't|have not|didn't|did not|no sign|can't find|cannot find|wasn't|was not)\b[^.!\n]{0,60}\b${n}\b|\b${n}\b[^.!\n]{0,60}\b(?:missing|gone|unaccounted|isn't here|is not here|not here|wasn't there|was not there)\b`, "i")
    if (negative.test(text)) return false
    const positive = new RegExp(String.raw`\b${n}\b(?:'s| is| was)?\s+(?:right\s+)?(?:here|alive|fine|okay|ok|safe|back|with us|with me)\b|\b(?:saw|see|seeing|looking at|looked at|found)\s+${n}\b|\b${n}\s+(?:showed up|walked in|strolled|is right here|was right here|just walked)\b`, "i")
    return positive.test(text)
  })
}

function dropPresentClaims<T extends { text: string }>(lines: T[], names: string[]): T[] {
  if (!names.length) return lines
  return lines.filter((line) => !claimsPresent(line.text, names))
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

const PHASE_RANK = ["morning", "free", "afternoon", "evening", "motive", "night", "discovery", "investigation", "trial", "execution"]

function phaseRank(phase: string): number {
  const rank = PHASE_RANK.indexOf(phase)
  return rank < 0 ? 0 : rank
}

function afterSlot(chapter: number, day: number, phase: string, beat: { chapter: number; day: number; phase: string }, include: boolean): boolean {
  if (chapter !== beat.chapter) return chapter > beat.chapter
  if (day !== beat.day) return day > beat.day
  const here = phaseRank(phase)
  const there = phaseRank(beat.phase)
  return include ? here >= there : here > there
}

function motivePassed(chapter: number, day: number, phase: string, world: World): boolean {
  const beats = world.beats
  const motive = beats?.find((beat) => beat.chapter === 1 && beat.phase === "motive")
  if (motive) return afterSlot(chapter, day, phase, motive, false)
  if (chapter > 1 || day > 2) return true
  return day === 2 && ["night", "discovery", "investigation", "trial", "execution"].includes(phase)
}

function murderReached(chapter: number, day: number, phase: string, world: World, scenario: WireState["scenario"]): boolean {
  if (!scenario) return false
  const murder = world.beats?.find((beat) => beat.phase !== "execution" && beat.deaths.includes(scenario.victimId))
  if (!murder) return false
  return afterSlot(chapter, day, phase, murder, true)
}

function guardState(state: WireState, world: World): WireState {
  const scenario = state.scenario
  if (!scenario) return state
  const deaths = murderReached(state.chapter, state.day, state.phase, world, scenario)
    ? state.deaths
    : state.deaths.filter((id) => id !== scenario.victimId)
  const unavailable = motivePassed(state.chapter, state.day, state.phase, world) ? state.unavailable : []
  if (deaths.length === state.deaths.length && unavailable.length === state.unavailable.length && deaths.every((id, index) => id === state.deaths[index])) return state
  return { ...state, deaths, unavailable }
}

function monokumaSpoils(text: string, world: World, state: WireState): boolean {
  const scenario = state.scenario
  if (!scenario) return false
  const hay = text.toLowerCase()
  const victim = world.people.find((person) => person.id === scenario.victimId)
  const names = [victim?.name, victim?.name.split(" ")[0]].filter((name): name is string => Boolean(name && name.length > 2))
  if (names.some((name) => hay.includes(name.toLowerCase()))) return true
  const place = scenario.bodyPlace.trim().toLowerCase()
  if (place.length > 3 && hay.includes(place)) return true
  return /\b(?:corpse|the body|a body|found dead|was dead|strangled|poison|stabbed|suffocat|hanged|hanging|overdose)\b/i.test(text)
}

function phaseLocations(state: WireState, world: World, day: number, phase: string, deaths: string[]): Record<string, string> {
  const locations = assignLocations(world.people.map((person) => person.id), world.playerId, state.place, day, phase)
  const scenario = state.scenario
  if (!scenario) return locations
  if (murderReached(state.chapter, state.day, state.phase, world, scenario) && deaths.includes(scenario.victimId)) locations[scenario.victimId] = scenario.bodyPlace
  const murder = world.beats?.find((beat) => beat.phase !== "execution" && beat.deaths.includes(scenario.victimId))
  if (murder && murder.day === day && murder.phase === phase) {
    locations[scenario.victimId] = scenario.bodyPlace
    locations[scenario.killerId] = scenario.bodyPlace
  }
  locations[world.playerId] = state.place
  return locations
}

function livingIds(state: WireState, world: World, ids: string[]): string[] {
  return ids.filter((id) => id !== world.playerId && id !== "monokuma" && world.known.has(id) && !state.deaths.includes(id) && !state.unavailable.includes(id))
}

function peopleAsked(text: string, state: WireState, world: World, memberIds: string[]): string[] {
  const living = livingIds(state, world, memberIds)
  if (/\b(?:everyone|everybody|you all|all of you)\b/i.test(text)) return living
  const named = world.people.filter((person) => {
    if (!living.includes(person.id)) return false
    const first = person.name.split(" ")[0] || ""
    return first.length >= 3 && new RegExp(`\\b${first}\\b`, "i").test(text)
  }).map((person) => person.id)
  if (named.length) return named
  if (living.length === 1 && memberIds.length <= 3) return living
  return []
}

function readModelArrivals(value: unknown, state: WireState, world: World): { id: string; place: string }[] {
  if (!Array.isArray(value)) return []
  const arrivals: { id: string; place: string }[] = []
  for (const row of value) {
    const item = asRecord(row)
    if (!item) continue
    const id = resolveId(clip(item.id || item.speakerId, 16), world)
    const place = aliasPlace(clip(item.place, 40))
    if (!id || !place || !livingIds(state, world, [id]).length) continue
    arrivals.push({ id, place })
  }
  return arrivals
}

function gatherArrivals(state: WireState, world: World, memberIds: string[], playerText: string, replies: { speakerId: string; text: string }[], modelValue: unknown): { id: string; place: string }[] {
  if (state.phase === "trial" || state.phase === "execution") return []
  const here = inviteForPlayer(playerText, aliasPlace) === "here" ? aliasPlace(state.place) || state.place : ""
  const asked = invitedRoom(playerText, aliasPlace) || here
  const wanted = asked ? peopleAsked(playerText, state, world, memberIds) : []
  const lines = new Map<string, string[]>()
  for (const reply of replies) {
    if (reply.speakerId === world.playerId) continue
    const bag = lines.get(reply.speakerId) || []
    bag.push(reply.text)
    lines.set(reply.speakerId, bag)
  }
  const found = new Map<string, string>()
  for (const [id, said] of lines) {
    const going = agreed(said) || said.some((line) => inTransit(line))
    if (!going) continue
    const own = invitedRoom(said.join(" "), aliasPlace)
    const room = own || (wanted.includes(id) || wanted.length === 0 ? asked : "")
    if (room) found.set(id, room)
  }
  for (const arrival of readModelArrivals(modelValue, state, world)) {
    const said = lines.get(arrival.id) || []
    if (said.length && !agreed(said) && !said.some((line) => inTransit(line))) continue
    if (!said.length && !wanted.includes(arrival.id)) continue
    found.set(arrival.id, arrival.place)
  }
  return [...found].map(([id, place]) => ({ id, place }))
}

function gatherActionArrivals(state: WireState, world: World, playerText: string, outcome: string, modelValue: unknown): { id: string; place: string }[] {
  if (state.phase === "trial" || state.phase === "execution") return []
  const asked = invitedRoom(playerText, aliasPlace) || invitedRoom(outcome, aliasPlace)
  const wanted = asked ? peopleAsked(playerText, state, world, world.people.map((person) => person.id)) : []
  const found = new Map<string, string>()
  for (const id of wanted) {
    const person = personFrom(world, id)
    if (person && outcomeBrought(outcome, person.name)) found.set(id, asked)
  }
  for (const arrival of readModelArrivals(modelValue, state, world)) {
    const person = personFrom(world, arrival.id)
    const first = person?.name.split(" ")[0] || ""
    if (!person || first.length < 3 || !new RegExp(`\\b${first}\\b`, "i").test(outcome)) continue
    if (new RegExp(`\\b${first}\\b[^.]{0,80}\\b(?:refused|declined|stayed|could not|couldn't|did not come|didn't come)\\b`, "i").test(outcome)) continue
    found.set(arrival.id, arrival.place)
  }
  return [...found].map(([id, place]) => ({ id, place }))
}

function arrivalFinders(state: WireState, world: World, arrivals: { id: string; place: string }[]): string[] {
  const search = searching(state, world)
  if (!search) return []
  const ids = arrivals.filter((arrival) => samePlace(arrival.place, search.place)).map((arrival) => arrival.id)
  if (ids.length && samePlace(state.place, search.place)) ids.push(world.playerId)
  return ids
}

function locationNote(locations: Record<string, string>, world: World, playerPlace: string): string {
  const lines = world.people
    .filter((person) => person.id !== world.playerId)
    .map((person) => `${person.name} (${person.id}): ${locations[person.id] || "unknown"}`)
  const company = world.people.filter((person) => person.id !== world.playerId && samePlace(locations[person.id] || "", playerPlace)).map((person) => person.name)
  return `Hidden rooms. ${world.first} cannot see this list. Do not say where someone is unless that person says it in their own words.\n${lines.join("\n")}\nIn the room with ${world.first}: ${company.length ? company.join(", ") : "nobody else"}. People in that room may start a conversation or a small group. People elsewhere text only when something cannot wait.`
}

function mergeArrivals(base: { id: string; place: string }[], extra: { id: string; place: string }[]): { id: string; place: string }[] {
  const found = new Map<string, string>()
  for (const arrival of base) found.set(arrival.id, arrival.place)
  for (const arrival of extra) found.set(arrival.id, arrival.place)
  return [...found].map(([id, place]) => ({ id, place }))
}

function bodyCrowd(state: WireState, world: World, lines: { id: string; text: string }[]): { id: string; place: string }[] {
  const search = searching(state, world)
  if (!search?.place) return []
  const ids = witnessIds(lines, search.victimName, search.place, (id) => id === "monokuma" || id === search.victimId || state.deaths.includes(id) || state.unavailable.includes(id) || !world.known.has(id))
  return ids.map((id) => ({ id, place: search.place }))
}

function searching(state: WireState, world: World): { victimId: string; victimName: string; place: string } | null {
  const scenario = state.scenario
  if (!scenario) return null
  if (state.phase === "discovery" || state.phase === "investigation" || state.phase === "trial" || state.phase === "execution") return null
  const dead = state.deaths.includes(scenario.victimId) || murderReached(state.chapter, state.day, state.phase, world, scenario)
  if (!dead) return null
  const victim = world.people.find((person) => person.id === scenario.victimId)
  return { victimId: scenario.victimId, victimName: victim?.name || scenario.victimId, place: scenario.bodyPlace || "" }
}

function collectFinders(state: WireState, world: World, lines: { id: string; text: string }[]): string[] {
  const search = searching(state, world)
  const have = new Set(state.bodyFinders)
  if (!search) return [...have]
  for (const id of witnessIds(lines, search.victimName, search.place, (id) => id === "monokuma" || id === search.victimId || state.deaths.includes(id) || state.unavailable.includes(id) || !world.known.has(id))) have.add(id)
  return [...have]
}

const BODY_NOTICE = "A body has been discovered. The investigation begins now. Upupupu."

function leaksBody(text: string, world: World, state: WireState): boolean {
  const scenario = state.scenario
  if (!scenario) return false
  const victim = world.people.find((person) => person.id === scenario.victimId)
  const names = [victim?.name, victim?.name.split(" ")[0]].filter((name): name is string => Boolean(name && name.length > 2))
  const hay = text.toLowerCase()
  if (names.some((name) => hay.includes(name.toLowerCase()))) return true
  const place = scenario.bodyPlace.trim()
  return place.length > 3 && hay.includes(place.toLowerCase())
}

function noticePost(label: string) {
  return { authorId: "monokuma", timeLabel: label, body: BODY_NOTICE, kind: "announcement" as const }
}

function publicDiscovery(existing: string): string {
  const line = "A body has been discovered. The investigation has begun."
  return existing.includes(line) ? existing : appendCasebook(existing, line)
}

async function bodyStep(state: WireState, world: World, lines: { id: string; text: string }[], extra: string[] = []) {
  const finders = [...new Set([...collectFinders(state, world, lines), ...extra.filter((id) => world.known.has(id) && id !== "monokuma")])]
  const scenario = state.scenario
  const ready = Boolean(scenario && !["investigation", "trial", "execution"].includes(state.phase) && (state.deaths.includes(scenario.victimId) || murderReached(state.chapter, state.day, state.phase, world, scenario)) && finders.length >= 3)
  const carried = ready ? { ...state, deaths: [...new Set([...state.deaths, scenario?.victimId || ""].filter((id) => id))] } : state
  return { finders, advance: ready ? await openInvestigation(carried, world, finders, lines) : undefined }
}

async function finderAccounts(
  state: WireState,
  world: World,
  finders: string[],
  said: Set<string>,
  label: string,
  posts: { authorId: string; timeLabel: string; body: string; kind: PostKind }[],
  placed: Placed,
) {
  const pending = finders.filter((id) => id !== world.playerId && !said.has(id) && !state.deaths.includes(id))
  if (!state.scenario || !pending.length) return
  const who = pending.map((id) => `${personFrom(world, id)?.name || id} (${id})`).join(", ")
  const system = `You write the moments after a body is officially discovered at Hope's Peak. Monokuma has told the class only that a body was discovered and the investigation has begun. He does not name who died or the room, and you do not write his lines.
Return JSON only: {"posts":[{"authorId":"","body":"","kind":"observation"}],"messages":[{"speakerId":"","text":""}],"dm":null}
Each listed finder either says, in their own voice, that they found the body, or is left out entirely if staying silent matters to the plot. A finder who speaks may name who died and where. They use one handbook post, one class-chat message, or a dm to ${world.playerName}. One sentence, under 25 words. Other living students may send one class-chat message reacting to the announcement, without naming who died or the room. Dead students stay silent. dm is {"speakerId":"","text":""} or null.`
  const user = `${worldBlock(state, world)}
Finders who have not yet said they found the body: ${who}.
The announcement already posted: ${BODY_NOTICE}`
  try {
    const parsed = await geminiJson(system, user, 1600)
    const allowed = new Set(pending)
    for (const post of takePosts(parsed, state.deaths, label, world)) {
      if (post.authorId === "monokuma") continue
      if (!allowed.has(post.authorId) && leaksBody(post.body, world, state)) continue
      posts.push(post)
    }
    const speakers = allowedSpeakers(state.threads.find((thread) => thread.id === "main") || state.threads[0], state.deaths, world, [], state.unavailable)
    for (const message of takeMessages(parsed, speakers, 8, world)) {
      if (message.speakerId === "monokuma") continue
      if (!allowed.has(message.speakerId) && leaksBody(message.text, world, state)) continue
      placed.messages.push({ threadId: "main", ...message })
    }
    const record = asRecord(parsed)
    if (record?.dm) {
      const dm = asRecord(record.dm)
      const speakerId = dm ? resolveId(dm.speakerId, world) : ""
      if (speakerId && allowed.has(speakerId)) placeDm(state, placed, record.dm, state.deaths, world)
    }
  } catch (error) {
    if (!isBusyError(error) && !isQuotaError(error)) console.error(error)
  }
}

async function openInvestigation(state: WireState, world: World, finders: string[], lines: { id: string; text: string }[]) {
  const investigation = world.beats?.find((beat) => beat.chapter === 1 && beat.phase === "investigation")
  const label = slotLabel(state.chapter, state.day, "investigation")
  const posts = [noticePost(label)]
  const placed: Placed = { messages: [], newThreads: [] }
  const said = new Set(lines.filter((line) => sawBody(line.text, personFrom(world, state.scenario?.victimId || "")?.name || "", state.scenario?.bodyPlace || "") || confirmsBody(line.text)).map((line) => line.id))
  await finderAccounts(state, world, finders, said, label, posts, placed)
  if (investigation?.ensureSide && !state.threads.some((thread) => thread.id === investigation.ensureSide?.id)) {
    placed.newThreads.push({
      id: investigation.ensureSide.id,
      kind: "side",
      title: investigation.ensureSide.title,
      memberIds: investigation.ensureSide.memberIds,
      messages: [{ speakerId: investigation.ensureSide.speakerId, text: investigation.ensureSide.text }],
    })
  }
  return {
    chapter: state.chapter,
    day: state.day,
    phase: "investigation" as const,
    pass: state.pass,
    timeline: "",
    deaths: [...new Set([...state.deaths, ...(state.scenario ? [state.scenario.victimId] : [])])],
    summary: remember("A body has been discovered. The investigation has begun.", state.summary, 900),
    bonds: state.bonds,
    peers: state.peers,
    reactions: [],
    casebook: publicDiscovery(state.casebook),
    posts,
    messages: placed.messages,
    newThreads: placed.newThreads,
    finders,
    bodyAnnouncement: true,
  }
}

function roster(world: World, deaths: string[], unavailable: string[]): string {
  const away = new Set(unavailable)
  return world.people.map((person) => {
    const voice = world.voices[person.id]
    const status = deaths.includes(person.id)
      ? "DEAD. Cannot speak, post, or appear."
      : away.has(person.id)
        ? "MISSING. Do not say they are alive, safe, present, or that anyone can see them. They cannot speak or post."
        : "alive."
    return `${person.name} (${person.id}), ${person.title}, ${person.pronouns}. ${status} ${voice?.personality || ""} They text like a classmate, in plain words. Do not turn the talent into a metaphor or an analogy, even if a voice note suggests one. Voice, not a slogan and not a craft dialect: ${voice?.speech || ""} Secret, never stated outright: ${voice?.secret || ""}`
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

function finderMemory(state: WireState, world: World): string {
  const scenario = state.scenario
  const finders = rememberedFinders(state, world).filter((id) => id !== scenario?.victimId && id !== "monokuma")
  if (!scenario || !finders.length) return ""
  const victim = personFrom(world, scenario.victimId)
  const name = victim?.name || "the victim"
  const first = name.split(" ")[0] || name
  const who = finders.map((id) => personFrom(world, id)?.name || id).join(", ")
  return `Already saw the body: ${who}. They found ${name} in ${scenario.bodyPlace}. Each of them remembers that on later days. They do not ask where ${first} is, whether ${first} is okay, or if anyone has seen ${first}. They do not greet ${first} or make plans with ${first}. They may be frightened or secretive. They do not forget the body.`
}

function rememberedFinders(state: WireState, world: World): string[] {
  const scenario = state.scenario
  if (!scenario) return []
  const dead = state.deaths.includes(scenario.victimId) || murderReached(state.chapter, state.day, state.phase, world, scenario)
  if (!dead) return []
  const victim = personFrom(world, scenario.victimId)
  const lines = [
    ...state.priorLines.map((line) => ({ id: line.speakerId, text: line.text })),
    ...state.threads.flatMap((thread) => thread.recent.map((line) => ({ id: line.speakerId, text: line.text }))),
    ...state.actions.map((text) => ({ id: world.playerId, text })),
  ]
  const fromText = witnessIds(lines, victim?.name || "", scenario.bodyPlace || "", (id) => id === "monokuma" || id === scenario.victimId || state.deaths.includes(id) || state.unavailable.includes(id) || !world.known.has(id))
  return [...new Set([...state.bodyFinders, ...fromText])]
}

function presentFinders(state: WireState, world: World): string[] {
  const search = searching(state, world)
  if (!search || !samePlace(state.place, search.place)) return []
  const ids = [world.playerId]
  for (const person of world.people) {
    if (person.id === world.playerId || person.id === search.victimId) continue
    if (state.deaths.includes(person.id) || state.unavailable.includes(person.id) || state.hiding.includes(person.id)) continue
    if (samePlace(state.locations[person.id] || "", search.place)) ids.push(person.id)
  }
  return ids
}

function forgetsTheBody(text: string, first: string): boolean {
  if (first.length < 3) return false
  const name = first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const near = "[^\\n.?!]{0,50}"
  const patterns = [
    `\\b(?:seen|see|find|finding)\\b${near}\\b${name}\\b`,
    `\\bwhere(?:'s| is| was)\\b${near}\\b${name}\\b`,
    `\\b${name}\\b${near}\\b(?:okay|ok|all right|alright|safe|around|missing|coming|answer|texted|text)\\b`,
    `\\b(?:heard from|talked to|speak to)\\b${near}\\b${name}\\b`,
  ]
  return patterns.some((pattern) => new RegExp(pattern, "i").test(text))
}

function rememberBody<T extends { speakerId: string; text: string }>(messages: T[], state: WireState, world: World): T[] {
  const scenario = state.scenario
  const finders = new Set(state.bodyFinders)
  const first = personFrom(world, scenario?.victimId || "")?.name.split(" ")[0] || ""
  if (!scenario || !finders.size || !first) return messages
  const kept = messages.filter((message) => !finders.has(message.speakerId) || !forgetsTheBody(message.text, first))
  return kept.length ? kept : messages
}

function worldBlock(state: WireState, world: World): string {
  const dead = state.deaths.length ? state.deaths.map((id) => personFrom(world, id)?.name || id).join(", ") : "nobody"
  const away = state.unavailable.map((id) => personFrom(world, id)?.name || id)
  const hiding = state.hiding.map((id) => personFrom(world, id)?.name || id)
  return `Chapter ${state.chapter}, day ${state.day}, ${state.phase}. Clock ${formatClock(state.minute)}. ${world.first} is at ${state.place} (${state.status}). Lost students: ${dead}.
Missing and unaccounted for: ${away.length ? away.join(", ") : "nobody"}. They cannot be messaged. Do not say they are alive, safe, present, back, or that anyone is looking at them. A student who hopes they are fine, or who claims to see them, is wrong unless they were already off this list.
${!motivePassed(state.chapter, state.day, state.phase, world) ? "The motive has not been announced. Nobody is dead, nobody is missing, and there is no body. Monokuma does not hint at who will die or how." : !murderReached(state.chapter, state.day, state.phase, world, state.scenario) ? "The motive was announced. The killing has not happened. Nobody is dead or missing, and there is no body. Monokuma does not name a victim or a method." : !["discovery", "investigation", "trial", "execution"].includes(state.phase) ? "There has been no official body announcement. Monokuma does not name who died, where, or how." : ""}
Hiding so other students cannot see them: ${hiding.length ? hiding.join(", ") : "nobody"}.
Return "unreachable" as living student ids to add to the missing list. People already missing stay missing. Return "reachable" only for a missing id this turn proves can be texted again, never because someone claims to see them. Use [] otherwise.
Return "hiding" as the full list of living student ids who are concealing themselves from other students. Use [] when nobody is hiding.
Public casebook:
${state.casebook || "- nothing logged"}
${finderMemory(state, world)}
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
Investigation facts already gathered. These are things someone saw or tested, not written notes:
${state.foundClues.length ? state.foundClues.map((id) => world.clues.find((clue) => clue.id === id)?.fact || id).join("\n") : "- none yet"}
Physical evidence ${world.first} is holding. Talk about an item only from this description, and only after ${world.subject} shows it:
${state.evidence.length ? state.evidence.map((item) => `- ${item.name}: ${item.description}`).join("\n") : "- nothing picked up"}
Students:
${roster(world, state.deaths, state.unavailable)}
Monokuma (monokuma), headmaster, not a student, cannot die. Cheerful, cruel, puns, upupupu. He posts rules, motives, body discoveries, trials, and punishments.
${clauseNote(state.priorLines)}`
}

function resolveId(raw: unknown, world: World): string | null {
  const text = clip(raw, 80).toLowerCase().replace(/^@/, "")
  if (!text) return null
  if (world.known.has(text)) return text
  if (text === "host" || text === "headmaster" || text === "bear") return "monokuma"
  const person = world.people.find((item) => item.name.toLowerCase() === text || item.name.toLowerCase().startsWith(text))
  return person?.id || null
}

function allowedSpeakers(thread: WireThread, deaths: string[], world: World, extraDead: string[] = [], quiet: string[] = []): Set<string> {
  const dead = new Set([...deaths, ...extraDead])
  const away = new Set(quiet)
  const allowed = new Set<string>()
  const pool = thread.kind === "main" ? world.people.map((person) => person.id) : thread.memberIds
  for (const id of pool) {
    if (id === world.playerId || dead.has(id) || away.has(id)) continue
    allowed.add(id)
  }
  if (thread.id === "system") allowed.add("monokuma")
  if (thread.kind === "main") allowed.add("monokuma")
  return allowed
}

function readPriorLines(value: unknown): { speakerId: string; text: string }[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const row = asRecord(item)
    const speakerId = clip(row?.speakerId, 40)
    const text = clip(row?.text, 240)
    return speakerId && text ? [{ speakerId, text }] : []
  }).slice(-80)
}

const CLAUSE_FILLER = new Set("the a an and or but if so to of in on at for with from that this it is was are were be been being i im you we they he she them my your our their just really very about into over there here what when where then than".split(" "))

function clauseWords(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9'\s]/g, " ").split(/\s+/).filter((word) => word.length > 1)
}

function clauseHasContent(words: string[]): boolean {
  return words.filter((word) => word.length >= 5 && !CLAUSE_FILLER.has(word)).length >= 1 && words.length >= 3
}

function openingClause(text: string): string {
  const words = clauseWords((text.split(/[,.!?;:—–]/)[0] || "").trim())
  if (!clauseHasContent(words)) return ""
  return words.slice(0, 8).join(" ")
}

const COMMON_WORDS = new Set("about there their would could should going think still where which while after before every something someone because around really please thanks thank okay right maybe actually everyone anybody nothing anything another through without already people person student students school today tonight morning night again never always first thing things gonna wanna just really very what when then than into over here from that this they them your have been were with will into does did done make made look like know want need come came take took tell told said says say much more some such only even also back down well yeah okay sure fine good time room class hope peak".split(" "))

function distinctiveWords(text: string): string[] {
  const seen = new Set<string>()
  for (const word of clauseWords(text)) {
    if (word.length < 6 || COMMON_WORDS.has(word) || CLAUSE_FILLER.has(word) || word === "upupupu") continue
    seen.add(word)
  }
  return [...seen]
}

function usedClauses(lines: { speakerId: string; text: string }[]): Map<string, string[]> {
  const map = new Map<string, string[]>()
  const counts = new Map<string, Map<string, number>>()
  const add = (id: string, clause: string) => {
    if (!clause) return
    const list = map.get(id) || []
    if (!list.some((item) => item === clause || item.includes(clause) || clause.includes(item))) list.push(clause)
    map.set(id, list)
  }
  for (const line of lines) {
    add(line.speakerId, openingClause(line.text))
    const words = clauseWords(line.text)
    const tally = counts.get(line.speakerId) || new Map<string, number>()
    for (let size = 3; size <= 6; size++) {
      for (let index = 0; index + size <= words.length; index++) {
        const slice = words.slice(index, index + size)
        if (!clauseHasContent(slice)) continue
        const gram = slice.join(" ")
        tally.set(gram, (tally.get(gram) || 0) + 1)
      }
    }
    counts.set(line.speakerId, tally)
  }
  for (const [id, tally] of counts) {
    for (const [gram, count] of tally) if (count >= 1) add(id, gram)
  }
  return map
}

function reusesClause(text: string, clauses: string[]): boolean {
  const hay = ` ${clauseWords(text).join(" ")} `
  return clauses.some((clause) => clause.length > 0 && hay.includes(` ${clause} `))
}

function echoesLine(text: string, earlier: string): boolean {
  const prior = new Set(distinctiveWords(earlier))
  const shared = distinctiveWords(text).filter((word) => prior.has(word))
  return shared.length >= 2 || shared.some((word) => word.length >= 8)
}

function dropRepeated<T extends { speakerId: string; text: string }>(lines: T[], history: { speakerId: string; text: string }[]): T[] {
  const prior = usedClauses(history)
  const pets = new Map<string, Set<string>>()
  for (const line of history) {
    if (line.speakerId === "monokuma") continue
    const bag = pets.get(line.speakerId) || new Set<string>()
    for (const word of distinctiveWords(line.text)) if (word.length >= 7) bag.add(word)
    pets.set(line.speakerId, bag)
  }
  const seen = history.map((line) => ({ speakerId: line.speakerId, text: line.text }))
  return lines.filter((line) => {
    if (reusesClause(line.text, prior.get(line.speakerId) || [])) return false
    if (seen.some((item) => item.speakerId === line.speakerId && echoesLine(line.text, item.text))) return false
    if (line.speakerId !== "monokuma" && distinctiveWords(line.text).some((word) => word.length >= 7 && pets.get(line.speakerId)?.has(word))) return false
    seen.push(line)
    for (const word of distinctiveWords(line.text)) {
      if (word.length < 7 || line.speakerId === "monokuma") continue
      const bag = pets.get(line.speakerId) || new Set<string>()
      bag.add(word)
      pets.set(line.speakerId, bag)
    }
    return true
  })
}

function dropRecords<T extends { text: string }>(lines: T[]): T[] {
  const kept = lines.filter((line) => !citesRecord(line.text))
  return kept.length ? kept : lines
}

function heldEvidence(state: WireState, request: string, sources: string[]) {
  if (state.phase === "trial" || state.phase === "execution") return {}
  const item = evidenceFrom(request, sources, state.evidence.map((entry) => entry.name))
  return item ? { evidence: item } : {}
}

const OBSERVE = "Students know only what they personally saw, heard, or were told in this conversation. They do not know a cause, a time, or a method they did not observe. A talent helps only with something in front of that student: a nurse may describe a wound they are looking at, and a chemist may name a residue they can see. Nobody learns a fact from a note, a file, a dossier, a diary, a letter, a log, or a report. Do not write one."

function clauseNote(lines: { speakerId: string; text: string }[]): string {
  const pets = new Map<string, string[]>()
  for (const line of lines) {
    if (line.speakerId === "monokuma") continue
    const bag = pets.get(line.speakerId) || []
    for (const word of distinctiveWords(line.text)) {
      if (word.length >= 7 && !bag.includes(word)) bag.push(word)
    }
    if (bag.length) pets.set(line.speakerId, bag)
  }
  const rows = [...pets.entries()].flatMap(([id, words]) => (words.length ? [`${id}: ${words.slice(0, 8).join(", ")}`] : []))
  if (!rows.length) return ""
  return `Words this student already used. Do not use them again, and do not paraphrase that student's last text. A speech habit is not a slogan.\n${rows.join("\n")}`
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
  if (!speakerId || speakerId === world.playerId || speakerId === "monokuma" || !text || deaths.includes(speakerId) || state.unavailable.includes(speakerId)) return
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
  if (!speakerId || !text || !title || deaths.includes(speakerId) || state.unavailable.includes(speakerId) || speakerId === world.playerId) return
  const memberIds = Array.isArray(record.memberIds)
    ? record.memberIds.flatMap((id) => {
        const resolved = resolveId(id, world)
        return resolved && resolved !== "monokuma" ? [resolved] : []
      })
    : []
  if (!memberIds.includes(speakerId)) memberIds.push(speakerId)
  if (!memberIds.includes(world.playerId)) memberIds.push(world.playerId)
  const living = memberIds.filter((id) => id === world.playerId || (!deaths.includes(id) && !state.unavailable.includes(id)))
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

function requireWorld(state: WireState): World {
  if (!state.scenario) throw new Error("There is no class yet.")
  return worldFor(state.scenario)
}

async function runChat(state: WireState, threadId: string, text: string) {
  const world = requireWorld(state)
  state = guardState(state, world)
  const thread = state.threads.find((item) => item.id === threadId)
  const playerText = cleanLine(text, 1200, world)
  if (!thread || !playerText) throw new Error("That message had nowhere to land.")
  if (thread.archived) throw new Error("That chat is archived.")
  if (!thread.memberIds.includes(world.playerId) && thread.kind !== "main") throw new Error("You are not in that chat.")
  if (thread.kind === "dm") {
    const other = thread.memberIds.find((id) => id !== world.playerId)
    if (other && (state.deaths.includes(other) || state.unavailable.includes(other))) throw new Error("They can't be reached.")
  }
  const allowed = allowedSpeakers(thread, state.deaths, world, [], state.unavailable)
  if (!allowed.size) throw new Error("No one in that chat can answer.")
  const pendingFinders = await bodyStep(state, world, thread.recent.map((line) => ({ id: line.speakerId, text: line.text })), rememberedFinders(state, world))
  if (pendingFinders.advance) return { messages: [], newThreads: [], reactions: [], bonds: state.bonds, peers: state.peers, clueIds: [], ...pendingFinders, ...heldEvidence(state, playerText, thread.recent.map((line) => line.text)) }
  const main = state.threads.find((item) => item.id === "main")
  const mode = thread.id === "system" ? "system messages from Monokuma" : thread.kind === "dm" ? "private message" : thread.kind === "side" ? "small group" : "class chat"
  const social = `,"reactions":[{"messageId":"","icon":"heart","from":""}],"bonds":[{"id":"","label":"Friendly","note":""}],"peers":[{"a":"","b":"","label":"Tense","note":""}],"unreachable":[],"reachable":[],"hiding":[],"arrivals":[{"id":"","place":""}]}`
  const shape =
    thread.id === "system"
      ? `{"messages":[{"speakerId":"monokuma","text":""}]${social}`
      : thread.kind === "dm"
      ? `{"messages":[{"speakerId":"${[...allowed][0]}","text":""}]${social}`
      : `{"messages":[{"speakerId":"","text":""}],"dm":null,"sideGroup":null${social}`
  const forwarded = /forwarded a saved/i.test(playerText)
  const seeIt = ` This is a text handbook. The player cannot see anything that is not written out. If someone says look, check, watch, or this, that same text or their very next text describes the object or the room in that speaker's own voice: how it looks and what state it is in, noticed the way that person would notice it. A blunt student stays blunt. A nervous student stays nervous. A polite student stays polite. Never a neutral caption, and never stop at look at this. Do not point anyone at a note, a file, or a document. ${OBSERVE}`
  const joined = playerJoined(state, world, thread, playerText)
  if (joined) state = { ...state, place: joined.place, locations: { ...state.locations, [world.playerId]: joined.place, [joined.hostId]: joined.place } }
  const rules =
    thread.id === "system"
      ? "Write 1 to 4 texts from monokuma only. He is cheerful, cruel, and says upupupu. Explain a school rule, or if a motive was already announced, describe that motive in detail: what is at stake, what the class is shown, and what happens if nobody acts. Do not name who will die or how."
      : thread.kind === "dm"
      ? "Write 1 to 4 texts from that one student only. If they have two or three sentences, those are separate messages in a row with the same speakerId. If they were asked to come to a room and they agree, they are already in that room. Describe one thing there in their own voice, not a neutral caption. Do not say on my way, heading over, be right there, or coming. An acceptance adds one arrivals entry with their id and that room. A refusal adds nothing."
      : thread.kind === "side"
        ? `Write 2 to 6 texts from living members of this group, never ${world.first}. The same person may send up to 3 messages in a row. Set dm and sideGroup to null. Anyone marked MISSING is unaccounted for. Do not say they are alive, fine, here, or that a member is looking at them. If ${world.first} asks someone to come to a room and they agree, that person is already in the room. Describe one thing there in their own voice, not a neutral caption. Do not say on my way, heading over, be right there, or coming. An acceptance adds an arrivals entry with their id and the room. A refusal adds nothing.`
        : `Write 4 to 8 texts from living students, never ${world.first}. The same person may send up to 3 messages in a row. They answer what ${world.subject} just said, this phase, and the known facts. Anyone marked MISSING is unaccounted for. Do not say they are alive, fine, here, or that someone is looking at them. Monokuma speaks only if ${world.first} asked about the rules, a motive, a body, or a trial, and then once. If Monokuma says a body has been discovered, that is the official announcement. dm and sideGroup are usually null. At most one of them, and only if ${world.possessive} message clearly earns a private warning or a small group. If ${world.first} asks someone to come to a room and they agree, that student is already in the room. Describe one thing there in their own voice, not a neutral caption. Do not say on my way, heading over, be right there, or coming. An acceptance also adds an arrivals entry with their id and the room. A refusal adds nothing. Do not send the dead or the missing.`
  const savedRule = forwarded
    ? ` ${world.first} is showing something ${world.subject} saved. ${world.subjectCap} did not write those words. If it is a physical object, the saved description is the only thing anyone knows about how it looks. Every reply acknowledges that ${world.subject} brought it out, then may react to that description. Do not add a fact the description does not support.`
    : ""
  const player = personFrom(world, world.playerId)
  const unheard = state.phase === "investigation" ? world.clues.filter((clue) => !state.foundClues.includes(clue.id)) : []
  const investigationTalk = unheard.length
    ? ` The player is still gathering. These details are things a living student could have seen or tested. If the player's message is about that subject, one reply may state that one detail as an observation, in the student's own words. Do not turn it into a written note, and do not add a cause that detail does not show. Do not mention a detail they did not ask about. Do not say that more remains, and do not count the details. Do not name a culprit.\n${unheard.map((clue) => `- ${clue.fact}`).join("\n")}`
    : ""
  const system = `You write in-character texts for a killing game at Hope's Peak Academy, told through the student handbook. Japanese high school students with Ultimate talents. Monokuma is the headmaster. Original case only. Do not quote or reconstruct scenes from published games.
The player is ${world.playerName}, the ${player?.title || "Ultimate student"}. Other students know ${world.subject} is here and may address ${world.objectPronoun} as ${world.first}. Never write ${world.possessive} lines or decide ${world.possessive} actions.
Talk from this cast and this casebook only. Do not import names, rooms, or clues from any other class.
This turn is the ${mode}. ${rules}${savedRule}${state.phase === "trial" || thread.id === "trial-chat" ? " The trial room is locked. Nobody may leave, open a door, or fetch a new object. Use only the casebook, the facts already gathered, and any physical evidence the player holds up. A held object is only what its description says. If a red herring comes up, one reply settles it with a gathered fact and the next message moves on. Do not circle." : ""}${investigationTalk}${searching(state, world) ? " If a student says they found a body, later replies may confirm it in their own words: they found it too, they can see it, or the person is dead. A confirmation means that student went to the room. Do not write Monokuma's discovery announcement." : ""}
reactions: up to 3 taps on messages already in the transcript. icon is heart, thumbs-up, thumbs-down, question, or face-laugh. from is someone in this chat, never ${world.first}, and never the author of that message. messageId is the id in brackets. React to ${world.first} and to other students when a classmate actually would. bonds: only students whose relationship with ${world.first} changed. peers: only pairs of other students whose private relationship changed. Never mention a label or that a relationship changed.
They text like themselves in a normal high school group chat. Contractions, plain words, and a direct reply to the last message. One sentence per message. A second or third bubble from the same person is how they keep talking, not a new speech. No riddles, no aphorisms, no talent analogies, no metaphors standing in for a personality, no stage directions, no second-person speeches, no quotable closers, and no catchphrase they have already used. A swimmer does not call a choice a lane. A nurse does not call a mood a symptom unless they are treating someone. They can be scared, rude, kind, or funny the way a classmate is. Each text is one sentence under 25 words.${seeIt}${joined ? ` ${world.first} just agreed to come to ${joined.place}. ${world.subjectCap} is standing there now with ${personFrom(world, joined.hostId)?.name.split(" ")[0] || "them"}. Continue as if you are in that room together. The next text describes one thing in that room in the speaker's own voice, not a neutral caption. Do not say on my way, heading over, or come here.` : ""}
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
  const missing = state.unavailable.map((id) => personFrom(world, id)?.name || "").filter((name) => name.length > 2)
  const quiet = dropRecords(dropRepeated(dropPresentClaims(takeMessages(parsed, allowed, thread.kind === "dm" ? 6 : 14, world), missing), state.priorLines))
  const messages = ["discovery", "investigation", "trial", "execution"].includes(state.phase) ? quiet : quiet.filter((message) => message.speakerId !== "monokuma" || !monokumaSpoils(message.text, world, state))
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
  placed.messages = dropRecords(dropRepeated(placed.messages, state.priorLines))
  placed.newThreads = placed.newThreads.flatMap((group) => {
    const kept = dropRecords(dropRepeated(dropPresentClaims(group.messages, missing), state.priorLines))
    return kept.length ? [{ ...group, messages: kept }] : []
  })
  const record = asRecord(parsed)
  const reactions = readReactions(record?.reactions, thread.recent, allowed, world)
  const heard = state.phase === "investigation"
    ? cluesHeard(world.clues, placed.messages.map((message) => message.text).join("\n"), state.foundClues)
    : []
  const spoken = [{ id: world.playerId, text: playerText }, ...placed.messages.map((message) => ({ id: message.speakerId, text: message.text })), ...placed.newThreads.flatMap((group) => group.messages.map((message) => ({ id: message.speakerId, text: message.text })))]
  const context = [...thread.recent.map((line) => ({ id: line.speakerId, text: line.text })), ...spoken]
  const announcedState = state.scenario ? { ...state, deaths: [...new Set([...state.deaths, state.scenario.victimId])] } : state
  const announced = state.scenario && monokumaAnnounced(spoken) && state.phase !== "investigation" && state.phase !== "trial" && state.phase !== "execution"
    ? await openInvestigation(announcedState, world, collectFinders(announcedState, world, context), spoken)
    : undefined
  const searchNow = searching(state, world)
  const claimed = Boolean(searchNow && context.some((line) => sawBody(line.text, searchNow.victimName, searchNow.place)))
  const company = claimed ? presentFinders(state, world) : []
  const crowd = bodyCrowd(state, world, context).filter((arrival) => arrival.id !== world.playerId || sawBody(playerText, searchNow?.victimName || "", searchNow?.place || "") || confirmsBody(playerText))
  const arrivals = mergeArrivals(gatherArrivals(state, world, thread.memberIds, playerText, messages, record?.arrivals), crowd)
  if (joined && !arrivals.some((arrival) => arrival.id === joined.hostId)) arrivals.push({ id: joined.hostId, place: joined.place })
  const arrived = Object.fromEntries(arrivals.map((arrival) => [arrival.id, arrival.place]))
  const memory = { ...state, bodyFinders: [...new Set([...rememberedFinders(state, world), ...company, ...crowd.map((arrival) => arrival.id)])] }
  placed.messages = rememberBody(groundArrivals(placed.messages, arrived), memory, world)
  placed.newThreads = placed.newThreads.map((group) => ({ ...group, messages: rememberBody(group.messages, memory, world) }))
  const stepped = announced ? { finders: announced.finders, advance: announced } : await bodyStep(state, world, context, [...arrivalFinders(state, world, arrivals), ...company, ...rememberedFinders(state, world)])
  const finders = [...new Set([...(stepped.finders || []), ...memory.bodyFinders])]
  if (stepped.advance) stepped.advance = { ...stepped.advance, finders }
  const said = spoken.map((line) => line.text)
  const bodyPlace = crowd.find((arrival) => arrival.id === world.playerId)?.place || ""
  return {
    messages: placed.messages,
    newThreads: placed.newThreads.slice(0, 1),
    reactions,
    bonds: mergeBonds(state.bonds, record?.bonds, undefined, state.deaths, world),
    peers: mergePeers(state.peers, record?.peers, world),
    clueIds: heard.map((clue) => clue.id),
    ...(arrivals.length ? { locations: arrived, called: arrived } : {}),
    ...(bodyPlace ? { place: bodyPlace } : joined ? { place: joined.place } : {}),
    ...stepped,
    finders,
    unavailable: nextUnavailable(state.unavailable, record?.unreachable, record?.reachable, world, announced?.deaths || state.deaths, said, motivePassed(state.chapter, state.day, state.phase, world)),
    hiding: nextHiding(state.hiding, record?.hiding, world, announced?.deaths || state.deaths),
    ...(await takenPlot(state, `${playerText}\n${placed.messages.map((message) => message.text).join("\n")}`)),
    ...heldEvidence(state, playerText, thread.recent.map((line) => line.text)),
  }
}

function playerJoined(state: WireState, world: World, thread: WireThread, playerText: string): { place: string; hostId: string } | null {
  if (state.phase === "trial" || state.phase === "execution" || thread.id === "system") return null
  if (!agreed([playerText])) return null
  const recent = [...thread.recent].reverse().filter((line) => line.speakerId !== world.playerId && line.speakerId !== "marker" && line.speakerId !== "monokuma")
  for (const line of recent.slice(0, 8)) {
    const room = inviteForPlayer(line.text, aliasPlace)
    if (room === "here") {
      const there = state.locations[line.speakerId] || ""
      if (there) return { place: aliasPlace(there) || there, hostId: line.speakerId }
    } else if (room) return { place: room, hostId: line.speakerId }
  }
  return null
}

function groundArrivals<T extends { speakerId: string; text: string }>(messages: T[], places: Record<string, string>): T[] {
  const spoken = new Set(messages.filter((message) => places[message.speakerId] && !inTransit(message.text)).map((message) => message.speakerId))
  return messages.filter((message) => !(places[message.speakerId] && inTransit(message.text) && spoken.has(message.speakerId)))
}

function feedComments(value: unknown, world: World, deaths: string[], postAuthor: string): { authorId: string; text: string }[] {
  if (!Array.isArray(value)) return []
  const comments: { authorId: string; text: string }[] = []
  for (const row of value) {
    const item = asRecord(row)
    if (!item) continue
    const authorId = resolveId(item.authorId || item.speakerId, world)
    const text = cleanLine(item.text, 220, world)
    if (!authorId || !text || authorId === world.playerId || authorId === postAuthor || deaths.includes(authorId)) continue
    if (authorId === "monokuma" && postAuthor !== "monokuma") continue
    if (comments.some((comment) => comment.text === text)) continue
    comments.push({ authorId, text })
    if (comments.length >= 2) break
  }
  return comments
}

type FeedPost = { authorId: string; timeLabel: string; body: string; kind: PostKind; comments?: { authorId: string; text: string }[] }

function foldBear(posts: FeedPost[]): FeedPost[] {
  const indexes = posts.flatMap((post, index) => (post.authorId === "monokuma" ? [index] : []))
  if (!indexes.length) return posts
  const first = posts[indexes[0]]
  const comments = [...(first.comments || [])]
  for (const index of indexes.slice(1)) {
    const text = posts[index].body
    if (text && text !== first.body && !comments.some((comment) => comment.text === text)) comments.push({ authorId: "monokuma", text })
  }
  const announcement: FeedPost = { ...first, kind: "announcement", ...(comments.length ? { comments: comments.slice(0, 3) } : {}) }
  return posts.flatMap((post, index) => (index === indexes[0] ? [announcement] : indexes.includes(index) ? [] : [post]))
}

function takePosts(value: unknown, deaths: string[], label: string, world: World) {
  const record = asRecord(value)
  const rows = record && Array.isArray(record.posts) ? record.posts : []
  const posts: FeedPost[] = []
  for (const row of rows) {
    const item = asRecord(row)
    if (!item) continue
    const authorId = resolveId(item.authorId, world)
    const body = cleanLine(item.body, 320, world)
    const kind = typeof item.kind === "string" && KINDS.has(item.kind as PostKind) ? (item.kind as PostKind) : "observation"
    if (!authorId || authorId === world.playerId || !body || deaths.includes(authorId)) continue
    const comments = feedComments(item.comments, world, deaths, authorId)
    posts.push({ authorId, timeLabel: clip(item.timeLabel, 48) || label, body, kind, ...(comments.length ? { comments } : {}) })
    if (posts.length >= 5) break
  }
  return posts
}

function trialOpening(line: string): string {
  const text = line.trim()
  if (/trial|vote|bolt|locked/i.test(text)) return text
  return "The bolts are in. Use what you already gathered. The vote stays shut."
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
  const allowed = allowedSpeakers(main, deaths, world, beat.deaths, state.unavailable)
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
        messages: [{ speakerId: "monokuma", text: trialOpening(world.trialLine) }],
      })
    }
  }
  const trialThread = placed.newThreads.filter((thread) => thread.id === "trial-chat")
  const others = placed.newThreads.filter((thread) => thread.id !== "trial-chat").slice(0, 2)
  return { posts: posts.slice(0, 5), messages: placed.messages, newThreads: [...trialThread, ...others] }
}

async function runAction(state: WireState, text: string) {
  const world = requireWorld(state)
  state = guardState(state, world)
  const clean = clip(text, 280)
  if (!clean) throw new Error("Write what you do first.")
  const pendingFinders = await bodyStep(state, world, [], rememberedFinders(state, world))
  if (pendingFinders.advance) return { outcome: "A body has been discovered. The investigation begins now.", place: state.place, clueId: "", mood: "Alert", ...pendingFinders, ...heldEvidence(state, clean, [...state.actions, ...state.priorLines.map((line) => line.text)]) }
  if (state.phase === "investigation") {
    const clue = matchClue(world.clues, clean, state.foundClues)
    if (clue) return { outcome: clue.outcome, place: nextPlace(state.place, clue.place, clean, clue.outcome), clueId: clue.id, mood: "Alert" }
  }
  const search = searching(state, world)
  const system = `You resolve one action ${world.playerName} just wrote in ${world.possessive} notebook at Hope's Peak Academy. Japanese students with Ultimate talents. Monokuma is the headmaster. Do not quote or reconstruct scenes from published games.
Return JSON only: {"outcome":"","place":"","mood":"","unreachable":[],"reachable":[],"hiding":[],"arrivals":[{"id":"","place":""}],"chat":null}
outcome is a short account of what happened, 2 or 3 sentences, past tense, only what ${world.first} could see, hear, or be told. Concrete and plain. No talent metaphors, no dialogue quotes, no second person, no culprit, no secret, no new death, and no verdict. ${OBSERVE} If ${world.subject} picks something up or says to save it as evidence, name that object and describe how it looks and what state it is in. Only an object already in the room. Do not invent a note or a file. During an investigation the player may look around as many times as they want. If a door is locked, a room is closed, or the person is dead, the outcome is that ${world.subject} could not do it and why. place is the room ${world.subject} is in when it ends, or an empty string if ${world.subject} stays put. mood is one to three words for how ${world.first} feels afterward, with no sentence and no description of what ${world.subject} did. If ${world.first} asks living students to come to a room, each one may agree or refuse. Name who agreed and the room. arrivals lists only students who agreed, with the room they reach. If that room holds an unannounced body, arriving means they find it. Do not announce a discovery for the whole class.${search ? ` If ${world.subject} finds ${search.victimName.split(" ")[0]} or the body in ${search.place}, say that plainly. Do not call a body discovery for the whole class.` : ` There is no body to find. Do not describe a corpse, a death, or a missing student.`}`
  const user = `${worldBlock(state, world)}

${world.first} writes this as what ${world.subject} does now:
${clean}

Resolve only this action. Do not write handbook posts or ${world.possessive} next plan. Dead students cannot answer or appear alive. Do not name who killed anyone.
chat is null when nobody would remark on the action. When a living student would notice it, chat is {"kind":"class","lines":[{"speakerId":"","text":""}]}. kind is class for the class chat, dm when one student texts ${world.first} privately, or side for a small group. A dm also has "with" set to that student's id. A side also has "title" and "memberIds". lines are 1 to 4 texts from living students, never ${world.first}. One sentence each, under 25 words, in ordinary speech. They react to what just happened. If one of them says they found the body and another confirms they found it too or can see it, the confirmation means that student came to the room. If they tell ${world.first} to look, read, or check something, the next line describes it in that student's own voice. A private look around an empty room stays chat null.`
  const parsed = await geminiJson(system, user, 2000)
  const record = asRecord(parsed)
  let outcome = clip(record?.outcome, 500)
  if (!outcome) throw new Error("The notebook didn't come back with an outcome.")
  const place = clip(record?.place, 40)
  const stood = nextPlace(state.place, place, clean, outcome)
  const killing = murderReached(state.chapter, state.day, state.phase, world, state.scenario)
  if (!killing && /\b(?:body|corpse|dead|killed|murder|not breathing|no pulse)\b/i.test(outcome)) {
    outcome = "The room was ordinary. Everyone who should have been there was still around, and nobody was hurt."
  }
  const saw = killing && state.scenario && samePlace(stood, state.scenario.bodyPlace) ? ` found the body in ${state.scenario.bodyPlace}` : ""
  const actionLines = [`${clean} ${outcome}${saw}`]
  const chat = placeActionChat(state, world, record?.chat)
  const company = saw ? presentFinders({ ...state, place: stood }, world) : []
  const messages = rememberBody(dropRecords(dropRepeated(chat.messages, state.priorLines)), { ...state, bodyFinders: [...new Set([...rememberedFinders(state, world), ...company])] }, world)
  const spoken = messages.map((message) => message.text)
  const arrivals = mergeArrivals(gatherActionArrivals(state, world, clean, outcome, record?.arrivals), bodyCrowd(state, world, [{ id: world.playerId, text: actionLines[0] }, ...messages.map((message) => ({ id: message.speakerId, text: message.text }))]).filter((arrival) => arrival.id !== world.playerId))
  const arrived = Object.fromEntries(arrivals.map((arrival) => [arrival.id, arrival.place]))
  return { outcome, place: stood, clueId: "", mood: asMood(state.phase, clip(record?.mood, 40)), seenBody: saw ? state.scenario?.bodyPlace || "" : "", ...(messages.length ? { messages } : {}), ...(chat.newThreads.length ? { newThreads: chat.newThreads } : {}), ...(arrivals.length ? { locations: arrived, called: arrived } : {}), unavailable: nextUnavailable(state.unavailable, record?.unreachable, record?.reachable, world, state.deaths, [...actionLines, ...spoken], motivePassed(state.chapter, state.day, state.phase, world)), hiding: nextHiding(state.hiding, record?.hiding, world, state.deaths), ...(await bodyStep(state, world, [{ id: world.playerId, text: actionLines[0] }, ...messages.map((message) => ({ id: message.speakerId, text: message.text }))], [...arrivalFinders(state, world, arrivals), ...company, ...rememberedFinders(state, world)])), ...(await takenPlot(state, `${clean} What happened: ${outcome}`)), ...heldEvidence(state, clean, [outcome, ...state.actions, ...state.priorLines.map((line) => line.text)]) }
}

function placeActionChat(state: WireState, world: World, value: unknown): Placed {
  const placed: Placed = { messages: [], newThreads: [] }
  const record = asRecord(value)
  if (!record) return placed
  const kind = clip(record.kind, 12)
  const lines = (Array.isArray(record.lines) ? record.lines : []).flatMap((row) => {
    const item = asRecord(row)
    if (!item) return []
    const speakerId = resolveId(item.speakerId, world)
    const text = cleanLine(item.text, 220, world)
    if (!speakerId || !text || speakerId === world.playerId || speakerId === "monokuma" || state.deaths.includes(speakerId) || state.unavailable.includes(speakerId)) return []
    return [{ speakerId, text }]
  }).slice(0, 4)
  if (!lines.length) return placed
  if (kind === "dm") {
    for (const line of lines) placeDm(state, placed, line, state.deaths, world)
    return placed
  }
  if (kind === "side") {
    const title = clip(record.title, 40) || "Nearby"
    const id = `side-${slug(title) || lines[0].speakerId}`
    const memberIds = [...new Set([world.playerId, ...lines.map((line) => line.speakerId), ...(Array.isArray(record.memberIds) ? record.memberIds.flatMap((id) => {
      const resolved = resolveId(id, world)
      return resolved && resolved !== "monokuma" && resolved !== world.playerId ? [resolved] : []
    }) : [])])]
    const living = memberIds.filter((id) => id === world.playerId || (!state.deaths.includes(id) && !state.unavailable.includes(id)))
    const bubbles = lines.flatMap((line) => burst(line.speakerId, line.text))
    if (state.threads.some((thread) => thread.id === id) || placed.newThreads.some((thread) => thread.id === id)) {
      for (const line of bubbles) placed.messages.push({ threadId: id, ...line })
    } else if (living.filter((id) => id !== world.playerId).length >= 2) {
      placed.newThreads.push({ id, kind: "side", title, memberIds: living, messages: bubbles })
    }
    return placed
  }
  for (const line of lines) {
    for (const part of burst(line.speakerId, line.text)) placed.messages.push({ threadId: "main", ...part })
  }
  return placed
}

async function runComment(state: WireState, authorId: string, body: string, text: string) {
  const world = requireWorld(state)
  state = guardState(state, world)
  const postAuthor = resolveId(authorId, world) || (authorId === "monokuma" ? "monokuma" : "")
  const post = cleanLine(body, 320, world)
  const comment = cleanLine(text, 280, world)
  if (!post || !comment) throw new Error("That comment had nowhere to land.")
  const system = `You write handbook comments for a killing game at Hope's Peak Academy. Japanese students with Ultimate talents. Monokuma is the headmaster. Do not quote or reconstruct scenes from published games.
Return JSON only: {"comments":[{"authorId":"","text":""}]}
${world.first} just commented on a post. Write 1 to 3 replies from living students, never ${world.first}. At least one reply answers what ${world.subject} wrote. One sentence each, under 25 words, in ordinary speech. If a reply tells ${world.first} to look at something, that same reply describes how it looks in that student's own voice. ${OBSERVE} No talent metaphors, no culprit, and no new death.`
  const user = `${worldBlock(state, world)}
Post by ${personFrom(world, postAuthor)?.name || "Monokuma"}: ${post}
${world.first} comments: ${comment}`
  const parsed = await geminiJson(system, user, 900)
  const rows = Array.isArray(asRecord(parsed)?.comments) ? (asRecord(parsed)?.comments as unknown[]) : []
  const comments: { authorId: string; text: string }[] = []
  for (const row of rows) {
    const item = asRecord(row)
    const id = item ? resolveId(item.authorId, world) : ""
    const line = item ? cleanLine(item.text, 220, world) : ""
    if (!id || !line || id === world.playerId || state.deaths.includes(id) || state.unavailable.includes(id)) continue
    if (id === "monokuma" && monokumaSpoils(line, world, state)) continue
    if (comments.some((entry) => entry.text === line)) continue
    comments.push({ authorId: id, text: line })
    if (comments.length >= 3) break
  }
  const kept = dropRecords(dropRepeated(comments.map((entry) => ({ speakerId: entry.authorId, text: entry.text })), state.priorLines)).map((entry) => ({ authorId: entry.speakerId, text: entry.text }))
  if (!kept.length) throw new Error("Nobody answered that comment.")
  return { comments: kept }
}

function motiveBrief(raw: unknown, posts: { authorId: string; body: string }[], world: World, state: WireState): string {
  const written = cleanLine(raw, 1400, world)
  const post = posts.find((item) => item.authorId === "monokuma")
  const spoken = post ? spokenMotive(post.body) : ""
  const text = written.length >= 80 && !monokumaSpoils(written, world, state) ? written : spoken
  return text && !monokumaSpoils(text, world, state) ? text : ""
}

async function takenPlot(state: WireState, event: string) {
  const scenario = await maybeRevisePlot(state, event)
  return scenario ? { scenario } : {}
}

async function runPass(state: WireState, force = false) {
  if (!state.scenario) throw new Error("There is no class yet.")
  if (!force && state.phase === "investigation" && missingClues(worldFor(state.scenario).clues, state.foundClues).length) {
    throw new Error("You are not ready to move on.")
  }
  const revised = await maybeRevisePlot(state, `Time is about to pass. Recent actions:\n${state.actions.join("\n") || "none"}`)
  if (revised) state = { ...state, scenario: revised }
  const world = requireWorld(state)
  state = guardState(state, world)
  const foundBodies = state.scenario && state.deaths.includes(state.scenario.victimId) ? state.bodyFinders.length : 0
  const beat = beatAfter(world, state.chapter, state.day, state.phase, state.deaths, foundBodies)
  const label = slotLabel(beat.chapter, beat.day, beat.phase)
  const deathsAfter = [...new Set([...state.deaths, ...beat.deaths])].filter((id) => state.scenario && id === state.scenario.victimId ? murderReached(beat.chapter, beat.day, beat.phase, world, state.scenario) : true)
  const system = `You write the next Hope's Peak handbook feed for an original killing game, plus a few in-character texts. Japanese students with Ultimate talents. Monokuma is the headmaster. Do not quote or reconstruct scenes from published games.
Posts are short forum posts, not chapters. Students text like themselves. Never write as ${world.playerName}. Dead students stay silent. Do not import names or clues from any other class. During a trial, students are locked in the trial room and may use only facts already in the casebook and objects the player is holding. If a red herring is raised, one reply settles it and the talk moves on. ${OBSERVE}
Do not name a culprit before the punishment beat. On the punishment beat, Monokuma may name the blackened the beat already names.
Return JSON only:
{"posts":[{"authorId":"","timeLabel":"","body":"","kind":"announcement","comments":[{"authorId":"","text":""}]}],"messages":[{"speakerId":"","text":""}],"dm":null,"sideGroup":null,"summary":"","system":"","reactions":[{"messageId":"","icon":"heart","from":""}],"bonds":[{"id":"","label":"Friendly","note":""}],"peers":[{"a":"","b":"","label":"Tense","note":""}],"unreachable":[],"reachable":[],"hiding":[]}
kind is announcement, rumor, notice, or observation. 4 posts, each under 45 words. Each post has a comments array of 1 or 2 replies from other living students answering that post. A comment author is not the post's author and not ${world.playerName}. One sentence under 20 words. Monokuma gets one post per time skip, and that post is an announcement. If he has more to say, add it as comments on that same post, {"authorId":"monokuma","text":""}, not as another post. He does not comment on student posts. 4 to 8 class-chat texts from living students. One sentence per text, under 25 words. The same student may send two or three texts in a row. They text like high school classmates: contractions and a direct reply. No riddles, aphorisms, talent analogies, one-line speeches, or a catchphrase a student has already used. Do not paraphrase a student's earlier text, and do not reuse a long word they already used. Each new text brings a new detail. This is a text handbook. If a student tells someone to look, read, or check something, the next text from that same student describes it in their own voice: the words, the object, or the picture, noticed the way that person would notice it. summary under 120 words. system is an empty string except on the motive beat, when it is Monokuma speaking in the player's System chat: 4 to 7 sentences, very descriptive, covering what is threatened or offered, what the class is shown, what happens if nobody kills, and any deadline. In his voice, with upupupu. He does not say that he announced a motive, and he does not name a victim or a method. reactions tap existing class-chat ids in brackets, never from ${world.first} and never from the message's author. bonds: only students whose relationship with ${world.first} changed. peers: only other students' private relationships with each other. label one of Stranger, Acquaintance, Friendly, Close, Tense, Suspicious, Grieving. note under 30 words. Never mention a label in the texts.`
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

Author ids and speaker ids must match the roster or monokuma. timeLabel should be "${label}".${!motivePassed(beat.chapter, beat.day, beat.phase, world) ? "\nThe motive has not been announced. Nobody is dead or missing. Do not write a body, a death, or a disappearance. Monokuma does not hint at who will die or how." : !murderReached(beat.chapter, beat.day, beat.phase, world, state.scenario) ? "\nThe motive was announced. The killing has not happened. Nobody is dead or missing. Do not write a body. Monokuma does not name a victim or a method." : !["discovery", "investigation", "trial", "execution"].includes(beat.phase) ? "\nThe victim is dead, but there has been no official announcement. Monokuma does not name who died, where, or how. A student who personally found the body may say so." : ""}${beat.chapter === 1 && beat.day === 1 ? `\nThis beat is still day 1. The class-chat messages are one conversation: at least two texts are a student answering another student. Set dm to a private text for ${world.first} from a living student who has not texted them yet${state.threads.some((thread) => thread.kind === "dm") ? ` (already texted: ${state.threads.filter((thread) => thread.kind === "dm").flatMap((thread) => thread.memberIds).filter((id) => id !== world.playerId).join(", ") || "nobody"})` : ""}. The dm lets ${world.first} get to know that student. No death, no motive, and no body.` : ""}${searching(state, world) && beat.phase !== "investigation" ? "\nThe victim is dead, but fewer than three people have found the body. Do not write a body-discovery announcement, and do not start the investigation or the trial. A student who personally found the body may say so once. Other students may answer that they found it too, can see it, or that the person is dead. Those replies mean they went to that room." : ""}${beat.phase === "motive" ? "\nMonokuma's one announcement is the motive, said by him. He states the threat, the offer, or the exposure. He does not say that a motive was announced, and the post does not begin with \"Monokuma announced.\"" : ""}${beat.phase === "investigation" && state.phase !== "investigation" ? "\nMonokuma's announcement says only that a body was discovered and the investigation has begun. It does not name who died or the room. A student who found the body says so in a post, the class chat, or a private message, and may name who and where, unless staying silent matters to the plot." : ""}${rememberedFinders(state, world).length ? "\nPeople who already saw the body remember it on later days. Do not write them asking where that person is, whether they are okay, or if anyone has seen them." : ""}`
  const parsed = await geminiJson(system, user, 12000)
  const anchored = applyBeatAnchors(state, beat, parsed, state.deaths, label, world)
  const finderLines = [
    ...anchored.posts.map((post) => ({ id: post.authorId, text: post.body })),
    ...anchored.messages.map((message) => ({ id: message.speakerId, text: message.text })),
    ...anchored.newThreads.flatMap((thread) => thread.messages.map((message) => ({ id: message.speakerId, text: message.text }))),
  ]
  let finders = collectFinders({ ...state, deaths: deathsAfter }, world, finderLines)
  const witnesses = bodyCrowd({ ...state, deaths: deathsAfter }, world, finderLines).filter((arrival) => arrival.id !== world.playerId)
  for (const arrival of witnesses) locations[arrival.id] = arrival.place
  const witnessCalled = Object.fromEntries(witnesses.map((arrival) => [arrival.id, arrival.place]))
  const bodyHere = Boolean(state.scenario && murderReached(beat.chapter, beat.day, beat.phase, world, state.scenario) && deathsAfter.includes(state.scenario.victimId) && samePlace(state.place, state.scenario.bodyPlace))
  if (bodyHere && !finders.includes(world.playerId)) finders = [...finders, world.playerId]
  finders = [...new Set([...finders, ...rememberedFinders({ ...state, deaths: deathsAfter }, world)])]
  const seenBody = bodyHere && !state.bodyFinders.includes(world.playerId) ? state.place : ""
  const missingNames = state.unavailable.map((id) => personFrom(world, id)?.name || "").filter((name) => name.length > 2)
  const quietMessages = dropRecords(dropRepeated(dropPresentClaims(anchored.messages, missingNames), state.priorLines))
  const quietThreads = anchored.newThreads.flatMap((thread) => {
    const kept = dropRecords(dropRepeated(dropPresentClaims(thread.messages, missingNames), state.priorLines))
    if (thread.id !== "trial-chat") return kept.length ? [{ ...thread, messages: kept }] : []
    const opening = thread.messages.find((message) => message.speakerId === "monokuma" && /trial|vote|bolt|notes|locked/i.test(message.text)) || {
      speakerId: "monokuma",
      text: trialOpening(world.trialLine),
    }
    const messages = kept.some((message) => message.text.trim()) ? kept : [opening]
    return [{ ...thread, messages }]
  })
  const announcementLines = [
    ...anchored.posts.map((post) => ({ id: post.authorId, text: post.body })),
    ...quietMessages.map((message) => ({ id: message.speakerId, text: message.text })),
    ...quietThreads.flatMap((thread) => thread.messages.map((message) => ({ id: message.speakerId, text: message.text }))),
  ]
  const discoveryDue = beat.phase === "discovery" && state.phase !== "investigation" && state.phase !== "trial" && state.phase !== "execution"
  if (state.scenario && murderReached(beat.chapter, beat.day, beat.phase, world, state.scenario) && (discoveryDue || monokumaAnnounced(announcementLines)) && beat.phase !== "investigation" && beat.phase !== "trial" && beat.phase !== "execution") {
    const deaths = [...new Set([...deathsAfter, state.scenario.victimId])]
    const carried = { ...state, deaths }
    const opened = await openInvestigation(carried, world, finders, announcementLines)
    const record = asRecord(parsed)
    return {
      ...opened,
      deaths,
      locations,
      ...(Object.keys(witnessCalled).length ? { called: witnessCalled } : {}),
      seenBody,
      unavailable: nextUnavailable(state.unavailable, record?.unreachable, record?.reachable, world, deaths, announcementLines.map((line) => line.text), motivePassed(beat.chapter, beat.day, beat.phase, world)),
      hiding: nextHiding(state.hiding, record?.hiding, world, deaths),
      ...(revised ? { scenario: revised } : {}),
    }
  }
  if (searching({ ...state, deaths: deathsAfter }, world) && finders.length >= 3 && beat.phase !== "investigation") {
    const opened = await openInvestigation({ ...state, deaths: deathsAfter }, world, finders, finderLines)
    return { ...opened, locations, ...(Object.keys(witnessCalled).length ? { called: witnessCalled } : {}), seenBody, ...(revised ? { scenario: revised } : {}) }
  }
  const draftedPosts = dropRepeated(
    anchored.posts.map((post) => ({ speakerId: post.authorId, text: post.body, post })),
    state.priorLines,
  ).map((item) => item.post)
  const cleanPosts = draftedPosts.filter((post) => !citesRecord(post.body))
  let posts = cleanPosts.length ? cleanPosts : draftedPosts
  if ((searching(state, world) || bodyHere) && finders.length < 3) {
    posts = posts.filter((post) => !(post.authorId === "monokuma" && /body discovery|found dead|a body has been|been discovered/i.test(post.body)))
  }
  if (bodyHere && !finders.includes(world.playerId)) {
    posts = posts.filter((post) => !(/body discovery|found dead|been discovered|\ba body\b/i.test(post.body) && samePlace(post.body, state.place)))
  }
  if (beat.phase === "motive") {
    const fallback = spokenMotive((beat.fallbackPost?.body || beat.publicFact || "").slice(0, 320))
    posts = posts.map((post) => (post.authorId === "monokuma"
      ? { ...post, body: spokenMotive(post.body), comments: post.comments?.map((comment) => (comment.authorId === "monokuma" ? { ...comment, text: spokenMotive(comment.text) } : comment)) }
      : post))
    const speaks = posts.some((post) => post.authorId === "monokuma" && post.body.trim())
    if (!speaks && fallback) posts = [{ authorId: "monokuma", timeLabel: label, body: fallback, kind: "announcement" }, ...posts]
  }
  const openingDiscovery = Boolean(state.scenario && beat.phase === "investigation" && state.phase !== "investigation")
  let messages = rememberBody(beat.phase === "motive" ? quietMessages.map((message) => (message.speakerId === "monokuma" ? { ...message, text: spokenMotive(message.text) } : message)) : quietMessages, { ...state, deaths: deathsAfter, bodyFinders: finders }, world)
  let threadsOut = (beat.phase === "motive"
    ? quietThreads.map((thread) => ({ ...thread, messages: thread.messages.map((message) => (message.speakerId === "monokuma" ? { ...message, text: spokenMotive(message.text) } : message)) }))
    : quietThreads
  ).map((thread) => ({ ...thread, messages: rememberBody(thread.messages, { ...state, deaths: deathsAfter, bodyFinders: finders }, world) }))
  const publicDeath = ["discovery", "investigation", "trial", "execution"].includes(beat.phase)
  posts = foldBear(posts)
  if (!publicDeath) {
    posts = posts.flatMap((post) => {
      if (post.authorId !== "monokuma") return [post]
      if (monokumaSpoils(post.body, world, state)) return []
      const comments = (post.comments || []).filter((comment) => !monokumaSpoils(comment.text, world, state))
      return [{ ...post, ...(comments.length ? { comments } : { comments: undefined }) }]
    })
    messages = messages.filter((message) => message.speakerId !== "monokuma" || !monokumaSpoils(message.text, world, state))
    threadsOut = threadsOut.flatMap((thread) => {
      const kept = thread.messages.filter((message) => message.speakerId !== "monokuma" || !monokumaSpoils(message.text, world, state))
      return kept.length ? [{ ...thread, messages: kept }] : []
    })
  }
  if (openingDiscovery) {
    const carried = { ...state, deaths: deathsAfter }
    posts = posts.filter((post) => post.authorId !== "monokuma" || !leaksBody(post.body, world, carried))
    if (!posts.some((post) => post.body === BODY_NOTICE)) posts = [noticePost(label), ...posts]
    const said = new Set(finderLines.filter((line) => sawBody(line.text, personFrom(world, state.scenario?.victimId || "")?.name || "", state.scenario?.bodyPlace || "") || confirmsBody(line.text)).map((line) => line.id))
    const placed: Placed = { messages: [...messages], newThreads: [...threadsOut] }
    await finderAccounts(carried, world, finders, said, label, posts, placed)
    messages = placed.messages
    threadsOut = placed.newThreads
  }
  posts = foldBear(posts)
  const record = asRecord(parsed)
  const casebook = openingDiscovery ? publicDiscovery(state.casebook) : appendCasebook(state.casebook, beat.publicFact)
  const alive = world.people.filter((person) => person.id !== world.playerId && !state.deaths.includes(person.id)).map((person) => person.id)
  const ballots = world.ballot.filter((vote) => alive.includes(vote.from) && alive.includes(vote.choice))
  const poll = state.phase === "trial" && beat.phase === "execution" && beat.chapter === 1 && ballots.length
    ? { prompt: "Vote for the blackened. One vote each.", options: alive, votes: ballots }
    : undefined
  let timeline = ""
  try {
    const sources = [
      ...posts.map((post) => `Feed, ${post.authorId}: ${post.body}`),
      ...messages.map((message) => `Message, ${message.speakerId}: ${message.text}`),
      ...threadsOut.flatMap((thread) => thread.messages.map((message) => `${thread.title}, ${message.speakerId}: ${message.text}`)),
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
    messages,
    newThreads: threadsOut,
    poll,
    finders,
    locations,
    ...(Object.keys(witnessCalled).length ? { called: witnessCalled } : {}),
    seenBody,
    bodyAnnouncement: openingDiscovery,
    unavailable: nextUnavailable(state.unavailable, record?.unreachable, record?.reachable, world, deathsAfter, [...posts.map((post) => post.body), ...messages.map((message) => message.text)], motivePassed(beat.chapter, beat.day, beat.phase, world)),
    hiding: nextHiding(state.hiding, record?.hiding, world, deathsAfter),
    ...(revised ? { scenario: revised } : {}),
    ...(beat.phase === "motive" ? { system: motiveBrief(record?.system, posts, world, state) } : {}),
  }
}

async function runOutreach(state: WireState) {
  const world = requireWorld(state)
  state = guardState(state, world)
  const gap = (state.minute - state.outreachMinute + 1440) % 1440
  if (gap < 40) return { accepted: false, messages: [], newThreads: [] }
  const allowed = allowedSpeakers(state.threads.find((thread) => thread.id === "main") || state.threads[0], state.deaths, world, [], state.unavailable)
  const locations = Object.keys(state.locations).length ? state.locations : phaseLocations(state, world, state.day, state.phase, state.deaths)
  const company = world.people.filter((person) => person.id !== world.playerId && !state.deaths.includes(person.id) && !state.unavailable.includes(person.id) && samePlace(locations[person.id] || "", state.place))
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
Include only events the sources state already happened. A question, a rumor, a guess, or a plan is not an event. Do not add a death, a missing person, a motive, a trial, or a culprit unless the sources say that event occurred. When Monokuma gives a motive, write the terms he told the class. Do not write that he announced a motive.`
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

export async function dispatchApi(method: string, url: string, rawBody: string): Promise<{ status: number; body: unknown }> {
  const reply = (status: number, body: unknown) => ({ status, body })
  const readJson = (): { ok: true; value: unknown } | { ok: false } => {
    try {
      return { ok: true, value: JSON.parse(rawBody) as unknown }
    } catch {
      return { ok: false }
    }
  }
  if (method === "GET" && url === "/api/health") return reply(200, keyStatus())
  if (method === "POST" && url === "/api/settings") {
    const parsed = readJson()
    if (!parsed.ok) return reply(400, { error: "The settings could not be read." })
    const record = asRecord(parsed.value)
    try {
      return reply(200, saveApiSettings({
        apiKey: typeof record?.apiKey === "string" ? record.apiKey : undefined,
        model: typeof record?.model === "string" ? record.model : undefined,
        clearKey: record?.clearKey === true,
      }))
    } catch (error) {
      return reply(400, { error: error instanceof Error ? error.message : "The settings could not be saved." })
    }
  }
  if (method === "POST" && url === "/api/timeline") {
    const parsed = readJson()
    if (!parsed.ok) return reply(400, { error: "The timeline could not be read." })
    const slots = asRecord(parsed.value)?.slots
    try {
      const notes = await summarizeSlots(Array.isArray(slots) ? slots.flatMap((slot) => {
        const row = asRecord(slot)
        return row ? [{ label: clip(row.label, 80), sources: clip(row.sources, 7000) }] : []
      }) : [])
      return reply(200, { notes })
    } catch (error) {
      return reply(502, { error: publicError(error) })
    }
  }
  if (method === "POST" && url === "/api/scenario") {
    const parsed = readJson()
    const record = parsed.ok ? asRecord(parsed.value) : null
    const brief = readCast(record?.cast)
    const locked = brief ? lockSeats(brief) : { error: "" }
    if (locked.error) return reply(400, { error: locked.error })
    try {
      return reply(200, await generateScenario(brief))
    } catch (error) {
      const message = error instanceof Error ? error.message : ""
      if (/too close|needs a given name|needs to be an ultimate|Two ultimates match/.test(message)) return reply(400, { error: message })
      return reply(502, { error: publicError(error) })
    }
  }
  if (method !== "POST" || (url !== "/api/chat" && url !== "/api/pass" && url !== "/api/outreach" && url !== "/api/action" && url !== "/api/comment")) {
    return reply(404, { error: "No such page." })
  }
  const parsed = readJson()
  if (!parsed.ok) return reply(400, { error: "The handbook sent a bad save." })
  const record = asRecord(parsed.value)
  const state = readState(record?.state)
  if (!state) return reply(400, { error: "The handbook sent a bad save." })
  try {
    if (url === "/api/chat") return reply(200, await runChat(state, clip(record?.threadId, 40), clip(record?.text, 1200)))
    if (url === "/api/outreach") return reply(200, await runOutreach(state))
    if (url === "/api/action") return reply(200, await runAction(state, clip(record?.text, 280)))
    if (url === "/api/comment") return reply(200, await runComment(state, clip(record?.authorId, 40), clip(record?.body, 320), clip(record?.text, 280)))
    return reply(200, await runPass(state, record?.force === true))
  } catch (error) {
    return reply(502, { error: publicError(error) })
  }
}

type NodeRequest = { method?: string }

export async function handleApi(
  req: NodeRequest,
  res: NodeResponse,
  url: string,
  readBody: () => Promise<string>,
): Promise<void> {
  const result = await dispatchApi(req.method || "GET", url, req.method === "GET" ? "" : await readBody())
  send(res, result.status, result.body)
}
