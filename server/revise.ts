import { retellScenario, storyIndex, type Scenario } from "../src/scenario"
import type { Phase } from "../src/types"
import { geminiJson, isBusyError, isQuotaError } from "./gemini"

type ReviseState = {
  scenario: Scenario | null
  chapter: number
  day: number
  phase: Phase
  deaths: string[]
  casebook: string
  actions: string[]
  foundClues: string[]
}

const STOPPED = new Set(["trial", "execution"])

function brief(scenario: Scenario): string {
  const name = (id: string) => scenario.students.find((student) => student.id === id)?.name || id
  const murder = scenario.beats.find((beat) => beat.phase !== "execution" && beat.deaths.includes(scenario.victimId))
  return `Culprit id ${scenario.killerId} (${name(scenario.killerId)}). Victim id ${scenario.victimId} (${name(scenario.victimId)}). Red herrings ${scenario.herringA} (${name(scenario.herringA)}) and ${scenario.herringB} (${name(scenario.herringB)}). Body room: ${scenario.bodyPlace}. Planned time: day ${murder?.day || "?"} ${murder?.phase || "unknown"}. Method: ${scenario.how} Motive: ${scenario.killerMotive || "the announced motive, still too vague"}`
}

function ahead(scenario: Scenario, chapter: number, day: number, phase: Phase): string {
  let here = storyIndex(chapter, day, phase)
  if (here < 0) here = scenario.beats.findIndex((beat) => beat.phase === "discovery") - 1
  return scenario.beats
    .filter((beat, index) => index > here && beat.chapter === 1)
    .map((beat) => `${beat.day}-${beat.phase}`)
    .join(", ")
}

export async function maybeRevisePlot(state: ReviseState, event: string): Promise<Scenario | null> {
  const scenario = state.scenario
  if (!scenario || state.chapter > 1 || STOPPED.has(state.phase)) return null
  const happened = event.replace(/\s+/g, " ").trim()
  if (happened.length < 8) return null
  const victimLocked = state.deaths.includes(scenario.victimId)
  const slots = ahead(scenario, state.chapter, state.day, state.phase)
  if (!slots) return null
  const system = `You keep a hidden killing-game plan consistent with what the player already did. Return JSON only. Never write dialogue for the player to read.
Return {"keep":true} unless their action makes the planned murder impossible, gives a real alibi for that time and place, puts a witness where the murder would be seen, or removes the planned method. Meals, errands, greetings, and looking around are {"keep":true}.
If you change it, return {"keep":false,"victimId":"","killerId":"","herringA":"","herringB":"","murderAt":"","bodyPlace":"","how":"","killerMotive":"","execution":"","wrongHow":"","wrongExecution":"","trialLine":"","continuity":"","confession":["","","","","",""],"clues":[{"id":"","lead":"","prompt":"","keywords":["",""],"place":"","outcome":"","fact":""}],"beats":[{"day":1,"phase":"night","publicFact":"","instruction":"","post":{"authorId":"","kind":"notice","body":""},"lines":[{"speakerId":"","text":""}],"dm":{"speakerId":"","text":""}}]}
Ids stay the same students. murderAt is one of ${slots}. The murder stays after the motive. If the victim is already dead, keep that victimId and do not move the murder. If the player is protecting the planned victim, choose another living student or a later slot. Clues length 3. Each clue is something a person can see or test, never a note or a file, and together they prove the culprit and retire both red herrings. killerMotive is the culprit's specific reason, tied to what the motive threatened, offered, or exposed. confession is 6 to 8 first-person sentences covering the steps and that reason. beats covers only the slots still ahead: ${slots}. Do not contradict the notebook or the casebook. Do not reveal the culprit in a publicFact.`
  const user = `Hidden plan, never shown to the player:
${brief(scenario)}

Clock: chapter ${state.chapter}, day ${state.day}, ${state.phase}.
Casebook, already true:
${state.casebook || "- nothing"}
Notebook, already happened:
${state.actions.length ? state.actions.map((action) => `- ${action}`).join("\n") : "- none"}
What just happened:
${happened}
${victimLocked ? "The victim is already dead. Keep that victim." : "The victim is still alive, so the killing can still move."}`
  try {
    const judged = await geminiJson(system, user, 6000)
    const record = judged && typeof judged === "object" ? (judged as Record<string, unknown>) : null
    if (!record || record.keep !== false) return null
    return retellScenario(scenario, judged, {
      chapter: state.chapter,
      day: state.day,
      phase: state.phase,
      victimLocked,
      foundIds: state.foundClues,
      deaths: state.deaths,
    })
  } catch (error) {
    if (isBusyError(error) || isQuotaError(error) || (error instanceof Error && error.message === "NO_KEY")) return null
    return null
  }
}
