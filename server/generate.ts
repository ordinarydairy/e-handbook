import { geminiJson } from "./gemini"
import { applyTalents, pickTalents } from "./talents"
import { bannedCastText, buildScenario, SCENARIO_ICONS, type Scenario } from "../src/scenario"

export async function generateScenario(): Promise<Scenario> {
  const talents = pickTalents(16)
  const roster = talents.map((talent, index) => `${index + 1}. ${talent}`).join("\n")
  const system = `You invent one original killing-game chapter for Hope's Peak Academy. Japanese high-school students with Ultimate talents. Monokuma is the headmaster. Return JSON only.
This must be a new case. Do not reuse banned people, methods, or lines.
Banned: ${bannedCastText()}
Invent a new murder method for this class. It can be anything that fits these people and this school. Do not copy a method from another case, and do not use the banned ones.
Sixteen students. One is the player. One is the victim, killed only after the motive, at whatever time of day murderAt names, and not announced until three people have found the body. One is the culprit. Two other students are red herrings with innocent explanations. Dialogue before the murder must not reveal the death or the culprit. The victim is alive through the motive announcement. The killing is only in a later phase, after time has passed.
The 16 talents are already chosen. Assign them in the listed order, one student each, and write each title exactly. Do not invent a talent or swap in a similar craft.
${roster}
Every student needs a distinct speech habit and a trope that is not "the quiet one who notices details."
Write real chat lines. No "I don't remember the door." No talent listed as the whole message.`
  const user = `Return this JSON shape. ids are lowercase given names, including two-letter names, and they stay unique.
{"students":[{"id":"","name":"Given Family","title":"Ultimate Talent","pronouns":"she/her","icon":"${SCENARIO_ICONS[0]}","blurb":"","personality":"","speech":"","secret":"","trope":"","birthday":"","height":"","hometown":"","likes":"","dislikes":""}],"playerId":"","victimId":"","killerId":"","herringA":"","herringB":"","playerNote":"","summary":"","casebook":"","notebook":"","place":"","bodyPlace":"","murderAt":"3-morning","intro":[{"speakerId":"","text":""}],"posts":[{"authorId":"","kind":"announcement","body":"","comments":[{"speakerId":"","text":""}]}],"clues":[{"id":"","lead":"","prompt":"","keywords":["",""],"place":"","outcome":"","fact":""}],"continuity":"","how":"","execution":"","wrongHow":"","wrongExecution":"","confession":["","","","","",""],"trialLine":"","beats":[{"publicFact":"","instruction":"","post":{"authorId":"","kind":"notice","body":""},"lines":[{"speakerId":"","text":""}],"dm":{"speakerId":"","text":""},"sideText":""}]}
students length 16, in the same order as the talent list. ids are lowercase given names, including short ones such as yo. pronouns only she/her, he/him, or they/them. Leave icon as an empty string. A portrait is chosen from the talent.
intro has at least 16 lines, includes monokuma, and uses the new students' voices. posts length 3. The intro, the three posts, the summary, the casebook, and the notebook are the first morning. Everyone is alive. Do not announce a body, a death, or a murder there. clues length 3, and each clue needs its own id made of letters, such as latch, badge, and tray. Do not number them clue1, clue2, and clue3. Each clue needs a lead, an outcome, a fact, and at least two concrete keywords. The three facts together prove the culprit and retire both red herrings.
confession is an array of 6 to 8 strings. Each string is one first-person sentence from the culprit, at least 50 characters, in order, naming the hours and the evidence. Do not put the whole confession in one string. execution is stylized and not graphic.
beats length 13, in this order: free time day 1, night day 1, morning day 2, motive day 2, night day 2, morning day 3, free time day 3, night day 3, discovery day 3, investigation day 3, trial day 3, execution day 3, chapter 2 morning.
murderAt is one of 2-night, 3-morning, 3-free, or 3-night. It cannot be the motive phase. The motive beat is only Monokuma announcing the motive. If the killing is the next thing that happens, it is the night after the motive, once time has passed. The murder may be that night, the next morning, free time, or the next night. No earlier beat may contain a death, a body, or a murder. The murder beat kills the victim and nobody announces it. Later ordinary beats are people living around an unannounced body. The discovery post is Monokuma's announcement and is not used until three people have found the body. It is never announced in the room the player is standing in unless the player is one of the people who found the body. Investigation and the trial then happen at that same time of day.
bodyPlace is the room where the body lies.
Discovery and execution posts may name the victim or culprit. Earlier beats must not.
Motive is not a file read at dawn and not a secret paycheck.`
  let last = "Gemini could not finish a new class."
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const parsed = await geminiJson(system, attempt ? `${user}\n\nThe last draft failed: ${last}\nReturn a corrected JSON object only.` : user, 16000)
      applyTalents(parsed, talents)
      return buildScenario(parsed)
    } catch (error) {
      last = error instanceof Error ? error.message : last
      if (last === "BUSY" || last === "NO_KEY" || last === "QUOTA") throw error
    }
  }
  throw new Error(last)
}
