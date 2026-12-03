import { PLAYER_ID, personById } from "./people"
import type { Scenario } from "./scenario"
import type { Bond, GameState, PeerBond, Phase, PostKind, ThreadKind } from "./types"

export type WireMessage = { threadId: string; speakerId: string; text: string }
export type WireReaction = { messageId: string; icon: string; from: string }

export type WireThread = {
  id: string
  kind: Extract<ThreadKind, "dm" | "side">
  title: string
  memberIds: string[]
  messages: { speakerId: string; text: string }[]
}

export type ChatResponse = {
  messages: WireMessage[]
  newThreads: WireThread[]
  reactions?: WireReaction[]
  bonds?: Bond[]
  peers?: PeerBond[]
  unavailable?: string[]
  hiding?: string[]
  note?: string
  clueIds?: string[]
  finders?: string[]
  advance?: PassResponse
  scenario?: Scenario
  locations?: Record<string, string>
  called?: Record<string, string>
  place?: string
  evidence?: { name: string; description: string }
}

export type PassResponse = {
  chapter: number
  day: number
  phase: Phase
  pass: number
  deaths: string[]
  summary: string
  bonds: Bond[]
  peers?: PeerBond[]
  reactions?: WireReaction[]
  casebook: string
  posts: { authorId: string; timeLabel: string; body: string; kind: PostKind; comments?: { authorId: string; text: string }[] }[]
  messages: WireMessage[]
  newThreads: WireThread[]
  note?: string
  poll?: { prompt: string; options: string[]; votes: { from: string; choice: string }[] }
  timeline?: string
  finders?: string[]
  scenario?: Scenario
  locations?: Record<string, string>
  seenBody?: string
  bodyAnnouncement?: boolean
  called?: Record<string, string>
  system?: string
  unavailable?: string[]
  hiding?: string[]
}

export type TimelineNote = { label: string; text: string }

function compact(game: GameState) {
  return {
    chapter: game.chapter,
    day: game.day,
    phase: game.phase,
    pass: game.pass,
    minute: game.minute,
    place: game.place,
    status: game.status,
    outreachMinute: game.outreachMinute,
    summary: game.summary,
    bonds: game.bonds,
    peers: game.peers || [],
    casebook: game.casebook,
    deaths: game.deaths,
    foundClues: game.foundClues || [],
    bodyFinders: game.bodyFinders || [],
    unavailable: game.unavailable || [],
    hiding: game.hiding || [],
    locations: game.locations || {},
    evidence: (game.saved || []).flatMap((item) => (item.kind === "object" && item.title && item.text ? [{ name: item.title, description: item.text }] : [])),
    scenario: game.scenario || null,
    posts: game.posts.slice(-8).map((post) => ({
      authorId: post.authorId,
      timeLabel: post.timeLabel,
      body: post.body,
      kind: post.kind,
    })),
    actions: (game.notebook || [])
      .filter((entry) => entry.kind === "action")
      .slice(-8)
      .map((entry) => {
        const name = personById(PLAYER_ID)?.name.split(" ")[0] || "Suzu"
        return entry.outcome ? `${name} did this: ${entry.text} What happened: ${entry.outcome}` : entry.text
      }),
    spoken: [
      ...game.posts.slice(-20).map((post) => ({ speakerId: post.authorId, text: post.body.slice(0, 240) })),
      ...game.threads.flatMap((thread) => thread.messages.filter((message) => message.speakerId !== "marker").slice(-40).map((message) => ({ speakerId: message.speakerId, text: message.text.slice(0, 240) }))),
    ].slice(-80),
    threads: game.threads.map((thread) => ({
      id: thread.id,
      kind: thread.kind,
      title: thread.title,
      memberIds: thread.memberIds,
      archived: thread.archived === true,
      recent: thread.messages.slice(-30).map((message) => ({
        id: message.id,
        speakerId: message.speakerId,
        text: message.savedFrom
          ? `[forwarded a saved ${message.savedFrom.kind} by ${message.savedFrom.title}: "${message.savedFrom.text.replace(/\s+/g, " ").slice(0, 180)}"]${message.text ? ` Note: ${message.text}` : ""}`
          : message.text,
      })),
    })),
  }
}

let pages = false

function staticHost(raw: string, status: number): boolean {
  const text = raw.trim()
  return text.startsWith("<") || (status === 405 && !text.startsWith("{"))
}

function localCall<T>(method: string, url: string, body?: unknown): Promise<T> {
  pages = true
  return import("./localApi").then((mod) => mod.localApi<T>(method, url, body))
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  if (pages) return localCall("POST", url, body)
  let response: Response
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error("Couldn't reach the dev server.")
  }
  const raw = await response.text()
  if (staticHost(raw, response.status)) return localCall("POST", url, body)
  let data: { error?: string }
  try {
    data = JSON.parse(raw) as { error?: string }
  } catch {
    throw new Error("The line returned something unreadable.")
  }
  if (!response.ok || data.error) throw new Error(data.error || "The line didn't answer.")
  return data as T
}

export type KeyStatus = {
  hasKey: boolean
  model: string
  source: "settings" | "env" | "none"
  keyHint: string
}

const EMPTY_KEY: KeyStatus = { hasKey: false, model: "", source: "none", keyHint: "" }

export function checkKey(): Promise<KeyStatus> {
  if (pages) return localCall<KeyStatus>("GET", "/api/health")
  return fetch("/api/health")
    .then(async (response) => {
      const raw = await response.text()
      if (staticHost(raw, response.status)) return localCall<KeyStatus>("GET", "/api/health")
      return JSON.parse(raw) as KeyStatus
    })
    .catch(() => EMPTY_KEY)
}

export function saveApiSettings(body: { apiKey?: string; model?: string; clearKey?: boolean }): Promise<KeyStatus> {
  return postJson("/api/settings", body)
}

export function sendChat(game: GameState, threadId: string, text: string): Promise<ChatResponse> {
  return postJson("/api/chat", { state: compact(game), threadId, text })
}

export function passTime(game: GameState, force = false): Promise<PassResponse> {
  return postJson("/api/pass", { state: compact(game), ...(force ? { force: true } : {}) })
}

export type OutreachResponse = {
  accepted: boolean
  messages: WireMessage[]
  newThreads: WireThread[]
  locations?: Record<string, string>
}

export function outreach(game: GameState): Promise<OutreachResponse> {
  return postJson("/api/outreach", { state: compact(game) })
}

export type ActionResponse = { outcome: string; place: string; clueId?: string; mood?: string; finders?: string[]; advance?: PassResponse; scenario?: Scenario; unavailable?: string[]; hiding?: string[]; seenBody?: string; locations?: Record<string, string>; called?: Record<string, string>; messages?: WireMessage[]; newThreads?: WireThread[]; evidence?: { name: string; description: string } }

export function commentOnPost(game: GameState, authorId: string, body: string, text: string): Promise<{ comments: { authorId: string; text: string }[] }> {
  return postJson("/api/comment", { state: compact(game), authorId, body, text })
}

export function requestScenario(cast?: import("./cast").CastBrief): Promise<import("./scenario").Scenario> {
  return postJson("/api/scenario", cast ? { cast } : {})
}

export function summarizeTimeline(slots: { label: string; sources: string }[]): Promise<{ notes: TimelineNote[] }> {
  return postJson("/api/timeline", { slots })
}

export function resolveAction(game: GameState, text: string): Promise<ActionResponse> {
  return postJson("/api/action", { state: compact(game), text })
}
