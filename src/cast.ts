export type SeatDraft = { name: string; talent: string; pronouns: string }

export type CastBrief = { protagonist: SeatDraft; classmates: SeatDraft[] }

export type LockedSeat = { name: string; given: string; talent: string; pronouns: string }

const PRONOUNS = new Set(["she/her", "he/him", "they/them"])

export function blankSeat(): SeatDraft {
  return { name: "", talent: "", pronouns: "" }
}

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""
}

export function readSeat(value: unknown): SeatDraft {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {}
  const pronouns = clip(row.pronouns, 16)
  return {
    name: clip(row.name, 40),
    talent: clip(row.talent, 48),
    pronouns: PRONOUNS.has(pronouns) ? pronouns : "",
  }
}

export function readCast(value: unknown): CastBrief | null {
  if (!value || typeof value !== "object") return null
  const row = value as Record<string, unknown>
  const protagonist = readSeat(row.protagonist)
  const classmates = (Array.isArray(row.classmates) ? row.classmates : []).map(readSeat).filter((seat) => seat.name || seat.talent || seat.pronouns).slice(0, 15)
  if (!protagonist.name && !protagonist.talent && !protagonist.pronouns && !classmates.length) return null
  return { protagonist, classmates }
}

function titleWord(word: string): string {
  const clean = word.replace(/[^A-Za-z0-9&/+.'’+-]/g, "")
  if (!clean) return ""
  return clean[0].toUpperCase() + clean.slice(1).toLowerCase()
}

export function lockSeats(brief: CastBrief): { error: string; seats: LockedSeat[] } {
  const rows = [brief.protagonist, ...brief.classmates].slice(0, 16)
  const seats: LockedSeat[] = []
  for (const row of rows) {
    const words = row.name.split(/\s+/).filter(Boolean).slice(0, 2).map(titleWord).filter(Boolean)
    if (words.some((word) => !/^[A-Z][a-z]+$/.test(word))) return { error: `"${row.name}" needs a given name, or a given name and a family name.`, seats: [] }
    const talentBody = row.talent.replace(/^ultimate\s+/i, "").replace(/\s+/g, " ").trim()
    if (talentBody && (talentBody.length < 2 || talentBody.length > 40 || /[^A-Za-z0-9&/+.'’ -]/.test(talentBody))) {
      return { error: `"${row.talent}" needs to be an ultimate, like Nurse or Figure Skater.`, seats: [] }
    }
    const talent = talentBody
      ? `Ultimate ${talentBody.split(" ").map((word) => (word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : "")).join(" ")}`
      : ""
    seats.push({
      name: words.length === 2 ? words.join(" ") : "",
      given: words[0] || "",
      talent,
      pronouns: PRONOUNS.has(row.pronouns) ? row.pronouns : "",
    })
  }
  while (seats.length < 16) seats.push({ name: "", given: "", talent: "", pronouns: "" })
  const talents = seats.map((seat) => seat.talent.toLowerCase()).filter(Boolean)
  if (new Set(talents).size !== talents.length) return { error: "Two ultimates match. Change one, or leave it blank.", seats: [] }
  return { error: "", seats }
}
