import { clueTest, type Clue } from "./clues"
import { spokenMotive } from "./motiveLine"
import { assignLocations } from "./places"
import { assignProfileIcons } from "./profileIcons"
import { PEOPLE, roster } from "./people"
import { chapterOneReveal, type TrialReveal } from "./reveal"
import { isPhase, type Bio, type Bond, type GameState, type Person, type Phase, type Post, type PostKind, type Thread } from "./types"

export const SCENARIO_ICONS = [
  "calculator",
  "person-running",
  "suitcase-medical",
  "person-swimming",
  "vault",
  "cloud-sun",
  "film",
  "comments",
  "apple-whole",
  "broom",
  "seedling",
  "wrench",
  "language",
  "bullseye",
  "utensils",
  "pills",
  "compass",
  "book-open",
  "feather",
  "flask",
  "clock",
  "key",
  "drum",
  "bolt",
  "newspaper",
  "masks-theater",
  "tower-broadcast",
  "martini-glass",
  "cake-candles",
  "anchor",
  "bell",
] as const

const COLORS = ["#0f6e6e", "#c2410c", "#be123c", "#0369a1", "#44403c", "#4f46e5", "#7c3aed", "#b45309", "#15803d", "#57534e", "#db2777", "#a16207", "#6d28d9", "#0e7490", "#9a3412", "#9f1239"]
const SPARE_TALENTS = ["Cartographer", "Glassblower", "Locksmith", "Archivist", "Sommelier", "Calligrapher", "Beekeeper", "Surveyor", "Typographer", "Horologist", "Perfumer", "Conductor", "Restorer", "Interpreter", "Rigger", "Proofer"]

const PLAN: { chapter: number; day: number; phase: Phase }[] = [
  { chapter: 1, day: 1, phase: "free" },
  { chapter: 1, day: 1, phase: "afternoon" },
  { chapter: 1, day: 1, phase: "evening" },
  { chapter: 1, day: 1, phase: "night" },
  { chapter: 1, day: 2, phase: "morning" },
  { chapter: 1, day: 2, phase: "motive" },
  { chapter: 1, day: 2, phase: "night" },
  { chapter: 1, day: 3, phase: "morning" },
  { chapter: 1, day: 3, phase: "free" },
  { chapter: 1, day: 3, phase: "night" },
  { chapter: 1, day: 4, phase: "morning" },
  { chapter: 1, day: 4, phase: "discovery" },
  { chapter: 1, day: 4, phase: "investigation" },
  { chapter: 1, day: 4, phase: "trial" },
  { chapter: 1, day: 4, phase: "execution" },
  { chapter: 2, day: 1, phase: "morning" },
]

const MURDER_AT = new Set(["3-morning", "3-free", "3-night", "4-morning"])

function normalizeMurder(value: string): string {
  if (value === "2-motive" || value === "2-night") return "3-morning"
  return MURDER_AT.has(value) ? value : ""
}

export type ScenarioLine = { speakerId: string; text: string }
export type ScenarioPost = { authorId: string; kind: PostKind; body: string; comments: { authorId: string; text: string }[] }
export type ScenarioClue = { id: string; lead: string; prompt: string; keywords: string[]; place: string; outcome: string; fact: string }
export type ScenarioStudent = {
  id: string
  name: string
  title: string
  pronouns: string
  icon: string
  color: string
  blurb: string
  personality: string
  speech: string
  secret: string
  trope: string
  bio: Bio
}
export type ScenarioBeat = {
  chapter: number
  day: number
  phase: Phase
  publicFact: string
  deaths: string[]
  instruction: string
  post?: { authorId: string; body: string; kind: PostKind }
  lines?: ScenarioLine[]
  dm?: ScenarioLine
  side?: { id: string; title: string; memberIds: string[]; speakerId: string; text: string }
}
export type Scenario = {
  students: ScenarioStudent[]
  playerId: string
  playerNote: string
  victimId: string
  killerId: string
  herringA: string
  herringB: string
  summary: string
  casebook: string
  notebook: string
  place: string
  intro: ScenarioLine[]
  posts: ScenarioPost[]
  clues: ScenarioClue[]
  continuity: string
  how: string
  execution: string
  wrongHow: string
  wrongExecution: string
  confession: string[]
  killerMotive?: string
  trialLine: string
  rules?: string[]
  bodyPlace: string
  ballot: { from: string; choice: string }[]
  beats: ScenarioBeat[]
}

const KINDS = new Set<PostKind>(["announcement", "rumor", "notice", "observation"])
const PRONOUNS = new Set(["she/her", "he/him", "they/them"])
const BANNED = /amano|wakaba|moroboshi|nishimura|fujimoto|kamata|kanda|shiraishi|arai|hose|speaker stack|puppet string|lighting rig|don't remember the door|woke up on the floor|classroom 2-c|welcome reel/i
const TOO_SOON = /body discovery|found dead|was murdered|has been killed|\ba body\b|\bthe body\b|\bcorpse\b|been discovered|\b(?:he|she|they)'?re gone\b|\b(?:he|she)'?s gone\b|\bnot breathing\b|\bno pulse\b|wasn'?t an accident/i

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null
}

function talentKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9\s&]/g, " ").replace(/\bstudent\b/g, " ").replace(/\s+/g, " ").trim()
}

function tidyTalent(title: string): string {
  const words = title.replace(/^ultimate\s+/i, "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean).map((word) => {
    if (/[0-9]/.test(word) || word !== word.toLowerCase()) return word
    return word[0].toUpperCase() + word.slice(1)
  })
  const body = words.join(" ").replace(/[^\w&/+.'’ -]/g, "").replace(/\s+/g, " ").trim()
  return body ? `Ultimate ${body}` : ""
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z]/g, "").slice(0, 12)
}

function usableId(raw: string, name: string, seen: Set<string>): string {
  const parts = name.split(/\s+/).map((part) => slug(part)).filter(Boolean)
  const first = parts[0] || ""
  const family = parts[1] || ""
  const candidates = [slug(raw), first, `${first}${family}`.slice(0, 12), `${family}${first}`.slice(0, 12), family]
  for (const candidate of candidates) {
    if (/^[a-z]{3,12}$/.test(candidate) && candidate !== "monokuma" && !seen.has(candidate)) return candidate
  }
  const stem = (`${first}${family}` || "student").slice(0, 11)
  for (const extra of "abcdefghijklmnopqrstuvwxyz") {
    const candidate = `${stem}${extra}`.slice(0, 12)
    if (/^[a-z]{3,12}$/.test(candidate) && candidate !== "monokuma" && !seen.has(candidate)) return candidate
  }
  throw new Error(`The id "${raw || name}" cannot be used.`)
}

const CLUE_SKIP = new Set(["there", "their", "about", "after", "before", "which", "while", "where", "still", "other", "someone", "nobody", "with", "from", "that", "this", "have", "been", "were", "they", "them", "into", "only", "when", "what", "your", "then", "than"])

function readConfession(value: unknown, how: string): string[] {
  const chunks: string[] = []
  const take = (item: unknown) => {
    if (typeof item === "string") chunks.push(text(item, 800))
    else if (Array.isArray(item)) item.forEach(take)
    else {
      const row = record(item)
      if (!row) return
      const said = text(row.text, 800) || text(row.line, 800) || text(row.body, 800)
      if (said) chunks.push(said)
    }
  }
  take(value)
  const pieces = [...chunks, text(how, 800)].flatMap((chunk) => chunk.split(/\n+/)).map((line) => line.replace(/^["'\s]+|["'\s]+$/g, "").trim()).filter((line) => line.length > 15)
  let lines = pieces.flatMap((line) => {
    const parts = line.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter((part) => part.length > 15)
    return parts.length > 1 ? parts : [line]
  })
  while (lines.length < 6) {
    const index = lines.findIndex((line) => line.length > 70 && /[,;]/.test(line))
    if (index < 0) break
    const bits = lines[index].split(/[,;]\s+/)
    const head = bits[0]?.trim() || ""
    const tail = bits.slice(1).join(", ").trim()
    if (head.length < 15 || tail.length < 15) break
    lines.splice(index, 1, /[.!?]$/.test(head) ? head : `${head}.`, tail)
  }
  const seen = new Set<string>()
  return lines.filter((line) => {
    const key = line.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 8)
}

function readClues(value: unknown): ScenarioClue[] {
  const rows = Array.isArray(value) ? value : value && typeof value === "object" ? Object.values(value as Record<string, unknown>) : []
  const clues: ScenarioClue[] = []
  const used = new Set<string>()
  const names = ["one", "two", "three"]
  for (const item of rows) {
    if (clues.length >= 3) break
    const row = record(item)
    if (!row) continue
    const lead = text(row.lead, 80) || text(row.prompt, 80)
    const outcome = text(row.outcome, 420)
    const fact = text(row.fact, 220)
    if (!lead || !outcome || !fact) continue
    if (/\b(?:notes?|files?|dossiers?|documents?|reports?|diar(?:y|ies)|letters?|logs?|printouts?)\b/i.test(`${lead} ${outcome} ${fact}`)) continue
    const given = Array.isArray(row.keywords) ? row.keywords.flatMap((word) => text(word, 48).toLowerCase().split(/[^a-z]+/)) : text(row.keywords, 160).toLowerCase().split(/[^a-z]+/)
    let keywords = [...new Set(given.filter((word) => word.length > 2))].slice(0, 8)
    if (keywords.length < 2) {
      keywords = [...new Set(`${lead} ${fact}`.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 3 && !CLUE_SKIP.has(word)))].slice(0, 6)
    }
    if (keywords.length < 2) continue
    const preferred = [slug(text(row.id, 24)), slug(lead), ...keywords.map((word) => slug(word)), `lead${names[clues.length] || "more"}`]
    const id = preferred.find((candidate) => /^[a-z]{3,12}$/.test(candidate) && !used.has(candidate)) || ""
    if (!id) continue
    used.add(id)
    clues.push({ id, lead, prompt: text(row.prompt, 120) || lead, keywords, place: text(row.place, 40) || "Hall", outcome, fact })
  }
  return clues
}

export function bannedCastText(): string {
  const names = PEOPLE.map((person) => `${person.name} (${person.title})`).join("; ")
  return `${names}. Also banned: Ren Amano, Chiyo Wakaba, Takeshi Moroboshi, Sora Nishimura, Aoi Fujimoto, Ryo Kamata, a falling lighting rig, a speaker stack, a puppet string, a fox mask, a sawed rope, a dryer hose in a cage, a forged infirmary sign-in, sealed files read at dawn, and the orientation lines about classroom 2-C or a welcome reel.`
}

export function buildScenario(value: unknown): Scenario {
  const root = record(value)
  if (!root) throw new Error("Gemini did not return a scenario.")
  const students = Array.isArray(root.students) ? root.students : []
  if (students.length !== 16) throw new Error("A new class needs 16 students.")
  const cast: ScenarioStudent[] = []
  const seen = new Set<string>()
  const aliases = new Map<string, string>()
  students.forEach((item, index) => {
    const row = record(item)
    if (!row) throw new Error("A student came back blank.")
    const name = text(row.name, 40)
    const title = tidyTalent(text(row.title, 80))
    const rawId = slug(text(row.id, 16) || name.split(" ")[0] || "")
    const id = usableId(rawId, name, seen)
    if (rawId && !aliases.has(rawId)) aliases.set(rawId, id)
    aliases.set(id, id)
    if (!/^[A-Z][a-z]+ [A-Z][a-z]+$/.test(name)) throw new Error(`"${name || id}" needs a two-part name.`)
    if (!title.startsWith("Ultimate ") || title.replace(/^Ultimate\s+/, "").length < 2) throw new Error(`${name} needs an Ultimate talent.`)
    const pronouns = text(row.pronouns, 16)
    if (!PRONOUNS.has(pronouns)) throw new Error(`${name} needs she/her, he/him, or they/them.`)
    const blob = `${name} ${title} ${text(row.trope, 80)} ${text(row.secret, 180)}`
    if (BANNED.test(blob)) throw new Error("The new class echoed an old scenario. Try again.")
    seen.add(id)
    cast.push({
      id,
      name,
      title,
      pronouns,
      icon: "user",
      color: COLORS[index % COLORS.length],
      blurb: text(row.blurb, 140) || text(row.trope, 140),
      personality: text(row.personality, 180),
      speech: text(row.speech, 180),
      secret: text(row.secret, 220),
      trope: text(row.trope, 80),
      bio: {
        birthday: text(row.birthday, 24) || "Unknown",
        height: text(row.height, 16) || "—",
        hometown: text(row.hometown, 24) || "Japan",
        likes: text(row.likes, 48) || "Quiet work",
        dislikes: text(row.dislikes, 48) || "Being rushed",
      },
    })
  })
  const usedTalents = new Set<string>()
  for (const student of cast) {
    const key = talentKey(student.title)
    if (!usedTalents.has(key)) {
      usedTalents.add(key)
      continue
    }
    const spare = SPARE_TALENTS.find((name) => !usedTalents.has(talentKey(`Ultimate ${name}`)))
    if (!spare) throw new Error("Every student needs a different talent.")
    student.title = `Ultimate ${spare}`
    usedTalents.add(talentKey(student.title))
  }
  const icons = assignProfileIcons(cast.map((student) => student.title))
  cast.forEach((student, index) => {
    student.icon = icons[index] || "user"
  })
  const idOf = (key: string) => aliases.get(slug(text(root[key], 16))) || slug(text(root[key], 16))
  const playerId = idOf("playerId")
  const victimId = idOf("victimId")
  const killerId = idOf("killerId")
  const herringA = idOf("herringA")
  const herringB = idOf("herringB")
  const ids = new Set([playerId, victimId, killerId, herringA, herringB])
  if (ids.size !== 5 || !cast.every((student) => seen.has(student.id)) || ![playerId, victimId, killerId, herringA, herringB].every((id) => seen.has(id))) {
    throw new Error("The player, victim, culprit, and two red herrings have to be five different students.")
  }
  const known = new Set([...seen, "monokuma"])
  const resolveSpeaker = (raw: string): string => {
    const id = aliases.get(slug(raw)) || slug(raw)
    if (known.has(id)) return id
    const lower = raw.toLowerCase().trim()
    if (lower === "monokuma" || lower === "bear" || lower === "headmaster") return "monokuma"
    const student = cast.find((person) => person.name.toLowerCase() === lower || person.name.toLowerCase().startsWith(lower) || lower.startsWith(person.id))
    return student?.id || ""
  }
  const line = (item: unknown, max: number): ScenarioLine | null => {
    if (typeof item === "string") {
      const match = item.match(/^([^:]{2,40}):\s*(.+)$/)
      if (!match) return null
      const speakerId = resolveSpeaker(match[1])
      const said = text(match[2], max)
      if (!speakerId || !said || BANNED.test(said)) return null
      return { speakerId, text: said }
    }
    const row = record(item)
    if (!row) return null
    const speakerId = resolveSpeaker(text(row.speakerId, 40) || text(row.speaker, 40) || text(row.name, 40) || text(row.authorId, 40))
    const said = text(row.text, max) || text(row.body, max) || text(row.line, max)
    if (!speakerId || !said || BANNED.test(said)) return null
    return { speakerId, text: said }
  }
  const introSource = Array.isArray(root.intro) ? root.intro : typeof root.intro === "string" ? root.intro.split(/\n+/) : Array.isArray(record(root.intro)?.messages) ? (record(root.intro)?.messages as unknown[]) : []
  const intro = introSource.map((item) => line(item, 180)).filter((item): item is ScenarioLine => item !== null && !TOO_SOON.test(item.text))
  if (!intro.some((item) => item.speakerId === "monokuma")) intro.unshift({ speakerId: "monokuma", text: "Morning. Roll is in the main hall, and every one of you is still here." })
  if (intro.length < 6) throw new Error("The opening chat came back too thin.")
  const posts = (Array.isArray(root.posts) ? root.posts : []).flatMap((item) => {
    const row = record(item)
    if (!row) return []
    const authorId = resolveSpeaker(text(row.authorId, 40) || text(row.name, 40) || text(row.speakerId, 40))
    const body = text(row.body, 320)
    const kind = KINDS.has(text(row.kind, 20) as PostKind) ? (text(row.kind, 20) as PostKind) : "notice"
    if (!known.has(authorId) || !body || BANNED.test(body)) return []
    const comments = (Array.isArray(row.comments) ? row.comments : []).map((comment) => line(comment, 160)).filter((comment): comment is ScenarioLine => Boolean(comment)).slice(0, 3).map((comment) => ({ authorId: comment.speakerId, text: comment.text }))
    return [{ authorId, kind, body, comments }]
  }).slice(0, 3)
  if (posts.length < 3) throw new Error("The handbook posts came back short.")
  for (const post of posts) {
    post.comments = post.comments.filter((comment) => !TOO_SOON.test(comment.text))
    if (TOO_SOON.test(post.body)) {
      post.authorId = "monokuma"
      post.kind = "notice"
      post.body = "Morning roll is in the main hall. Everyone answered. Nobody is missing."
    }
  }
  const clues = readClues(root.clues)
  if (clues.length !== 3) throw new Error("The investigation needs three different leads.")
  const confession = readConfession(root.confession, text(root.how, 800))
  if (confession.length < 6 || confession.join(" ").length < 320) throw new Error("The confession needs several sentences on how and why.")
  const killerMotive = text(root.killerMotive, 500)
  if (killerMotive.length < 40) throw new Error("The culprit needs a specific motive.")
  const namedMurder = text(root.murderAt, 16)
  const beatRows = (Array.isArray(root.beats) ? root.beats : []).flatMap((item) => {
    const row = record(item)
    return row ? [row] : []
  })
  const labeledBeats = beatRows.length !== PLAN.length && beatRows.every((row) => Number(row.day) > 0 && isPhase(text(row.phase, 20)))
  const beatByKey = new Map<string, Record<string, unknown>>()
  if (labeledBeats) {
    for (const row of beatRows) beatByKey.set(`${Number(row.chapter) || 1}-${Number(row.day)}-${text(row.phase, 20)}`, row)
  }
  const inferredRow = labeledBeats
    ? beatRows.find((row) => text(row.phase, 20) !== "execution" && (Array.isArray(row.deaths) ? row.deaths.map((id) => slug(text(id, 16))) : []).includes(victimId))
    : null
  const inferredMurder = labeledBeats
    ? -1
    : PLAN.findIndex((slot, index) => {
        const row = beatRows[index]
        const deaths = Array.isArray(row?.deaths) ? row.deaths.map((id) => slug(text(id, 16))) : []
        return slot.phase !== "execution" && deaths.includes(victimId)
      })
  const inferredKey = inferredRow ? `${Number(inferredRow.day)}-${text(inferredRow.phase, 20)}` : inferredMurder >= 0 ? `${PLAN[inferredMurder].day}-${PLAN[inferredMurder].phase}` : ""
  const murderAt = normalizeMurder(namedMurder) || normalizeMurder(inferredKey)
  if (!MURDER_AT.has(murderAt)) throw new Error("The murder needs a time one or two days after the motive: 3-morning, 3-free, 3-night, or 4-morning.")
  let murderIndex = PLAN.findIndex((item) => `${item.day}-${item.phase}` === murderAt)
  const motiveIndex = PLAN.findIndex((item) => item.chapter === 1 && item.phase === "motive")
  if (motiveIndex >= 0 && murderIndex <= motiveIndex) murderIndex = PLAN.findIndex((item) => `${item.day}-${item.phase}` === "3-morning")
  const when = murderAt === "4-morning" ? "the morning two days after the motive" : murderAt.endsWith("morning") ? "the morning after the motive" : murderAt.endsWith("free") ? "free time the day after the motive" : "the night the day after the motive"
  const beats = PLAN.map((slot, index) => {
    const uniquePhase = slot.phase === "motive" || slot.phase === "discovery" || slot.phase === "investigation" || slot.phase === "trial" || slot.phase === "execution"
    const row = labeledBeats ? beatByKey.get(`${slot.chapter}-${slot.day}-${slot.phase}`) || (uniquePhase ? beatRows.find((item) => text(item.phase, 20) === slot.phase) : undefined) : beatRows[index]
    const socialDay = slot.chapter === 1 && slot.day === 1 && (slot.phase === "afternoon" || slot.phase === "evening")
    const carried = slot.day === 4 && slot.phase === "morning"
      ? { publicFact: "Two mornings have passed since the motive. The class is tense, and nobody has announced a body.", instruction: "Day 4 morning. This is the latest the killing can happen, two days after the motive. Do not announce a body in this beat." }
      : null
    const publicFact = text(row?.publicFact, 360) || (socialDay ? "Students keep talking through the first day. Nobody is hurt." : carried?.publicFact || "")
    const instruction = text(row?.instruction, 420) || (socialDay ? "Ordinary afternoon or evening on day 1." : carried?.instruction || "")
    if (!publicFact || !instruction) throw new Error(`The ${slot.phase} beat came back empty.`)
    const postRow = record(row?.post)
    const postAuthor = resolveSpeaker(text(postRow?.authorId, 40) || text(postRow?.name, 40))
    const postBody = text(postRow?.body, 320)
    const post = known.has(postAuthor) && postBody ? { authorId: postAuthor, body: postBody, kind: KINDS.has(text(postRow?.kind, 20) as PostKind) ? (text(postRow?.kind, 20) as PostKind) : "notice" as PostKind } : undefined
    const lines = (Array.isArray(row?.lines) ? row.lines : []).map((item) => line(item, 180)).filter((item): item is ScenarioLine => Boolean(item)).slice(0, 3)
    const dm = line(row?.dm, 180) || undefined
    const beat: ScenarioBeat = {
      ...slot,
      publicFact,
      instruction: `${instruction} Do not name a culprit before the punishment beat. During a trial, the room is locked and only gathered evidence may be used. If a red herring comes up, one reply settles it and the next message moves on.`,
      deaths: slot.phase === "execution" ? [killerId] : index === murderIndex ? [victimId] : [],
      post,
      lines,
      dm: dm && dm.speakerId !== playerId ? dm : undefined,
    }
    const spoken = `${publicFact} ${postBody} ${instruction} ${lines.map((item) => item.text).join(" ")} ${dm?.text || ""}`
    if (index < murderIndex && TOO_SOON.test(spoken)) {
      throw new Error("The murder was written before its time.")
    }
    if (index === murderIndex) {
      beat.publicFact = `${publicFact} The killing is after the motive, during ${when}. The body has not been announced.`
      beat.instruction = `${beat.instruction} The murder happens during ${when}, only after Monokuma has announced the motive, and the method comes out of that motive. Nobody announces a body discovery. Monokuma does not name who died or how.`
    }
    if (slot.chapter === 1 && index > murderIndex && slot.phase !== "discovery" && slot.phase !== "investigation" && slot.phase !== "trial" && slot.phase !== "execution") {
      beat.deaths = []
      beat.instruction = `${beat.instruction} The victim is already dead. People may find the body. There is no announcement until three people have found it.`
    }
    if (slot.chapter === 1 && slot.day === 1 && slot.phase !== "discovery") {
      beat.deaths = []
      beat.instruction = `${beat.instruction} Students talk with each other in the class chat, and one of them messages the player privately so the player can get to know them. No death, no motive, no body, and nobody goes missing.`
    }
    if (slot.day === 2 && slot.phase === "night") {
      beat.deaths = []
      beat.instruction = `${beat.instruction} The motive was announced earlier today. Nobody dies tonight, and nobody is newly missing. The killing is one or two days from now.`
    }
    if (slot.phase === "motive") {
      beat.deaths = []
      beat.post = { authorId: "monokuma", kind: "announcement", body: spokenMotive(postBody || publicFact) }
      beat.instruction = `${beat.instruction} Monokuma's handbook post is him saying the motive out loud: the threat, the offer, or the exposure, in his own voice. He does not say that he announced a motive, and the line is not "Monokuma announced the motive." Students react to the terms he just gave. Nobody dies during the motive or later that night. The killing is the next day, or the morning of the day after that.`
    }
    if (slot.phase === "discovery") {
      beat.deaths = []
      beat.post = { authorId: "monokuma", kind: "announcement", body: "A body has been discovered. The investigation begins now. Upupupu." }
      beat.instruction = `${beat.instruction} This is the second day after the motive, so the body is announced now even if fewer than three people have found it. The announcement does not name who died or where. Investigation starts at that same hour. A student who found the body says so in a post, the class chat, or a private message, and may name who and where. A finder stays silent only when hiding it matters to the plot.`
    }
    if (slot.phase === "investigation") {
      const members = cast.map((student) => student.id).filter((id) => id !== victimId && id !== playerId).slice(0, 3)
      const opener = lines[0]
      beat.side = {
        id: "side-notes",
        title: "Case notes",
        memberIds: [...members, playerId],
        speakerId: opener?.speakerId && opener.speakerId !== playerId ? opener.speakerId : members[0],
        text: text(row?.sideText, 220) || text(record(row?.side)?.text, 220) || "Write only what you already saw, or what someone told you. Once the doors bolt, that is all you have.",
      }
    }
    if (slot.phase === "trial" && beat.post?.authorId !== "monokuma") {
      beat.post = { authorId: "monokuma", kind: "announcement", body: text(root.trialLine, 220) || "The bolts are in. Talk from the notes you already took. No leaving. No vote yet." }
    }
    return beat
  })
  const voters = cast.map((student) => student.id).filter((id) => id !== playerId && id !== victimId)
  const rest = voters.filter((id) => id !== killerId && id !== herringA && id !== herringB)
  if (rest.length < 11) throw new Error("The ballot could not be seated.")
  const ballot = [
    ...rest.slice(0, 6).map((from) => ({ from, choice: killerId })),
    { from: killerId, choice: herringA },
    { from: herringB, choice: herringA },
    ...rest.slice(6, 10).map((from) => ({ from, choice: herringA })),
    { from: herringA, choice: herringB },
    ...rest.slice(10).map((from) => ({ from, choice: herringB })),
  ]
  const bodyPlace = text(root.bodyPlace, 40)
  if (bodyPlace.length < 3) throw new Error("The body needs a room.")
  const player = cast.find((student) => student.id === playerId)
  const hiddenNames = [victimId, killerId].flatMap((id) => {
    const person = cast.find((student) => student.id === id)
    if (!person) return []
    return [person.name, person.name.split(" ")[0]]
  })
  return {
    students: cast,
    playerId,
    playerNote: personalNote(player, text(root.playerNote, 220), hiddenNames, bodyPlace),
    victimId,
    killerId,
    herringA,
    herringB,
    summary: TOO_SOON.test(text(root.summary, 400)) ? `Chapter 1, morning. ${cast.find((student) => student.id === playerId)?.name} has not spoken yet. No one is dead.` : text(root.summary, 400) || `Chapter 1, morning. ${cast.find((student) => student.id === playerId)?.name} has not spoken yet. No one is dead.`,
    casebook: TOO_SOON.test(text(root.casebook, 500)) ? "No rules have been posted yet." : text(root.casebook, 500) || "No rules have been posted yet.",
    notebook: TOO_SOON.test(text(root.notebook, 220)) ? "The handbook pulled roll into a room I was not headed for." : text(root.notebook, 220) || "The handbook pulled roll into a room I was not headed for.",
    place: text(root.place, 40) || "Main hall",
    intro,
    posts,
    clues,
    continuity: `${text(root.continuity, 900)} The killing happens after the motive, during ${when}, and not before. The body is in ${bodyPlace}. It is not announced until three people have found it. Investigation and the trial then start at that hour. Hidden from the class until the confession: the culprit is ${cast.find((student) => student.id === killerId)?.name}. The victim is ${cast.find((student) => student.id === victimId)?.name}. The culprit's motive, which other students do not know unless they witnessed the reason, is: ${killerMotive} Red herrings are ${cast.find((student) => student.id === herringA)?.name} and ${cast.find((student) => student.id === herringB)?.name}. Do not reveal the culprit or that motive early. Do not describe a graphic execution.`,
    how: text(root.how, 320),
    execution: text(root.execution, 320),
    wrongHow: text(root.wrongHow, 320) || "The class named the wrong person. The trial room does not open again.",
    wrongExecution: text(root.wrongExecution, 320) || "Monokuma calls it a failed vote. The named student walks free. Everyone who voted is ended, and the handbook stops.",
    confession,
    killerMotive,
    trialLine: text(root.trialLine, 220) || "The bolts are in. Use what you already gathered. The vote stays shut.",
    rules: readRules(root.rules),
    bodyPlace,
    ballot,
    beats,
  }
}

function caseSpoiler(value: string, names: string[], place: string): boolean {
  const note = value.toLowerCase()
  if (/murder|killed|killer|culprit|blackened|corpse|\bbody\b|motive|strangl|poison|stabbed|weapon|herring/.test(note)) return true
  if (place.length > 3 && note.includes(place.toLowerCase())) return true
  return names.some((name) => name.length > 2 && note.includes(name.toLowerCase()))
}

function asYours(secret: string, pronouns: string): string {
  if (/^you\b/i.test(secret)) return secret
  let line = secret.trim()
  if (pronouns.startsWith("he")) line = line.replace(/^he\b/i, "You").replace(/\bhis\b/gi, "your").replace(/\bhim\b/gi, "you").replace(/\bhe\b/gi, "you")
  else if (pronouns.startsWith("she")) line = line.replace(/^she\b/i, "You").replace(/\bhers\b/gi, "yours").replace(/\bher\b/gi, "your").replace(/\bshe\b/gi, "you")
  else line = line.replace(/^they\b/i, "You").replace(/\btheir\b/gi, "your").replace(/\bthem\b/gi, "you").replace(/\bthey\b/gi, "you")
  line = line.replace(/^You (\w+?)s\b/, (_all, verb: string) => `You ${verb}`)
  line = line.replace(/^You is\b/, "You are")
  return /^you\b/i.test(line) ? line : `You have not told the class this. ${line}`
}

function personalNote(player: ScenarioStudent | undefined, written: string, names: string[], place: string): string {
  const secret = player?.secret.trim() || ""
  if (secret && !caseSpoiler(secret, names, place)) return asYours(secret, player?.pronouns || "they/them")
  const clean = written.trim()
  if (clean && !caseSpoiler(clean, names, place)) return clean
  const likes = player?.bio?.likes?.trim()
  if (likes && likes !== "Quiet work" && !caseSpoiler(likes, names, place)) return `You like ${likes}, and you have not made a point of saying so.`
  return "You still have a small habit you have not mentioned to the class."
}

export function shownPlayerNote(scenario: Scenario): string {
  const player = scenario.students.find((student) => student.id === scenario.playerId)
  const names = [scenario.victimId, scenario.killerId].flatMap((id) => {
    const person = scenario.students.find((student) => student.id === id)
    if (!person) return []
    return [person.name, person.name.split(" ")[0]]
  })
  return personalNote(player, scenario.playerNote, names, scenario.bodyPlace)
}

export function storyIndex(chapter: number, day: number, phase: Phase): number {
  return PLAN.findIndex((slot) => slot.chapter === chapter && slot.day === day && slot.phase === phase)
}

export function retellScenario(
  current: Scenario,
  value: unknown,
  lock: { chapter: number; day: number; phase: Phase; victimLocked: boolean; foundIds: string[]; deaths: string[] },
): Scenario {
  const root = record(value)
  if (!root) throw new Error("The remaining case came back empty.")
  const known = new Set([...current.students.map((student) => student.id), "monokuma"])
  const alive = new Set(current.students.map((student) => student.id).filter((id) => !lock.deaths.includes(id)))
  const pick = (key: string, fallback: string) => {
    const id = slug(text(root[key], 16))
    return known.has(id) && id !== "monokuma" ? id : fallback
  }
  const playerId = current.playerId
  const victimId = lock.victimLocked ? current.victimId : pick("victimId", current.victimId)
  const killerId = pick("killerId", current.killerId)
  const herringA = pick("herringA", current.herringA)
  const herringB = pick("herringB", current.herringB)
  const roles = [playerId, victimId, killerId, herringA, herringB]
  if (new Set(roles).size !== 5 || !alive.has(killerId) || !alive.has(herringA) || !alive.has(herringB)) {
    throw new Error("The revised case needs a living culprit and two living red herrings.")
  }
  if (!lock.victimLocked && !alive.has(victimId)) throw new Error("The revised victim is already gone.")
  let here = storyIndex(lock.chapter, lock.day, lock.phase)
  if (here < 0) {
    const discovery = current.beats.findIndex((beat) => beat.phase === "discovery")
    here = lock.victimLocked && discovery > 0 ? discovery - 1 : current.beats.length
  }
  const oldMurder = current.beats.findIndex((beat) => beat.phase !== "execution" && beat.deaths.includes(current.victimId))
  const requested = text(root.murderAt, 16)
  let murderAt = normalizeMurder(requested) || (oldMurder >= 0 ? normalizeMurder(`${current.beats[oldMurder].day}-${current.beats[oldMurder].phase}`) : "") || "3-morning"
  if (lock.victimLocked && oldMurder >= 0) murderAt = `${current.beats[oldMurder].day}-${current.beats[oldMurder].phase}`
  let murderIndex = PLAN.findIndex((slot) => `${slot.day}-${slot.phase}` === murderAt)
  if (lock.victimLocked && murderIndex < 0 && oldMurder >= 0) murderIndex = oldMurder
  if (!lock.victimLocked && murderIndex <= here) {
    murderIndex = PLAN.findIndex((slot, index) => index > here && MURDER_AT.has(`${slot.day}-${slot.phase}`))
  }
  if (murderIndex < 0) throw new Error("The killing has nowhere left to move.")
  const when = murderAt.endsWith("motive") || PLAN[murderIndex]?.phase === "motive"
    ? "the afternoon, after the motive is revealed"
    : PLAN[murderIndex]?.phase === "morning"
      ? "the morning"
      : PLAN[murderIndex]?.phase === "free"
        ? "free time"
        : "the night"
  const line = (item: unknown, max: number): ScenarioLine | null => {
    const row = record(item)
    if (!row) return null
    const speakerId = slug(text(row.speakerId, 16))
    const said = text(row.text, max)
    if (!known.has(speakerId) || !said) return null
    return { speakerId, text: said }
  }
  const incoming = new Map<string, Record<string, unknown>>()
  for (const item of Array.isArray(root.beats) ? root.beats : []) {
    const row = record(item)
    if (!row) continue
    const day = Number(row.day)
    const phase = text(row.phase, 20)
    if (day && phase) incoming.set(`${day}-${phase}`, row)
  }
  const beats = current.beats.map((beat, index) => {
    if (index <= here) {
      if (!lock.victimLocked && index === oldMurder && index !== murderIndex) return { ...beat, deaths: [] }
      return beat
    }
    const row = incoming.get(`${beat.day}-${beat.phase}`)
    const publicFact = text(row?.publicFact, 360) || beat.publicFact
    const instruction = text(row?.instruction, 420) || beat.instruction
    const postRow = record(row?.post)
    const postAuthor = slug(text(postRow?.authorId, 16))
    const postBody = text(postRow?.body, 320)
    const post = known.has(postAuthor) && postBody
      ? { authorId: postAuthor, body: postBody, kind: KINDS.has(text(postRow?.kind, 20) as PostKind) ? (text(postRow?.kind, 20) as PostKind) : "notice" as PostKind }
      : beat.post
    const lines = (Array.isArray(row?.lines) ? row.lines : []).map((item) => line(item, 180)).filter((item): item is ScenarioLine => Boolean(item)).slice(0, 3)
    const dm = line(row?.dm, 180)
    const next: ScenarioBeat = {
      ...beat,
      publicFact,
      instruction,
      deaths: beat.phase === "execution" ? [killerId] : index === murderIndex ? [victimId] : [],
      post: beat.phase === "motive" && post?.authorId === "monokuma" ? { ...post, body: spokenMotive(post.body) } : post,
      lines: lines.length ? lines : beat.lines,
      dm: dm && dm.speakerId !== playerId ? dm : beat.dm,
    }
    if (index === murderIndex) {
      next.publicFact = `${publicFact} The killing is after the motive, during ${when}. The body has not been announced.`
      next.instruction = `${instruction} The murder happens during ${when}, after the motive. Nobody announces a body discovery. What the player already did still happened.`
    }
    if (index > murderIndex && beat.chapter === 1 && beat.phase !== "discovery" && beat.phase !== "investigation" && beat.phase !== "trial" && beat.phase !== "execution") {
      next.deaths = []
      next.instruction = `${next.instruction} The victim is already dead. People may find the body. There is no announcement until three people have found it.`
    }
    if (beat.phase === "discovery") {
      next.deaths = []
      next.post = { authorId: "monokuma", kind: "announcement", body: "A body has been discovered. The investigation begins now. Upupupu." }
      next.instruction = `${next.instruction} The announcement does not name who died or where. A finder may say so, or stay silent only when hiding it matters.`
    }
    return next
  })
  const kept = current.clues.filter((clue) => lock.foundIds.includes(clue.id))
  const fresh = readClues(root.clues).filter((clue) => !kept.some((item) => item.id === clue.id))
  const clues = [...kept, ...fresh].slice(0, 3)
  if (clues.length !== 3 || new Set(clues.map((clue) => clue.id)).size !== 3) throw new Error("The revised leads did not hold.")
  const confession = (Array.isArray(root.confession) ? root.confession : []).map((item) => text(item, 420)).filter((item) => item.length > 40).slice(0, 10)
  const bodyPlace = text(root.bodyPlace, 40)
  const place = bodyPlace.length >= 3 ? bodyPlace : current.bodyPlace
  const culprit = current.students.find((student) => student.id === killerId)?.name
  const victim = current.students.find((student) => student.id === victimId)?.name
  const voters = current.students.map((student) => student.id).filter((id) => id !== playerId && id !== victimId)
  const rest = voters.filter((id) => id !== killerId && id !== herringA && id !== herringB)
  if (rest.length < 11) throw new Error("The revised ballot could not be seated.")
  const ballot = [
    ...rest.slice(0, 6).map((from) => ({ from, choice: killerId })),
    { from: killerId, choice: herringA },
    { from: herringB, choice: herringA },
    ...rest.slice(6, 10).map((from) => ({ from, choice: herringA })),
    { from: herringA, choice: herringB },
    ...rest.slice(10).map((from) => ({ from, choice: herringB })),
  ]
  return {
    ...current,
    victimId,
    killerId,
    herringA,
    herringB,
    clues,
    beats,
    bodyPlace: place,
    how: text(root.how, 320) || current.how,
    execution: text(root.execution, 320) || current.execution,
    wrongHow: text(root.wrongHow, 320) || current.wrongHow,
    wrongExecution: text(root.wrongExecution, 320) || current.wrongExecution,
    confession: confession.length >= 6 ? confession : current.confession,
    killerMotive: text(root.killerMotive, 500) || current.killerMotive,
    trialLine: text(root.trialLine, 220) || current.trialLine,
    continuity: `${text(root.continuity, 900) || current.continuity} The killing happens after the motive, during ${when}. The body is in ${place}. It is not announced until three people have found it. Facts the player already caused stay true. Hidden from the class until the confession: the culprit is ${culprit}. The victim is ${victim}. The culprit's motive is: ${text(root.killerMotive, 500) || current.killerMotive || "the pressure of the announced motive"}. Red herrings are ${current.students.find((student) => student.id === herringA)?.name} and ${current.students.find((student) => student.id === herringB)?.name}. Do not reveal the culprit or that motive early.`,
    ballot,
  }
}

export function scenarioPeople(scenario: Scenario): Person[] {
  const icons = assignProfileIcons(scenario.students.map((student) => student.title))
  return scenario.students.map((student, index) => ({
    id: student.id,
    name: student.name,
    title: student.title,
    pronouns: student.pronouns,
    color: student.color,
    icon: icons[index] || student.icon,
    blurb: student.blurb,
    bio: student.bio,
  }))
}

export function scenarioClues(scenario: Scenario): Clue[] {
  return scenario.clues.map((clue) => ({ ...clue, test: clueTest(clue.keywords) }))
}

export const SCHOOL_RULES = [
  "Upupupu! Welcome to Hope's Peak, lucky student. I'm Monokuma, your adorable headmaster.",
  "The street doors are locked. This handbook is how you talk, post, and pass the time. If it isn't written down here, you haven't seen it.",
  "You can walk the school anywhere a door still opens. Night is for the dorms. Wandering after hours earns a punishment from me.",
  "Here's the big one. Kill a classmate and survive the class trial without getting caught, and you graduate. Get found out, and the punishment is yours.",
  "No violence against your headmaster. I don't die, and I don't forget.",
]

export function readRules(value: unknown): string[] {
  if (!Array.isArray(value)) return SCHOOL_RULES
  const lines = value.flatMap((item) => (typeof item === "string" && item.trim().length > 20 ? [item.trim().slice(0, 320)] : [])).slice(0, 8)
  return lines.length >= 3 ? lines : SCHOOL_RULES
}

export function systemThread(playerId: string, rules: string[], at = "Ch 1 · Day 1 · Morning", minute = 7 * 60 + 12): Thread {
  return {
    id: "system",
    kind: "side",
    title: "System",
    memberIds: ["monokuma", playerId],
    messages: rules.map((text, index) => ({ id: `system-${index + 1}`, speakerId: "monokuma", text, atLabel: at, minute })),
  }
}

export function ensureSystem(game: GameState): GameState {
  if (game.threads.some((thread) => thread.id === "system")) return game
  const rules = game.scenario?.rules?.length ? game.scenario.rules : SCHOOL_RULES
  const thread = systemThread(game.scenario?.playerId || "you", rules)
  const mainAt = game.threads.findIndex((item) => item.id === "main")
  const threads = [...game.threads]
  threads.splice(mainAt + 1, 0, thread)
  return { ...game, threads }
}

export function scenarioState(scenario: Scenario): GameState {
  const at = "Ch 1 · Day 1 · Morning"
  const people = scenarioPeople(scenario)
  const posts: Post[] = scenario.posts.map((post, index) => ({
    id: `seed-${index + 20}`,
    authorId: post.authorId,
    timeLabel: at,
    kind: post.kind,
    body: post.body,
    likes: [],
    comments: post.comments.map((comment, commentIndex) => ({
      id: `seed-c-${index}-${commentIndex}`,
      authorId: comment.authorId,
      text: comment.text,
      atLabel: at,
    })),
  }))
  const bonds: Bond[] = people.filter((person) => person.id !== scenario.playerId).map((person) => ({
    id: person.id,
    label: "Stranger",
    note: "You met this morning. You don't know each other yet.",
  }))
  return {
    chapter: 1,
    day: 1,
    phase: "morning",
    pass: 0,
    summary: scenario.summary,
    bonds,
    peers: [],
    readCounts: {},
    playedIntro: true,
    minute: 7 * 60 + 12,
    place: scenario.place,
    status: "Wary",
    outreachMinute: 7 * 60 + 12,
    casebook: scenario.casebook,
    deaths: [],
    posts,
    threads: [
      {
        id: "main",
        kind: "main",
        title: "Class Chat",
        memberIds: people.map((person) => person.id),
        messages: [],
      },
      systemThread(scenario.playerId, scenario.rules?.length ? scenario.rules : SCHOOL_RULES, at, 7 * 60 + 12),
    ],
    activeThreadId: "main",
    saved: [],
    notebook: [
      {
        id: "note-wake",
        kind: "event",
        text: scenario.notebook,
        atLabel: at,
        minute: 7 * 60 + 12,
        chapter: 1,
        day: 1,
      },
    ],
    actionForPass: 0,
    foundClues: [],
    bodyFinders: [],
    locations: assignLocations(people.map((person) => person.id), scenario.playerId, scenario.place, 1, "morning"),
    scenario,
  }
}

export function revealFor(scenario: Scenario | null | undefined, choiceId: string): TrialReveal {
  if (!scenario) return chapterOneReveal(choiceId)
  if (choiceId === scenario.killerId) {
    return { killer: true, how: scenario.how, execution: scenario.execution, confession: scenario.confession }
  }
  return { killer: false, how: scenario.wrongHow, execution: scenario.wrongExecution }
}

export function activePeople(): Person[] {
  return roster()
}
