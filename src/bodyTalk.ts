export function sawBody(text: string, victimName: string, place: string): boolean {
  const hay = text.toLowerCase()
  const first = victimName.split(" ")[0]?.toLowerCase() || ""
  const foundWord = /\b(found|body|dead|corpse|lying|slumped)\b/.test(hay)
  if (!foundWord) return false
  return (first.length > 2 && hay.includes(first)) || (place.length > 3 && hay.includes(place.toLowerCase())) || /\b(?:a|the) body\b/.test(hay)
}

export function confirmsBody(text: string): boolean {
  if (/\b(no body|not a body|did(?:n't| not) find|have(?:n't| not) found|did(?:n't| not) see|do(?:n't| not) see|have(?:n't| not) seen|kidding|joking|false alarm|not dead|isn't dead|is not dead)\b/i.test(text)) return false
  if (/\b(me too|same here|same thing|i saw it|i see it|i see (?:him|her|them)|i saw (?:him|her|them)|i found (?:it|him|her|them)|found (?:him|her|them) too|also found|just saw|looking at (?:it|him|her|them|the body)|on the floor|not breathing|no pulse|they(?:'re| are) dead|he(?:'s| is) dead|she(?:'s| is) dead)\b/i.test(text)) return true
  return /\b(?:yeah|yes|same|also|me too)\b/i.test(text) && /\b(?:body|dead|found|saw|see|floor|corpse|breathing)\b/i.test(text)
}

export function witnessIds(lines: { id: string; text: string }[], victimName: string, place: string, skip: (id: string) => boolean): string[] {
  const have: string[] = []
  let claimed = false
  for (const line of lines) {
    if (!line.id || skip(line.id)) continue
    const claim = sawBody(line.text, victimName, place)
    if (claim) claimed = true
    if (claim || (claimed && confirmsBody(line.text))) {
      if (!have.includes(line.id)) have.push(line.id)
    }
  }
  return have
}
