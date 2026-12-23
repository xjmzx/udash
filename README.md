# udash

*Formerly **ding**, renamed in 0.2.0: Ubuntu ships an unrelated `ding`
package (a Tk dictionary), and apt replaced ding's .deb with it.*

A dashboard on one screen: clock, date, weather and air quality, two
calendars, and the status of the daemons on this machine. The successor to **pong**'s dashboard mode,
rebuilt as a Tauri app without the Pong animation. Same layout, same
fizx/upleb theme alternation.

**Status:** steps 1–3 of [docs/plan.md](docs/plan.md) are done: the app
shell, the data back end, and pong's dashboard layout — clock view and the
4-week calendar view (toggle at the top right), a calendars page (toggle at
the top left), both themes. Packaging and releases come next.

The calendars page gives each calendar in `calendars.json` a column. The top
tile has a swatch in the colour its event chips use, numbered as
`--delete-calendar` numbers them, the name, and a note if the feed failed.
Below it are the calendar's days with events, from today to six days ahead,
stacked without gaps and each named on its tile. A calendar with none says
NOTHING AHEAD, with the date of its next event if it has one. Past seven
calendars, click the header bar for the next page.

**TINT n** marks a calendar that tints days (n is its place in
`wash_priority`); **SHARED** marks two calendars with the same colour, whose
chips cannot be told apart. udash holds at most 20 calendars;
`--add-calendar` refuses a 21st.

For layout work without the app, `npm run dev` in a plain browser shows the
dashboard with made-up data (`src/dev/mock.ts`); add `?theme=upleb` for the
other theme.

## Build and install

```
make deps       # once: npm install + cargo fetch
make dev        # run with hot reload
make check      # typecheck + cargo check
make install    # Linux: binary + .desktop + icon under ~/.local
make deb        # Linux: a .deb for another machine
./install.sh    # macOS: build the .app and install it to /Applications
```

### Releases

[`.github/workflows/release.yml`](.github/workflows/release.yml) builds a
`.deb` for Linux x86_64 and a `.dmg` for macOS arm64, and publishes them on a
GitHub Release when a `v*` tag is pushed (a tag with a hyphen, like `v0.2.0-beta.1`, is a pre-release). It
runs the Rust tests first. Set the version in all five files, commit, then
tag:

```
make version V=0.1.1
git commit -am "release: v0.1.1"
git tag v0.1.1 && git push origin main v0.1.1
```

It can also be run by hand from the Actions tab, naming an existing tag. The
Linux job creates the release and owns its notes; the macOS and Windows jobs
append their `.dmg` and `_x64-setup.exe` to it. A local Windows build
(`npm run tauri build -- --bundles nsis`) needs CMake on `PATH`, because
rustls's default crypto backend (`aws-lc-sys`) builds with it there, and
`AWS_LC_SYS_PREBUILT_NASM=1` saves installing NASM as well; the release job
sets the same. The `.dmg` is unsigned and un-notarised, like the rest of the suite, so
Gatekeeper refuses its first launch until the app is opened from the context
menu or cleared with `xattr -dr com.apple.quarantine /Applications/udash.app`.

Debug builds keep their config and cache in `udash-dev` folders, so a dev run
never touches the installed app's state.

## Configuration

udash reads its config from the per-OS config folder, the same places pong
used, under `udash` instead of `pong`:

| OS | Config | Cache |
| --- | --- | --- |
| Linux | `$XDG_CONFIG_HOME/udash` or `~/.config/udash` | `$XDG_CACHE_HOME/udash` or `~/.cache/udash` |
| macOS | `~/Library/Application Support/udash` | `~/Library/Caches/udash` |
| Windows | `%APPDATA%\udash` | `%LOCALAPPDATA%\udash` |

On first run udash copies `calendars.json`, `weather.json` and `theme.json`
from the old `ding` config folder, then from pong's, for any file it does not
have yet. The old copies are left in place.

Everything private stays in those folders and never in this repo: calendar
URLs (treat them as passwords), cities, the theme choice and every cache
file. The daemon checks probe `localhost` only.

### Bitcoin row (`bitcoin.json`)

```json
{ "bitview": "https://bitview.space" }
```

The row above the clock shows bitcoin's price and 24-hour change, its
distance from the all-time high, the fee rate, the next difficulty
adjustment with the blocks left until it, and the hashrate. They come from
[bitview](https://github.com/bitvieworg/bitview), which needs no key: the
public server, or your own if you put its address here. An empty address
turns the row off. An edit is picked up within a couple of seconds.

The figures refresh every 10 minutes. If a fetch fails it is retried every
two, and the last figures stay for up to six hours. The price is bitview's
own estimate from the chain, not an exchange's.

### Theme (`theme.json`)

```json
{ "mode": "alternate" }
```

`alternate` (the default) flips between fizx and upleb on each launch; the
first launch is fizx. `"fizx"` or `"upleb"` pins one.

## Command line

```
udash --add-calendar     # add a calendar: asks for name, address and colour
udash --delete-calendar  # remove one: asks which, and confirms
udash --list-calendars   # what is configured, with each address masked
udash --list-cities      # the 162 bundled cities for weather.json
udash --check            # fetch everything once, print it as JSON, no window
udash --version          # -V
udash --help             # -h; also prints the config and cache folders in use
```

`--help` prints the folders this build actually reads, not the table below:
a debug build reads `udash-dev`. An unknown `--option` is refused with a
pointer to `--help` rather than opening the window, so a typo does not look
like a command that silently did nothing.

`--add-calendar` asks for the secret iCal address at a prompt rather than
taking it as an argument, so it stays out of shell history and the process
list, then fetches the feed once to check it answers and parses before
writing. The write is atomic and stays 0600. A running udash picks the new
calendar up within a couple of seconds — no restart.

`--delete-calendar` lists what is configured and takes a name or a number,
then confirms before writing. It also drops the name from `wash_priority`,
which would otherwise tint days for a calendar that is no longer fetched.
Only udash's copy of the address goes; the calendar itself is untouched.

These all read the same config as the app (a debug build reads `udash-dev`).
`--check`'s output includes your calendar events, so treat it as private.

**On Windows** the release build sets `windows_subsystem = "windows"` and
has no console of its own, so it finds one. `--add-calendar` and
`--delete-calendar` open a console window of their own, which waits for
Enter when they finish: a shell does not wait for a GUI program, so in the
calling terminal the shell and udash would both read the keyboard. The
others print into the terminal they were run from, or into a file or pipe
when redirected. A shortcut whose target is `udash.exe --add-calendar` makes
the first two usable without a terminal.

### Weather (`weather.json`)

Up to three cities, drawn top to bottom in the order they are listed; the
first also drives the sunrise/sunset readout. The config is read once at
startup, so reordering it takes effect on the next launch. An entry is a name (`"Edinburgh"`), coordinates
(`"55.95,-3.19"`), or an object with `name`, `latitude` + `longitude` and
`label`. Bundled names resolve offline; other names are geocoded once via
Open-Meteo and cached. `"model"` optionally pins an Open-Meteo model.
Refreshed every 30 minutes.

The climate card is a row per city: the **airport code**, the current
temperature, today's high and low, and the air quality — HAN, EDI, PEK —
so the name is written once for all three readings instead of once per
card. The two temperatures sit together, with the index that is not a
temperature at the end. Its second column is the sky: the primary city's
sunrise and sunset, and tonight's moon. Those belong to no city in
particular — the times are the first entry's — so the two times are
labelled RISE and SET rather than left to look like a third reading on the
row they sit on. The high and low is each city's own; it used to be a three-day
forecast for the first city alone, three rows that sat beside three city
rows and read as one per city. Open-Meteo returns the daily block for every
city in the same request, so the per-city reading costs no extra call.
Each bundled city carries its own code (`udash --list-cities` shows them);
where a city has more than one main airport it is the code closest to the
city's name or to a former name of it, so Beijing is PEK and not PKX, Ho Chi
Minh City is SGN, Shanghai is SHA, Tehran is THR. A city that is not bundled
falls back to the first three letters of its name, and `label` overrides
both — set it to anything you would rather see.

Air quality is Open-Meteo's `us_aqi`: the US EPA index, a single 0–500
number computed from PM2.5, PM10, ozone, NO₂, SO₂ and CO, whichever is worst
at the time. It is an index, not a concentration, so it has no unit beyond
"AQI" — the colour bands are 50 / 100 / 150. Every reading carries its unit
in small grey type beside the figure, which is what tells three columns of
right-aligned numbers apart.

### Calendars (`calendars.json`)

```json
{ "calendars": [
  { "name": "Jog", "url": "https://calendar.google.com/calendar/ical/.../basic.ics", "color": "pistachio" }
] }
```

`wash_priority` (optional) lists calendar names whose colour tints a day in
the week strip, highest first; other event days get the theme's mauve:
`"wash_priority": ["Leave", "Run"]`.

Google Calendar's private iCal address (Settings and sharing → Integrate
calendar → Secret address in iCal format). Treat it as a password. `color` is
a Google colour name or `#rrggbb`. Refreshed every 10 minutes; a calendar
whose fetch fails keeps its last events.

`udash --add-calendar` writes this file for you, keeping every other key in
it as it was. Edited by hand or by that command, the change is picked up
within a couple of seconds by a running udash: the file's timestamp is
checked on a short tick, and only a calendar with no events yet is fetched,
so an edit costs one request rather than one per calendar.

### Daemons

Linux: `systemctl` state for bitcoind, electrs, nginx and tor, and
bitcoind's block height via `bitcoin-cli`. macOS shows the same rows, read
from `launchctl list`: a job whose label ends in `.bitcoind`, `.electrs`,
`.nginx` or `.tor` (Homebrew's `homebrew.mxcl.tor` or a hand-written agent
alike). With no such job, bitcoind and electrs fall back to a check of their
default ports. Every 20 seconds, local only.

The block height comes from `bitcoin-cli getblockchaininfo` with its default
datadir. When that fails, for example because the node's datadir is elsewhere
and the CLI finds no cookie, udash asks bitcoind's REST interface
(`http://127.0.0.1:8332/rest/chaininfo.json`, needs `rest=1`). On macOS the
probes also search `/opt/homebrew/bin` and `/usr/local/bin`, which an app
opened from Finder does not have on its `PATH`.

## Keys

**Esc** or **Q** quits.
