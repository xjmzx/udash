mod bitcoin;
mod calendar;
mod cities;
mod config;
mod ics;
mod services;
mod theme;
mod weather;

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

/// This launch's theme, chosen once at startup.
struct Theme(&'static str);

/// Everything the dashboard shows, kept up to date by the timers below.
#[derive(Clone, Serialize)]
struct Snapshot {
    weather: weather::WeatherState,
    calendar: calendar::CalendarState,
    services: services::ServicesState,
    bitcoin: bitcoin::BitcoinState,
}

type Shared = Arc<Mutex<Snapshot>>;

#[tauri::command]
fn theme(state: tauri::State<Theme>) -> &'static str {
    state.0
}

/// The current state, for a window that has just opened. Updates after
/// that arrive as `weather`, `calendar`, `services` and `bitcoin` events.
#[tauri::command]
fn snapshot(state: tauri::State<Shared>) -> Snapshot {
    state.lock().unwrap().clone()
}

/// The `user@host` and version card.
#[derive(Clone, Serialize)]
struct Identity {
    user: String,
    host: String,
    version: &'static str,
}

#[tauri::command]
fn identity(state: tauri::State<Identity>) -> Identity {
    state.inner().clone()
}

/// Esc / Q in the window.
#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

/// `udash --help`. Prints the real config and cache folders rather than a
/// table of per-OS defaults: a debug build reads `udash-dev`, and help that
/// names a folder the build does not use is worse than none.
pub fn help() {
    println!("udash {} — clock, weather and calendar dashboard", env!("CARGO_PKG_VERSION"));
    println!();
    println!("Usage: udash [option]");
    println!("With no option, udash opens its window.");
    println!();
    println!("  --add-calendar       add a calendar: asks for a name, the secret iCal");
    println!("                       address and a colour, and checks the feed first");
    println!("  --delete-calendar    remove a calendar: asks which, and confirms");
    println!("  --list-calendars     what is configured, with each address masked");
    println!("  --list-cities        the bundled cities for weather.json");
    println!("  --check              fetch everything once, print it as JSON, no window");
    println!("  -V, --version        print the version");
    println!("  -h, --help           print this");
    println!();
    println!("Config: {}", config::config_dir().display());
    println!("Cache:  {}", config::cache_dir().display());
    println!("A running udash picks a config change up within a couple of seconds, so");
    println!("none of these needs a restart. Deleting a calendar leaves the calendar");
    println!("itself alone — only udash's copy of its address goes.");
}

/// `udash --version`.
pub fn version() {
    println!("udash {}", env!("CARGO_PKG_VERSION"));
    #[cfg(debug_assertions)]
    println!("debug build — reads the udash-dev config and cache folders");
}

/// An unknown `--option`. Without this a typo — `--add-calender` — opens the
/// dashboard as if nothing had been asked for, which reads as the command
/// having silently failed.
pub fn unknown_option(arg: &str) -> i32 {
    eprintln!("udash: unknown option {arg}");
    eprintln!("try `udash --help`");
    2
}

/// `udash --list-cities`, handled before any window opens.
pub fn list_cities() {
    cities::print_list(&weather::config_path());
}

/// Read one line from the terminal, trimmed.
fn prompt(label: &str) -> String {
    use std::io::Write;
    print!("{label}");
    let _ = std::io::stdout().flush();
    let mut line = String::new();
    match std::io::stdin().read_line(&mut line) {
        Ok(_) => line.trim().to_string(),
        Err(_) => String::new(),
    }
}

fn yes(answer: &str) -> bool {
    matches!(answer.to_ascii_lowercase().as_str(), "y" | "yes")
}

/// `udash --list-calendars`: what is configured, each secret address masked.
pub fn list_calendars() {
    config::init();
    calendar::ensure_config();
    let file = calendar::load_config();
    println!("{}", calendar::config_path().display());
    if file.calendars.is_empty() {
        println!("  (none yet — add one with `udash --add-calendar`)");
    }
    for c in &file.calendars {
        let colour = c.color.clone().unwrap_or_else(|| "theme mauve".into());
        println!("  {:<14} {:<12} {}", c.name, colour, calendar::mask_url(&c.url));
    }
    let wash = if file.wash_priority.is_empty() { "(none)".to_string() } else { file.wash_priority.join(" > ") };
    println!("  day tint, highest first: {wash}");
}

/// `udash --add-calendar`: ask for a name, the secret iCal address and a
/// colour, check the feed answers and parses, then write it into
/// calendars.json. The address is typed at a prompt rather than passed as an
/// argument, so it stays out of shell history and the process list. Returns
/// the process's exit code.
pub fn add_calendar() -> i32 {
    config::init();
    calendar::ensure_config();
    let have = calendar::load_config().calendars.len();
    if have >= calendar::MAX_CALENDARS {
        eprintln!(
            "udash already holds {have} calendars, its limit is {}; remove one with `udash --delete-calendar` first",
            calendar::MAX_CALENDARS
        );
        return 2;
    }
    println!("Adding a calendar to {}", calendar::config_path().display());
    println!("The address is Google Calendar > Settings and sharing > Integrate calendar >");
    println!("\"Secret address in iCal format\". It is a password in all but name: the file");
    println!("stays private, and udash never prints one in full.");
    println!();

    let name = prompt("Name (shown on the event chips): ");
    if name.is_empty() {
        eprintln!("no name given, nothing added");
        return 2;
    }
    let url = prompt("Secret iCal address: ");
    if url.is_empty() {
        eprintln!("no address given, nothing added");
        return 2;
    }
    println!();
    println!("Colours: {}", calendar::COLOR_NAMES.join(" "));
    let colour = prompt("Colour (or #rrggbb, blank for the theme's mauve): ");
    let wash = yes(&prompt("Tint the whole day in the week strip? [y/N]: "));
    let colour = if colour.is_empty() { None } else { Some(colour) };

    // Check before writing: a mistyped address otherwise fails quietly into
    // a per-calendar error that only the logs show.
    let cfg = calendar::CalConfig { name: name.clone(), url: url.clone(), color: colour.clone() };
    println!();
    print!("Checking the feed… ");
    let _ = std::io::Write::flush(&mut std::io::stdout());
    let client = reqwest::Client::builder()
        .user_agent(concat!("udash/", env!("CARGO_PKG_VERSION")))
        .build()
        .expect("http client");
    match tauri::async_runtime::block_on(calendar::fetch_one(&client, &cfg, chrono::Utc::now())) {
        // An empty window is not a fault: the feed parsed, there is simply
        // nothing scheduled in the five weeks udash reads.
        Ok(inst) if inst.is_empty() => println!("ok — the feed parses; nothing scheduled in the window udash reads"),
        Ok(inst) => println!("ok — {} events in the window udash reads (7 days back, 35 ahead)", inst.len()),
        Err(e) => {
            println!("failed: {e}");
            if !yes(&prompt("Add it anyway? [y/N]: ")) {
                eprintln!("nothing added");
                return 1;
            }
        }
    }

    match calendar::add_to_file(&name, &url, colour.as_deref(), wash) {
        Ok(()) => {
            println!();
            println!("Added {name:?}. A running udash picks it up within a couple of seconds.");
            list_calendars();
            0
        }
        Err(e) => {
            eprintln!();
            eprintln!("{e}");
            1
        }
    }
}

/// `udash --delete-calendar`: list what is configured, ask which to remove
/// by name or number, confirm, then take it out of calendars.json. Returns
/// the process's exit code.
pub fn delete_calendar() -> i32 {
    config::init();
    calendar::ensure_config();
    let file = calendar::load_config();
    if file.calendars.is_empty() {
        eprintln!("no calendars configured — nothing to remove");
        return 2;
    }
    println!("Removing a calendar from {}", calendar::config_path().display());
    println!("The calendar itself is untouched: this takes udash's copy of the address");
    println!("out of its config, and the events leave the dashboard within seconds.");
    println!();
    for (i, c) in file.calendars.iter().enumerate() {
        println!("  {}. {:<14} {}", i + 1, c.name, calendar::mask_url(&c.url));
    }
    println!();

    let answer = prompt("Name or number to remove (blank to cancel): ");
    if answer.is_empty() {
        eprintln!("nothing removed");
        return 2;
    }
    let name = match answer.parse::<usize>() {
        Ok(n) if n >= 1 && n <= file.calendars.len() => file.calendars[n - 1].name.clone(),
        Ok(_) => {
            eprintln!("there is no {answer} on the list");
            return 2;
        }
        Err(_) => answer.clone(),
    };
    let Some(cfg) = file.calendars.iter().find(|c| c.name.trim() == name.trim()) else {
        eprintln!("no calendar called {name:?}");
        return 2;
    };
    let tinted = file.wash_priority.iter().any(|w| w.trim() == name.trim());
    if tinted {
        println!("{name:?} also tints its days in the week strip; that goes too.");
    }
    if !yes(&prompt(&format!("Remove {name:?} ({})? [y/N]: ", calendar::mask_url(&cfg.url)))) {
        eprintln!("nothing removed");
        return 2;
    }

    match calendar::remove_from_file(&name) {
        Ok(()) => {
            println!();
            println!("Removed {name:?}. A running udash drops its events within a couple of seconds.");
            list_calendars();
            0
        }
        Err(e) => {
            eprintln!();
            eprintln!("{e}");
            1
        }
    }
}

/// `udash --check`: run each fetch once and print the snapshot as JSON,
/// with no window. For debugging config and connectivity. Uses the same
/// config folders as the app (`udash-dev` in a debug build).
pub fn check() {
    config::init();
    weather::ensure_config();
    calendar::ensure_config();
    bitcoin::ensure_config();
    let weather_cfg = weather::load_config();
    let cal_file = calendar::load_config();
    let cal_cfgs = cal_file.calendars;
    let client = reqwest::Client::builder()
        .user_agent(concat!("udash/", env!("CARGO_PKG_VERSION")))
        .build()
        .expect("http client");

    let snap = tauri::async_runtime::block_on(async {
        let now = chrono::Utc::now();
        let weather = weather::fetch(&client, &weather_cfg, &weather::WeatherState::seeded(&weather_cfg)).await;
        let mut fetched_inst = Vec::new();
        for cfg in &cal_cfgs {
            fetched_inst.push(calendar::fetch_one(&client, cfg, now).await);
        }
        let fetched: Vec<calendar::Fetched> = cal_cfgs
            .iter()
            .zip(&fetched_inst)
            .map(|(cfg, r)| calendar::Fetched {
                cfg,
                instances: r.as_deref().unwrap_or(&[]),
                error: r.as_ref().err().cloned(),
            })
            .collect();
        Snapshot {
            weather,
            calendar: calendar::build(&fetched, now, &chrono::Local).with_wash(cal_file.wash_priority.clone()),
            services: services::fetch().await,
            bitcoin: {
                let mut t = bitcoin::Bitcoin::new(bitcoin::load_config().unwrap_or_default());
                t.poll(&client).await;
                t.state()
            },
        }
    });
    println!("{}", serde_json::to_string_pretty(&snap).unwrap());
}

/// Start the four polling loops. The weather and daemon configs are read
/// once at startup, as pong did; calendars.json and bitcoin.json are re-read as they change
/// (see their loops below).
fn start_timers(app: &AppHandle, shared: Shared, weather_cfg: weather::WeatherConfig, cal_file: calendar::CalFile) {
    let client = reqwest::Client::builder()
        .user_agent(concat!("udash/", env!("CARGO_PKG_VERSION")))
        .build()
        .expect("http client");

    // weather + air quality
    {
        let (app, shared, client) = (app.clone(), shared.clone(), client.clone());
        tauri::async_runtime::spawn(async move {
            loop {
                let prev = shared.lock().unwrap().weather.clone();
                let next = weather::fetch(&client, &weather_cfg, &prev).await;
                shared.lock().unwrap().weather = next.clone();
                let _ = app.emit("weather", next);
                tokio::time::sleep(weather::REFRESH).await;
            }
        });
    }

    // calendars
    //
    // calendars.json is re-read whenever it changes, so one added by hand or
    // by `udash --add-calendar` shows up without a restart. Only a calendar
    // with no events yet is fetched then, so an edit costs one request
    // rather than one per calendar, and the rest keep what they have.
    {
        let (app, shared, client) = (app.clone(), shared.clone(), client.clone());
        tauri::async_runtime::spawn(async move {
            let mut cfgs = cal_file.calendars;
            let mut wash = cal_file.wash_priority;
            let mut stamp = calendar::config_stamp();
            // Events and the last error per calendar, keyed by URL rather
            // than by position: adding or removing one must not shuffle
            // another calendar's events onto the wrong name.
            let mut events: HashMap<String, Vec<ics::Instance>> = HashMap::new();
            let mut errors: HashMap<String, String> = HashMap::new();
            let mut next_full = tokio::time::Instant::now();

            if cfgs.is_empty() {
                // Logged once, so an unconfigured calendar is not mistaken
                // for a quiet week. The loop stays up where pong's returned,
                // so the first calendar added arrives on the next tick.
                eprintln!(
                    "[udash] calendar/no-config path={} — none configured yet; add one with `udash --add-calendar`",
                    calendar::config_path().display()
                );
            }

            loop {
                let reloaded = {
                    let current = calendar::config_stamp();
                    if current == stamp {
                        false
                    } else {
                        stamp = current;
                        let file = calendar::load_config();
                        cfgs = file.calendars;
                        wash = file.wash_priority;
                        // Drop what belongs to calendars that have gone.
                        let live: HashSet<String> = cfgs.iter().map(|c| c.url.trim().to_string()).collect();
                        events.retain(|url, _| live.contains(url));
                        errors.retain(|url, _| live.contains(url));
                        eprintln!("[udash] calendar/config-reloaded n={}", cfgs.len());
                        true
                    }
                };

                let full = tokio::time::Instant::now() >= next_full;
                let mut fetched_any = false;
                for cfg in &cfgs {
                    let key = cfg.url.trim().to_string();
                    // A calendar already holding events waits for the next
                    // full cycle; a failed one holds an empty entry, so it
                    // retries then too rather than every tick.
                    if !full && events.contains_key(&key) {
                        continue;
                    }
                    match calendar::fetch_one(&client, cfg, chrono::Utc::now()).await {
                        Ok(inst) => {
                            events.insert(key, inst);
                            errors.remove(cfg.url.trim());
                        }
                        Err(e) => {
                            eprintln!("[udash] calendar/fetch-fail name={:?} err={e}", cfg.name);
                            errors.insert(key.clone(), e);
                            // keeps the last good events where there are any
                            events.entry(key).or_default();
                        }
                    }
                    fetched_any = true;
                }
                if full {
                    next_full = tokio::time::Instant::now() + calendar::REFRESH;
                }

                if fetched_any || reloaded {
                    let empty: Vec<ics::Instance> = Vec::new();
                    let fetched: Vec<calendar::Fetched> = cfgs
                        .iter()
                        .map(|cfg| calendar::Fetched {
                            cfg,
                            instances: events.get(cfg.url.trim()).unwrap_or(&empty),
                            error: errors.get(cfg.url.trim()).cloned(),
                        })
                        .collect();
                    let next = calendar::build(&fetched, chrono::Utc::now(), &chrono::Local).with_wash(wash.clone());
                    shared.lock().unwrap().calendar = next.clone();
                    let _ = app.emit("calendar", next);
                }
                tokio::time::sleep(calendar::CONFIG_TICK).await;
            }
        });
    }

    // bitcoin row: like the calendars, bitcoin.json is re-read when it changes
    {
        let (app, shared, client) = (app.clone(), shared.clone(), client.clone());
        tauri::async_runtime::spawn(async move {
            let mut stamp = bitcoin::config_stamp();
            let mut row = bitcoin::Bitcoin::new(bitcoin::load_config().unwrap_or_default());
            loop {
                let current = bitcoin::config_stamp();
                if current != stamp {
                    stamp = current;
                    // a half-finished edit keeps the last config that parsed
                    if let Some(cfg) = bitcoin::load_config() {
                        row = bitcoin::Bitcoin::new(cfg);
                        eprintln!("[udash] bitcoin/config-reloaded");
                    }
                }
                row.poll(&client).await;
                // compared rather than sent every tick, so figures going
                // stale are noticed as well as new ones arriving
                let next = row.state();
                if shared.lock().unwrap().bitcoin != next {
                    shared.lock().unwrap().bitcoin = next.clone();
                    let _ = app.emit("bitcoin", next);
                }
                tokio::time::sleep(bitcoin::TICK).await;
            }
        });
    }

    // daemons
    {
        let (app, shared) = (app.clone(), shared);
        tauri::async_runtime::spawn(async move {
            loop {
                let next = services::fetch().await;
                shared.lock().unwrap().services = next.clone();
                let _ = app.emit("services", next);
                tokio::time::sleep(services::REFRESH).await;
            }
        });
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    config::init();
    let theme_name = theme::resolve();
    weather::ensure_config();
    calendar::ensure_config();
    bitcoin::ensure_config();
    let weather_cfg = weather::load_config();
    let cal_file = calendar::load_config();
    let ident = Identity {
        user: std::env::var("USER").or_else(|_| std::env::var("USERNAME")).unwrap_or_default(),
        host: gethostname::gethostname().to_string_lossy().into_owned(),
        version: env!("CARGO_PKG_VERSION"),
    };

    let shared: Shared = Arc::new(Mutex::new(Snapshot {
        weather: weather::WeatherState::seeded(&weather_cfg),
        calendar: calendar::CalendarState::starting(&cal_file.calendars).with_wash(cal_file.wash_priority.clone()),
        services: services::ServicesState::starting(),
        bitcoin: bitcoin::BitcoinState::default(),
    }));

    tauri::Builder::default()
        // Must be the first plugin: a second launch hands over and exits here.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .manage(Theme(theme_name))
        .manage(ident)
        .manage(shared.clone())
        .setup(move |app| {
            start_timers(app.handle(), shared, weather_cfg, cal_file);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![theme, snapshot, identity, quit])
        .run(tauri::generate_context!())
        .expect("error while running udash");
}
