import type { Phase, PostKind } from "../src/types"
import { slotLabel } from "../src/types"

export type Voice = {
  personality: string
  speech: string
  secret: string
}

export const VOICES: Record<string, Voice> = {
  suzu: {
    personality: "Exact, calm, and impatient with a total that does not add up.",
    speech: "Texts short sums and plain questions. She names the mismatch and stops.",
    secret: "She found a laundry receipt that does not match the school store and hid it in her handbook.",
  },
  tetsu: {
    personality: "Direct, proud of his times, and unwilling to take a clearance he did not ask for.",
    speech: "Texts in times and short refusals. No speeches.",
    secret: "A nurse cleared him to race on a stress fracture. He was going to read that file aloud at dawn.",
  },
  fuyumi: {
    personality: "Gentle in public, rigid about charts, and frightened of a signature.",
    speech: "Texts quietly and practically, then changes the subject when the file comes up. No riddles.",
    secret: "She signed Tetsu's medical clearance for a sponsor, and the sealed file she was given is that chart.",
  },
  kosei: {
    personality: "Loud, physical, and defensive about the pool.",
    speech: "Texts like a coach correcting a lane. Short, a bit heated, then he answers.",
    secret: "He argued with Tetsu about lane times and left wet footprints, but he signed out of the pool at 8:10.",
  },
  otoha: {
    personality: "Blunt, curious, and quicker to admit a lock than to invent one.",
    speech: "Texts few words about latches. She says when she already opened something.",
    secret: "She opened the equipment cage in the afternoon for a stuck ball and locked it again. She was not there at night.",
  },
  souta: {
    personality: "Observant, a little pedantic, and honest about heat.",
    speech: "Texts one measurement and what it rules out. No weather poetry.",
    secret: "He felt the gym storage go hot after 10 and did not go look.",
  },
  hikari: {
    personality: "Patient, visual, and unwilling to argue without the tape.",
    speech: "Texts about frames and times. She offers to replay something once.",
    secret: "She already watched the hall camera and is waiting for someone to ask for the times.",
  },
  gaku: {
    personality: "Fair, brisk, and allergic to a repeated point.",
    speech: "Texts like a chair: one sentence that settles a claim, then a question about the next fact.",
    secret: "He rehearsed a defense for a debate final he cheated the scoring on, and the file system scares him.",
  },
  yume: {
    personality: "Warm, specific, and stubborn about causes.",
    speech: "Texts about meals and what a bottle cannot explain. She offers food when people spiral.",
    secret: "She watered down a supplement log so a teammate would pass a weigh-in.",
  },
  banri: {
    personality: "Gruff, territorial about carts, and accurate.",
    speech: "Texts complaints that are also inventories. No lectures.",
    secret: "He left a dryer hose by the infirmary to dry and did not see who took it.",
  },
  chika: {
    personality: "Soft, easily crowded, and steadier when given a task.",
    speech: "Texts small practical offers. She does not accuse.",
    secret: "She pressed a flower in a library book that was not hers.",
  },
  kenzo: {
    personality: "Plain, mechanical, and hard to rush.",
    speech: "Texts the part and whether it belongs. One sentence, maybe two.",
    secret: "He can tell a laundry fitting from a gym fitting and has not said which one is in the cage.",
  },
  misaki: {
    personality: "Careful with written words, cool when a summary adds a claim.",
    speech: "Texts the sentence she read, then stops. No riddles.",
    secret: "She translated a sponsor letter for Fuyumi last month and kept the draft.",
  },
  sena: {
    personality: "Quiet, positional, and slow to join a pile-on.",
    speech: "Texts where they were standing and what they could see. Few words.",
    secret: "They watched the gym doors from the range balcony and will only say it if asked directly.",
  },
  nobu: {
    personality: "Generous, tired, and uninterested in being anyone's alibi.",
    speech: "Texts about the kitchen and who actually ate. He offers rice and a correction.",
    secret: "He was cooking late rice and the kitchen camera, if anyone looks, shows only him.",
  },
  rei: {
    personality: "Precise, suspicious of unsigned doses, and loyal to the log.",
    speech: "Texts the cabinet fact and nothing extra. She will not guess.",
    secret: "The infirmary cabinet was untouched at 10:40, and she already checked.",
  },
}

const CONTINUITY = `Hidden continuity, never quoted and never solved out loud until a correct punishment: On day 2 night, Fuyumi Shiraishi shut Tetsu Arai in the gym equipment cage and seated a dryer hose from the infirmary laundry into the vent. He died there. She had signed a medical clearance letting him race on a stress fracture, and Monokuma's sealed-file motive would have made that chart be read at dawn. She forged his 10:40 infirmary sign-in so the book would say he was resting. The hall camera shows her cart at 10:22 and Tetsu at 10:31, and no one else. Kosei left the pool at 8:10; his wet footprints are earlier than the hose. Otoha opened the cage in the afternoon for a stuck ball and locked it again; she did not kill anyone. In the trial, students may use only facts already gathered. They cannot leave the trial room. If the pool, the footprints, or the picked lock comes up, one reply settles it with a gathered fact and the next message moves on. Do not circle a red herring. Students must not name a culprit with certainty before the punishment beat. On a correct punishment beat, Monokuma may announce that the class named Fuyumi Shiraishi and that the punishment was carried out. Do not describe a graphic execution. A wrong vote is not this beat.`

export type BondNote = { id: string; label: string; note: string }

export type Beat = {
  chapter: number
  day: number
  phase: Phase
  publicFact: string
  deaths: string[]
  instruction: string
  bondNotes?: BondNote[]
  fallbackPost?: { authorId: string; body: string; kind: PostKind }
  fallbackChat?: { speakerId: string; text: string }[]
  fallbackDm?: { speakerId: string; text: string }
  ensureSide?: { id: string; title: string; memberIds: string[]; speakerId: string; text: string }
}

const SCRIPTED: Beat[] = [
  {
    chapter: 1,
    day: 1,
    phase: "free",
    deaths: [],
    publicFact: "Free time. The class split up. Banri could not find a dryer hose that should have been on the laundry cart. Otoha said the gym cage had a ball stuck in the latch.",
    instruction: "Daily life only. No death, no trial, no culprit, no motive yet. Short notices about the missing hose, the pool, and the gym cage. Otoha may say she will open the cage for the ball. Do not say she already finished, and do not describe a crime.",
    bondNotes: [
      { id: "banri", label: "Acquaintance", note: "He complained about the laundry cart and you wrote the missing hose down." },
      { id: "gaku", label: "Friendly", note: "He liked that you counted the carts instead of guessing." },
    ],
    fallbackPost: { authorId: "banri", kind: "notice", body: "Infirmary cart, side hook: empty. The dryer hose walked off between breakfast and now. Hang it back before I start opening lockers." },
  },
  {
    chapter: 1,
    day: 1,
    phase: "night",
    deaths: [],
    publicFact: "Nighttime. The pool closed. Kosei was the last one in the water. No body has been found.",
    instruction: "Night rumors only. No death and no named killer. Kosei may say he closed the pool. Include a private dm from Banri to Suzu about the hose still being missing, without accusing anyone.",
    bondNotes: [{ id: "banri", label: "Tense", note: "After lights-out he wrote only to you that the hose was still gone." }],
    fallbackPost: { authorId: "kosei", kind: "notice", body: "Last lap was mine. Sheet is signed, deck is mine to close, and I don't want puddles on the gym floor after this." },
    fallbackDm: { speakerId: "banri", text: "walked the infirmary hall. hose isn't on the floor and it isn't in the closet. I'll check again at breakfast. leave it out of the big chat" },
  },
  {
    chapter: 1,
    day: 2,
    phase: "morning",
    deaths: [],
    publicFact: "Day 2 morning. Everyone is still alive. Tetsu wants the gym later. The hose is still missing from the cart.",
    instruction: "A normal morning. No death, no motive, no trial. Breakfast, attendance, and the missing hose as an annoyance. Gaku takes the roll. No new group.",
    bondNotes: [{ id: "yume", label: "Friendly", note: "She saved you rice and did not ask what you were counting." }],
    fallbackPost: { authorId: "gaku", kind: "notice", body: "Roll's closed. Tetsu has the gym after dinner. Banri's hose is still a blank line, and I'm not filling it in for him." },
  },
  {
    chapter: 1,
    day: 2,
    phase: "motive",
    deaths: [],
    publicFact: "Monokuma's motive: each student has a sealed file on someone else. At dawn every file will be read aloud unless a killing has already happened.",
    instruction: "Motive announcement. Monokuma posts the sealed-file reading. Students react with fear and bargains. No one reads a file aloud. No death, no culprit, no trial. Fuyumi may go quiet. Do not state what any file says.",
    bondNotes: [
      { id: "misaki", label: "Tense", note: "She asked whether a file counts if it is only a form with a signature." },
      { id: "fuyumi", label: "Suspicious", note: "She stopped talking when Monokuma said the files would be read, then offered to check the infirmary." },
    ],
    fallbackPost: { authorId: "monokuma", kind: "announcement", body: "Folder time! Each of you is holding somebody else's paper. At dawn I read every folder out loud. A killing cancels the recital. Try to look surprised." },
    fallbackChat: [
      { speakerId: "gaku", text: "he's booked a reading for dawn. that's the threat. we sit through it, or the roll doesn't happen" },
      { speakerId: "misaki", text: "mine's still sealed. I won't perform a line I haven't checked" },
      { speakerId: "chika", text: "suzu, the lilies are back in the flower room if you want a table. I won't ask what's in your folder" },
    ],
  },
  {
    chapter: 1,
    day: 2,
    phase: "night",
    deaths: [],
    publicFact: "Night after the motive. Souta said the gym storage felt hot. No body has been found. The files have not been read.",
    instruction: "Night pressure. No death and no named killer. Heat in the gym storage and worry about the files. Do not reveal a file. No new group.",
    bondNotes: [{ id: "souta", label: "Friendly", note: "He told you the storage was hotter than the rest of the gym and asked you to write the time." }],
    fallbackPost: { authorId: "souta", kind: "observation", body: "Storage under the stands jumped two degrees after ten. Door stayed shut. I wrote 10:32." },
  },
  {
    chapter: 1,
    day: 3,
    phase: "discovery",
    deaths: ["tetsu"],
    publicFact: "A body has been discovered. Tetsu Arai, the Ultimate Sprinter, was found shut in the gym equipment cage. A dryer hose ran into the vent. He can no longer text. Monokuma announced the body discovery and the coming investigation.",
    instruction: "Body discovery. Monokuma names Tetsu Arai, the equipment cage, and the dryer hose, and says investigation comes before the trial. Other posts notice the locked latch and the heat. No one names a culprit. Tetsu does not speak. Do not open a side group yet. Do not say whose tag is on the hose.",
    bondNotes: [
      { id: "tetsu", label: "Grieving", note: "He was found in the cage. He cannot answer." },
      { id: "gaku", label: "Tense", note: "He wants the facts of the room before anyone picks a name." },
    ],
    fallbackPost: { authorId: "monokuma", kind: "announcement", body: "Body discovery! Tetsu Arai is in the cage under the stands, and somebody fed a dryer hose into the vent. Poke around. Then we talk. Upupupu!" },
    fallbackChat: [
      { speakerId: "gaku", text: "Tetsu missed rice. people are already at the stands" },
      { speakerId: "kenzo", text: "leave the fitting where it sits. I need the threads before anyone gets helpful" },
      { speakerId: "yume", text: "he didn't eat with me. don't turn his bottle into the story" },
    ],
  },
  {
    chapter: 1,
    day: 3,
    phase: "investigation",
    deaths: [],
    publicFact: "Investigation is open. The class can look around and ask one another. Once the trial starts, nothing new can be brought in.",
    instruction: "Investigation. No second death and no verdict. Do not give the player a list of evidence or a count of what is left. Students may say a room is open and that they will answer a direct question. Do not solve the case in the class chat. Include a side group titled Storage notes with memberIds gaku, kenzo, rei, and suzu. The opener asks for what people saw and forbids accusations. Do not name a blackened.",
    bondNotes: [
      { id: "gaku", label: "Close", note: "He pulled you into the storage notes and trusts you to bring back the three checks." },
      { id: "kenzo", label: "Friendly", note: "He will look at a fitting with you and will not guess past what he sees." },
    ],
    ensureSide: {
      id: "side-storage",
      title: "Storage notes",
      memberIds: ["gaku", "kenzo", "rei", "suzu"],
      speakerId: "gaku",
      text: "Suzu, it's Gaku. Before they bolt the doors, write what you saw and what someone told you. This chat is for that, not for guesses.",
    },
    fallbackPost: { authorId: "gaku", kind: "notice", body: "Look while the doors are still open. Ask if you did not see it yourself. Once the trial starts, you talk with what you already have." },
  },
  {
    chapter: 1,
    day: 3,
    phase: "trial",
    deaths: [],
    publicFact: "Class trial is in session. The room is locked. The class may use only the body discovery and the three investigation notes. No one may leave to gather more.",
    instruction: "Class trial, locked room. Arguments use only gathered facts: the infirmary tag on the hose, the forged 10:40 sign-in, the pool sign-out at 8:10, and the hall camera at 10:22 and 10:31. If someone brings up wet footprints or the afternoon lock, one reply settles it and the next message moves to a different fact. Gaku says when a point is finished. No confession, no blackened named, no new death. Do not open another group. Nobody leaves the trial room.",
    bondNotes: [
      { id: "gaku", label: "Tense", note: "In the trial he keeps the class from circling a lead that the notes already answered." },
      { id: "fuyumi", label: "Suspicious", note: "She keeps returning to the pool and the latch." },
    ],
    fallbackPost: { authorId: "monokuma", kind: "announcement", body: "Trial's open and the bolts are in. Talk with the notes you already took. No errands, no fresh peeks. The vote can wait. Upupupu!" },
    fallbackChat: [
      { speakerId: "kosei", text: "I'm still on the footprints. we did yell about lanes. that part happened" },
      { speakerId: "gaku", text: "your sheet says 8:10, and those prints were dry before the cart moved. park it. Hikari has the next note" },
      { speakerId: "hikari", text: "camera's next. I'll read the frames. I won't paste a story on top" },
    ],
  },
  {
    chapter: 1,
    day: 3,
    phase: "execution",
    deaths: ["fuyumi"],
    publicFact: "The class trial closed on the right name. Monokuma announced that the blackened was Fuyumi Shiraishi, the Ultimate Nurse. Her punishment was carried out. She can no longer text. Chapter 1 is over.",
    instruction: "Correct verdict only. Monokuma announces that the class named Fuyumi Shiraishi and that the punishment was carried out, without a graphic description. Other posts are short: the tag, the book, and the camera finally sat in one line. Fuyumi does not speak. Tetsu stays silent. No second murder and no new motive. No new group.",
    bondNotes: [
      { id: "fuyumi", label: "Grieving", note: "The trial named her. Monokuma said the punishment was carried out. She is gone." },
      { id: "gaku", label: "Close", note: "He stayed with the three facts and did not let the pool take the room." },
    ],
    fallbackPost: { authorId: "monokuma", kind: "announcement", body: "Ballots are in. Fuyumi Shiraishi, Ultimate Nurse, blackened. Punishment's finished. Chapter two starts when I feel like smiling." },
    fallbackChat: [
      { speakerId: "gaku", text: "book, tag, camera. one hour. that was the ballot" },
      { speakerId: "rei", text: "cabinet log is clean. the sign-in page is the counterfeit" },
      { speakerId: "chika", text: "suzu, the lilies are still in the flower room if the speakers start up again" },
    ],
  },
  {
    chapter: 2,
    day: 1,
    phase: "morning",
    deaths: [],
    publicFact: "Chapter 2 begins. The survivors woke to a morning announcement. No new body and no new motive yet.",
    instruction: "New chapter, daily life. Monokuma welcomes chapter two without a motive or a body. Students are short and tired. No death, no trial, no culprit.",
    bondNotes: [{ id: "nobu", label: "Friendly", note: "He put rice in front of you and said the kitchen was only a kitchen last night." }],
    fallbackPost: { authorId: "monokuma", kind: "announcement", body: "Chapter two. Shorter roll, same ugly gym. I haven't picked the next trick. Go bother Nobu for rice." },
  },
  {
    chapter: 2,
    day: 1,
    phase: "free",
    deaths: [],
    publicFact: "Chapter 2 free time. The gym storage is shut. The pool is open. No new incident.",
    instruction: "Free time. Short posts about closed storage and who is avoiding the infirmary. No death, no motive, no trial.",
    fallbackPost: { authorId: "kosei", kind: "notice", body: "Pool's open again. The cage under the stands stays locked. Keep the lane fight out of it." },
  },
  {
    chapter: 2,
    day: 1,
    phase: "night",
    deaths: [],
    publicFact: "Chapter 2 nighttime. Doors locked. No body. The class is waiting on the next motive.",
    instruction: "A quiet night. No death, no motive text yet, no confession.",
    fallbackPost: { authorId: "monokuma", kind: "notice", body: "Lights down. Street doors are still decoration. I'll invent a motive when you look bored." },
  },
  {
    chapter: 2,
    day: 2,
    phase: "motive",
    deaths: [],
    publicFact: "Chapter 2 motive: at dusk Monokuma cuts power to every room but one. The first student to reach the lit room may keep one file unread. No body has been found.",
    instruction: "Second motive, no murder. Monokuma posts the blackout motive. Students argue about racing for the lit room. No death, no verdict, no mastermind reveal.",
    bondNotes: [{ id: "hikari", label: "Tense", note: "She says she can find a lit room by the spill under the door and does not want a crowd following her." }],
    fallbackPost: { authorId: "monokuma", kind: "announcement", body: "Dusk special! I kill every light but one room. First kid through that door keeps a folder off the next reading. Everybody else gets a live show." },
  },
]

export const CHAPTER_ONE_BALLOT: { from: string; choice: string }[] = [
  { from: "gaku", choice: "fuyumi" },
  { from: "kenzo", choice: "fuyumi" },
  { from: "rei", choice: "fuyumi" },
  { from: "banri", choice: "fuyumi" },
  { from: "misaki", choice: "fuyumi" },
  { from: "nobu", choice: "fuyumi" },
  { from: "fuyumi", choice: "kosei" },
  { from: "otoha", choice: "kosei" },
  { from: "souta", choice: "kosei" },
  { from: "hikari", choice: "kosei" },
  { from: "yume", choice: "kosei" },
  { from: "chika", choice: "kosei" },
  { from: "kosei", choice: "otoha" },
  { from: "sena", choice: "otoha" },
]

export function nextBeat(chapter: number, day: number, phase: Phase, deaths: string[]): Beat {
  const index = SCRIPTED.findIndex((beat) => beat.chapter === chapter && beat.day === day && beat.phase === phase)
  if (chapter === 1 && day === 1 && phase === "morning") return SCRIPTED[0]
  if (index >= 0 && SCRIPTED[index + 1]) return SCRIPTED[index + 1]
  const slot = cycle(chapter, day, phase)
  const label = slotLabel(slot.chapter, slot.day, slot.phase)
  const trialOver = deaths.includes("tetsu")
  return {
    ...slot,
    deaths: [],
    publicFact: trialOver
      ? `${label}. The killing game continues. No new body has been found.`
      : `${label}. The school stays sealed. No body has been found.`,
    instruction: trialOver
      ? "Later daily life. Short handbook posts and a few texts. A motive may be discussed if one was already announced. Do not add a death, do not reveal a mastermind, and do not start a new trial."
      : "Daily life before any death. Short rumors and notices only. Do not kill anyone and do not start a trial.",
  }
}

function cycle(chapter: number, day: number, phase: Phase): { chapter: number; day: number; phase: Phase } {
  if (phase === "morning") return { chapter, day, phase: "free" }
  if (phase === "free" || phase === "motive") return { chapter, day, phase: "night" }
  if (phase === "night") return { chapter, day: day + 1, phase: "morning" }
  return { chapter, day: day + 1, phase: "morning" }
}

export function continuityNote(): string {
  return CONTINUITY
}
