const ABBREVIATION = /\b(?:Mr|Mrs|Ms|Dr|St|vs|etc|a\.m|p\.m)\.$/i

export function textBubbles(raw: string): string[] {
  const text = raw.replace(/[ \t]*\n+[ \t]*/g, "\n").trim()
  if (!text) return []
  const out: string[] = []
  let current = ""
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    current += ch
    const next = text[i + 1] || ""
    const broke = ch === "\n" || ((ch === "." || ch === "!" || ch === "?") && /\s/.test(next))
    if (!broke) continue
    const piece = current.replace(/\s+/g, " ").trim()
    if (ABBREVIATION.test(piece)) continue
    if (piece) out.push(piece)
    current = ""
    while (/\s/.test(text[i + 1] || "")) i += 1
  }
  const rest = current.replace(/\s+/g, " ").trim()
  if (rest) out.push(rest)
  return out
}
