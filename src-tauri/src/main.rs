// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().any(|a| a == "--list-cities") {
        udash_lib::list_cities();
        return;
    }
    if std::env::args().any(|a| a == "--add-calendar") {
        std::process::exit(udash_lib::add_calendar());
    }
    if std::env::args().any(|a| a == "--list-calendars") {
        udash_lib::list_calendars();
        return;
    }
    if std::env::args().any(|a| a == "--check") {
        udash_lib::check();
        return;
    }
    udash_lib::run()
}
