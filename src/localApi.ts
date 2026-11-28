import list from "../server/ultimates.txt?raw"
import { dispatchApi } from "../server/turn"
import { bindStore, browserStore } from "../server/store"
import { setTalentSource } from "../server/talents"

let ready = false

function boot() {
  if (ready) return
  bindStore(browserStore())
  setTalentSource(list)
  ready = true
}

export async function localApi<T>(method: string, url: string, body?: unknown): Promise<T> {
  boot()
  const result = await dispatchApi(method, url, body === undefined ? "" : JSON.stringify(body))
  const data = result.body as { error?: string }
  if (result.status >= 400 || data?.error) throw new Error(data?.error || "The line didn't answer.")
  return data as T
}
