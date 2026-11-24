export const ROOMS = ["Main hall", "Dining hall", "Gymnasium", "Pool", "Library", "Infirmary", "Dorms", "Courtyard", "Classroom", "Kitchen", "Laundry", "Music room", "Art room", "Dojo", "Garden"]

export function samePlace(a: string, b: string): boolean {
  const norm = (value: string) => value.toLowerCase().replace(/[^a-z]/g, "")
  const left = norm(a)
  const right = norm(b)
  if (left.length < 3 || right.length < 3) return false
  return left === right || left.includes(right) || right.includes(left)
}

const ALIASES: [RegExp, string][] = [
  [/^music(?:\s*room)?$/i, "Music room"],
  [/^greenhouse$/i, "Greenhouse"],
  [/^gym\s*loft$/i, "Gym loft"],
  [/^gym(?:nasium)?$/i, "Gymnasium"],
  [/^kitchen$/i, "Kitchen"],
  [/^dining(?:\s*hall)?$/i, "Dining hall"],
  [/^dorm\s*hallway$/i, "Dorm hallway"],
  [/^dorms?$/i, "Dorms"],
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

function canonicalize(raw: string): string {
  const text = label(raw)
  if (!text || text.length > 40 || text.split(" ").length > 6) return ""
  for (const [pattern, place] of ALIASES) {
    if (pattern.test(text)) return place
  }
  if (/\b(?:stay|stayed|stays|remain|remained|walked|went|entered|left|she|he|they|was|were|her|his|their)\b/i.test(text)) return ""
  const known = ROOMS.find((room) => samePlace(room, text) && Math.abs(room.length - text.length) <= 4)
  return known || titled(text)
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
