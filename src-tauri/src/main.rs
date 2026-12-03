// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Flags are handled here, before a window opens. On Windows the release
    // build has no console and so prints nothing — see README.
    let args: Vec<String> = std::env::args().skip(1).collect();
    let has = |f: &str| args.iter().any(|a| a == f);

    if has("--help") || has("-h") {
        udash_lib::help();
        return;
    }
    if has("--version") || has("-V") {
        udash_lib::version();
        return;
    }
    if has("--list-cities") {
        udash_lib::list_cities();
        return;
    }
    if has("--add-calendar") {
        std::process::exit(udash_lib::add_calendar());
    }
    if has("--delete-calendar") {
        std::process::exit(udash_lib::delete_calendar());
    }
    if has("--list-calendars") {
        udash_lib::list_calendars();
        return;
    }
    if has("--check") {
        udash_lib::check();
        return;
    }
    // Only `--options` are checked: the OS and the toolkits pass single-dash
    // arguments of their own (macOS `-psn_…`), and refusing to launch over
    // one of those would be worse than ignoring a typo.
    if let Some(a) = args.iter().find(|a| a.starts_with("--")) {
        std::process::exit(udash_lib::unknown_option(a));
    }
    udash_lib::run()
}
