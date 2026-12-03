export function sawBody(text: string, victimName: string, place: string): boolean {
  const hay = text.toLowerCase()
  if (/\b(?:no body|not a body|isn't a body|is not a body|false alarm|kidding|joking|not dead|isn't dead|is not dead)\b/.test(hay)) return false
  const first = victimName.split(" ")[0]?.toLowerCase() || ""
  const named = first.length > 2 && hay.includes(first)
  const placed = place.length > 3 && hay.includes(place.toLowerCase())
  if (/\b(?:a|the)\s+body\b|\bcorpse\b|\bno pulse\b|\bnot breathing\b/.test(hay)) return true
  if (/\b(?:he's|she's|they're|he is|she is|they are|was|is)\s+dead\b/.test(hay)) return true
  if (named && /\b(?:dead|killed|murdered|body|corpse|slumped|unconscious)\b/.test(hay)) return true
  if ((named || placed) && /\b(?:found|lying|slumped|collapsed|on the floor|on the ground)\b/.test(hay)) return true
  return false
}

export function confirmsBody(text: string): boolean {
  if (/\b(?:no body|not a body|did(?:n't| not) find|have(?:n't| not) found|did(?:n't| not) see|do(?:n't| not) see|have(?:n't| not) seen|kidding|joking|false alarm|not dead|isn't dead|is not dead)\b/i.test(text)) return false
  if (sawBody(text, "", "")) return true
  if (/\b(?:me too|same here|same thing|i saw it|i see it|i see (?:him|her|them|the body)|i saw (?:him|her|them|the body)|i found (?:it|him|her|them|the body)|found (?:him|her|them) too|also found|just saw|looking at (?:it|him|her|them|the body)|i'm looking at|i am looking at|on the floor|on the ground|not breathing|no pulse|they(?:'re| are) dead|he(?:'s| is) dead|she(?:'s| is) dead|just walked in|just got here|i'm here too|i am here too|i can see (?:it|him|her|them|the body)|with the body|it's a body|its a body)\b/i.test(text)) return true
  return /\b(?:yeah|yes|same|also|me too|confirmed)\b/i.test(text) && /\b(?:body|dead|found|saw|see|floor|ground|corpse|breathing|pulse|him|her|them)\b/i.test(text)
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
