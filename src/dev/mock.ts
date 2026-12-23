// Made-up data for working on the layout in a plain browser (`npm run dev`,
// no Tauri). Dates are relative to today so the week strip always has
// something on it. Nothing here is real: invented events, generic weather.

import type { Snapshot } from "../lib/data";
import type { Identity } from "../lib/tauri";

const pad2 = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const PEACOCK: [number, number, number] = [3, 155, 229];
const FLAMINGO: [number, number, number] = [230, 124, 115];
const PISTACHIO: [number, number, number] = [125, 188, 88];
const MANGO: [number, number, number] = [255, 173, 70];

/** Twenty calendars, the most `--add-calendar` allows, for the calendars
 *  page: Google palette colours, one pair sharing a colour, one with none
 *  set, one whose feed fails. [name, colour, days ahead of the next event or
 *  null, its time or null for all-day, its summary] */
const CALENDARS: [string, [number, number, number] | null, number | null, string | null, string][] = [
  ["Run", PISTACHIO, 0, "18:00", "Easy 5k"],
  ["Work", MANGO, 1, "10:00", "Team call about the quarterly plan and budget"],
  ["Gym", FLAMINGO, 1, "18:00", "Legs"],
  ["Leave", PEACOCK, 2, null, "Off"],
  ["Birthdays", [142, 36, 170], 12, null, "Sam"],
  ["Bins", [97, 97, 97], 3, null, "Recycling"],
  ["Football", [11, 128, 67], 5, "19:45", "Five-a-side"],
  ["Holidays UK", [213, 0, 0], 17, null, "Christmas Day"],
  ["Choir", [121, 134, 203], 2, "19:30", "Rehearsal"],
  ["School", [246, 191, 38], 0, "15:15", "Pick-up"],
  ["Dentist & GP", [121, 85, 72], 30, "09:10", "Check-up"],
  ["Book club", [197, 202, 233], 9, "20:00", "Chapter 4"],
  ["Allotment", [125, 188, 88], 4, "08:00", "Watering rota"],
  ["Club nights", [244, 81, 30], 6, "23:00", "Warehouse"],
  ["Releases", [41, 121, 255], null, null, ""],
  ["Flights", [3, 155, 229], 22, "06:40", "EDI → HAN"],
  ["Plants", null, 1, null, "Feed the fern"],
  ["Car", [167, 155, 142], 40, null, "MOT due"],
  ["Pod recordings", [149, 117, 205], 3, "14:00", "Episode 31"],
  ["Shared house", [15, 152, 113], 0, "21:00", "House meeting"],
];

export function mockIdentity(): Identity {
  return { user: "you", host: "this-box", version: "0.1.0" };
}

export function mockSnapshot(now = new Date()): Snapshot {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const wd = (today.getDay() + 6) % 7;
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (wd <= 4 ? -wd : 7 - wd));
  const day = (offset: number) => iso(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset));

  // [offset from the strip's Monday, calendar, colour, summary, time]
  const events: [number, string, [number, number, number], string, string | null][] = [
    [0, "Run", PISTACHIO, "Morning run", "07:00"],
    [1, "Work", MANGO, "Team call about the quarterly plan and budget", "10:00"],
    [1, "Gym", FLAMINGO, "Legs", "18:00"],
    [2, "Leave", PEACOCK, "Off", null],
    [3, "Run", PISTACHIO, "Intervals 🏃", "06:30"],
    [3, "Work", MANGO, "Review", "11:00"],
    [3, "Work", MANGO, "Planning", "14:00"],
    [3, "Work", MANGO, "Retro", "16:00"],
    [3, "Work", MANGO, "Drinks", "18:00"],
    [7, "Work", MANGO, "Dentist", "09:30"],
    [9, "Gym", FLAMINGO, "Swim", "07:30"],
    [11, "Leave", PEACOCK, "Holiday", null],
    [12, "Leave", PEACOCK, "Holiday", null],
    [16, "Run", PISTACHIO, "Long run", "08:00"],
    [22, "Work", MANGO, "Conference ✈️", "09:00"],
  ];
  const by_date: Snapshot["calendar"]["by_date"] = {};
  for (const [off, name, color, summary, time] of events) {
    (by_date[day(off)] ??= []).push({ color, name, summary, time });
  }
  // each calendar's next event is on its day too, as the backend has it
  for (const [name, color, ahead, time, summary] of CALENDARS) {
    if (ahead === null) continue;
    const key = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead));
    (by_date[key] ??= []).push({ color, name, summary, time });
  }
  for (const list of Object.values(by_date)) {
    list.sort((a, b) => Number(a.time !== null) - Number(b.time !== null) || (a.time ?? "").localeCompare(b.time ?? ""));
  }

  return {
    weather: {
      cities: [
        { label: "EDINB", code: "EDI", temp: "4", hilo: "6/1" },
        { label: "HANOI", code: "HAN", temp: "30", hilo: "32/25" },
        { label: "BEIJING", code: "PEK", temp: "16", hilo: "18/7" },
      ],
      aqi: [
        { label: "EDINB", text: "29", band: 0 },
        { label: "HANOI", text: "88", band: 1 },
        { label: "BEIJING", text: "243", band: 3 },
      ],
      sun: ["05:55", "17:26"],
      forecast: [
        { day: "TODAY", hilo: "32/25" },
        { day: "SUN", hilo: "31/26" },
        { day: "MON", hilo: "31/26" },
      ],
      moon: 0.4,
      updated: now.toISOString(),
    },
    calendar: {
      status: "ok",
      wash_priority: ["Leave", "Gym", "Run"],
      calendars: CALENDARS.map(([name, color, ahead, time, summary]) => {
        const error = name === "Releases" ? "HTTP 404 from calendar.google.com" : null;
        if (ahead === null || error) return { name, color, next: null, error };
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead);
        return {
          name,
          color,
          next: { start: `${iso(d)}T${time ?? "00:00"}:00+00:00`, all_day: time === null, time, summary, location: "" },
          error,
        };
      }),
      by_date,
      updated: now.toISOString(),
    },
    services: {
      chain: [
        { caption: "BTCD", value: "UP", tone: "ok" },
        { caption: "ELEC", value: "UP", tone: "ok" },
        { caption: "BLOCK", value: "972,877", tone: "ok" },
      ],
      net: [
        { caption: "NGNX", value: "UP", tone: "ok" },
        { caption: "TOR", value: "OFF", tone: "muted" },
        { caption: "LND", value: "DOWN", tone: "muted" },
      ],
    },
    bitcoin: {
      items: [
        { label: "BTC", text: "$142,000", unit: null, up: null },
        { label: "24H", text: "2.6%", unit: null, up: false },
        { label: "FROM HIGH", text: "−61.8%", unit: null, up: null },
        { label: "FEE", text: "3", unit: "SAT/VB", up: null },
        { label: "DIFFICULTY", text: "−5.5%", unit: null, up: null },
        { label: "ADJUSTS IN", text: "1,475", unit: "BLOCKS", up: null },
        { label: "HASHRATE", text: "867", unit: "EH/S", up: null },
      ],
    },
  };
}
