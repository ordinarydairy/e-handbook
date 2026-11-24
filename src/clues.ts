export const CLUE_GOAL = 3

export type Clue = {
  id: string
  lead: string
  prompt: string
  test: RegExp
  place: string
  outcome: string
  fact: string
}

export const INVESTIGATION_CLUES: Clue[] = [
  {
    id: "hose",
    lead: "The equipment cage and the dryer hose",
    prompt: "Check the cage under the stands and the hose in the vent.",
    test: /cage|hose|vent|dryer|laundry|tag|fitting|cart/i,
    place: "Gym storage",
    outcome:
      "The cage under the stands was still latched from the outside. A dryer hose ran into the vent, and the cloth tag on the fitting was from the infirmary laundry basket, not the gym's spare bin. Kenzo said the fitting had been seated after the afternoon, because the dust under it was clean.",
    fact: "The dryer hose in the cage has an infirmary laundry tag, and it was seated after the afternoon.",
  },
  {
    id: "book",
    lead: "The infirmary sign-in book",
    prompt: "Read the night sign-in and the page under it.",
    test: /infirmary|sign-?in|nurse|book|carbon|page|chart|clearance/i,
    place: "Infirmary",
    outcome:
      "The infirmary book lists Tetsu at 10:40, in Fuyumi's handwriting. The carbon under that line is blank, so the page was written without him there. Rei checked the cabinet log: no one took a treatment at that hour.",
    fact: "Tetsu's 10:40 infirmary sign-in is in Fuyumi's handwriting, and the carbon copy is blank.",
  },
  {
    id: "camera",
    lead: "The hall camera and the pool sheet",
    prompt: "Compare the hall camera with the pool sign-out.",
    test: /camera|pool|sign-?out|footprint|lane|hall|swim|tape|recording/i,
    place: "Main hall",
    outcome:
      "The pool sheet signs Kosei out at 8:10. The hall camera shows Fuyumi pushing a laundry cart toward the gym at 10:22, and Tetsu walking in at 10:31. Nobody else uses that hall until morning. The wet footprints stop at the gym doors and are dry by the time of the cart.",
    fact: "Kosei left the pool at 8:10. The hall camera shows Fuyumi's cart at 10:22 and Tetsu at 10:31, and no one else.",
  },
]

export function clueTest(keywords: string[]): RegExp {
  const parts = keywords.map((word) => word.trim()).filter((word) => word.length > 1).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  return new RegExp(parts.join("|") || "a^", "i")
}

export function matchClue(clues: Clue[], text: string, found: string[]): Clue | undefined {
  const have = new Set(found)
  return clues.find((clue) => !have.has(clue.id) && clue.test.test(text))
}

export function missingClues(clues: Clue[], found: string[]): string[] {
  const have = new Set(found)
  return clues.filter((clue) => !have.has(clue.id)).map((clue) => clue.id)
}

const FACT_SKIP = new Set(["there", "their", "about", "after", "before", "which", "while", "where", "still", "other", "someone", "nobody"])

export function cluesHeard(clues: Clue[], text: string, found: string[]): Clue[] {
  const have = new Set(found)
  const hay = text.toLowerCase()
  return clues.filter((clue) => {
    if (have.has(clue.id)) return false
    const words = clue.fact.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 4 && !FACT_SKIP.has(word))
    const hits = new Set(words.filter((word) => hay.includes(word)))
    return hits.size >= 3
  })
}

let activeClues: Clue[] | null = null

export function installClues(clues: Clue[] | null) {
  activeClues = clues
}

export function currentClues(): Clue[] {
  return activeClues || INVESTIGATION_CLUES
}

export function clueByText(text: string, found: string[]): Clue | undefined {
  return matchClue(INVESTIGATION_CLUES, text, found)
}

export function missingClueIds(found: string[]): string[] {
  return missingClues(INVESTIGATION_CLUES, found)
}
