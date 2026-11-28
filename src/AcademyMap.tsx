import { useState } from "react"
import { Avatar } from "./Avatar"
import { buildAcademyMap, type MapFloor, type MapRoom } from "./knownMap"
import type { GameState } from "./types"

type Slot = { c: number; r: number; w: number; h: number }

const PLANS: Record<MapFloor, { tone: string; slots: Record<string, Slot> }> = {
  "Floor 1": {
    tone: "indoors",
    slots: {
      "Main hall": { c: 1, r: 1, w: 4, h: 1 },
      Classroom: { c: 1, r: 2, w: 2, h: 1 },
      Kitchen: { c: 3, r: 2, w: 1, h: 1 },
      Laundry: { c: 4, r: 2, w: 1, h: 1 },
      "Dining hall": { c: 1, r: 3, w: 3, h: 1 },
      Infirmary: { c: 4, r: 3, w: 1, h: 1 },
    },
  },
  "Floor 2": {
    tone: "indoors",
    slots: {
      Gymnasium: { c: 1, r: 1, w: 2, h: 2 },
      Dojo: { c: 3, r: 1, w: 2, h: 1 },
      "Music room": { c: 3, r: 2, w: 1, h: 1 },
      "Art room": { c: 4, r: 2, w: 1, h: 1 },
      "Gym storage": { c: 1, r: 3, w: 2, h: 1 },
      "Gym loft": { c: 3, r: 3, w: 2, h: 1 },
    },
  },
  "Floor 3": {
    tone: "indoors",
    slots: {
      Dorms: { c: 1, r: 1, w: 2, h: 2 },
      Library: { c: 3, r: 1, w: 2, h: 2 },
      "Dorm hallway": { c: 1, r: 3, w: 4, h: 1 },
    },
  },
  Outdoors: {
    tone: "outdoors",
    slots: {
      Courtyard: { c: 1, r: 1, w: 2, h: 2 },
      Garden: { c: 3, r: 1, w: 2, h: 1 },
      Pool: { c: 3, r: 2, w: 2, h: 1 },
      Greenhouse: { c: 1, r: 3, w: 4, h: 1 },
    },
  },
  Underground: {
    tone: "underground",
    slots: {
      "Trial room": { c: 1, r: 1, w: 4, h: 2 },
    },
  },
}

function taken(slots: Slot[]): Set<string> {
  const cells = new Set<string>()
  for (const slot of slots) {
    for (let row = slot.r; row < slot.r + slot.h; row++) {
      for (let col = slot.c; col < slot.c + slot.w; col++) cells.add(`${col},${row}`)
    }
  }
  return cells
}

function placeRooms(rooms: MapRoom[], floor: MapFloor): { room: MapRoom; slot: Slot }[] {
  const plan = PLANS[floor]
  const placed: { room: MapRoom; slot: Slot }[] = []
  const extras: MapRoom[] = []
  for (const room of rooms) {
    const slot = plan.slots[room.name]
    if (slot) placed.push({ room, slot })
    else extras.push(room)
  }
  const cells = taken(placed.map((item) => item.slot))
  let row = 1
  let col = 1
  for (const room of extras) {
    while (cells.has(`${col},${row}`)) {
      col += 1
      if (col > 4) {
        col = 1
        row += 1
      }
    }
    const slot = { c: col, r: row, w: 1, h: 1 }
    placed.push({ room, slot })
    cells.add(`${col},${row}`)
    col += 1
    if (col > 4) {
      col = 1
      row += 1
    }
  }
  return placed
}

export function AcademyMap({ game }: { game: GameState }) {
  const map = buildAcademyMap(game)
  const here = map.rooms.find((room) => room.here)?.floor
  const [picked, setPicked] = useState<MapFloor | null>(null)
  const floor = picked && map.floors.includes(picked) ? picked : here && map.floors.includes(here) ? here : map.floors[0]
  const rooms = floor ? map.rooms.filter((room) => room.floor === floor) : map.rooms
  const plan = floor ? placeRooms(rooms, floor) : []

  if (!map.rooms.length) {
    return (
      <section className="academy-map" aria-label="Academy map">
        <p className="meta">No rooms in the notes yet.</p>
      </section>
    )
  }

  return (
    <section className="academy-map" aria-label="Academy map">
      {map.floors.length > 1 && (
        <div className="map-floors" role="tablist" aria-label="Floors">
          {map.floors.map((name) => (
            <button key={name} type="button" role="tab" aria-selected={name === floor} className={name === floor ? "on" : ""} onClick={() => setPicked(name)}>
              {name}
            </button>
          ))}
        </div>
      )}
      <div className={`floor-plan ${floor ? PLANS[floor].tone : "indoors"}`}>
        <span className="map-north" aria-hidden="true">N</span>
        {plan.map(({ room, slot }) => {
          const who = room.people.map((person) => (person.you ? "You" : person.name.split(" ")[0])).join(", ")
          return (
            <article
              key={room.name}
              className={["map-room", room.here ? "here" : "", room.body ? "body" : ""].filter(Boolean).join(" ")}
              style={{ gridColumn: `${slot.c} / span ${slot.w}`, gridRow: `${slot.r} / span ${slot.h}` }}
              aria-label={room.body ? `${room.name}. A body was found here. ${who}` : who ? `${room.name}. ${who}` : room.name}
            >
              <h3>{room.name}</h3>
              {room.body && <b className="body-mark">Body</b>}
              {room.people.length > 0 && (
                <div className="map-people">
                  {room.people.map((person) => (
                    <span key={person.id} className={person.you ? "you" : undefined} title={person.you ? "You" : person.name}>
                      <Avatar icon={person.icon} color={person.color} size="xs" />
                    </span>
                  ))}
                </div>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
