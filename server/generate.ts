import { geminiJson } from "./gemini"
import { applyTalents, pickTalents, tooSimilar } from "./talents"
import { lockSeats, type CastBrief, type LockedSeat } from "../src/cast"
import { bannedCastText, buildScenario, SCENARIO_ICONS, type Scenario } from "../src/scenario"

function sameTalent(left: string, right: string): boolean {
  return left.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === right.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
}

function seatLine(seat: LockedSeat, talent: string, index: number): string {
  const who = index === 0 ? "Protagonist, and the player." : "Classmate."
  const name = seat.name ? `Name exactly "${seat.name}".` : seat.given ? `Given name "${seat.given}". Add a family name.` : "Invent a two-part name, Given Family."
  const pronouns = seat.pronouns ? `Pronouns exactly ${seat.pronouns}.` : "Choose pronouns: she/her, he/him, or they/them."
  return `${index + 1}. ${who} ${name} Talent exactly "${talent}". ${pronouns}`
}

function forceCast(parsed: unknown, seats: LockedSeat[], talents: string[]) {
  const root = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null
  const students = root && Array.isArray(root.students) ? root.students : []
  seats.forEach((seat, index) => {
    const row = students[index]
    if (!row || typeof row !== "object") return
    const student = row as Record<string, unknown>
    student.title = talents[index]
    if (seat.name) student.name = seat.name
    if (seat.pronouns) student.pronouns = seat.pronouns
  })
  const first = students[0] && typeof students[0] === "object" ? (students[0] as { name?: unknown }).name : ""
  const given = typeof first === "string" ? first.split(" ")[0].toLowerCase().replace(/[^a-z]/g, "") : ""
  if (root && given) root.playerId = given
}

function heldCast(scenario: Scenario, seats: LockedSeat[], talents: string[]) {
  if (scenario.playerId !== scenario.students[0]?.id) throw new Error("The first student has to be the protagonist.")
  seats.forEach((seat, index) => {
    const student = scenario.students[index]
    if (!student || !sameTalent(student.title, talents[index])) throw new Error(`Keep ${talents[index]} on student ${index + 1}.`)
    if (seat.name && student.name !== seat.name) throw new Error(`Keep the name ${seat.name}.`)
    if (seat.given && student.name.split(" ")[0] !== seat.given) throw new Error(`Keep the given name ${seat.given}.`)
    if (seat.pronouns && student.pronouns !== seat.pronouns) throw new Error(`Keep the pronouns for ${student.name}.`)
  })
}

export async function generateScenario(brief?: CastBrief | null): Promise<Scenario> {
  const locked = brief ? lockSeats(brief) : { error: "", seats: [] as LockedSeat[] }
  if (locked.error) throw new Error(locked.error)
  const seats = locked.seats
  const specified = seats.map((seat) => seat.talent).filter(Boolean)
  for (let index = 0; index < specified.length; index++) {
    for (let other = index + 1; other < specified.length; other++) {
      if (tooSimilar(specified[index], specified[other])) throw new Error(`${specified[index]} and ${specified[other]} are too close. Change one, or leave it blank.`)
    }
  }
  const open = seats.length ? seats.filter((seat) => !seat.talent).length : 16
  const picked = open ? pickTalents(open, specified) : []
  let spare = 0
  const talents = seats.length ? seats.map((seat) => seat.talent || picked[spare++] || "") : picked
  const roster = seats.length ? seats.map((seat, index) => seatLine(seat, talents[index], index)).join("\n") : talents.map((talent, index) => `${index + 1}. ${talent}`).join("\n")
  const talentRule = seats.length
    ? `The class is seated in this order. Student 1 is the protagonist. playerId is that student's id. Copy every exact name, talent, and pronoun. Invent a two-part name or pronouns only where the line says to. Write each talent exactly.\n${roster}`
    : `The 16 talents are already chosen. Assign them in the listed order, one student each, and write each title exactly. Do not invent a talent or swap in a similar craft.\n${roster}`
  const system = `You invent one original killing-game chapter for Hope's Peak Academy. Japanese high-school students with Ultimate talents. Monokuma is the headmaster. Return JSON only.
This must be a new case. Do not reuse banned people, methods, or lines.
Banned: ${bannedCastText()}
Invent a new murder method for this class. It can be anything that fits these people and this school. Do not copy a method from another case, and do not use the banned ones.
Sixteen students. One is the player. One is the victim, killed only after Monokuma has announced the motive, at whatever time of day murderAt names, and not announced until three people have found the body. The method has to come out of that motive: the culprit kills because of what the motive threatens, offers, or exposes. One is the culprit. Two other students are red herrings with innocent explanations. Dialogue before the murder must not reveal the death or the culprit. The victim is alive through the motive announcement. Nobody is missing or unreachable before that announcement. The killing is one or two days after the motive, never the same day. The body is announced by the end of that second day. Monokuma never names the victim, the room, or the method before the official body announcement.
${talentRule}
Every student needs a distinct personality and a trope that is not "the quiet one who notices details." personality is how they treat other people, in one sentence, and it may clash with the talent. A sprinter can be timid. A nurse can be careless. trope is a social role, not a restatement of the talent. speech is how they text: short, rambling, polite, sarcastic, stiff, or warm. One sentence. It is not a catchphrase, a greeting, a metaphor, or words from the talent.
The player's secret is a small personal thing: a habit, a crush, an embarrassment, or a white lie. It does not mention the murder, the victim, the culprit, a clue, or the motive. playerNote is that same fact in second person and starts with "You". Other students' secrets may touch an alibi, and those stay hidden.
Write real chat lines in ordinary words. No "I don't remember the door." No talent listed as the whole message. Students do not speak in talent analogies. A musician does not call a feeling a chord. An athlete does not call a plan a lap. Mention the talent only when someone is actually doing that activity. At least half the class should feel unlike the stereotype of their title.`
  const user = `Return this JSON shape. ids are lowercase given names, including two-letter names, and they stay unique.
{"students":[{"id":"","name":"Given Family","title":"Ultimate Talent","pronouns":"she/her","icon":"${SCENARIO_ICONS[0]}","blurb":"","personality":"","speech":"","secret":"","trope":"","birthday":"","height":"","hometown":"","likes":"","dislikes":""}],"playerId":"","victimId":"","killerId":"","herringA":"","herringB":"","playerNote":"","summary":"","casebook":"","notebook":"","place":"","bodyPlace":"","murderAt":"3-morning","rules":["","","",""],"intro":[{"speakerId":"","text":""}],"posts":[{"authorId":"","kind":"announcement","body":"","comments":[{"speakerId":"","text":""}]}],"clues":[{"id":"","lead":"","prompt":"","keywords":["",""],"place":"","outcome":"","fact":""}],"continuity":"","how":"","killerMotive":"","execution":"","wrongHow":"","wrongExecution":"","confession":["","","","","",""],"trialLine":"","beats":[{"publicFact":"","instruction":"","post":{"authorId":"","kind":"notice","body":""},"lines":[{"speakerId":"","text":""}],"dm":{"speakerId":"","text":""},"sideText":""}]}
students length 16, in the same order as the talent list. ids are lowercase given names, including short ones such as yo. pronouns only she/her, he/him, or they/them. Leave icon as an empty string. A portrait is chosen from the talent.
rules is 4 to 6 strings. Monokuma sends them in the System chat on the first morning, in his own voice, with upupupu. They introduce the locked street doors, the handbook, nighttime in the dorms, and the class-trial graduation rule. No victim and no method.
intro has at least 24 lines and is one class conversation on the first morning. Students answer each other. At least six lines are a direct reply to something another student just said. If a student tells someone to look or check something, the next line from that student describes how it looks and what state it is in, in their own voice. Do not use a note, a file, a diary, or a document. Monokuma speaks once. posts length 3, and each post has two comments from other students reacting to it. The intro, the three posts, the summary, the casebook, and the notebook are the first morning. Everyone is alive. Do not announce a body, a death, or a murder there. clues length 3, and each clue needs its own id made of letters, such as latch, badge, and tray. Do not number them clue1, clue2, and clue3. Each clue is a physical thing someone can see or a test they can do in a room. It is not a note, a file, a log, or a written explanation. Each clue needs a lead, an outcome, a fact, and at least two concrete keywords. The fact states only what that observation shows. The three facts together prove the culprit and retire both red herrings, without stating a cause nobody could see.
killerMotive is two or three sentences. It is the culprit's own reason, and it has to be specific: what Monokuma's motive threatened, offered, or exposed, what the culprit stood to lose or gain, and why this victim. It is not a vague grudge.
confession is an array of 6 to 8 strings. Each string is one first-person sentence from the culprit, at least 50 characters. In order, the sentences cover the hour, the physical steps of the murder, the object or place used, and the motive in the culprit's own words. Do not put the whole confession in one string. Do not have them learn the method from a note. execution is stylized and not graphic.
beats length 16, in this order: free time day 1, afternoon day 1, evening day 1, night day 1, morning day 2, motive day 2, night day 2, morning day 3, free time day 3, night day 3, morning day 4, discovery day 4, investigation day 4, trial day 4, execution day 4, chapter 2 morning.
Day 1 has four slices after morning so time does not jump from 10am to 10pm: free time, afternoon, evening, then night. Each of those four beats is students getting to know each other. publicFact is one ordinary thing from that part of the day. lines are three class-chat texts, and the second or third answers the first. dm is a different student each time, texting the player one personal thing. No danger, no motive, no body, and nobody missing on day 1. Across the whole case, a student does not repeat a phrase, a pet word, or a paraphrase of their own earlier line.
murderAt is one of 3-morning, 3-free, 3-night, or 4-morning. The motive is day 2. The killing is the next day, or the morning two days later. It is not the motive, and it is not the night of the motive. The motive beat post is Monokuma saying the motive in his own voice. He states the threat, the offer, or the exposure. He does not say that he announced a motive, and post.body does not begin with "Monokuma announced." publicFact may summarize those terms for the record. Nobody dies during that announcement or that night, and nobody is missing yet. The murder method has to follow from that motive. No earlier beat may contain a death, a body, a disappearance, or a murder. The murder beat kills the victim and nobody announces it. Later ordinary beats, still within those two days, are people living around an unannounced body. The discovery post is on day 4, the second day after the motive. It is Monokuma's announcement and can arrive sooner if three people have found the body. It does not wait past that second day. That announcement says only that a body was discovered and the investigation has begun. It does not name who died, how, or where. Students who found the body say so afterward in a post, the class chat, or a private message, and may name who and where, unless staying silent matters to the plot. It is never announced in the room the player is standing in unless the player is one of the people who found the body. Investigation then begins at that same time of day. A student can be missing or unreachable while still alive only after the motive announcement. Say that in the beat instruction when it is true.
bodyPlace is the room where the body lies.
The execution post may name the culprit. The discovery announcement must not name the victim or the room. Earlier beats must not announce a death.
Motive is not a file read at dawn and not a secret paycheck.`
  let last = "Gemini could not finish a new class."
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const parsed = await geminiJson(system, attempt ? `${user}\n\nThe last draft failed: ${last}\nReturn a corrected JSON object only.` : user, 16000)
      applyTalents(parsed, talents)
      if (seats.length) forceCast(parsed, seats, talents)
      const scenario = buildScenario(parsed)
      if (seats.length) heldCast(scenario, seats, talents)
      return scenario
    } catch (error) {
      last = error instanceof Error ? error.message : last
      if (last === "BUSY" || last === "NO_KEY" || last === "QUOTA") throw error
    }
  }
  throw new Error(last)
}
