import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { Store } from "./store"

const dir = path.resolve(".data")

export function nodeStore(): Store {
  return {
    read(name) {
      try {
        return fs.readFileSync(path.join(dir, name), "utf8")
      } catch {
        return ""
      }
    },
    write(name, text) {
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, name), text, { mode: 0o600 })
    },
    version(name) {
      try {
        return fs.statSync(path.join(dir, name)).mtimeMs
      } catch {
        return 0
      }
    },
  }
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

export function readEnvKey(): string {
  const files = [
    path.resolve(".env.local"),
    path.resolve(".env"),
    path.join(os.homedir(), "aigram", ".env.local"),
    path.join(os.homedir(), "aigram", ".env"),
  ]
  return files.map(readKeyFile).find(Boolean) || ""
}
