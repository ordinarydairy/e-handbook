import type { Scenario } from "./scenario"

export const PHASES = [
  "morning",
  "free",
  "afternoon",
  "evening",
  "night",
  "motive",
  "discovery",
  "investigation",
  "trial",
  "execution",
] as const

export type Phase = (typeof PHASES)[number]
export type PostKind = "announcement" | "rumor" | "notice" | "observation"
export type ThreadKind = "main" | "dm" | "side"

export type Bio = {
  birthday: string
  height: string
  hometown: string
  likes: string
  dislikes: string
}

export type Person = {
  id: string
  name: string
  title: string
  pronouns: string
  color: string
  icon: string
  blurb: string
  bio?: Bio
}

export type Bond = {
  id: string
  label: string
  note: string
}

export type PeerBond = {
  a: string
  b: string
  label: string
  note: string
}

export type ReactionMark = {
  icon: string
  from: string
}

export type FeedComment = {
  id: string
  authorId: string
  text: string
  atLabel: string
  mention?: string
}

export type Post = {
  id: string
  authorId: string
  timeLabel: string
  body: string
  kind: PostKind
  likes?: string[]
  comments?: FeedComment[]
}

export type ReplyRef = {
  id: string
  speakerId: string
  text: string
}

export type SavedQuote = {
  authorId: string
  title: string
  text: string
  kind: "post" | "message" | "object"
}

export type PollVote = { from: string; choice: string }

export type Poll = {
  prompt: string
  options: string[]
  votes: PollVote[]
  closed?: boolean
}

export type Message = {
  id: string
  speakerId: string
  text: string
  atLabel: string
  minute?: number
  replyTo?: ReplyRef
  savedFrom?: SavedQuote
  reactions?: ReactionMark[]
  poll?: Poll
}

export type Thread = {
  id: string
  kind: ThreadKind
  title: string
  memberIds: string[]
  messages: Message[]
  archived?: boolean
  touched?: number
}

export type HeldPass = {
  chapter: number
  day: number
  phase: Phase
  pass: number
  deaths: string[]
  summary: string
  bonds: Bond[]
  peers?: PeerBond[]
  casebook: string
  posts: { authorId: string; timeLabel: string; body: string; kind: PostKind; comments?: { authorId: string; text: string }[] }[]
  messages: { threadId: string; speakerId: string; text: string }[]
  newThreads: { id: string; kind: "dm" | "side"; title: string; memberIds: string[]; messages: { speakerId: string; text: string }[] }[]
  reactions?: { messageId: string; icon: string; from: string }[]
  note?: string
  timeline?: string
}

export type TimelineNote = {
  label: string
  text: string
  rev?: number
}

export type SavedItem = {
  id: string
  kind: "post" | "message" | "object"
  authorId: string
  title: string
  text: string
  atLabel: string
}

export type NotebookEntry = {
  id: string
  kind: "event" | "action"
  text: string
  outcome?: string
  atLabel: string
  minute: number
  chapter: number
  day: number
}

export type GameState = {
  chapter: number
  day: number
  phase: Phase
  pass: number
  summary: string
  bonds: Bond[]
  peers: PeerBond[]
  readCounts: Record<string, number>
  playedIntro: boolean
  minute: number
  place: string
  status: string
  outreachMinute: number
  casebook: string
  deaths: string[]
  posts: Post[]
  threads: Thread[]
  activeThreadId: string
  saved: SavedItem[]
  notebook: NotebookEntry[]
  actionForPass: number
  foundClues: string[]
  bodyFinders?: string[]
  unavailable?: string[]
  hiding?: string[]
  bodyRoom?: string
  bodyChapter?: number
  locations?: Record<string, string>
  called?: Record<string, string>
  gameOver?: string | null
  heldPass?: HeldPass | null
  scenario?: Scenario | null
  timelineNotes?: TimelineNote[]
}

const PHASE_SET = new Set<string>(PHASES)

export function isPhase(value: unknown): value is Phase {
  return typeof value === "string" && PHASE_SET.has(value)
}

export function phaseTitle(phase: Phase): string {
  switch (phase) {
    case "morning":
      return "Morning"
    case "free":
      return "Free Time"
    case "afternoon":
      return "Afternoon"
    case "evening":
      return "Evening"
    case "night":
      return "Night Time"
    case "motive":
      return "Motive"
    case "discovery":
      return "Body Discovery"
    case "investigation":
      return "Investigation"
    case "trial":
      return "Class Trial"
    case "execution":
      return "Punishment"
  }
}

export function slotLabel(chapter: number, day: number, phase: Phase): string {
  return `Ch ${chapter} · Day ${day} · ${phaseTitle(phase)}`
}

export function shortSlot(label: string): string {
  return label.replace(/\bChapter\b/g, "Ch")
}

const PHASE_CLOCK: Record<Phase, number> = {
  morning: 7 * 60 + 10,
  free: 10 * 60,
  afternoon: 13 * 60 + 30,
  evening: 18 * 60,
  motive: 15 * 60 + 30,
  night: 22 * 60,
  discovery: 7 * 60 + 40,
  investigation: 9 * 60,
  trial: 11 * 60 + 30,
  execution: 14 * 60,
}

export function minuteFromLabel(label: string): number | undefined {
  const titles = PHASES.map((phase) => [phaseTitle(phase), PHASE_CLOCK[phase]] as const).sort((a, b) => b[0].length - a[0].length)
  const found = titles.find(([title]) => label.includes(title))
  return found?.[1]
}

export function formatClock(minute: number): string {
  const wrapped = ((minute % 1440) + 1440) % 1440
  const hour = Math.floor(wrapped / 60)
  const mins = wrapped % 60
  const suffix = hour >= 12 ? "PM" : "AM"
  const hour12 = hour % 12 || 12
  return `${hour12}:${String(mins).padStart(2, "0")} ${suffix}`
}

export function clockAfterPass(prevMinute: number, prevDay: number, day: number, phase: Phase, pass = 0): number {
  const target = PHASE_CLOCK[phase]
  const cap = 23 * 60 + 50
  const jitter = (Math.abs(pass) * 17 + target) % 21
  if (day !== prevDay) return Math.min(target + Math.min(jitter, 8), cap)
  const gap = target - prevMinute
  if (gap <= 180) {
    const near = target + (jitter % 9) - 4
    return Math.max(prevMinute + 10, Math.min(near, cap))
  }
  return Math.max(prevMinute + 25, Math.min(target - 10 + jitter, cap))
}

export function moodFor(phase: Phase): string {
  switch (phase) {
    case "morning":
      return "Groggy"
    case "free":
      return "Restless"
    case "afternoon":
      return "Curious"
    case "evening":
      return "Easy"
    case "night":
      return "Uneasy"
    case "motive":
      return "Cornered"
    case "discovery":
      return "Shaken"
    case "investigation":
      return "Focused"
    case "trial":
      return "Tense"
    case "execution":
      return "Numb"
  }
}

const ACTIVITY_STATUS = new Set([
  "Just woke up",
  "Morning roll",
  "Free time",
  "Nighttime",
  "Motive announced",
  "Body discovery",
  "Investigating",
  "Class trial",
  "Punishment",
])

export function asMood(phase: Phase, status: string): string {
  const clean = status.trim()
  const words = clean.split(/\s+/).filter(Boolean)
  if (!clean || ACTIVITY_STATUS.has(clean) || words.length > 3 || /[.!?]/.test(clean)) return moodFor(phase)
  return clean
}

export function placeFor(phase: Phase): { place: string; status: string } {
  const status = moodFor(phase)
  switch (phase) {
    case "morning":
      return { place: "Gymnasium", status }
    case "free":
      return { place: "Main hall", status }
    case "afternoon":
      return { place: "Main hall", status }
    case "evening":
      return { place: "Dining hall", status }
    case "night":
      return { place: "Dorm hallway", status }
    case "motive":
      return { place: "Gymnasium", status }
    case "discovery":
      return { place: "Gym storage", status }
    case "investigation":
      return { place: "Gym storage", status }
    case "trial":
      return { place: "Trial room", status }
    case "execution":
      return { place: "Trial room", status }
  }
}
