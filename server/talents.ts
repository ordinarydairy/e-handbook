const ROLES = new Set([
  "player", "maker", "designer", "artist", "expert", "specialist", "master", "keeper", "trainer", "writer",
  "operator", "scientist", "engineer", "performer", "fighter", "dancer", "singer", "cook", "chef", "worker",
  "man", "woman", "person", "student", "pro", "professional", "champion", "coach", "teacher", "instructor",
  "analyst", "technician", "consultant", "manager", "director", "critic", "dealer", "restorer", "therapist",
  "researcher", "scholar", "painter", "musician", "collector", "officer", "agent", "hunter", "racer", "rider",
  "driver", "pilot", "builder", "creator", "producer", "editor", "developer", "programmer", "coder", "gamer",
  "star", "idol", "model", "host", "judge", "referee", "commentator", "reporter", "journalist", "photographer",
  "filmmaker", "actor", "actress", "doctor", "nurse", "surgeon",
])

let source = ""
let TALENTS: string[] | null = null

export function setTalentSource(text: string) {
  source = text
  TALENTS = null
}

function loadTalents(): string[] {
  const seen = new Set<string>()
  const talents: string[] = []
  for (const line of source.split(/\n/)) {
    const name = line.trim().replace(/\s+/g, " ")
    if (name.length < 3 || name.length > 60 || /[?.]/.test(name) || !/[a-z]/i.test(name)) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    talents.push(name)
  }
  return talents
}

function talentPool(): string[] {
  if (!TALENTS) TALENTS = loadTalents()
  return TALENTS
}

export function formatTalent(name: string): string {
  const clean = name.replace(/^ultimate\s+/i, "").replace(/\s+/g, " ").trim()
  return clean ? `Ultimate ${clean}` : ""
}

function plain(title: string): string {
  return title.replace(/^ultimate\s+/i, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim()
}

function stemWord(word: string): string {
  let value = word.toLowerCase().replace(/[^a-z0-9]/g, "")
  if (!value || /[0-9]/.test(value)) return value
  for (const suffix of ["resses", "ress", "esses", "ess", "ists", "ist", "ians", "ian", "ings", "ing", "ers", "er", "ors", "or", "ies", "s"]) {
    if (value.length - suffix.length >= 3 && value.endsWith(suffix)) {
      value = value.slice(0, -suffix.length)
      if (suffix === "ies") value += "y"
      break
    }
  }
  return value
}

function content(title: string): string[] {
  const stems = plain(title).split(" ").map(stemWord).filter((word) => word.length > 1)
  const core = stems.filter((word) => !ROLES.has(word))
  return core.length ? core : stems
}

function distance(left: string, right: string): number {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let i = 1; i <= left.length; i++) {
    let previous = row[0]
    row[0] = i
    for (let j = 1; j <= right.length; j++) {
      const next = row[j]
      row[j] = left[i - 1] === right[j - 1] ? previous : Math.min(previous, row[j], row[j - 1]) + 1
      previous = next
    }
  }
  return row[right.length]
}

export function tooSimilar(left: string, right: string): boolean {
  const a = plain(left)
  const b = plain(right)
  if (!a || !b) return false
  if (a === b) return true
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a]
  if (shorter.length >= 4 && new RegExp(`(?:^| )${shorter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?: |$)`).test(longer)) return true
  const leftTokens = content(left)
  const rightTokens = content(right)
  const [small, big] = leftTokens.length <= rightTokens.length ? [leftTokens, rightTokens] : [rightTokens, leftTokens]
  if (small.length && small.every((token) => big.includes(token))) return true
  const shared = leftTokens.filter((token) => token.length >= 4 && rightTokens.includes(token))
  if (shared.length && leftTokens.length <= 2 && rightTokens.length <= 2) return true
  if (leftTokens.length === 1 && rightTokens.length === 1) {
    const [one, two] = leftTokens[0].length <= rightTokens[0].length ? [leftTokens[0], rightTokens[0]] : [rightTokens[0], leftTokens[0]]
    if (one.length >= 4 && two.startsWith(one) && two.length - one.length <= 3) return true
    if (one.length >= 5 && two.length >= 5 && distance(one, two) <= 2) return true
  }
  return false
}

export function pickTalents(count = 16, avoid: string[] = []): string[] {
  const pool = [...talentPool()]
  for (let index = pool.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1))
    const current = pool[index]
    pool[index] = pool[swap]
    pool[swap] = current
  }
  const chosen: string[] = []
  for (const talent of pool) {
    if (avoid.some((other) => tooSimilar(talent, other)) || chosen.some((other) => tooSimilar(talent, other))) continue
    chosen.push(formatTalent(talent))
    if (chosen.length === count) return chosen
  }
  throw new Error("Could not seat 16 different talents.")
}

export function applyTalents(value: unknown, talents: readonly string[]): void {
  const root = value && typeof value === "object" ? (value as { students?: unknown }) : null
  const students = Array.isArray(root?.students) ? root.students : []
  const used = new Set<number>()
  const assigned: (string | null)[] = students.map(() => null)
  students.forEach((item, index) => {
    const written = item && typeof item === "object" && typeof (item as { title?: unknown }).title === "string" ? (item as { title: string }).title : ""
    const match = talents.findIndex((talent, talentIndex) => !used.has(talentIndex) && (plain(written) === plain(talent) || tooSimilar(written, talent)))
    if (match < 0) return
    used.add(match)
    assigned[index] = talents[match]
  })
  const leftover = talents.filter((_, index) => !used.has(index))
  let spare = 0
  students.forEach((item, index) => {
    if (!item || typeof item !== "object") return
    const title = assigned[index] || leftover[spare++] || talents[index % talents.length]
    ;(item as { title: string }).title = title
  })
}
