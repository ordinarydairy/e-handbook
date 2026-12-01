# Student Handbook

A killing game told through a Hope's Peak student handbook. Each new class is written by Gemini: sixteen Japanese students, each with a different Ultimate talent, sealed in the academy with you. You are one of them. Monokuma is the headmaster.

There is no stock cast. Opening the handbook with a key and no save writes a new case. **This class again** replays the case you already have.

The day moves through morning, free time, afternoon, evening, and night, then a motive, a murder one or two days later, a body discovery, an investigation, a class trial, and a punishment. **Pass time** writes the next slice. The header shows your mood and the clock. Your place is the room you are standing in.

## Play

The handbook has five tabs.

- **Home** is the feed. Posts are grouped by the part of the day. Classmates can comment, and so can you. Monokuma gets one announcement per time skip. Anything else he adds is a comment on that post, and the announcement also pops up at the top of the screen.
- **Chats** is the class. Class Chat stays pinned at the top. System sits under it: Monokuma, in character, introduces the school rules there, and writes a longer account of a motive when he announces one. Students also message you and open smaller groups. Trial chat appears when the trial starts.
- **Contacts** is the class list. Someone unavailable is gray and cannot be messaged. Someone confirmed dead is gray, struck through, and shown with a gravestone.
- **Notebook** is where you write what you do. The academy map above that shows rooms you know, split into floors, with you and anyone placed in your room. During a trial the underground floor opens.
- **Profile** keeps your private note, which is a personal secret of yours, written in second person.

Messages arrive one at a time, with a typing line. The game is text only. If someone tells you to look at something or read something, they say what it is in the next line. If they invite you to where they are and you agree, you go there and the conversation continues as if you are in the room together. If you invite someone and they agree, they show up on the map.

A body is announced after three people have found it. Someone who says they found it, and anyone who then confirms that they see it or found it too, counts as having gone to that room. The announcement does not name who died or where. The people who found it may say so. Investigation starts at that hour, and the class trial follows.

During the investigation you can keep looking. Passing time asks you to keep looking until the case has three leads, and you can continue anyway. The trial uses only what was gathered. A wrong vote ends the game. **Start again** after that writes a new class.

The save lives in this browser under `hope-handbook-v5`.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:5174

`npm run build` typechecks and writes `dist/`. The production build uses the base path `/e-handbook/`.

## Key

Gemini needs an API key. Create one at https://aistudio.google.com/apikey

Locally the key stays on the dev server. Copy `.env.example` to `.env.local` and set `GEMINI_API_KEY`. If that file is missing, the server also reads `GEMINI_API_KEY` from `~/aigram/.env.local`. A key saved from the handbook is stored in `.data/` and is not committed. Do not prefix the variable with `VITE_`.

| Name | Role |
| --- | --- |
| `GEMINI_API_KEY` | Required for the dev server. Same variable Aigram uses. |
| `GEMINI_MODEL` | Optional. A preferred model name. |

Calls go to Gemini's interactions endpoint (`generativelanguage.googleapis.com/v1beta/interactions`). The server tries a roomier free model first, then the scarcer ones, and parks a model briefly when it is crowded. The fallback name, when nothing else is set, is `gemini-4-hydrogen`.

On GitHub Pages the site is static, so the same game runs in the browser. Paste the key in the handbook. It stays in that browser and is sent to Gemini from the page. The deployed handbook is https://ordinarydairy.github.io/e-handbook/
