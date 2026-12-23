import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { inTauri } from "./tauri";
import { mockSnapshot } from "../dev/mock";

// Mirrors the Rust types in src-tauri/src/{weather,calendar,services,bitcoin}.rs.

export type Rgb = [number, number, number];

export interface WeatherState {
  cities: { label: string; code: string; temp: string; hilo: string }[];
  /** band: 0 good, 1 moderate, 2 unhealthy for sensitive groups, 3 unhealthy+ */
  aqi: { label: string; text: string; band: number | null }[];
  /** primary city's sunrise, sunset: local "HH:MM" */
  sun: [string, string] | null;
  /** The primary city's next three days. Nothing draws it since the climate
   *  card went to a per-city high and low; it still arrives, so a forecast
   *  view can have it without a backend change. */
  forecast: { day: string; hilo: string }[];
  /** Moon phase: 0 new, through 0.5 full, to 1. */
  moon: number;
  updated: string | null;
}

export interface NextEvent {
  start: string;
  all_day: boolean;
  time: string | null;
  summary: string;
  location: string;
}

export interface DayEvent {
  color: Rgb | null;
  name: string;
  summary: string;
  time: string | null;
}

export interface CalendarState {
  status: "starting" | "ok" | "no-config";
  calendars: { name: string; color: Rgb | null; next: NextEvent | null; error: string | null }[];
  /** "YYYY-MM-DD" -> events: all-day first, then by time */
  by_date: Record<string, DayEvent[]>;
  updated: string | null;
  /** Calendar names whose colour tints a day, highest first. It arrives with
   *  the calendar state, not the identity card, so editing calendars.json
   *  reaches the window without a relaunch. */
  wash_priority: string[];
}

export type Tone = "ok" | "accent" | "auburn" | "muted";

export interface ServicesState {
  chain: { caption: string; value: string; tone: Tone }[];
  net: { caption: string; value: string; tone: Tone }[];
}

export interface BitcoinItem {
  label: string;
  /** "—" when the server did not say. */
  text: string;
  unit: string | null;
  /** A change's direction, drawn as an arrow; null for anything that is not one. */
  up: boolean | null;
}

export interface BitcoinState {
  /** All seven, or none when bitcoin.json turns the row off or nothing has
   *  arrived. */
  items: BitcoinItem[];
}

export interface Snapshot {
  weather: WeatherState;
  calendar: CalendarState;
  services: ServicesState;
  bitcoin: BitcoinState;
}

/** The live dashboard data: the current snapshot, then each update. */
export function useSnapshot(): Snapshot | null {
  // a plain browser in dev mode gets made-up data (src/dev/mock.ts)
  const [snap, setSnap] = useState<Snapshot | null>(() => (!inTauri && import.meta.env.DEV ? mockSnapshot() : null));

  useEffect(() => {
    if (!inTauri) return;
    let alive = true;
    const unlisten: Array<() => void> = [];
    const on = <K extends keyof Snapshot>(key: K) =>
      listen<Snapshot[K]>(key, (e) => setSnap((s) => (s ? { ...s, [key]: e.payload } : s))).then((u) =>
        alive ? unlisten.push(u) : u(),
      );

    // Listen first, then fetch the snapshot, so no update falls between.
    Promise.all([on("weather"), on("calendar"), on("services"), on("bitcoin")])
      .then(() => invoke<Snapshot>("snapshot"))
      .then((s) => alive && setSnap(s));

    return () => {
      alive = false;
      unlisten.forEach((u) => u());
    };
  }, []);

  return snap;
}
