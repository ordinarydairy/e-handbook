import type { Bio, Bond, Person } from "./types"

export let PLAYER_ID = "suzu"

let cast: Person[] | null = null

export function installCast(people: Person[] | null, playerId = "suzu") {
  cast = people
  PLAYER_ID = playerId
}

export function roster(): Person[] {
  return cast || PEOPLE
}

export const PLAYER_NOTE =
  "A folded receipt from the laundry did not match the school store. You put it in the handbook and have not shown it to anyone."

export const PEOPLE: Person[] = [
  {
    id: "suzu",
    name: "Suzu Kanda",
    title: "Ultimate Accountant",
    pronouns: "she/her",
    color: "#0f6e6e",
    icon: "calculator",
    blurb: "Counts what changed and says the number before she says the theory.",
  },
  {
    id: "tetsu",
    name: "Tetsu Arai",
    title: "Ultimate Sprinter",
    pronouns: "he/him",
    color: "#c2410c",
    icon: "person-running",
    blurb: "Talks in times and distances, and hates a result he did not earn.",
  },
  {
    id: "fuyumi",
    name: "Fuyumi Shiraishi",
    title: "Ultimate Nurse",
    pronouns: "she/her",
    color: "#be123c",
    icon: "suitcase-medical",
    blurb: "Speaks softly, takes temperatures, and writes everything down in the same neat hand.",
  },
  {
    id: "kosei",
    name: "Kosei Maruyama",
    title: "Ultimate Swim Instructor",
    pronouns: "he/him",
    color: "#0369a1",
    icon: "person-swimming",
    blurb: "Thinks in lanes and closing times, and gets loud when a sheet is wrong.",
  },
  {
    id: "otoha",
    name: "Otoha Enomoto",
    title: "Ultimate Safecracker",
    pronouns: "she/her",
    color: "#44403c",
    icon: "vault",
    blurb: "Treats every latch as a puzzle and admits when she already opened it.",
  },
  {
    id: "souta",
    name: "Souta Niwa",
    title: "Ultimate Meteorologist",
    pronouns: "he/him",
    color: "#4f46e5",
    icon: "cloud-sun",
    blurb: "Notices pressure, heat, and whether a room feels like the forecast.",
  },
  {
    id: "hikari",
    name: "Hikari Abe",
    title: "Ultimate Projectionist",
    pronouns: "she/her",
    color: "#7c3aed",
    icon: "film",
    blurb: "Trusts a frame more than a memory and will replay a tape before she argues.",
  },
  {
    id: "gaku",
    name: "Gaku Shiratori",
    title: "Ultimate Debate Captain",
    pronouns: "he/him",
    color: "#b45309",
    icon: "comments",
    blurb: "Calls a point settled once the fact is on the table, then asks for the next one.",
  },
  {
    id: "yume",
    name: "Yume Kosaka",
    title: "Ultimate Nutritionist",
    pronouns: "she/her",
    color: "#15803d",
    icon: "apple-whole",
    blurb: "Knows what people ate and will not let a drink stand in for a cause.",
  },
  {
    id: "banri",
    name: "Banri Fujino",
    title: "Ultimate Janitor",
    pronouns: "he/him",
    color: "#57534e",
    icon: "broom",
    blurb: "Knows which cart was where, and gets annoyed when a hose is not on it.",
  },
  {
    id: "chika",
    name: "Chika Morita",
    title: "Ultimate Florist",
    pronouns: "she/her",
    color: "#db2777",
    icon: "seedling",
    blurb: "Arranges the day into small tasks and wilts when people shout.",
  },
  {
    id: "kenzo",
    name: "Kenzo Oda",
    title: "Ultimate Mechanic",
    pronouns: "he/him",
    color: "#a16207",
    icon: "wrench",
    blurb: "Names a part, then says whether it belongs in that room.",
  },
  {
    id: "misaki",
    name: "Misaki Tono",
    title: "Ultimate Translator",
    pronouns: "she/her",
    color: "#6d28d9",
    icon: "language",
    blurb: "Repeats the sentence that was actually written, not the one people wish it said.",
  },
  {
    id: "sena",
    name: "Sena Iwasaki",
    title: "Ultimate Archer",
    pronouns: "they/them",
    color: "#0e7490",
    icon: "bullseye",
    blurb: "Stands still, watches the edges of a room, and speaks when the aim is clear.",
  },
  {
    id: "nobu",
    name: "Nobu Egawa",
    title: "Ultimate Cook",
    pronouns: "he/him",
    color: "#9a3412",
    icon: "utensils",
    blurb: "Feeds people when the talk gets sharp, and remembers who came to the kitchen.",
  },
  {
    id: "rei",
    name: "Rei Kurosawa",
    title: "Ultimate Pharmacist",
    pronouns: "she/her",
    color: "#9f1239",
    icon: "pills",
    blurb: "Reads a log by the gram and will not guess a dose.",
  },
]

export const HOST: Person = {
  id: "monokuma",
  name: "Monokuma",
  title: "Headmaster",
  pronouns: "he/him",
  color: "#111111",
  icon: "paw",
  blurb: "The bear on the monitors. He posts the rules, the motives, and the punishments. He is not a student.",
}

export const STARTING_BONDS: Bond[] = PEOPLE.filter((person) => person.id !== PLAYER_ID).map((person) => ({
  id: person.id,
  label: "Stranger",
  note: "You met this morning. You don't know each other yet.",
}))

const BIOS: Record<string, Bio> = {
  suzu: { birthday: "April 2", height: "161 cm", hometown: "Saitama", likes: "Balanced books, sharp pencils", dislikes: "A total that was rounded" },
  tetsu: { birthday: "June 11", height: "179 cm", hometown: "Shizuoka", likes: "Empty tracks, honest times", dislikes: "A start he did not earn" },
  fuyumi: { birthday: "September 19", height: "157 cm", hometown: "Kanazawa", likes: "Clean charts, quiet halls", dislikes: "A form signed in a hurry" },
  kosei: { birthday: "July 8", height: "184 cm", hometown: "Kagoshima", likes: "Early water, a full sheet", dislikes: "Lane theft, wet floors" },
  otoha: { birthday: "December 16", height: "163 cm", hometown: "Kobe", likes: "Old locks, a clean click", dislikes: "A latch someone forced" },
  souta: { birthday: "March 21", height: "176 cm", hometown: "Niigata", likes: "Barometers, open windows", dislikes: "A room that lies about its heat" },
  hikari: { birthday: "November 9", height: "165 cm", hometown: "Kyoto", likes: "Leader film, a second pass", dislikes: "A story with no frame" },
  gaku: { birthday: "May 5", height: "177 cm", hometown: "Nagoya", likes: "A timed round, a fair chair", dislikes: "Repeating a point that lost" },
  yume: { birthday: "August 14", height: "159 cm", hometown: "Oita", likes: "Citrus, labeled meals", dislikes: "Skipped breakfast, mystery bottles" },
  banri: { birthday: "February 2", height: "172 cm", hometown: "Osaka", likes: "A parked cart, dry floors", dislikes: "A missing hose, scuff marks" },
  chika: { birthday: "October 1", height: "156 cm", hometown: "Nara", likes: "Cut stems, quiet rooms", dislikes: "Raised voices, wilted water" },
  kenzo: { birthday: "January 28", height: "180 cm", hometown: "Hamamatsu", likes: "Correct fittings, oil cloths", dislikes: "A part in the wrong room" },
  misaki: { birthday: "May 30", height: "168 cm", hometown: "Yokohama", likes: "Parallel texts, margins", dislikes: "A summary that adds a word" },
  sena: { birthday: "July 19", height: "171 cm", hometown: "Aomori", likes: "Still air, a marked line", dislikes: "People stepping into the lane" },
  nobu: { birthday: "November 23", height: "175 cm", hometown: "Fukuoka", likes: "Rice, a full pot", dislikes: "A kitchen used as an alibi" },
  rei: { birthday: "September 3", height: "164 cm", hometown: "Sendai", likes: "Sealed bottles, exact logs", dislikes: "A dose written from memory" },
}

const LOOKUP = new Map<string, Person>([...PEOPLE, HOST].map((person) => [person.id, person]))

export function personById(id: string): Person | undefined {
  const person = cast?.find((item) => item.id === id) || LOOKUP.get(id)
  if (!person) return undefined
  if (person.bio) return person
  const bio = BIOS[id]
  return bio ? { ...person, bio } : person
}

export function livingPeople(deaths: string[]): Person[] {
  const dead = new Set(deaths)
  return roster().filter((person) => !dead.has(person.id))
}

export function bondFor(bonds: Bond[], id: string): Bond {
  return bonds.find((bond) => bond.id === id) || { id, label: "Stranger", note: "You have not spoken with them yet." }
}
