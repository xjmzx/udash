# Changelog

## 0.4.0 — 2026-12-03

- **Calendars can be added without editing JSON**: `udash --add-calendar`
  asks for the name, the secret iCal address and a colour, fetches the feed
  once to check it answers and parses, then writes it into `calendars.json`.
  The address is typed at a prompt rather than passed as an argument, so it
  stays out of shell history and the process list; the write is atomic (a
  temporary file beside it, then a rename) and keeps mode 0600. Duplicate
  names and addresses are refused, unknown colours are refused, and every
  other key in the file — the template's `_comment` included — is left alone.
- `udash --list-calendars` shows what is configured. An address is printed as
  its host and length only: showing the tail would be no safer and no more
  use either, since every Google secret address ends "/basic.ics".
- **calendars.json is re-read while udash runs**, so a calendar added by hand
  or by `--add-calendar` appears within a couple of seconds instead of at the
  next launch. The poller stats the file on a short tick; on a change it
  fetches only calendars it has no events for, so an edit costs one request
  rather than one per calendar, and a removed calendar's events are dropped.
  Events are now kept per URL rather than per position, so adding or removing
  one cannot shuffle another's events onto the wrong name.
- An unconfigured udash no longer gives up. The calendar loop used to log
  "no calendars configured" and return, so the first calendar ever added did
  nothing until a restart.
- `wash_priority` moved from the identity card to the calendar state, so
  editing it also takes effect without a relaunch.
- Known gap on Windows: the release build has no console, so the two new
  commands print nothing there. The settings panel is the fix; until then
  Windows means editing the file by hand.

## 0.3.0 — 2026-12-03

- The calendar shows a **full seven-day week**, Monday to Sunday, in both
  views: four weeks of seven in the calendar view, this week across the top
  of the clock view. Saturday and Sunday had no cells before, so events on
  them were fetched and never drawn.
- The lattice behind it diverges from pong for the first time: tiles are
  100px, not 92, giving 14 columns instead of 15 — seven 2-column day cells
  of 220×220 rather than five 3-column cells, in the same outer rectangle
  (1660×940). pong's faded weekend brackets either side of the lattice are
  gone with the reason for them.
- The cards stay on the tile grid, but five of them do not divide fourteen
  columns, so the **network card is two columns where the other four are
  three**. Measured at their own fonts, the other four need 247–311px and
  would ellipsise their labels at 220 ("TODAY" became "TO…"); the network
  card's rows — a 3-4 letter caption against UP / OFF / — — need at most 204.
  Worth knowing for the planned Mullvad row: "MULLVAD DOWN" measures 306 and
  would be truncated there.
- The group frames moved off the static layer and are drawn with the clock
  view's cards. They outline those cards, and a card spans three tile columns
  where a day cell spans two, so in the calendar view they were cutting across
  the day grid for nothing.
- Over the weekend the strip no longer jumps to next Monday; it stays on this
  week, so today is always on it.

## 0.2.1 — 2026-11-04

- Release workflow: a `v*` tag now also builds a macOS arm64 `.dmg` and
  appends it to the release the Linux job publishes. The Linux job still owns
  the release notes. No Windows job yet.
- macOS: the chain and network cards show the same rows as on Linux (BTCD,
  ELEC, BLOCK · NGNX, TOR), read from `launchctl list` instead of listing
  every `brew` service. A daemon with no launchd job falls back to a port
  check.
- BLOCK falls back to bitcoind's REST interface (`/rest/chaininfo.json`,
  `rest=1`) when `bitcoin-cli` cannot reach the node, on every OS.
- macOS: the daemon probes find `bitcoin-cli` in `/opt/homebrew/bin` and
  `/usr/local/bin` when udash is opened from Finder.

## 0.2.0 — 2026-10-28

- Renamed **ding → udash**: binary, package, `.desktop`, icon, config and
  cache folders (`udash`, `udash-dev`), identifier `uk.fizx.udash`. Ubuntu
  ships an unrelated `ding` package (a Tk dictionary, 1.9) whose higher
  version number made apt replace ding 0.1.0's .deb with it.
- First run copies `calendars.json`, `weather.json`, `theme.json` from the
  old `ding` config folder (then pong's, as before) for any file udash lacks.

## 0.1.0 — 2026-10-24

- App shell from dnsubs: Tauri 2, React 19, Tailwind v3.
- Per-OS config and cache folders (`ding`, `ding-dev` for debug builds).
- First-run import of pong's `calendars.json`, `weather.json`, `theme.json`.
- fizx/upleb themes, alternating per launch or pinned in `theme.json`.
- Single instance: a second launch focuses the running window.
- Esc / Q quit.
- Data back end ported from pong to Rust: Open-Meteo weather + air quality
  (162 bundled cities, geocode cache), Google Calendar ICS feeds (own ICS
  reader; repeats, exclusions, moved and cancelled instances, multi-day
  events), daemon status (systemd + bitcoind on Linux, brew on macOS).
- Calendar matches pong's per-day output on a real feed. Changes from pong:
  a failed fetch keeps the calendar's last events; all-day events and
  floating times are read in local time; cancelled events are left out.
- `ding --check` prints one fetch of everything as JSON; `ding --list-cities`.
- Dropped pong's openclaw port check (unused); the network card shows
  nginx and tor.
- Tailwind font families for pong's three faces: Ubuntu, Google Sans Flex,
  DejaVu Sans.
- Dashboard layout ported from pong on its 1920×1080 canvas, scaled to the
  window: mini-tile lattice (one element per tile), weekend brackets, group
  outlines, card tints, palette card, user@host card, colon-pinned clock,
  the five bottom-band cards, the week strip with day washes and event
  chips, the 4-week calendar view and its toggle, static paddles. Checked
  against offscreen pong renders of the same made-up data, both themes.
- Event chips use DejaVu Sans Condensed Bold, which is what pong's
  "dejavu sans" bold resolves to.
- `wash_priority` in calendars.json replaces pong's hard-coded calendar
  names for the day tints.
- Browser dev mode with made-up data (`src/dev/mock.ts`, `?theme=upleb`).
- Live cues, so the dashboard never looks frozen: the clock's colon blinks
  each second (lit for the first half), and the paddles rest on the
  lattice's baseline, the left one rising and falling on each minute
  change and the right one marking the clock face: full height on the
  hour, half on the half hour, a quarter on the quarters, a small bounce
  on other 5-minute marks. The clock now ticks on
  real second boundaries. Both respect reduced-motion.
- Bundled pong's clock face (static Google Sans Flex Bold, SIL OFL 1.1) for
  the clock, card values and date numerals. The clock stays one run of text
  so the font raises the colon between the digits, as in pong; the blink
  dims the colon with a mask.
- Release workflow: a `v*` tag runs the tests, builds the `.deb` (Linux
  x86_64) and publishes it on a GitHub Release, as dstack's does. macOS and
  Windows jobs to follow, in nping's shape.
