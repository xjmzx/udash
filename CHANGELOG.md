# Changelog

## 0.8.0 — 2026-12-23

- **The calendars page shows the week.** Each calendar is a column of its
  days with events, today to six days ahead, stacked without gaps and each
  named on its tile, with every event rather than only the next one. A
  calendar with none says NOTHING AHEAD, and when its next event is. Seven
  calendars fit; with more, clicking the header bar turns the page.
- **The clock is on the centre line.** The weekday header had pushed it 30px
  below the middle of the window. The clock, palette and host cards moved up
  by that much, and the empty row above them is 70px tall to make room.
- **A bitcoin row.** The row above the clock shows seven figures, one under
  each weekday: the price, its 24-hour change, the distance from the
  all-time high, the fee rate, the next difficulty adjustment, the blocks
  left until it, and the hashrate. They come from bitview.space every 10
  minutes; `bitcoin.json` can name your own bitview server or turn it off.
- **Flat symbols.** The moon is drawn in the page's own colour, at its real
  phase rather than the nearest of eight emoji, and so are the up and down
  arrows.
- **A thin strip heads each bottom card**, in the space the clock left.
- **Wider cards beside the clock.** The palette and host cards are four
  tiles across, not three, and the palette gains a light and a dark grey.
  The clock sits on a black card like the host's, its digits a little
  smaller to fit.
- **A place for lnd.** The last services row reads LND / DOWN. It is a
  placeholder; nothing checks for lnd yet.
- **Today is a solid cell** on the clock and calendar views, with no tiles
  showing through, and is tinted even with nothing on.

## 0.7.0 — 2026-12-08

- **A calendars page.** A new toggle at the top left, the view toggle's
  mirror, opens a page listing every configured calendar: a numbered swatch
  in its chip colour, the name, the next event (or the feed's error), and
  marks for calendars that tint days or share a colour with another. Room
  for 28; `--add-calendar` now stops at 20.

- **The calendar commands work on Windows.** The release build has no
  console, so `--add-calendar` and the rest printed nothing and read
  nothing. Now `--add-calendar` and `--delete-calendar` open a console
  window of their own and wait for Enter at the end, and the other flags
  print into the terminal they were run from (or into a redirect). Linux,
  macOS and debug builds are unchanged.
- **No console windows from the services card on Windows.** Its probes
  (`systemctl`, `bitcoin-cli`, `curl`) now spawn with `CREATE_NO_WINDOW`;
  without it every refresh would flash a console in front of the dashboard.

## 0.6.0 — 2026-12-03

- **The bottom band is six rows of colour, not two tinted cards.** The
  lattice showed through the tint, so a row of data lay across seven tiles
  and read as a wash over a grid. Each card now draws its own rows instead
  — one per row of data, the card's full width and a tile high, with the
  tile's own hairline and corner radius — and the lattice leaves those rows
  out. A row of figures sits on one band of colour its own height, which is
  the whole of the change: three on the left, three on the right.

- **The bottom band is three tile rows, one per row of data.** It was two
  rows carrying three, so each row stood on a third of two tiles and sat on
  no grid line at all; now a row is a tile row and its figures are centred
  on the tile. Everything in the band grew with it — values 40 to 44,
  labels 28 to 32, units 18 to 24 — the smallest furthest, since the gap
  between a figure and its unit was set when a row was two thirds of this
  height. The clock keeps its clearing above but no longer below: the band
  starts in the row under it.
- **The sunrise, sunset and moon are drawn, for the first time since
  October.** The backend has computed all three every cycle since the data
  layer landed, and the dashboard dropped them when it took pong's layout,
  which has nowhere to put them. They are the climate card's second column,
  one per row. They do **not** belong to the city on their row — the times
  are the primary city's and the moon is nobody's — so each is named, RISE
  and SET, in the small grey face the units use.

- **The bottom band is two cards of seven columns.** It was four — the
  readings, a forecast, the chain and the network — at 6/3/3/2 columns,
  which made the narrowest card the one that could least afford it. Now
  everything the weather knows is one card and every service is the other,
  both the same width, with two outlines and two tints where there were
  four.
- **The high and low is each city's own.** The forecast card showed three
  days for the first city, three rows standing beside three city rows: it
  read as one per city, which it was not. Today's high and low now sits on
  the city's own row. Open-Meteo already returns the daily block for every
  city in the same request, so this costs no extra call — and the
  three-day forecast still arrives in the snapshot for a view that wants it.
  It sits beside the current temperature, the two readings in the same unit
  together, with the air quality — an index, not a temperature — last.
- **The cities are ordered EDI, HAN, PEK.** The row order is the order of
  `locations` in `weather.json`, and the shipped default now matches. The
  first entry is still the primary — it drives the sunrise/sunset readout,
  which nothing currently draws — so the swap changes only what is on
  screen.
- **Every reading carries its unit.** The temperature's `°C` was part of the
  figure and the high/low had no unit at all; both are now drawn like the
  AQI unit — small, grey, aligned to the figure's baseline — which is what
  tells three columns of right-aligned numbers apart. The temperature
  travels from the backend as a bare number, as the AQI always has.

- **One face across the bottom band.** The row labels (TODAY, BTCD, NGNX),
  the city codes and the AQI unit were set in the regular-weight Ubuntu
  stack while the values beside them were in the page's bold face, so each
  card read as two different pieces of type. All of them are now the bold
  face at the sizes they already had, which leaves weight and colour — not
  the typeface — to tell a label from its value. The host card's two lines
  followed, so the bold face is now the only one the dashboard draws with.

- **The clock band shows no mini-tiles.** The time, the palette card and the
  host card fill those two rows, so the tiles behind them read as texture
  under the figures rather than as structure. The band is left out of the
  lattice in the clock view, which leaves the palette card's six solid
  swatches as the only tiles in it. The row either side of the band is drawn
  at half opacity, wash and hairline together, so the lattice steps down into
  the clearing rather than stopping at a hard edge. The calendar view keeps
  every row at full strength — there the tiles are day cells.

- **Temperature and air quality are one card.** They were a three-column
  card each, with the city named in both — the name written twice across six
  tile columns. One card over the same twelve tiles names it once, on the
  left, and keeps both readings in their own right-aligned column. The unit
  stays on every value, since with the row named only at its left that is
  what tells the two columns apart.
- **Cities are drawn as their airport code** — HAN, EDI, PEK — which fits a
  three-letter column where "BEIJING" needed seven. Every bundled city
  carries its own; where a city has more than one main airport it is the
  code closest to the city's name or to a former name of it (PEK not PKX,
  BKK not DMK, SHA not PVG, THR not IKA, BOM, CCU, SGN, RGN). A city that is
  not bundled falls back to the first three letters of its label, and an
  explicit `label` in weather.json overrides both. `udash --list-cities`
  shows the code beside each name.

- **The week is named.** A box over each day column carries its weekday,
  Monday to Sunday, with today's filled. It replaces the single centred
  "THU 03 DEC", which named today without saying which column today was —
  and the middle box is always Thursday's, not today's. The names are set in
  the date numeral's own face, weight and size, so the header, the dates and
  the month beside them read as one piece of type.
- **The month shows where it turns** — "NOV 30", "DEC 01" — printed on the
  first cell of the grid and on any 1st, so a view spanning two months says
  which is which. It sits beside the numeral rather than over it, in the
  numeral's own face, weight and size, only dimmer: on one line the numerals
  stay where they are across the whole grid and the event chips keep their
  room.
- The date numeral sits the same distance from its cell's top and right
  edges, rather than centred in its tile.
- **The header band keeps the grid's rhythm.** The boxes are 60 tall, and
  one GAP (20) clear of the lattice and of the top of the window — the same
  gap the tiles keep from each other, where the row first sat 4px off it.
  The three come to exactly one tile height, and the lattice is pushed down
  by that: it was centred in the active area with 70 clear top and bottom,
  and now sits 100 from the top and 40 from the bottom.
- The view toggle is centred in the right margin, on the weekday row's line.
  Its old spot at the lattice's right edge is inside Sunday's box now, and
  there is no room above the box either — but the margin beside the row is
  empty, since the paddles only reach the bottom of the lattice.
- `udash --delete-calendar` removes a calendar: it lists what is configured,
  takes a name or a number, confirms, and drops the name from
  `wash_priority` as well — left there it would tint days for a calendar no
  longer fetched. The calendar itself is untouched; only udash's copy of the
  address goes. A running udash drops its events within a couple of seconds.
- `udash --help` and `udash --version` (`-h`, `-V`). Help prints the config
  and cache folders this build actually reads, since a debug build reads
  `udash-dev` and help that names the wrong folder is worse than none.
- An unknown `--option` is refused with a pointer to `--help` instead of
  opening the window, so `--add-calender` does not look like a command that
  silently did nothing. Single-dash arguments are still ignored: macOS and
  the toolkits pass their own.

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
