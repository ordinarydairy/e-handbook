import fs from "node:fs"
import type { IncomingMessage, ServerResponse } from "node:http"
import type { Plugin } from "vite"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { bindEnvReader } from "./server/gemini"
import { bindStore } from "./server/store"
import { nodeStore, readEnvKey } from "./server/store.node"
import { setTalentSource } from "./server/talents"
import { handleApi } from "./server/turn"

bindStore(nodeStore())
bindEnvReader(readEnvKey)
setTalentSource(fs.readFileSync(new URL("./server/ultimates.txt", import.meta.url), "utf8"))

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on("data", (chunk: Buffer) => {
      size += chunk.length
      if (size > 200_000) {
        reject(new Error("too large"))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")))
    req.on("error", reject)
  })
}

function apiPlugin(): Plugin {
  return {
    name: "bellwire-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || "").split("?")[0]
        if (!url.startsWith("/api/")) {
          next()
          return
        }
        void handleApi(req, res as ServerResponse, url, () => readBody(req)).catch(() => {
          if (res.writableEnded) return
          res.statusCode = 500
          res.setHeader("Content-Type", "application/json")
          res.end(JSON.stringify({ error: "The bell line failed." }))
        })
      })
    },
  }
}

export default defineConfig(({ command }) => ({
  base: command === "build" ? "/e-handbook/" : "/",
  plugins: [react(), apiPlugin()],
  server: { port: 5174, strictPort: true },
}))
