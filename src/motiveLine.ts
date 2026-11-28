const NARRATED = /\b(?:announced|revealed|declared|introduced|unveiled)\b[^.]{0,60}\bmotive\b|\bmonokuma(?:'s)?\s+motive\b|\bthe motive\s+(?:is|was|involves|involving)\b/i

export function narratesMotive(text: string): boolean {
  return NARRATED.test(text)
}

export function spokenMotive(raw: string): string {
  const text = raw.replace(/\s+/g, " ").trim()
  if (!text || !narratesMotive(text)) return text
  let rest = text
    .replace(/^upupupu[!.,\s]*/i, "")
    .replace(/\bmonokuma(?:'s)?\s+/gi, "")
    .replace(/\b(?:has\s+|had\s+)?(?:just\s+)?(?:announced|revealed|declared|introduced|unveiled)\s+(?:the\s+)?motive\b[:\s,-]*/gi, "")
    .replace(/\bthe motive\s+(?:is|was|involves|involving)\b[:\s,-]*/gi, "")
    .replace(/\bmotive\s*:\s*/gi, "")
    .replace(/^(?:involving|about|of)\s+/i, "")
    .replace(/^[:\s,.-]+/, "")
    .replace(/\s+/g, " ")
    .trim()
  if (!rest) return "Upupupu! Listen. I am telling you the terms myself."
  if (!/[.!?]$/.test(rest)) rest = `${rest}.`
  const sentence = rest.charAt(0).toUpperCase() + rest.slice(1)
  return `Upupupu! ${sentence}`
}
