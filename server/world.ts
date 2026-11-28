import { clueTest, INVESTIGATION_CLUES, type Clue } from "../src/clues"
import { HOST, PEOPLE, PLAYER_ID, personById } from "../src/people"
import type { Scenario } from "../src/scenario"
import type { Person } from "../src/types"
import { CHAPTER_ONE_BALLOT, VOICES, continuityNote, nextBeat, type Beat, type Voice } from "./plot"

export type World = {
  people: Person[]
  playerId: string
  playerName: string
  first: string
  subject: string
  objectPronoun: string
  possessive: string
  subjectCap: string
  possessiveCap: string
  known: Set<string>
  voices: Record<string, Voice>
  clues: Clue[]
  ballot: { from: string; choice: string }[]
  continuity: string
  trialLine: string
  beats: Beat[] | null
}

function grammar(pronouns: string): Pick<World, "subject" | "objectPronoun" | "possessive" | "subjectCap" | "possessiveCap"> {
  if (pronouns.startsWith("they")) return { subject: "they", objectPronoun: "them", possessive: "their", subjectCap: "They", possessiveCap: "Their" }
  if (pronouns.startsWith("he")) return { subject: "he", objectPronoun: "him", possessive: "his", subjectCap: "He", possessiveCap: "His" }
  return { subject: "she", objectPronoun: "her", possessive: "her", subjectCap: "She", possessiveCap: "Her" }
}

export function worldFor(scenario: Scenario | null | undefined): World {
  if (!scenario) {
    const player = personById(PLAYER_ID)
    return {
      people: PEOPLE,
      playerId: PLAYER_ID,
      playerName: player?.name || "Suzu Kanda",
      first: player?.name.split(" ")[0] || "Suzu",
      ...grammar(player?.pronouns || "she/her"),
      known: new Set([...PEOPLE.map((person) => person.id), "monokuma"]),
      voices: VOICES,
      clues: INVESTIGATION_CLUES,
      ballot: CHAPTER_ONE_BALLOT,
      continuity: continuityNote(),
      trialLine: "Bolts are in. This chat is the trial. Use the notes you already took. The vote stays shut. Upupupu!",
      beats: null,
    }
  }
  const people = scenario.students.map((student) => ({
    id: student.id,
    name: student.name,
    title: student.title,
    pronouns: student.pronouns,
    color: student.color,
    icon: student.icon,
    blurb: student.blurb,
    bio: student.bio,
  }))
  const player = people.find((person) => person.id === scenario.playerId) || people[0]
  const voices: Record<string, Voice> = {}
  for (const student of scenario.students) {
    voices[student.id] = {
      personality: `${student.trope}. ${student.personality}`.trim(),
      speech: student.speech,
      secret: student.secret,
    }
  }
  const beats: Beat[] = scenario.beats.map((beat) => ({
    chapter: beat.chapter,
    day: beat.day,
    phase: beat.phase,
    publicFact: beat.publicFact,
    deaths: beat.deaths,
    instruction: beat.instruction,
    fallbackPost: beat.post ? { authorId: beat.post.authorId, body: beat.post.body, kind: beat.post.kind } : undefined,
    fallbackChat: beat.lines,
    fallbackDm: beat.dm,
    ensureSide: beat.side,
  }))
  return {
    people,
    playerId: player.id,
    playerName: player.name,
    first: player.name.split(" ")[0] || "You",
    ...grammar(player.pronouns),
    known: new Set([...people.map((person) => person.id), "monokuma"]),
    voices,
    clues: scenario.clues.map((clue) => ({ ...clue, test: clueTest(clue.keywords) })),
    ballot: scenario.ballot,
    continuity: scenario.continuity,
    trialLine: scenario.trialLine,
    beats,
  }
}

export function personFrom(world: World, id: string): Person | undefined {
  return world.people.find((person) => person.id === id) || (id === "monokuma" ? HOST : undefined)
}

function nextLife(day: number, phase: Beat["phase"]): { day: number; phase: Beat["phase"] } {
  if (phase === "morning") return { day, phase: "free" }
  if (phase === "free") return { day, phase: "afternoon" }
  if (phase === "afternoon") return { day, phase: "evening" }
  if (phase === "evening" || phase === "motive") return { day, phase: "night" }
  return { day: day + 1, phase: "morning" }
}

export function beatAfter(world: World, chapter: number, day: number, phase: Beat["phase"], deaths: string[], foundBodies = 0): Beat {
  if (!world.beats) return nextBeat(chapter, day, phase, deaths)
  const beats = world.beats
  const index = beats.findIndex((beat) => beat.chapter === chapter && beat.day === day && beat.phase === phase)
  if (chapter === 1 && day === 1 && phase === "morning") return beats[0]
  const murderIndex = beats.findIndex((beat) => beat.deaths.length > 0 && beat.phase !== "execution")
  const investigationIndex = beats.findIndex((beat) => beat.chapter === 1 && beat.phase === "investigation")
  const investigation = investigationIndex >= 0 ? beats[investigationIndex] : undefined
  const next = index >= 0 ? beats[index + 1] : undefined
  const afterMurder = murderIndex >= 0 && index >= murderIndex
  if (afterMurder && foundBodies >= 3 && investigation && index < investigationIndex) return investigation
  const discoveryDay = beats.find((beat) => beat.chapter === 1 && beat.phase === "discovery")?.day ?? 4
  if (afterMurder && foundBodies < 3 && phase !== "discovery" && phase !== "investigation" && phase !== "trial" && phase !== "execution" && next && (next.phase === "investigation" || next.phase === "trial")) {
    const life = nextLife(day, phase)
    if (life.day > discoveryDay) return beats.find((beat) => beat.chapter === 1 && beat.phase === "discovery") || next
    const hold = beats[index] || beats[murderIndex]
    return {
      ...hold,
      chapter: 1,
      day: life.day,
      phase: life.phase,
      deaths: [],
      publicFact: "The body has not been announced. Fewer than three people have found it.",
      instruction: "The victim is already dead. Time has moved on. People may find the body. Do not announce a body discovery, and do not start the investigation.",
      fallbackPost: undefined,
      fallbackChat: undefined,
      fallbackDm: undefined,
      ensureSide: undefined,
    }
  }
  if (next) return next
  return nextBeat(chapter, day, phase, deaths)
}
