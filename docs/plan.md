# udash — plan

**Status:** plan only — nothing built. Written 2026-10-24.

**udash** replaces **pong** (`xjmzx/pong`, Python + pygame, v0.5.0) as a fresh
repo and a separate app bundle. It was first called **ding**; renamed to
**udash** in 0.2.0 because Ubuntu's own `ding` package (a dictionary) took
over the .deb on an apt upgrade. Variants, when there are more than one, are
the dashboard (**udash**) and **udash-lock**.

## Scope

**Now: the dashboard only.** Same cards, same layout, same theme
switching as `pong --dashboard`. The one thing dropped is the Pong animation.

**Later: the lock (udash-lock).** A deterrent, as pong's is: one fullscreen
window per monitor so the GNOME top bar is covered, our own password field
checked through PAM. Not a true lock — on GNOME/Wayland only the compositor
can lock the session (see pong's `docs/proposals/wayland-true-lock.md`).
Design notes for it are kept below so they are not lost.

## Stack

**Tauri 2** (React 19 + TypeScript + Tailwind v3, Rust back end), the same as
the rest of the n-suite.

- The dashboard is cards in a grid — CSS grid replaces most of pong's
  hand-placed pygame drawing (tile maths, text fitting, emoji runs).
- Native Wayland, no XWayland.
- macOS gets a real `.app` from the same code, replacing the PyInstaller bundle.
- Suite conventions carry over: `make dev/install/check/deb/version`, the icon
  pipeline (89% Linux crop), `--c-*` theme tokens, tag-triggered release CI,
  `-dev` isolation for debug builds.

Ruled out: GTK4 + Rust (poor on macOS, so the UI gets written twice); a shared
Rust core with GTK4 + SwiftUI shells (about twice the UI work).

## What carries over unchanged

- **Layout:** the dashboard arrangement exactly as pong draws it — the 5×3
  lattice of 3-column groups and 2-row bands, the clock band (palette card ·
  clock · `user@host` + version card) and the bottom band (temperatures · air
  quality · forecast · chain · network), the graph-paper sub-grid and the
  group highlight frames. pong's geometry constants are the reference.
  **Changed since (see the changelog):** the calendar shows seven days, not
  five, so the sub-grid is 14 columns of 100px tiles rather than 15 of 92px,
  a day cell is 2×2 tiles, and the network card is two tile columns where the
  other four bottom cards are three (five cards do not divide fourteen
  columns). Everything else — the bands, the arrangement, every card on the
  tile grid — is still pong's.
- **Themes:** fizx and upleb, alternating on each launch, pinned by
  `theme.json` `{"mode": "fizx" | "upleb" | "alternate"}`. The palette is
  pong's, which mirrors the suite's `index.css`. This is an existing colour
  set, so it keeps its themes — the monochrome default for new apps does not
  apply here.
- **Config:** the same `calendars.json`, `weather.json`, `theme.json`
  formats.
- **Icons:** pong's marks, unchanged (confirmed 2026-10-24).
- **Typefaces** (as pong draws them, checked in `pong_lock.py`):
  - labels and everything outside the centre — **Ubuntu** (the classic
    face, `UBUNTU_STACK`; on 26.04 "ubuntu" resolves to it, not to Ubuntu
    Sans, though both are installed);
  - the clock, card values and date numerals — **Google Sans Flex Bold**,
    the static `GoogleSansFlex-Bold-Static.ttf` pong loads. udash bundles
    that exact file (`src/assets/fonts/`, SIL OFL 1.1, licence alongside),
    so it matches pong and the Mac build has it. The face raises the colon
    only when it sits between digits, so the clock must stay one run of
    text (the colon blink is a mask, not a separate element);
  - calendar event labels and key captions — **DejaVu Sans Condensed
    Bold** (`SANS_STACK` asks for DejaVu Sans bold; pygame resolves that to
    the condensed bold file, so that is what pong draws).
  Switching labels to Ubuntu Sans is a one-line change in
  `tailwind.config.ts` if wanted. On macOS none of these ship with the
  system, so step 5 decides whether to bundle them (Ubuntu Font Licence and
  OFL both allow it) or fall back as pong did (Helvetica).

## Dropped

- **openclaw** (2026-10-24): not used. pong's network card checked its
  port (the CLAW row); udash does not. The card keeps its three-row shape,
  so its third row is free for another daemon later.
- **A VPN check** (2026-12-03): not wanted. The idea was `mullvad-daemon`
  as a fourth service — a systemd unit like the others, with `mullvad
  status` reporting Connected / Disconnected / Connecting, and the state
  shown without the relay name so a location is not given away. Dropped as
  an idea, not deferred.

  **The free row stays free.** It is the bottom right of the band — the
  network half's third row — and it is held for a service worth watching
  rather than filled to make the card look even. **lnd** is the candidate:
  the Bitcoin node is this Mac's own concern (see the machine notes), and a
  daemon that is either up or not is exactly the shape the half already
  draws. Nothing is designed for it yet.

## Symbols: flat, not emoji

Noted 2026-12-04, before anything is built on it. Where udash wants a
symbol — sun, moon, weather, and whatever follows — it should be a **flat
glyph in the page's own face and colour**, not a colour emoji. The moon on
the climate card is the one that exists today, and it is an emoji
(`moon_glyph`, U+1F311…), so it renders as a small coloured picture in a
card where everything else is one weight of one typeface.

Candidates the user named, to draw from rather than to take as a spec:

| For | Glyphs |
|---|---|
| sun, day | `⚪️` `☼` `☉` `●` `☀︎` |
| moon, stars, night | `◯` `◖` `◗` `✦` `★` |
| temperature, conditions | `☀︎` `⛅︎` `❄︎` `❆` `❅` |

Two things to settle before using any of them, both learned the hard way on
this card already:

- **Force text presentation.** A glyph with an emoji default — `☀` `⛅` `❄`
  — needs the variation selector U+FE0E after it (that is what the `︎` in
  `☀︎` is) or the platform draws the colour emoji anyway. `☉` `◖` `✦` `★`
  have no emoji form and need nothing.
- **Check the face carries it.** Google Sans Flex is a UI face; it will not
  have `☉` or `❆`, and a missing glyph falls back silently to whatever the
  system picks, which is how one symbol ends up in a different typeface
  from the text beside it. Either confirm coverage, pick a face for symbols
  deliberately, or draw them as SVG — the dashboard is absolutely
  positioned divs, so a small inline SVG is no harder than a character and
  is the only option that guarantees the weight matches.

The phase is real information, so a flat moon needs the eight phases as
shapes (`◯` `◖` `◗` and the filled/empty pair get four of them), not one
generic moon. Whether that is worth it, or whether the phase belongs on the
dashboard at all, is open.

## The paddles

- At pong's size, margin and colour (mauve at a flashed tile's alpha), but
  **resting on the lattice's bottom edge** rather than mid-height.
- **Hops** (2026-10-24), eased like a throw, nothing at launch:
  - left paddle, every minute: rises until its top meets the lattice's top
    edge, then drops back (2.4 s);
  - right paddle, marking the clock face: the hour to the top, the half
    hour halfway, :15 and :45 a quarter, other 5-minute marks a small
    bounce (8%). A smaller hop is quicker, by the square root of its
    height, as a real throw is (1.7 s, 1.2 s, 0.7 s). With the clock's
  colon blinking each second, this keeps the screen from looking frozen
  between minute changes.
- The ball goes. It was already invisible; it only drove the paddles and the
  mini-tile flashes. **The tile flashes go with it** for now, since nothing
  moves to trigger them.
- **Later (decided 2026-10-24):** a new effect may come back — something with
  the paddles, a tile-flashing loop, or both. So keep the mini-tile lattice as
  separate addressable elements (one per tile, with its own alpha) rather
  than a painted background, and give the paddles their own components, so
  either can be animated later without reworking the layout.
- The tile clearance that keeps cards off the paddles stays, so the layout
  does not shift.

## Shape of the app

**Rust does the work; React only draws.**

| Rust module | Ported from `pong_lock.py` |
|---|---|
| `config.rs` | The three config files, in each OS's config folder (`udash`). Debug builds use `-dev` folders. On first run, read pong's config folder once so calendar URLs and cities carry over. |
| `weather.rs` | Open-Meteo forecast + air quality, geocode cache, the 162 bundled cities. One shared HTTP client. |
| `calendar.rs` | ICS fetch, recurring events, 7-day lookahead, Google colour names. |
| `services.rs` | `systemctl`, port probes, bitcoind block height on Linux; `brew services` on macOS. |
| `theme.rs` | The alternation marker in the cache folder, as pong's `theme` file. |

- Each data source runs on its own timer and pushes updates to the window as
  events. On open, the window asks for the current state once.
- `udash --list-cities` is handled before Tauri starts, as in pong.
- Single-instance plugin; Esc/Q quit, as in pong's dashboard.

**Frontend:** CSS grid for the lattice, one component per card, themes as
`--c-*` tokens switched by a class on the root.

## Steps

1. **Set up the repo.** Copy the dnsubs shell; `make` targets, icon pipeline,
   config paths, theme tokens. New icon from the Figma masters (pong-dash's
   `icon-dash.svg` until there is one).
2. **Port the data back end**, with tests against saved sample files (an ICS
   file, Open-Meteo JSON, `systemctl` output).
3. **Match the dashboard** — every card, the layout and both themes, checked
   side by side against `pong --dashboard`.
4. **Ship** — tag-triggered release for Linux `.deb` and macOS `.dmg`;
   Windows still open.
   The `.deb` job is in place (2026-10-24, modelled on dstack's
   `release.yml`) and the macOS `.dmg` job beside it (2026-11-04, in nping's
   shape: it `needs` the Linux job, which owns the release notes, and only
   appends its asset). A Windows job would follow the same shape.
   Then point pong's README at udash; pong stays private as an archive.
5. **macOS** — the dashboard comes with step 3. Daemon checks done
   2026-11-03: the cards show the same rows as Linux, from `launchctl list`
   (any job labelled `….bitcoind`, `….electrs`, `….nginx`, `….tor`, so
   Homebrew services and hand-written agents both count), port checks when
   no job matches, and the block height from bitcoind's REST interface when
   `bitcoin-cli` finds no cookie. The probes add Homebrew's bin folders to
   `PATH`, since a Finder-launched app has neither. The `.dmg` job landed
   2026-11-04 (step 4). Still open: fonts — Ubuntu and DejaVu are not on
   macOS, so labels and event chips fall back.

## Next minor release (v0.2): ideas

Noted 2026-10-24. Not started. The VPN check that stood beside this one was
dropped on 2026-12-03 (see *Dropped*), so sounds is the whole of the list.

- **Sounds, with a mute button.**
   - A chime ("ding") on the hour; a different sound when a calendar event
     is coming up (lead time to settle, ~10 min to start; timed events
     only, once per occurrence).
   - A mute button on the dashboard, its state remembered across launches
     (cache folder).
   - **Play from Rust, not the webview.** WebKitGTK refuses a page's
     `play()` on a timer unless there was a recent click, and pins an
     element's volume near 0.1 (hit in nchat; see the suite notes). A
     timed chime is exactly that case. nwave already plays audio from Rust
     (rodio); the same route works here and keeps timing off the page.
   - Sound files are bundled, so they must be licence-clean for a public
     repo: made for udash, or CC0. Short, and padded with a little leading
     silence in case a Bluetooth sink is waking up.
   - Optional: the hour chime lands with the hour's paddle hop.

## Future direction: for other users

- **Adding a calendar: the command line is the answer for now** — decided
  2026-12-03, after `udash --add-calendar` was used to add a real calendar on
  macOS and found to do the job. It covers the two platforms that matter,
  Linux and macOS, so the settings panel that used to head this list is no
  longer queued behind anything. Testing continues; build further only if the
  CLI turns out to fall short in use, not on the assumption that it will.
  - **If it does, a panel is not the only shape.** Importing a file —
    `udash --import-calendars <file>`, or a drop target in the window — would
    reuse the same validated write path and suits adding several at once,
    which is how calendars actually arrive. Worth preferring to a panel on
    effort alone.
  - **Windows** no longer needs a panel either: since 2026-12-08 the
    release build gets a console for these commands (its own window for
    `--add-calendar` and `--delete-calendar`, the calling terminal for the
    rest), so the CLI is the route there too.
  - Whatever comes next should reuse `calendar::insert_calendar` and
    `add_to_file` rather than writing the file again: atomic write, mode
    0600, duplicate name and address guards, unknown colours refused, every
    other key in the file left as it was, and a stored URL never shown in
    full. `wash_priority` the same way.
- **Configurable services.** Move the hard-coded units and port checks
  (BTCD / ELEC / NGNX / TOR on Linux, brew and port probes on macOS) into a
  `services.json` whose default matches today's cards, then give it a UI.
  Three rows per card is the layout's limit.
- **A first run that makes sense without pong's config to import** — for
  anyone who is not us, the ding and pong import does nothing, so the first
  launch is an empty dashboard with no hint of what to do. A small onboarding
  screen, shown when `calendars.json` is missing or has no calendars, doing
  two things — telling the user where their config lives, and telling them
  calendars are added from the command line (sketched 2026-12-03):
  - **Where the config lives.** Show the real path with a copy button and a
    reveal-in-file-manager button. Print what `config::config_dir()` returns,
    never a hardcoded row from the table — a debug build is `udash-dev`, and
    a UI that states a path the build does not use is the same class of bug
    as the suite's hardcoded "libsecret" keyring label.
  - **Letting the user choose a different folder is a bigger change than
    showing the current one**, and the screen is useful without it.
    `config_dir()` is the single choke point, so the plumbing is one
    function — but an app-chosen folder cannot be remembered in an
    environment variable the app sets for itself. It needs either a pointer
    file in the default location (mildly circular, one line to read, and it
    works) or a `--config-dir` flag that the CLI and the window both honour.
    Decide which before building; showing the path commits to neither.
  - **Say that calendars are added from the command line**, and give one
    copyable line defining a shell alias. This is really a macOS need:
    `install.sh` only places the bundle, so the binary is at
    `/Applications/udash.app/Contents/MacOS/udash` and nothing is on `PATH`,
    whereas on Linux `make install` already puts `udash` in `~/.local/bin`.
    Offer the line for the shell in use and name the file it belongs in
    (zsh and `~/.zshrc` on macOS); copy it for the user to paste — udash
    should not write to their dotfiles.

## Later: udash-lock

Kept from the rebuild plan, for when the lock comes back.

- `udash-lock` (or `udash --lock`): one undecorated, always-on-top window per
  monitor, each sent fullscreen onto its own monitor through GTK's
  `fullscreen_on_monitor` (Wayland does not let a client place windows).
  A true fullscreen window should cover the top bar.
- **First, a go/no-go test** of just those windows on GNOME Wayland: top bar
  hidden on both monitors, focus lands, close blocked. Needs eyes on the
  screen — GNOME refuses scripted screenshots of the session.
- Every window shows the password strip; the focused one forwards keystrokes
  to Rust, which holds the buffer and broadcasts the strip to all windows.
- `lock.rs`: PAM (`pam-client`, service `login`), wrong-attempt cooloff
  persisted to the cache folder, 8-second input timeout.
- Close requests blocked, Esc/Q ignored, windows rebuilt on monitor hotplug,
  systemd user unit with `Restart=on-failure`.
- Limits: Super+Esc and a TTY switch still get past it — a deterrent.
- macOS: system kiosk options (hide Dock and menu bar, block Cmd-Tab and
  Force Quit) plus PAM.

## Still open

- **Windows build** — cheap with Tauri; drop it if no longer wanted.
  Linux and macOS are what matter (restated 2026-12-03); Windows is not
  a priority. A local build was made and installed on 2026-12-08, which
  closed the console gap in the calendar commands and made the services
  probes spawn without console windows; there is still no release job.
- **GitHub repo** — not created yet. **Public, as long as all private data
  stays local** (decided 2026-10-24). If anything private ever has to be
  committed to the repo, the repo goes private instead. In practice:
  - Calendar URLs, cities, theme choice and every cache file live only in
    the per-OS config and cache folders, never in the repo.
  - Test fixtures (step 2) are made up: a synthetic ICS file, invented
    events, no real calendar export or real `systemctl` capture.
  - No server address, SSH user or port (suite rule). The daemon checks
    probe `localhost` only, by unit name and default port.
  - `.gitignore` refuses the config file names and `*.ics` outside the
    fixtures folder, as a guard against copying real config in by mistake.
