# Student Handbook

A killing game told through a Hope's Peak student handbook. Sixteen Japanese students, each with an Ultimate talent, are sealed in the academy with you. You play Ren Amano, the Ultimate Navigator. Monokuma posts the rules.

The chapter follows the usual shape: morning, free time, nighttime, a motive, a body discovery, an investigation, a class trial, and a punishment. Then the next chapter starts. **Pass time** writes the handbook feed, which is a forum of short text posts. The class talks in one group chat. Students can also message you privately or pull you into a smaller group.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:5174

`npm run build` typechecks and writes `dist/`.

## Environment

The model key stays on the server. It is never sent to the browser.

| Name | Role |
| --- | --- |
| `GEMINI_API_KEY` | Required. Same variable Aigram uses. |
| `GEMINI_MODEL` | Optional. Defaults to `gemini-4-hydrogen`. |

Copy `.env.example` to `.env.local` and set the key. If that file is missing, the dev server also reads `GEMINI_API_KEY` from `~/aigram/.env.local`.

Calls go to Gemini's interactions endpoint (`generativelanguage.googleapis.com/v1beta/interactions`) with `x-goog-api-key`, a system instruction, and a `user_input` text block. That matches Aigram's dev proxy shape, except this app keeps the key server-side.

Without a key, the seeded morning still loads. Sending a message or passing time shows an error in the handbook.
