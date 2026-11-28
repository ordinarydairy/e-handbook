export type Store = {
  read(name: string): string
  write(name: string, text: string): void
  version(name: string): number
}

let store: Store = {
  read: () => "",
  write: () => {},
  version: () => 0,
}

export function bindStore(next: Store) {
  store = next
}

export function readStore(name: string): string {
  return store.read(name)
}

export function writeStore(name: string, text: string) {
  store.write(name, text)
}

export function storeVersion(name: string): number {
  return store.version(name)
}

const PREFIX = "hope-handbook-server:"

type Bucket = { getItem(key: string): string | null; setItem(key: string, value: string): void }

function bucket(): Bucket | null {
  const host = globalThis as { localStorage?: Bucket }
  return host.localStorage || null
}

export function browserStore(): Store {
  const versions = new Map<string, number>()
  return {
    read(name) {
      try {
        return bucket()?.getItem(PREFIX + name) || ""
      } catch {
        return ""
      }
    },
    write(name, text) {
      bucket()?.setItem(PREFIX + name, text)
      versions.set(name, (versions.get(name) || 0) + 1)
    },
    version(name) {
      return versions.get(name) || 0
    },
  }
}
