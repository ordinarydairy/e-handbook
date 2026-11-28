import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
const DEFAULT_MODEL = "gemini-4-hydrogen"

let cachedKey: string | null = null

type StoredSettings = { apiKey: string; model: string }

const SETTINGS_PATH = path.resolve(".data/api.json")

function readStored(): StoredSettings {
  try {
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, "utf8")) as { apiKey?: unknown; model?: unknown }
    return {
      apiKey: typeof parsed.apiKey === "string" ? normalizeKey(parsed.apiKey) : "",
      model: typeof parsed.model === "string" ? parsed.model.trim().replace(/^models\//, "") : "",
    }
  } catch {
    return { apiKey: "", model: "" }
  }
}

let stored = readStored()

export type KeyStatus = {
  hasKey: boolean
  model: string
  source: "settings" | "env" | "none"
  keyHint: string
}

function envKey(): string {
  if (cachedKey !== null) return cachedKey
  const fromEnv = normalizeKey(process.env.GEMINI_API_KEY || "")
  const files = [
    path.resolve(".env.local"),
    path.resolve(".env"),
    path.join(os.homedir(), "aigram", ".env.local"),
    path.join(os.homedir(), "aigram", ".env"),
  ]
  cachedKey = fromEnv || files.map(readKeyFile).find(Boolean) || ""
  return cachedKey
}

export function keyStatus(): KeyStatus {
  const fromSettings = Boolean(stored.apiKey)
  const key = fromSettings ? stored.apiKey : envKey()
  const model = stored.model || (process.env.GEMINI_MODEL || DEFAULT_MODEL).replace(/^models\//, "")
  return {
    hasKey: Boolean(key),
    model,
    source: fromSettings ? "settings" : key ? "env" : "none",
    keyHint: key.length >= 4 ? `••••${key.slice(-4)}` : "",
  }
}

export function saveApiSettings(input: { apiKey?: string; model?: string; clearKey?: boolean }): KeyStatus {
  if (input.clearKey) stored = { ...stored, apiKey: "" }
  if (typeof input.apiKey === "string" && input.apiKey.trim()) stored = { ...stored, apiKey: normalizeKey(input.apiKey) }
  if (typeof input.model === "string") {
    const model = input.model.trim().replace(/^models\//, "").slice(0, 80)
    if (model && !/^[\w.-]+$/.test(model)) throw new Error("That model name is not usable.")
    stored = { ...stored, model }
  }
  fs.mkdirSync(path.dirname(SETTINGS_PATH), { recursive: true })
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify({ apiKey: stored.apiKey, model: stored.model }), { mode: 0o600 })
  return keyStatus()
}

function normalizeKey(key: string): string {
  return key.trim().replace(/^['"]|['"]$/g, "").replace(/^bearer\s+/i, "").trim()
}

function readKeyFile(file: string): string {
  try {
    const text = fs.readFileSync(file, "utf8")
    const match = text.match(/^GEMINI_API_KEY=(.*)$/m)
    return match ? normalizeKey(match[1] || "") : ""
  } catch {
    return ""
  }
}

export function loadGeminiKey(): string {
  if (stored.apiKey) return stored.apiKey
  return envKey()
}

function scrub(message: string, key: string): string {
  const clean = key ? message.split(key).join("[key]") : message
  return clean.replace(/\s+/g, " ").trim().slice(0, 280)
}

function errorMessage(raw: string, status: number): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: unknown }; message?: unknown }
    const message = parsed.error?.message ?? parsed.message
    if (typeof message === "string" && message.trim()) return message.trim().slice(0, 280)
  } catch {
    // plain text
  }
  const text = raw.replace(/\s+/g, " ").trim()
  return (text || `Request failed (${status})`).slice(0, 280)
}

function readGemini(data: unknown): string {
  if (!data || typeof data !== "object") return ""
  const record = data as {
    steps?: { type?: string; content?: { type?: string; text?: unknown }[] }[]
    promptFeedback?: { blockReason?: string }
    output_text?: unknown
    candidates?: { content?: { parts?: { text?: unknown }[] } }[]
  }
  if (record.promptFeedback?.blockReason) {
    throw new Error(`Gemini blocked the reply (${record.promptFeedback.blockReason}).`)
  }
  const texts: string[] = []
  for (const step of record.steps || []) {
    if (step.type && step.type !== "model_output") continue
    for (const block of step.content || []) {
      if (block.type && block.type !== "text") continue
      if (typeof block.text === "string") texts.push(block.text)
    }
  }
  if (!texts.length && typeof record.output_text === "string") texts.push(record.output_text)
  for (const candidate of record.candidates || []) {
    for (const part of candidate.content?.parts || []) {
      if (typeof part.text === "string") texts.push(part.text)
    }
  }
  return texts.join("")
}

function payload(model: string, system: string, user: string, maxTokens: number, jsonMode: boolean) {
  return {
    model: model.replace(/^models\//, ""),
    store: false,
    input: [{ type: "user_input", content: [{ type: "text", text: user }] }],
    ...(system ? { system_instruction: system } : {}),
    generation_config: {
      max_output_tokens: maxTokens,
      ...(jsonMode ? { thinking_level: "minimal", thinking_summaries: "none" } : {}),
    },
    ...(jsonMode
      ? {
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: { type: "object", additionalProperties: true },
          },
        }
      : {}),
  }
}

function isAuth(message: string): boolean {
  return /api key|API_KEY_INVALID|permission denied|unauthenticated/i.test(message)
}

function isMissingModel(message: string): boolean {
  return /not found|unknown model|invalid model|is not supported|no longer available/i.test(message)
}

function isDailyQuota(message: string): boolean {
  return /per day/i.test(message) || (/daily/i.test(message) && /quota|rate limit|resource_exhausted/i.test(message))
}

function isHighDemand(message: string): boolean {
  return /high demand|overloaded|UNAVAILABLE|\b503\b/i.test(message)
}

function isBriefLimit(message: string): boolean {
  return /rate limit|quota|resource_exhausted|\b429\b/i.test(message)
}

function isCapacity(message: string): boolean {
  return isHighDemand(message) || isBriefLimit(message) || /timed out|timeout/i.test(message)
}

// Ids that spend the same free daily cap. Call the canonical id once.
const ALIAS_OF: Record<string, string> = {
  "gemini-flash-latest": "gemini-3.8-flash",
  "gemini-3.7-flash": "gemini-3.8-flash",
}

const RETIRED = new Set([
  "gemini-3-flash",
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
  "gemini-2.5-flash-lite",
])

// Distinct free text models. Generous pools first. The 20-request Flash models stay last.
const GENEROUS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite-preview",
  "gemini-flash-lite-latest",
  "gemini-3-flash-preview",
  "gemini-3.5-flash",
]
const SCARCE = ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-4-hydrogen"]
const SCARCE_SET = new Set(SCARCE)
const FREE_MODELS = [...GENEROUS, ...SCARCE]

const LAST_PATH = path.resolve(".data/last-model.json")

function readLast(): string {
  try {
    const parsed = JSON.parse(fs.readFileSync(LAST_PATH, "utf8")) as { model?: unknown }
    return typeof parsed.model === "string" ? canonical(parsed.model) : ""
  } catch {
    return ""
  }
}

function rememberModel(model: string) {
  const name = canonical(model)
  if (!name || RETIRED.has(name)) return
  try {
    fs.mkdirSync(path.dirname(LAST_PATH), { recursive: true })
    fs.writeFileSync(LAST_PATH, JSON.stringify({ model: name }), { mode: 0o600 })
  } catch {
    // the next call still uses the in-memory success
  }
}

type ParkReason = "daily" | "demand" | "missing" | "brief"
type Park = { until: number; reason: ParkReason }

const COOLDOWN_PATH = path.resolve(".data/model-cooldowns.json")
const parks = new Map<string, Park>()

function loadParks() {
  try {
    const parsed = JSON.parse(fs.readFileSync(COOLDOWN_PATH, "utf8")) as Record<string, { until?: unknown; reason?: unknown }>
    const now = Date.now()
    for (const [model, entry] of Object.entries(parsed)) {
      if (!/^[\w.-]+$/.test(model) || !entry || typeof entry.until !== "number" || entry.until <= now) continue
      const reason: ParkReason =
        entry.reason === "daily" || entry.reason === "demand" || entry.reason === "missing" || entry.reason === "brief"
          ? entry.reason
          : "brief"
      parks.set(model, { until: entry.until, reason })
    }
  } catch {
    // no cooldown file yet
  }
}

function saveParks() {
  const data: Record<string, Park> = {}
  const now = Date.now()
  for (const [model, park] of parks) {
    if (park.until > now) data[model] = park
  }
  try {
    fs.mkdirSync(path.dirname(COOLDOWN_PATH), { recursive: true })
    fs.writeFileSync(COOLDOWN_PATH, JSON.stringify(data), { mode: 0o600 })
  } catch {
    // this process still honors the in-memory parks
  }
}

let loadedMtime = -1

function refreshParks() {
  let mtime = 0
  try {
    mtime = fs.statSync(COOLDOWN_PATH).mtimeMs
  } catch {
    mtime = 0
  }
  if (mtime === loadedMtime) return
  parks.clear()
  loadParks()
  loadedMtime = mtime
}

function canonical(model: string): string {
  const name = model.trim().replace(/^models\//, "")
  return ALIAS_OF[name] || name
}

function park(model: string, ms: number, reason: ParkReason, write = true) {
  const name = canonical(model)
  const until = Date.now() + ms
  const current = parks.get(name)
  const shorten = current && (reason === "demand" || reason === "brief") && (current.reason === "demand" || current.reason === "brief") && current.until > until
  if (!current || current.until < until || shorten || (reason === "daily" && current.reason !== "daily")) {
    parks.set(name, { until, reason })
  }
  if (write) saveParks()
}

function parked(model: string, now: number): Park | undefined {
  const entry = parks.get(canonical(model))
  if (!entry || entry.until <= now) return undefined
  if ((entry.reason === "demand" || entry.reason === "brief") && entry.until - now > 30_000) return undefined
  return entry
}

function soonestDemandWait(now: number): number {
  let wait = Infinity
  for (const model of FREE_MODELS) {
    const entry = parks.get(canonical(model))
    if (!entry || entry.until <= now || (entry.reason !== "demand" && entry.reason !== "brief")) continue
    wait = Math.min(wait, entry.until - now)
  }
  return wait
}

function mentionedModel(message: string): string | null {
  const match = message.match(/models\/(gemini-[\w.-]+)|model\s+(gemini-[\w.-]+)/i)
  const name = match?.[1] || match?.[2]
  return name ? canonical(name) : null
}

function dailyParkMs(message: string): number {
  const match = message.match(/retry in\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?/i)
  if (match && (match[1] || match[2] || match[3])) {
    const ms = ((Number(match[1] || 0) * 60 + Number(match[2] || 0)) * 60 + Number(match[3] || 0)) * 1000 + 60_000
    return Math.min(Math.max(ms, 60_000), 24 * 60 * 60 * 1000)
  }
  return overnightMs()
}

function overnightMs(): number {
  const now = new Date()
  const next = new Date(now)
  next.setHours(8, 0, 0, 0)
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1)
  return Math.min(Math.max(next.getTime() - now.getTime(), 8 * 60 * 60 * 1000), 24 * 60 * 60 * 1000)
}

export function isBusyError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ""
  return message === "BUSY" || isCapacity(message)
}

export function isQuotaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ""
  return message === "QUOTA" || isDailyQuota(message)
}

async function once(model: string, key: string, system: string, user: string, maxTokens: number): Promise<string> {
  const post = async (jsonMode: boolean) => {
    let response: Response
    try {
      response = await fetch(GEMINI_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(payload(model, system, user, maxTokens, jsonMode)),
        signal: AbortSignal.timeout(120000),
      })
    } catch (error) {
      const aborted = error instanceof Error && error.name === "TimeoutError"
      const cause = error instanceof Error && error.cause && typeof error.cause === "object" && "code" in error.cause ? String(error.cause.code) : ""
      if (cause) console.error(`gemini reach ${model}: ${cause}`)
      throw new Error(aborted ? "The model timed out." : "The dev server could not reach Gemini.")
    }
    return response
  }
  let response = await post(true)
  if (!response.ok && response.status === 400) response = await post(false)
  const raw = await response.text()
  if (!response.ok) throw new Error(errorMessage(raw, response.status))
  let data: unknown
  try {
    data = JSON.parse(raw) as unknown
  } catch {
    throw new Error(errorMessage(raw, response.status))
  }
  const text = readGemini(data).trim()
  if (!text) throw new Error("The model returned an empty reply.")
  return text
}

function preferredModel(): string {
  return canonical(stored.model || process.env.GEMINI_MODEL || DEFAULT_MODEL)
}

function readyName(model: string, used: Set<string>, now: number): string {
  const name = canonical(model)
  if (!name || used.has(name) || RETIRED.has(name) || parked(name, now)) return ""
  return name
}

// Reuse the last roomy success, then any roomy model that is free. When those are
// busy or out of daily requests, use a 20-request model that is still available.
function pick(used: Set<string>): string {
  refreshParks()
  const now = Date.now()
  const last = readyName(readLast(), used, now)
  if (last && !SCARCE_SET.has(last)) return last
  for (const model of GENEROUS) {
    const name = readyName(model, used, now)
    if (name) return name
  }
  if (last) return last
  const preferred = readyName(preferredModel(), used, now)
  const scarce = preferred && SCARCE_SET.has(preferred) ? [preferred, ...SCARCE] : SCARCE
  for (const model of scarce) {
    const name = readyName(model, used, now)
    if (name) return name
  }
  return ""
}

function freeRoster(): string[] {
  return [...new Set([readLast(), preferredModel(), ...FREE_MODELS].map((model) => canonical(model)).filter((model) => model && !RETIRED.has(model)))]
}

function everyFreeModelDaily(now: number): boolean {
  const roster = freeRoster()
  return roster.length > 0 && roster.every((model) => parked(model, now)?.reason === "daily")
}

type Attempt = { used: Set<string> }

export async function geminiText(system: string, user: string, maxTokens: number, attempt?: Attempt): Promise<string> {
  const key = loadGeminiKey()
  if (!key) throw new Error("NO_KEY")
  const used = attempt?.used || new Set<string>()
  let last = "BUSY"
  let sawDaily = false
  let sawDemand = false
  for (let pass = 0; pass < 2; pass++) {
  for (let step = 0; step < FREE_MODELS.length; step++) {
    const name = pick(used)
    if (!name) break
    used.add(name)
    try {
      const text = await once(name, key, system, user, maxTokens)
      rememberModel(name)
      return text
    } catch (error) {
      last = scrub(error instanceof Error ? error.message : "Request failed", key)
      console.error(`gemini ${name}: ${last}`)
      if (isAuth(last)) throw new Error(last)
      const named = mentionedModel(last)
      if (named) used.add(named)
      if (isDailyQuota(last)) {
        const ms = dailyParkMs(last)
        park(name, ms, "daily")
        if (named) park(named, ms, "daily")
        sawDaily = true
        continue
      }
      if (isMissingModel(last) || /not available on the free tier|only available to paid|billing account/i.test(last)) {
        park(name, 24 * 60 * 60 * 1000, "missing")
        if (named && named !== name) park(named, 24 * 60 * 60 * 1000, "missing")
        continue
      }
      if (isHighDemand(last)) {
        park(name, 20_000, "demand")
        if (named) park(named, 20_000, "demand")
        sawDemand = true
        continue
      }
      if (isBriefLimit(last) || /timed out|timeout/i.test(last)) {
        park(name, 20_000, "brief")
        if (named) park(named, 20_000, "brief")
        sawDemand = true
        continue
      }
      if (last === "The model returned an empty reply." || last === "The dev server could not reach Gemini.") {
        park(name, 20_000, "brief")
        sawDemand = true
        continue
      }
      throw new Error(last)
    }
  }
    const wait = soonestDemandWait(Date.now())
    if (pass === 0 && wait > 0 && wait <= 25_000) {
      await new Promise((resolve) => setTimeout(resolve, wait + 300))
      used.clear()
      continue
    }
    break
  }
  const now = Date.now()
  if (everyFreeModelDaily(now)) throw new Error("QUOTA")
  if (sawDemand || sawDaily) throw new Error("BUSY")
  throw new Error(last)
}

function loosen(text: string): string {
  const cleaned = text.replace(/^\uFEFF/, "").replace(/```(?:json)?/gi, "").replace(/[“”]/g, '"')
  const start = cleaned.indexOf("{")
  if (start < 0) return ""
  const source = cleaned.slice(start)
  let out = ""
  let inString = false
  let escape = false
  let braces = 0
  let brackets = 0
  let started = false
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (escape) {
      out += ch
      escape = false
      continue
    }
    if (ch === "\\") {
      out += ch
      escape = true
      continue
    }
    if (ch === '"') {
      if (!inString) {
        inString = true
        out += ch
        continue
      }
      const next = source.slice(i + 1).match(/^\s*(.)/)?.[1] || ""
      if (started && braces > 0 && next && !",}]:".includes(next)) {
        out += '\\"'
        continue
      }
      inString = false
      out += ch
      continue
    }
    if (inString && (ch === "\n" || ch === "\r")) {
      out += "\\n"
      continue
    }
    if (!inString && ch === "{") {
      braces += 1
      started = true
    } else if (!inString && ch === "}") braces -= 1
    else if (!inString && ch === "[") brackets += 1
    else if (!inString && ch === "]") brackets -= 1
    out += ch
    if (started && braces === 0 && brackets <= 0) break
  }
  if (inString) out += '"'
  if (brackets > 0) out += "]".repeat(brackets)
  if (braces > 0) out += "}".repeat(braces)
  return out.replace(/,\s*([}\]])/g, "$1")
}

export function parseJson(text: string): unknown {
  const loose = loosen(text)
  if (!loose.includes("{")) throw new Error("no json")
  return JSON.parse(loose) as unknown
}

function keepError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ""
  return message === "NO_KEY" || message === "BUSY" || message === "QUOTA" || isAuth(message) || isCapacity(message)
}

export async function geminiJson(system: string, user: string, maxTokens: number): Promise<unknown> {
  try {
    return parseJson(await geminiText(system, user, maxTokens))
  } catch (error) {
    if (keepError(error)) throw error
    try {
      return parseJson(
        await geminiText(
          system,
          `${user}\n\nThat reply was not valid JSON. Return one JSON object only, with no markdown fence.`,
          maxTokens,
        ),
      )
    } catch (second) {
      if (keepError(second)) throw second
      if (second instanceof SyntaxError || (second instanceof Error && second.message === "no json")) {
        console.error(`gemini json: ${String(second instanceof Error ? second.message : "parse").slice(0, 180)}`)
        throw new Error("The model returned something that wasn't usable JSON.")
      }
      throw second
    }
  }
}
