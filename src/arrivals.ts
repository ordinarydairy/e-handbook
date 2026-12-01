export function invitedRoom(text: string, canon: (chunk: string) => string): string {
  const match = text.match(/\b(?:come|meet me|meet us|head|go|get|hurry)\b(?:\s+\w+){0,3}\s+(?:to|into|in|at)\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9'’-]{2,}(?:\s+[a-z0-9'’-]{2,}){0,3})/i)
  if (!match) return ""
  const chunk = match[1].replace(/\b(?:please|now|right now|asap|soon|thanks|thank you|with me|with us)\b.*$/i, "").trim()
  return canon(chunk) || ""
}

export function inviteForPlayer(text: string, canon: (chunk: string) => string): string {
  if (/\b(?:come here|come over|come to me|meet me here|where i am|my room|i'm in here|im in here)\b/i.test(text)) return "here"
  return invitedRoom(text, canon)
}

export function agreed(lines: string[]): boolean {
  const text = lines.join(" ")
  if (!text.trim()) return false
  if (/\b(?:can't|cannot|won't|will not|not coming|i'm not|i am not|stay here|too busy|no thanks|no way|refuse|refused|declined)\b/i.test(text)) return false
  return /\b(?:i'll|i will|i'm coming|i am coming|on my way|be right there|heading|coming|sure|yeah|yes|okay|ok|alright|of course|be there)\b/i.test(text)
}

export function outcomeBrought(outcome: string, name: string): boolean {
  const first = name.split(" ")[0] || ""
  if (first.length < 3 || !new RegExp(`\\b${first}\\b`, "i").test(outcome)) return false
  if (new RegExp(`\\b${first}\\b[^.]{0,80}\\b(?:refused|declined|stayed|could not|couldn't|did not come|didn't come|was not there|wasn't there)\\b`, "i").test(outcome)) return false
  if (new RegExp(`\\b(?:refused|declined|could not|couldn't|did not come|didn't come)\\b[^.]{0,40}\\b${first}\\b`, "i").test(outcome)) return false
  return new RegExp(`\\b${first}\\b[^.]{0,80}\\b(?:came|arrived|agreed|headed|went|showed|walked|joined|met)\\b`, "i").test(outcome)
    || new RegExp(`\\b(?:came|arrived|agreed|headed|went|showed|walked)\\b[^.]{0,40}\\b${first}\\b`, "i").test(outcome)
}
