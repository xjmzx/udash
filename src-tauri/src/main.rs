// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Flags are handled here, before a window opens.
    let args: Vec<String> = std::env::args().skip(1).collect();

    // A Windows release build has no console of its own (see the attribute
    // above), so a flag that prints or prompts has to get one first.
    #[cfg(all(windows, not(debug_assertions)))]
    let own_console = args.iter().any(|a| a.starts_with("--") || a == "-h" || a == "-V")
        && console::open(args.iter().any(|a| a == "--add-calendar" || a == "--delete-calendar"));

    let Some(code) = cli(&args) else {
        udash_lib::run();
        return;
    };

    #[cfg(all(windows, not(debug_assertions)))]
    if own_console {
        console::pause();
    }
    std::process::exit(code);
}

/// Handle a command-line flag; None when there is none and the window should
/// open. Returns the process's exit code.
fn cli(args: &[String]) -> Option<i32> {
    let has = |f: &str| args.iter().any(|a| a == f);

    if has("--help") || has("-h") {
        udash_lib::help();
        return Some(0);
    }
    if has("--version") || has("-V") {
        udash_lib::version();
        return Some(0);
    }
    if has("--list-cities") {
        udash_lib::list_cities();
        return Some(0);
    }
    if has("--add-calendar") {
        return Some(udash_lib::add_calendar());
    }
    if has("--delete-calendar") {
        return Some(udash_lib::delete_calendar());
    }
    if has("--list-calendars") {
        udash_lib::list_calendars();
        return Some(0);
    }
    if has("--check") {
        udash_lib::check();
        return Some(0);
    }
    // Only `--options` are checked: the OS and the toolkits pass single-dash
    // arguments of their own (macOS `-psn_…`), and refusing to launch over
    // one of those would be worse than ignoring a typo.
    if let Some(a) = args.iter().find(|a| a.starts_with("--")) {
        return Some(udash_lib::unknown_option(a));
    }
    None
}

/// Windows release builds: borrow the terminal udash was started from, or
/// open a console window of udash's own.
#[cfg(all(windows, not(debug_assertions)))]
mod console {
    use windows_sys::Win32::System::Console::{
        AllocConsole, AttachConsole, GetStdHandle, ATTACH_PARENT_PROCESS, STD_OUTPUT_HANDLE,
    };

    /// Get a console for the command about to run; true when udash opened a
    /// window of its own, which should then wait before closing.
    ///
    /// The interactive commands always get their own window. PowerShell and
    /// cmd do not wait for a GUI-subsystem program, so in the parent's
    /// terminal the shell's prompt would come back at once and the shell and
    /// udash would both read the keyboard: answers would go to the wrong one.
    /// The others only print, so they write into the parent's terminal when
    /// there is one (the shell's prompt may land above their output).
    pub fn open(interactive: bool) -> bool {
        unsafe {
            // Output already redirected (`udash --check > out.json`): leave it.
            let out = GetStdHandle(STD_OUTPUT_HANDLE);
            if !interactive && !out.is_null() && out as isize != -1 {
                return false;
            }
            if !interactive && AttachConsole(ATTACH_PARENT_PROCESS) != 0 {
                return false;
            }
            // Launched from a shortcut or Explorer, or interactive.
            AllocConsole() != 0
        }
    }

    /// Keep an owned window open long enough to read what it says.
    pub fn pause() {
        use std::io::Write;
        print!("\nPress Enter to close.");
        let _ = std::io::stdout().flush();
        let _ = std::io::stdin().read_line(&mut String::new());
    }
}
