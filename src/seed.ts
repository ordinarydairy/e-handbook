import { PEOPLE, STARTING_BONDS } from "./people"
import type { FeedComment, GameState, Message, NotebookEntry, Post, Thread } from "./types"

function mid(n: number): string {
  return `seed-${n}`
}

function say(n: number, speakerId: string, text: string, atLabel: string): Message {
  return { id: mid(n), speakerId, text, atLabel }
}

const at = "Ch 1 · Day 1 · Morning"

const INTRO_LINES: [string, string][] = [
  ["gaku", "packet said classroom 2-C. the handbook just moved roll to the gym. I'm calling it anyway"],
  ["gaku", "Gaku Shiratori. one name each, then we deal with the street doors"],
  ["tetsu", "track was supposed to be at 8. if roll eats that, I want it on the record. Tetsu Arai"],
  ["yume", "green tin on the bench is rice balls. take one if you skipped the cafeteria. Yume Kosaka"],
  ["hikari", "east wall reel is stuck on a welcome card. frame 12. the booth key isn't on the hook. Hikari Abe"],
  ["misaki", "that card says 'take your seats' in the audio and a different sentence in the caption. Misaki Tono"],
  ["souta", "26 degrees in here and the windows are painted. that's a closed box, not a morning. Souta Niwa"],
  ["otoha", "the tape on the bleachers is covering a cage latch, not a broken seat. Otoha Enomoto. I can open it after roll"],
  ["chika", "I set white lilies in the hall and the vase is gone. if you moved them, the stems bruise. Chika Morita"],
  ["rei", "infirmary was short a bottle before I sat down. I'm logging it, not pointing. Rei Kurosawa"],
  ["fuyumi", "nobody here needs a bandage. I'll match Rei's list after roll. Fuyumi Shiraishi"],
  ["nobu", "kitchen pass is 11. if you want food before that, say it in this chat. Nobu Egawa"],
  ["kosei", "pool sheet is blank and the door sign says noon. I'm not filling in a blank. Kosei Maruyama"],
  ["kenzo", "east boiler is humming on a morning it should be cold. I'll look once Gaku finishes. Kenzo Oda"],
  ["sena", "I'll take the range balcony. it sees the gym doors, so late arrivals won't be a debate. Sena Iwasaki"],
  ["banri", "a laundry cart is in the aisle and it isn't on my map. side hook is empty. Banri Fujino"],
  ["monokuma", "Upupupu, roll's early! Sixteen handbooks, one gym, and the street doors are just decoration now. I'm Monokuma. Sit."],
]

export function introScript(): { threadId: string; message: Message }[] {
  return INTRO_LINES.map(([speakerId, text], index) => ({
    threadId: "main",
    message: say(index + 1, speakerId, text, at),
  }))
}

function note(n: number, authorId: string, text: string, mention?: string): FeedComment {
  return { id: mid(n), authorId, text, atLabel: at, mention }
}

const OPENING: Record<string, { likes: string[]; comments: FeedComment[] }> = {
  "seed-20": {
    likes: ["gaku", "misaki", "souta"],
    comments: [
      note(24, "gaku", "then the packet was a decoy and roll is the gym."),
      note(25, "misaki", "sit down is not what the card actually prints.", "Gaku"),
      note(26, "souta", "painted windows plus a locked street door. log it as the building, not a riddle."),
    ],
  },
  "seed-21": {
    likes: ["banri", "kenzo", "otoha"],
    comments: [
      note(27, "kenzo", "if the side hook is empty, that hose may be on the boiler I can hear."),
      note(28, "otoha", "leave the cart. I want the fitting before anyone 'helps.'"),
    ],
  },
  "seed-22": {
    likes: ["hikari", "rei", "yume"],
    comments: [
      note(34, "misaki", "audio and caption disagree on one card. the rest of the reel can wait."),
      note(35, "rei", "a swapped caption and a missing bottle are two lists. don't staple them."),
    ],
  },
}

export function openingFeed(id: string): { likes: string[]; comments: FeedComment[] } | undefined {
  const found = OPENING[id]
  return found ? { likes: [...found.likes], comments: found.comments.map((comment) => ({ ...comment })) } : undefined
}

const posts: Post[] = [
  {
    id: mid(20),
    authorId: "monokuma",
    timeLabel: at,
    kind: "announcement",
    body: "Orientation's canceled, kiddos. The handbook is your bell now. Street doors stay locked, roll stays in the gym, and the welcome reel can loop until it cries.",
    ...openingFeed(mid(20)),
  },
  {
    id: mid(21),
    authorId: "banri",
    timeLabel: at,
    kind: "observation",
    body: "Laundry cart is in the gym aisle. It isn't on the morning map, and the dryer hose is off the side hook.",
    ...openingFeed(mid(21)),
  },
  {
    id: mid(22),
    authorId: "hikari",
    timeLabel: at,
    kind: "observation",
    body: "East wall reel is looping a welcome card. The voice says take your seats. The printed line on frame 12 says something else.",
    ...openingFeed(mid(22)),
  },
]

const wake: NotebookEntry = {
  id: "note-wake",
  kind: "event",
  text: "The packet said classroom 2-C. The handbook moved roll to the gym, and the street doors wouldn't open.",
  atLabel: at,
  minute: 7 * 60 + 12,
  chapter: 1,
  day: 1,
}

const main: Thread = {
  id: "main",
  kind: "main",
  title: "Class Chat",
  memberIds: PEOPLE.map((person) => person.id),
  messages: [],
}

export function seedState(): GameState {
  return {
    chapter: 1,
    day: 1,
    phase: "morning",
    pass: 0,
    summary:
      "Chapter 1, morning. Orientation was pulled into the gym. Street doors are locked. The class is sorting a missing hose, a looping welcome reel, and a blank pool sheet. Suzu Kanda has not spoken yet. No one is dead.",
    bonds: STARTING_BONDS.map((bond) => ({ ...bond })),
    peers: [],
    readCounts: {},
    playedIntro: false,
    minute: 7 * 60 + 12,
    place: "Gymnasium",
    status: "Groggy",
    outreachMinute: 7 * 60 + 12,
    casebook: "Orientation was canceled. Street doors are locked. A laundry cart in the gym is missing its dryer hose. The welcome reel's spoken line and printed line do not match.",
    deaths: [],
    posts,
    threads: [main],
    activeThreadId: "main",
    saved: [],
    notebook: [wake],
    actionForPass: 0,
    foundClues: [],
  }
}
