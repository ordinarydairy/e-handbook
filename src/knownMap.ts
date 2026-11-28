import { aliasPlace, samePlace } from "./places"
import { PLAYER_ID, roster } from "./people"
import { minuteFromLabel, type GameState, type Person } from "./types"

export type MapFloor = "Floor 1" | "Floor 2" | "Floor 3" | "Outdoors" | "Underground"

export type MapPerson = {
  id: string
  name: string
  icon: string
  color: string
  you: boolean
}

export type MapRoom = {
  name: string
  floor: MapFloor
  here: boolean
  body: boolean
  people: MapPerson[]
}

export type AcademyMapData = {
  floors: MapFloor[]
  rooms: MapRoom[]
  useTabs: boolean
}

const FLOOR_ORDER: MapFloor[] = ["Floor 1", "Floor 2", "Floor 3", "Outdoors", "Underground"]

const ROOM_PHRASES: { re: RegExp; name: string }[] = [
  { re: /\b(?:cafeteria|canteen|mess\s+hall|dining\s+hall|dining\s+room)\b/gi, name: "Dining hall" },
  { re: /\bmain\s+hall\b/gi, name: "Main hall" },
  { re: /\bmusic\s+room\b/gi, name: "Music room" },
  { re: /\bart\s+room\b/gi, name: "Art room" },
  { re: /\btrial\s+room\b/gi, name: "Trial room" },
  { re: /\bgym\s+loft\b/gi, name: "Gym loft" },
  { re: /\bdorm\s+hallway\b/gi, name: "Dorm hallway" },
  { re: /\bgym\s+storage\b/gi, name: "Gym storage" },
  { re: /\bgymnasium\b/gi, name: "Gymnasium" },
  { re: /\bswimming\s+pool\b/gi, name: "Pool" },
  { re: /\binfirmary\b/gi, name: "Infirmary" },
  { re: /\bcourtyard\b/gi, name: "Courtyard" },
  { re: /\bclassrooms?\b/gi, name: "Classroom" },
  { re: /\bkitchen\b/gi, name: "Kitchen" },
  { re: /\blaundry\b/gi, name: "Laundry" },
  { re: /\blibrary\b/gi, name: "Library" },
  { re: /\bstacks\b/gi, name: "Library" },
  { re: /\bdormitory\b|\bdorms\b|\bdorm\b/gi, name: "Dorms" },
  { re: /\bgreenhouse\b/gi, name: "Greenhouse" },
  { re: /\bgarden\b/gi, name: "Garden" },
  { re: /\bdojo\b/gi, name: "Dojo" },
  { re: /\bpool\b/gi, name: "Pool" },
  { re: /\bgym\b/gi, name: "Gymnasium" },
  { re: /\bhall\b/gi, name: "Main hall" },
]

const SUFFIX = /\b(?:equipment\s+cage|storage\s+room|cage|loft|hallway|balcony|closet|wing|lab|office|booth)\b/gi
const BARE_PLACE = /^(?:equipment\s+cage|storage\s+room)$/i

const STOP = new Set([
  "a", "an", "the", "is", "was", "are", "were", "be", "been", "being", "on", "in", "at", "of", "for", "to", "and", "or", "but",
  "with", "from", "by", "into", "over", "under", "after", "before", "not", "it", "its", "this", "that", "same", "my", "your",
  "his", "her", "their", "our", "i", "im", "covering", "covered", "some", "another", "back", "front", "side", "just", "still",
])

const NOT_SUBJECT = new Set([
  "i", "im", "me", "we", "you", "he", "she", "they", "it", "someone", "somebody", "everyone", "everybody", "nobody", "anybody",
  "there", "this", "that", "the", "a", "an", "my", "our", "roll", "cart", "door", "doors", "sheet", "sign", "vase", "hose",
  "reel", "packet", "handbook", "class", "body", "laundry", "kitchen", "pool", "gym", "hall", "room", "pass", "food",
  "morning", "night", "bottle", "list", "card", "hook", "map", "aisle", "cage", "latch", "tin", "bench", "window", "windows",
  "box", "tape", "seat", "bleachers", "boiler", "fitting", "caption", "audio", "frame", "street", "orientation", "nobody",
  "have", "been", "has", "had", "heading", "headed", "going", "gonna", "checking", "checked", "searched", "searching",
])

const ROOM_ORDER = [
  "Main hall", "Dining hall", "Classroom", "Kitchen", "Laundry", "Infirmary", "Gymnasium", "Dojo", "Music room", "Art room",
  "Library", "Dorms", "Trial room", "Pool", "Courtyard", "Garden", "Greenhouse",
]

const KNOWN_FLOOR: Record<string, MapFloor> = {
  "Main hall": "Floor 1",
  "Dining hall": "Floor 1",
  Classroom: "Floor 1",
  Kitchen: "Floor 1",
  Laundry: "Floor 1",
  Infirmary: "Floor 1",
  Gymnasium: "Floor 2",
  Dojo: "Floor 2",
  "Music room": "Floor 2",
  "Art room": "Floor 2",
  "Gym loft": "Floor 2",
  "Gym storage": "Floor 2",
  Library: "Floor 3",
  Dorms: "Floor 3",
  "Dorm hallway": "Floor 3",
  Pool: "Outdoors",
  Courtyard: "Outdoors",
  Garden: "Outdoors",
  Greenhouse: "Outdoors",
  "Trial room": "Underground",
}

type Span = { start: number; end: number; name: string }

function roomKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "")
}

function pretty(raw: string): string {
  const clean = raw.replace(/\s+/g, " ").trim()
  if (!clean) return ""
  if (/[A-Z]/.test(clean)) return clean.slice(0, 40)
  return clean
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
    .slice(0, 40)
}

function overlaps(spans: Span[], start: number, end: number): boolean {
  return spans.some((span) => start < span.end && end > span.start)
}

function addPhrase(spans: Span[], text: string, phrases: { re: RegExp; name: string }[]) {
  for (const phrase of phrases) {
    phrase.re.lastIndex = 0
    for (const match of text.matchAll(phrase.re)) {
      const start = match.index ?? 0
      const end = start + match[0].length
      if (overlaps(spans, start, end)) continue
      spans.push({ start, end, name: phrase.name })
    }
  }
}

function addSpecific(spans: Span[], text: string) {
  SUFFIX.lastIndex = 0
  for (const match of text.matchAll(SUFFIX)) {
    const suffixStart = match.index ?? 0
    const suffixEnd = suffixStart + match[0].length
    let cursor = suffixStart
    let start = suffixStart
    let words = 0
    while (words < 3) {
      const found = /([A-Za-z][A-Za-z'’]*)\s+$/.exec(text.slice(0, cursor))
      if (!found || STOP.has(found[1].toLowerCase())) break
      start = cursor - found[0].length
      cursor = start
      words += 1
    }
    if (words === 0 && !BARE_PLACE.test(match[0])) continue
    if (overlaps(spans, start, suffixEnd)) continue
    const raw = text.slice(start, suffixEnd).replace(/\s+/g, " ").trim()
    spans.push({ start, end: suffixEnd, name: aliasPlace(raw) || pretty(raw) })
  }
}

function roomsInText(text: string): Span[] {
  const spans: Span[] = []
  addPhrase(spans, text, ROOM_PHRASES.filter((phrase) => phrase.name.includes(" ") || phrase.re.source.includes("\\s")))
  addSpecific(spans, text)
  addPhrase(spans, text, ROOM_PHRASES.filter((phrase) => !(phrase.name.includes(" ") || phrase.re.source.includes("\\s"))))
  return spans
}

function clipPlace(fragment: string): string {
  let text = fragment.split(/\b(?:and|then|where|while|with|before|after|so|but|because|when|if|that|which|who|during|until|about|or)\b/i)[0] || ""
  text = text.replace(/[.!?,;:].*$/, "")
  text = text.replace(/\b(?:right\s+now|this\s+morning|this\s+afternoon|this\s+evening|tonight|today|yesterday|now|still|again|too|just|already|here|there)\s*$/i, "")
  return text.replace(/^(?:the|a|an)\s+/i, "").trim()
}

function presencePlace(fragment: string): string | null {
  const text = clipPlace(fragment)
  if (!text || text.length > 40) return null
  const aliased = aliasPlace(text)
  if (aliased) return aliased
  const found = roomsInText(text)
  if (found.length !== 1) return null
  const room = found[0].name
  if (roomKey(room) === roomKey(text)) return room
  if (OBJECT_WORD.test(text)) return null
  return room
}

export function statedFloor(name: string): MapFloor | null {
  const n = name.toLowerCase()
  if (/\b(?:third|3rd)\s+floor\b|\bfloor\s*3\b/.test(n)) return "Floor 3"
  if (/\b(?:second|2nd)\s+floor\b|\bfloor\s*2\b/.test(n)) return "Floor 2"
  if (/\b(?:first|1st|ground)\s+floor\b|\bfloor\s*1\b/.test(n)) return "Floor 1"
  if (/\bunderground\b|\bbasement\b/.test(n) && !/\btrial\b/.test(n)) return "Underground"
  return null
}

function floorOf(name: string): MapFloor {
  const stated = statedFloor(name)
  if (stated) return stated
  if (KNOWN_FLOOR[name]) return KNOWN_FLOOR[name]
  const n = name.toLowerCase()
  if (/trial|underground|basement/.test(n)) return "Underground"
  if (/balcony|garden|greenhouse|courtyard|pool|roof|outside|quad/.test(n)) return "Outdoors"
  if (/dorm|library/.test(n)) return "Floor 3"
  if (/gym|dojo|music|art|loft/.test(n)) return "Floor 2"
  return "Floor 1"
}

function inRoster(id: string): Person | undefined {
  return roster().find((person) => person.id === id && person.id !== "monokuma")
}

function isSchoolName(name: string): boolean {
  const n = name.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim()
  if (!n) return true
  if (/\bhope\s+s?\s*peak\b|\bhopes\s+peak\b/.test(n)) return true
  if (/\b(?:academy|campus|school)\b/.test(n) && !/\b(?:room|hall|wing|lab|office|dorm|library|gym)\b/.test(n)) return true
  if (/^(?:the\s+)?(?:academy|campus|school|prison|building|facility|place)$/.test(n)) return true
  return false
}

function personFromName(raw: string): Person | undefined {
  const n = raw.toLowerCase().replace(/[^a-z\s'-]/g, " ").replace(/\s+/g, " ").trim()
  if (!n || n.length < 3 || NOT_SUBJECT.has(n)) return undefined
  if (n.split(" ").some((word) => word.length < 3 || NOT_SUBJECT.has(word))) return undefined
  const people = roster().filter((person) => person.id !== "monokuma")
  const full = people.find((person) => person.name.toLowerCase() === n)
  if (full) return full
  const hits = people.filter((person) => {
    const first = person.name.split(" ")[0].toLowerCase()
    return first.length >= 3 && first === n
  })
  return hits.length === 1 ? hits[0] : undefined
}

function idsFor(subject: string, speakerId: string): string[] {
  const clean = subject.trim()
  if (/^(?:i|me)$/i.test(clean)) return inRoster(speakerId) ? [speakerId] : []
  const ids: string[] = []
  for (const part of clean.split(/\s+and\s+/i)) {
    const person = personFromName(part)
    if (person && !ids.includes(person.id)) ids.push(person.id)
  }
  return ids
}

function clauseAround(text: string, index: number): string {
  const lower = text.toLowerCase()
  const prev = Math.max(
    text.lastIndexOf(".", index),
    text.lastIndexOf("!", index),
    text.lastIndexOf("?", index),
    text.lastIndexOf("\n", index),
    lower.lastIndexOf(" but ", index),
  )
  let end = text.length
  for (const mark of [".", "!", "?", "\n"]) {
    const at = text.indexOf(mark, index)
    if (at >= 0) end = Math.min(end, at)
  }
  const but = lower.indexOf(" but ", index)
  if (but >= 0) end = Math.min(end, but)
  return text.slice(prev + 1, end)
}

function isHiding(clause: string): boolean {
  const cleaned = clause.replace(/\b(?:not|n't|isnt|isn't|wasn't|weren't|arent|aren't)\s+hiding\b/gi, "")
  return /\b(?:hiding|hidden|hides|hid)\b/i.test(cleaned)
}

function publiclyDead(game: GameState, id: string): boolean {
  const announced = game.phase === "discovery" || game.phase === "investigation" || game.phase === "trial" || game.phase === "execution"
  return announced && (game.deaths || []).includes(id)
}

type Line = { sort: number; speakerId: string; text: string }

function lineRank(label: string, minute: number | undefined, order: number): number {
  const chapter = Number(/Ch(?:apter)?\s+(\d+)/i.exec(label)?.[1] || 1)
  const day = Number(/Day\s+(\d+)/i.exec(label)?.[1] || 1)
  const phases = ["Morning", "Free Time", "Afternoon", "Evening", "Night Time", "Motive", "Body Discovery", "Investigation", "Class Trial", "Punishment"]
  const phase = phases.findIndex((name) => label.includes(name))
  const clock = typeof minute === "number" && minute > 0 ? minute : minuteFromLabel(label) ?? 0
  return chapter * 1e9 + day * 1e7 + (phase < 0 ? 0 : phase) * 1e5 + clock * 10 + (order % 10)
}

function visibleLines(game: GameState): Line[] {
  const lines: Line[] = []
  let order = 0
  const push = (speakerId: string, text: string, label: string, minute?: number) => {
    const clean = text?.trim()
    if (!clean) return
    lines.push({ sort: lineRank(label || "", minute, order++), speakerId, text: clean })
  }
  for (const post of game.posts || []) {
    push(post.authorId, post.body, post.timeLabel || "")
    for (const comment of post.comments || []) push(comment.authorId, comment.text, comment.atLabel || post.timeLabel || "")
  }
  for (const thread of game.threads || []) {
    for (const message of thread.messages || []) {
      if (message.speakerId === "marker") continue
      push(message.speakerId, message.text, message.atLabel || "", message.minute)
    }
  }
  for (const entry of game.notebook || []) {
    push(game.scenario?.playerId || PLAYER_ID, entry.text, entry.atLabel || "", entry.minute)
    if (entry.outcome) push(game.scenario?.playerId || PLAYER_ID, entry.outcome, entry.atLabel || "", entry.minute)
  }
  return lines.sort((a, b) => a.sort - b.sort)
}

const OBJECT_WORD = /\b(?:book|books|sheet|sheets|cart|sign|pass|door|doors|hose|bottle|card|reel|map|hook|latch|list|key|keys|caption|audio|frame)\b/i
const AT = String.raw`(?:hiding\s+|hidden\s+)?(?:in|at|inside)`
const PRE = String.raw`(?:still\s+|now\s+|currently\s+|back\s+|right\s+|just\s+|sitting\s+|standing\s+|waiting\s+|stuck\s+)?`
const TAIL = String.raw`([^.!?\n]{1,70})`

function applyLine(text: string, speakerId: string, playerId: string, spots: Map<string, string>, hidden: Set<string>, remember: (name: string) => void) {
  type Op = { index: number; ids: string[]; room: string | null; hide?: boolean }
  const ops: Op[] = []
  const consider = (index: number, subject: string, fragment: string, leaving = false) => {
    const ids = idsFor(subject, speakerId).filter((id) => id !== playerId)
    if (!ids.length) return
    const clause = clauseAround(text, index)
    if (isHiding(clause)) {
      ops.push({ index, ids, room: null, hide: true })
      return
    }
    const toward = fragment.match(/\bfor\s+(?:the\s+|a\s+|an\s+)?([^.!?\n]+)/i)
    const arrived = toward ? presencePlace(toward[1]) : null
    const place = presencePlace(fragment)
    if (leaving) {
      if (arrived) ops.push({ index, ids, room: arrived })
      else if (place) ops.push({ index, ids, room: null })
      return
    }
    if (place) ops.push({ index, ids, room: place })
  }

  const patterns: { re: RegExp; leaving?: boolean; subject: number; place: number }[] = [
    { re: new RegExp(String.raw`\b(?:i'm|i am|i was|we're|we are)\s+${PRE}${AT}\s+${TAIL}`, "gi"), subject: 0, place: 1 },
    { re: /\bi\s+(?:went|walked|moved|returned|came|entered)\s+(?:back\s+)?(?:to|into)\s+([^.!?\n]{1,70})/gi, subject: 0, place: 1 },
    { re: /\bi(?:'ll| will)\s+(?:come|head|go|be|meet you|meet)\s+(?:over\s+)?(?:to|in|into|at)\s+([^.!?\n]{1,70})/gi, subject: 0, place: 1 },
    { re: /\bi(?:'m| am)\s+(?:coming|heading|on my way)\s+(?:to|into|over to)?\s*([^.!?\n]{1,70})/gi, subject: 0, place: 1 },
    { re: new RegExp(String.raw`\b([a-z][a-z'’-]*(?:\s+and\s+[a-z][a-z'’-]*)?)\s+(?:is|was|are|were)\s+${PRE}${AT}\s+${TAIL}`, "gi"), subject: 1, place: 2 },
    { re: /\b([a-z][a-z'’-]*)\s+(?:went|walked|moved|returned|came|entered)\s+(?:back\s+)?(?:to|into)\s+([^.!?\n]{1,70})/gi, subject: 1, place: 2 },
    { re: /\b(?:found|finds|find|saw|sees|see|met|spotted|spots|spot)\s+([a-z][a-z'’-]*(?:\s+[a-z][a-z'’-]*)?)\s+(?:in|at|inside)\s+([^.!?\n]{1,70})/gi, subject: 1, place: 2 },
    { re: /\bwith\s+([a-z][a-z'’-]*(?:\s+[a-z][a-z'’-]*)?)\s+(?:in|at|inside)\s+([^.!?\n]{1,70})/gi, subject: 1, place: 2 },
    { re: /\b(i|[a-z][a-z'’-]*)\s+(?:left|exited)\s+([^.!?\n]{1,70})/gi, leaving: true, subject: 1, place: 2 },
  ]

  for (const pattern of patterns) {
    pattern.re.lastIndex = 0
    for (const match of text.matchAll(pattern.re)) {
      const subject = pattern.subject === 0 ? "I" : match[pattern.subject] || ""
      const fragment = match[pattern.place] || ""
      consider(match.index ?? 0, subject, fragment, pattern.leaving)
    }
  }

  ops.sort((a, b) => a.index - b.index)
  for (const op of ops) {
    if (op.room) remember(op.room)
    for (const id of op.ids) {
      if (op.hide) {
        hidden.add(id)
        spots.delete(id)
      } else if (op.room) {
        hidden.delete(id)
        spots.set(id, op.room)
      } else spots.delete(id)
    }
  }
}

function playerLabel(place: string): string {
  const clean = place.replace(/\s+/g, " ").trim()
  if (!clean || isSchoolName(clean)) return ""
  const aliased = aliasPlace(clean)
  if (aliased && !isSchoolName(aliased)) return aliased
  return pretty(clean)
}

export function buildAcademyMap(game: GameState): AcademyMapData {
  const playerId = game.scenario?.playerId || PLAYER_ID
  const rooms = new Map<string, { name: string; floor: MapFloor }>()
  const spots = new Map<string, string>()
  const hidden = new Set<string>(game.hiding || [])
  const remember = (name: string, prefer = false, forced?: MapFloor | null) => {
    const label = name.trim()
    if (!label || isSchoolName(label)) return
    const shown = playerLabel(label) || label
    if (!shown || isSchoolName(shown)) return
    const key = roomKey(shown)
    if (key.length < 3) return
    const stated = forced || statedFloor(label)
    const floor = stated || floorOf(shown)
    const current = rooms.get(key)
    if (!current || prefer) rooms.set(key, { name: shown, floor: stated || (prefer ? floor : current?.floor || floor) })
  }

  const lines = visibleLines(game)
  for (const line of lines) {
    for (const span of roomsInText(line.text)) remember(span.name)
  }
  for (const line of lines) applyLine(line.text, line.speakerId, playerId, spots, hidden, remember)

  const here = playerLabel(game.place || "")
  if (here) remember(here, true, statedFloor(game.place || ""))
  const away = new Set(game.unavailable || [])
  if (here) {
    for (const person of roster()) {
      if (person.id === playerId || publiclyDead(game, person.id) || hidden.has(person.id) || away.has(person.id)) continue
      const placed = game.locations?.[person.id] || ""
      if (placed && samePlace(placed, here)) spots.set(person.id, here)
    }
  }
  const bodyName = game.bodyRoom && game.bodyChapter === game.chapter ? playerLabel(game.bodyRoom) : ""
  if (bodyName) remember(bodyName, true)
  for (const [id, place] of Object.entries(game.called || {})) {
    if (id === playerId || publiclyDead(game, id) || hidden.has(id) || away.has(id)) continue
    const room = playerLabel(place)
    if (!room) continue
    remember(room)
    spots.set(id, room)
  }
  for (const id of hidden) spots.delete(id)
  for (const id of away) spots.delete(id)

  const people = new Map<string, MapPerson[]>()
  for (const [id, room] of spots) {
    if (id === playerId || publiclyDead(game, id)) continue
    const person = inRoster(id)
    if (!person) continue
    const key = roomKey(room)
    const list = people.get(key) || []
    list.push({ id: person.id, name: person.name, icon: person.icon, color: person.color, you: false })
    people.set(key, list)
  }
  if (here) {
    const person = inRoster(playerId)
    const key = roomKey(here)
    const list = people.get(key) || []
    list.unshift({
      id: playerId,
      name: person?.name || "You",
      icon: person?.icon || "user",
      color: person?.color || "#e2186a",
      you: true,
    })
    people.set(key, list)
  }

  const mapped: MapRoom[] = [...rooms.entries()].map(([key, room]) => ({
    name: room.name,
    floor: room.floor,
    here: Boolean(here) && key === roomKey(here),
    body: Boolean(bodyName) && key === roomKey(bodyName),
    people: (people.get(key) || []).sort((a, b) => Number(b.you) - Number(a.you) || a.name.localeCompare(b.name)),
  }))
  mapped.sort((a, b) => {
    const floor = FLOOR_ORDER.indexOf(a.floor) - FLOOR_ORDER.indexOf(b.floor)
    if (floor) return floor
    const left = ROOM_ORDER.indexOf(a.name)
    const right = ROOM_ORDER.indexOf(b.name)
    if (left >= 0 && right >= 0) return left - right
    if (left >= 0) return -1
    if (right >= 0) return 1
    return a.name.localeCompare(b.name)
  })

  const trialOpen = game.phase === "trial" || game.phase === "execution"
  const visible = trialOpen ? mapped : mapped.filter((room) => room.floor !== "Underground")
  const floors = FLOOR_ORDER.filter((floor) => visible.some((room) => room.floor === floor))
  return {
    floors,
    rooms: visible,
    useTabs: visible.length >= 7 && floors.length > 1,
  }
}
