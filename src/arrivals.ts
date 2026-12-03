const TAIL = /\b(?:please|now|right now|asap|soon|thanks|thank you|with me|with us|if you (?:want|can)|when you can|later|ok|okay)\b.*$/i

function cleanChunk(raw: string): string {
  return raw.replace(/[?.!,]+$/g, "").replace(TAIL, "").trim()
}

function titled(value: string): string {
  return value.split(/\s+/).map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" ")
}

export function placeChunk(raw: string, canon: (chunk: string) => string): string {
  const cleaned = cleanChunk(raw)
  if (!cleaned || cleaned.length > 40) return ""
  const words = cleaned.split(/\s+/).filter(Boolean)
  for (let size = Math.min(4, words.length); size >= 1; size -= 1) {
    const slice = words.slice(0, size).join(" ")
    const known = canon(slice)
    if (known) return known
  }
  if (!words.length || words.length > 4) return ""
  if (/^(?:me|us|you|there|here|now|it|this|that)$/i.test(words[0])) return ""
  return titled(words.join(" "))
}

export function invitedRoom(text: string, canon: (chunk: string) => string): string {
  const patterns = [
    /\b(?:come|head|go|swing|stop|hurry|get|heading|going|coming)\b(?:\s+\w+){0,4}\s+(?:to|into|in|at|by|over to)\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9'’ -]{2,40})/i,
    /\bmeet(?:\s+me|\s+us)?\s+(?:at|in|by|near|inside)\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9'’ -]{2,40})/i,
    /\b(?:i'm|im|i am|we're|were|we are)\s+(?:already\s+)?(?:in|at|by|inside|over in|over at)\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9'’ -]{2,40})/i,
    /\bcome\s+(?:see|look(?:\s+at)?)\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9'’ -]{2,40})/i,
    /\b(?:join me|hang(?:\s+out)?|meet)\s+(?:in|at|by)\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9'’ -]{2,40})/i,
  ]
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (!match) continue
    const room = placeChunk(match[1], canon)
    if (room) return room
  }
  return ""
}

export function inviteForPlayer(text: string, canon: (chunk: string) => string): string {
  if (/\b(?:come here|come over|come to me|meet me here|where i am|my room|i'm in here|im in here|come join me|come see|come look)\b/i.test(text) && !invitedRoom(text, canon)) return "here"
  return invitedRoom(text, canon)
}

export function agreed(lines: string[]): boolean {
  const text = lines.join(" ")
  if (!text.trim()) return false
  if (/\b(?:can't|cannot|won't|will not|not coming|i'm not|i am not|stay here|too busy|no thanks|no way|refuse|refused|declined)\b/i.test(text)) return false
  return /\b(?:i'll|i will|i'm coming|i am coming|i'm going|i am going|on my way|omw|be right there|heading|coming|sure|yeah|yes|okay|ok|alright|of course|be there|sounds good|sure thing|i'll go|i will go|i'll head|i'll come|i will come|let's go|lets go|on it|bet|i can come|i'll meet|i will meet)\b/i.test(text)
}

export function inTransit(text: string): boolean {
  const line = text.trim()
  if (!line || line.length > 90) return false
  if (/\b(?:i'm here|i am here|just got here|walked in|already here|in the room|i'm at|i am at)\b/i.test(line)) return false
  return /\b(?:on my way|omw|heading (?:over|there|out|to)|be right there|i'm coming|i am coming|i'll be there|i will be there|coming now|almost there|leaving now|on the way)\b/i.test(line)
}

export function outcomeBrought(outcome: string, name: string): boolean {
  const first = name.split(" ")[0] || ""
  if (first.length < 3 || !new RegExp(`\\b${first}\\b`, "i").test(outcome)) return false
  if (new RegExp(`\\b${first}\\b[^.]{0,80}\\b(?:refused|declined|stayed|could not|couldn't|did not come|didn't come|was not there|wasn't there)\\b`, "i").test(outcome)) return false
  if (new RegExp(`\\b(?:refused|declined|could not|couldn't|did not come|didn't come)\\b[^.]{0,40}\\b${first}\\b`, "i").test(outcome)) return false
  return new RegExp(`\\b${first}\\b[^.]{0,80}\\b(?:came|arrived|agreed|headed|went|showed|walked|joined|met|coming|way)\\b`, "i").test(outcome)
    || new RegExp(`\\b(?:came|arrived|agreed|headed|went|showed|walked)\\b[^.]{0,40}\\b${first}\\b`, "i").test(outcome)
}
