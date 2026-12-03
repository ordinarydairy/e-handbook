export type HeldEvidence = { name: string; description: string }

const PAPER = /\b(?:notes?|files?|dossiers?|documents?|reports?|diar(?:y|ies)|letters?|logs?|printouts?|records?)\b/i

export function citesRecord(text: string): boolean {
  return /\b(?:found|read|saw|opened|checked|according to|pulled|left)\s+(?:a|the|his|her|their|this|that|some)?\s*(?:notes?|files?|dossiers?|documents?|reports?|diar(?:y|ies)|letters?|logs?|printouts?|records?)\b/i.test(text)
    || /\b(?:notes?|files?|dossiers?|documents?|reports?|diar(?:y|ies)|letters?|logs?|printouts?)\s+(?:says|said|explains|explained|lists|listed|shows|showed|claims|claimed|names|named)\b/i.test(text)
    || /\b(?:on|in)\s+the\s+(?:notes?|files?|dossier|report|diary)\b/i.test(text)
}

function tidyName(raw: string): string {
  return raw
    .replace(/\b(?:please|now|too|as well|for later|for the trial)\b/gi, "")
    .replace(/^(?:the|a|an)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim()
}

function label(name: string): string {
  const clean = tidyName(name)
  if (!clean) return ""
  return clean[0].toUpperCase() + clean.slice(1)
}

export function pickupTarget(text: string): { name: string } | null {
  const clean = text.replace(/\s+/g, " ").trim()
  if (!clean || clean.length > 400) return null
  const named = /\b(?:save|keep|bag|log)\s+(?:the\s+|this\s+|that\s+)?([a-z0-9][^.]{1,48}?)\s+as\s+evidence\b/i.exec(clean)
  if (named && !/^(?:this|that|it)$/i.test(named[1].trim())) return { name: tidyName(named[1]) }
  if (/\b(?:let'?s\s+)?(?:save|keep|hold)\s+(?:this|that|it)\s+as\s+evidence\b/i.test(clean) || /\blet'?s\s+save\s+(?:this|that|it)\b/i.test(clean)) return { name: "" }
  const pick = /\b(?:i\s+)?(?:pick(?:\s+it)?\s+up|grab|pocket|snag|collect|take)\s+(?:up\s+)?(?:the\s+|this\s+|that\s+|a\s+|an\s+)?([a-z0-9][^.,!?]{1,48})/i.exec(clean)
  if (!pick) return null
  const name = tidyName(pick[1].replace(/\s+with\s+me$/i, ""))
  if (!name || /^(?:it|this|that|something|one)$/i.test(name)) return { name: "" }
  if (/^(?:look|walk|break|seat|minute|second|moment|nap|picture|photo)$/i.test(name)) return null
  return { name }
}

function sentences(sources: string[]): string[] {
  return sources
    .flatMap((source) => source.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/))
    .map((line) => line.trim())
    .filter((line) => line.length > 12 && !pickupTarget(line))
}

function mentions(line: string, name: string): boolean {
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2)
  if (!words.length) return false
  const hay = line.toLowerCase()
  return words.every((word) => hay.includes(word))
}

function guessName(lines: string[]): string {
  const stop = new Set(["on", "in", "at", "of", "with", "from", "by", "for", "to", "and", "into", "over", "under", "near"])
  for (const line of [...lines].reverse()) {
    const hit = /\b(?:a|an|the)\s+([a-z]+(?:\s+[a-z]+){0,3})/i.exec(line)
    if (!hit) continue
    const kept: string[] = []
    for (const word of hit[1].split(/\s+/)) {
      if (stop.has(word.toLowerCase())) break
      kept.push(word)
    }
    const name = tidyName(kept.join(" "))
    if (!name || PAPER.test(name) || /^(?:room|floor|door|body|person|student|class|one)$/i.test(name)) continue
    return name
  }
  return ""
}

function describe(name: string, lines: string[]): string {
  const hits = lines.filter((line) => !citesRecord(line) && !PAPER.test(line) && (name ? mentions(line, name) : true))
  const picked = (hits.length ? hits : lines.filter((line) => !citesRecord(line) && !PAPER.test(line))).slice(-2)
  return picked.join(" ").replace(/\s+/g, " ").trim().slice(0, 280)
}

export function evidenceFrom(request: string, sources: string[], held: string[] = []): HeldEvidence | null {
  const target = pickupTarget(request)
  if (!target) return null
  const lines = sentences(sources)
  const name = label(target.name || guessName(lines))
  if (!name || PAPER.test(name) || name.split(/\s+/).length > 6) return null
  if (held.some((item) => item.toLowerCase() === name.toLowerCase())) return null
  const description = describe(name, lines)
  if (description.length < 12) return null
  return { name, description }
}
