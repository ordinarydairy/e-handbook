export const ROOMS = ["Main hall", "Dining hall", "Gymnasium", "Pool", "Library", "Infirmary", "Dorms", "Courtyard", "Classroom", "Kitchen", "Laundry", "Music room", "Art room", "Dojo", "Garden"]

const SAME_PLACE: { name: string; forms: string[] }[] = [
  { name: "Dining hall", forms: ["dininghall", "diningroom", "cafeteria", "canteen", "messhall"] },
  { name: "Dorms", forms: ["dorm", "dorms", "dormitory", "dormitories"] },
  { name: "Gymnasium", forms: ["gym", "gymnasium"] },
  { name: "Pool", forms: ["pool", "swimmingpool"] },
  { name: "Library", forms: ["library", "stacks"] },
  { name: "Main hall", forms: ["mainhall", "entrancehall", "foyer"] },
  { name: "Classroom", forms: ["classroom", "classrooms"] },
  { name: "Infirmary", forms: ["infirmary", "clinic"] },
  { name: "Courtyard", forms: ["courtyard", "quad"] },
  { name: "Laundry", forms: ["laundry", "laundryroom"] },
  { name: "Kitchen", forms: ["kitchen", "kitchens"] },
  { name: "Music room", forms: ["musicroom"] },
  { name: "Art room", forms: ["artroom", "artstudio"] },
  { name: "Garden", forms: ["garden", "gardens"] },
  { name: "Greenhouse", forms: ["greenhouse"] },
  { name: "Dojo", forms: ["dojo"] },
  { name: "Trial room", forms: ["trialroom"] },
]

function placeLetters(value: string): string {
  return value.toLowerCase().replace(/^(?:the|a|an)\s+/, "").replace(/[^a-z]/g, "")
}

export function samePlaceName(value: string): string {
  const key = placeLetters(value)
  if (key.length < 3) return ""
  return SAME_PLACE.find((group) => group.forms.includes(key))?.name || ""
}

export function samePlace(a: string, b: string): boolean {
  const left = placeLetters(a)
  const right = placeLetters(b)
  if (left.length < 3 || right.length < 3) return false
  const groupA = samePlaceName(a)
  const groupB = samePlaceName(b)
  if (groupA || groupB) return groupA === groupB
  return left === right || left.includes(right) || right.includes(left)
}

const ALIASES: [RegExp, string][] = [
  [/^music(?:\s*room)?$/i, "Music room"],
  [/^greenhouse$/i, "Greenhouse"],
  [/^gym\s*loft$/i, "Gym loft"],
  [/^gym(?:nasium)?$/i, "Gymnasium"],
  [/^kitchen$/i, "Kitchen"],
  [/^dining(?:\s*hall)?$|^cafeteria$|^canteen$|^mess(?:\s*hall)?$/i, "Dining hall"],
  [/^dorm\s*hallway$/i, "Dorm hallway"],
  [/^dorm(?:itory|itories|s)?$/i, "Dorms"],
  [/^library$|^stacks$/i, "Library"],
  [/^trial(?:\s*room)?$/i, "Trial room"],
  [/^infirmary$/i, "Infirmary"],
  [/^pool$/i, "Pool"],
  [/^courtyard$/i, "Courtyard"],
  [/^classroom$/i, "Classroom"],
  [/^laundry$/i, "Laundry"],
  [/^art\s*room$/i, "Art room"],
  [/^dojo$/i, "Dojo"],
  [/^garden$/i, "Garden"],
  [/^(?:main\s*)?hall$/i, "Main hall"],
]

function label(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().replace(/^(?:the|a|an)\s+/i, "").replace(/[.!?,].*$/, "").trim()
}

function titled(raw: string): string {
  return label(raw)
    .split(" ")
    .filter(Boolean)
    .map((word) => (word === word.toLowerCase() ? word[0].toUpperCase() + word.slice(1) : word))
    .join(" ")
    .slice(0, 40)
}

function embeddedPlace(text: string): string {
  if (text.split(" ").length > 6) return ""
  if (/\bdorm\s+hallways?\b/i.test(text)) return "Dorm hallway"
  if (/\bgym\s+lofts?\b/i.test(text)) return "Gym loft"
  if (/\bgym\s+storages?\b/i.test(text)) return "Gym storage"
  if (/\btrial\s+rooms?\b/i.test(text)) return "Trial room"
  if (/\bart\s+(?:rooms?|studios?)\b/i.test(text)) return "Art room"
  if (/\bmusic\s+rooms?\b/i.test(text)) return "Music room"
  if (/\b(?:dining\s+halls?|dining\s+rooms?|cafeterias?|canteens?|mess\s+halls?)\b/i.test(text)) return "Dining hall"
  if (/\bswimming\s+pools?\b|\bpools?\b/i.test(text)) return "Pool"
  if (/\bdormitor(?:y|ies)\b|\bdorms?\b/i.test(text)) return "Dorms"
  if (/\bgymnasiums?\b|\bgyms?\b/i.test(text)) return "Gymnasium"
  if (/\blibrary\b|\bstacks\b/i.test(text)) return "Library"
  if (/\binfirmar(?:y|ies)\b|\bclinics?\b/i.test(text)) return "Infirmary"
  if (/\bclassrooms?\b/i.test(text)) return "Classroom"
  if (/\bkitchens?\b/i.test(text)) return "Kitchen"
  if (/\blaundry(?:\s+rooms?)?\b/i.test(text)) return "Laundry"
  if (/\bcourtyards?\b|\bquads?\b/i.test(text)) return "Courtyard"
  if (/\bgreenhouses?\b/i.test(text)) return "Greenhouse"
  if (/\bgardens?\b/i.test(text)) return "Garden"
  if (/\bdojos?\b/i.test(text)) return "Dojo"
  if (/\bmain\s+halls?\b|\bentrance\s+halls?\b|\bfoyers?\b/i.test(text)) return "Main hall"
  return ""
}

export function aliasPlace(raw: string): string {
  const text = label(raw)
  if (!text || text.length > 40) return ""
  const grouped = samePlaceName(text)
  if (grouped) return grouped
  for (const [pattern, place] of ALIASES) {
    if (pattern.test(text)) return place
  }
  const embedded = embeddedPlace(text)
  if (embedded) return embedded
  const known = ROOMS.find((room) => samePlace(room, text) && Math.abs(room.length - text.length) <= 4)
  return known || ""
}

function canonicalize(raw: string): string {
  const text = label(raw)
  if (!text || text.length > 40 || text.split(" ").length > 6) return ""
  const known = aliasPlace(text)
  if (known) return known
  if (/\b(?:stay|stayed|stays|remain|remained|walked|went|entered|left|she|he|they|was|were|her|his|their)\b/i.test(text)) return ""
  return titled(text)
}

function destination(text: string): string {
  const match = text.match(/\b(?:go|goes|went|walk|walked|head|headed|run|ran|return|returned|move|moved|slip|slipped|leave|left)\b(?:\s+\w+){0,3}\s+(?:to|into|toward|towards|for)\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9'’ /-]{1,40})/i)
    || text.match(/\b(?:enter|entered)\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9'’ /-]{1,40})/i)
    || text.match(/\b(?:step|stepped)\s+into\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9'’ /-]{1,40})/i)
  if (!match) return ""
  const chunk = match[1].split(/\b(?:and|then|where|while|with|before|after)\b/i)[0]
  const place = canonicalize(chunk)
  if (!place || /^(?:minute|minutes|while|bit|second|seconds|moment|now|later|out|back|there|here|inside|outside|away|around|up|down|over)$/i.test(place)) return ""
  return place
}

export function nextPlace(current: string, named: string, action: string, outcome: string): string {
  const stated = canonicalize(named)
  if (stated) return stated
  return destination(action) || destination(outcome) || current || "Main hall"
}

export function assignLocations(ids: string[], playerId: string, playerPlace: string, day: number, phase: string): Record<string, string> {
  const locations: Record<string, string> = { [playerId]: playerPlace || "Main hall" }
  ids.forEach((id, index) => {
    if (id === playerId) return
    const hash = [...`${id}:${day}:${phase}`].reduce((sum, char) => sum + char.charCodeAt(0), index * 17)
    locations[id] = ROOMS[Math.abs(hash) % ROOMS.length]
  })
  return locations
}
