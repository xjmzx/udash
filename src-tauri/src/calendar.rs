//! Google Calendar private ICS feeds, ported from pong.
//!
//! For each calendar in `calendars.json`: fetch the ICS, expand repeats
//! over a window (7 days back, 35 ahead), and produce
//! - its soonest upcoming event (the clock view's NEXT chips), and
//! - an index of every event by local date (the calendar view's tiles),
//!   with multi-day events on every day they span.
//!
//! Differences from pong, all deliberate:
//! - A calendar whose fetch fails keeps its last good events (pong blanked
//!   it until the next cycle) and reports the error.
//! - All-day events compare against local midnight, and floating times are
//!   read as local time (pong read both as UTC).
//! - Cancelled events and cancelled instances are left out.

use std::collections::BTreeMap;
use std::fs;
use std::time::Duration;

use chrono::{DateTime, Duration as Span, NaiveDate, NaiveTime, TimeZone, Utc};
use serde::{Deserialize, Serialize};

use crate::config;
use crate::ics::{self, Instance, When};

pub const REFRESH: Duration = Duration::from_secs(10 * 60);
/// How often the poller stats `calendars.json` to notice an edit. One stat,
/// so an added calendar appears within a couple of seconds.
pub const CONFIG_TICK: Duration = Duration::from_secs(2);
const TIMEOUT: Duration = Duration::from_secs(10);
const LOOKBACK_DAYS: i64 = 7;
const LOOKAHEAD_DAYS: i64 = 35;

// ---------------------------------------------------------------------------
// Config

#[derive(Debug, Clone, Deserialize)]
pub struct CalConfig {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub color: Option<String>,
}

pub fn config_path() -> std::path::PathBuf {
    config::config_dir().join("calendars.json")
}

/// Write an empty, private template on first run so it can be edited.
pub fn ensure_config() {
    let path = config_path();
    if path.exists() {
        return;
    }
    let body = serde_json::json!({
        "_comment": "Drop one entry per Google Calendar to surface: {\"name\": \"Jog\", \"url\": \"https://calendar.google.com/calendar/ical/.../basic.ics\", \"color\": \"pistachio\"}. Get the URL from Calendar > Settings and sharing > Integrate calendar > Secret address in iCal format. Keep this file private (mode 0600): anyone with a URL can read the calendar.",
        "calendars": [],
        "wash_priority": [],
    });
    if fs::write(&path, serde_json::to_string_pretty(&body).unwrap() + "\n").is_ok() {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
        }
    }
}

/// `calendars.json`.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct CalFile {
    #[serde(default)]
    pub calendars: Vec<CalConfig>,
    /// Calendar names whose colour tints a day's background in the week
    /// strip, highest first. A day with events from none of them gets the
    /// theme's mauve. pong hard-coded this list; here it is config so no
    /// calendar name lives in the source.
    #[serde(default)]
    pub wash_priority: Vec<String>,
}

pub fn load_config() -> CalFile {
    fs::read_to_string(config_path())
        .ok()
        .and_then(|s| serde_json::from_str::<CalFile>(&s).ok())
        .unwrap_or_default()
}

/// The palette names `color` accepts, for the CLI's prompt and, later, the
/// settings panel's swatches. Kept in step with the match below by a test.
pub const COLOR_NAMES: [&str; 22] = [
    "tomato", "flamingo", "tangerine", "pumpkin", "mango", "banana", "citron", "avocado", "pistachio", "basil",
    "sage", "eucalyptus", "peacock", "cobalt", "blueberry", "lavender", "wisteria", "amethyst", "grape",
    "graphite", "birch", "cocoa",
];

/// Google Calendar's named palette (approximate RGB), or "#rrggbb".
pub fn color(name: Option<&str>) -> Option<[u8; 3]> {
    let name = name?.trim();
    if let Some(hex) = name.strip_prefix('#') {
        if hex.len() != 6 {
            return None;
        }
        let byte = |i: usize| u8::from_str_radix(&hex[i..i + 2], 16).ok();
        return Some([byte(0)?, byte(2)?, byte(4)?]);
    }
    let rgb = match name.to_ascii_lowercase().as_str() {
        "tomato" => [213, 0, 0],
        "flamingo" => [230, 124, 115],
        "tangerine" => [244, 81, 30],
        "pumpkin" => [239, 108, 0],
        "mango" => [255, 173, 70],
        "banana" => [246, 191, 38],
        "citron" => [235, 224, 72],
        "avocado" => [158, 199, 44],
        "pistachio" => [125, 188, 88],
        "basil" => [11, 128, 67],
        "sage" => [51, 182, 121],
        "eucalyptus" => [15, 152, 113],
        "peacock" => [3, 155, 229],
        "cobalt" => [41, 121, 255],
        "blueberry" => [63, 81, 181],
        "lavender" => [121, 134, 203],
        "wisteria" => [197, 202, 233],
        "amethyst" => [149, 117, 205],
        "grape" => [142, 36, 170],
        "graphite" => [97, 97, 97],
        "birch" => [167, 155, 142],
        "cocoa" => [121, 85, 72],
        _ => return None,
    };
    Some(rgb)
}

// ---------------------------------------------------------------------------
// State sent to the window

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum Status {
    /// Not fetched yet.
    Starting,
    Ok,
    /// calendars.json missing or empty: the calendar stays empty. Shown so
    /// an unconfigured calendar is not mistaken for a quiet week.
    NoConfig,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct NextEvent {
    /// Local time, RFC 3339.
    pub start: String,
    pub all_day: bool,
    /// Local "HH:MM", or None for all-day.
    pub time: Option<String>,
    pub summary: String,
    pub location: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CalendarSummary {
    pub name: String,
    pub color: Option<[u8; 3]>,
    pub next: Option<NextEvent>,
    /// The last fetch's error, if it failed.
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct DayEvent {
    pub color: Option<[u8; 3]>,
    /// The calendar's name.
    pub name: String,
    pub summary: String,
    /// Local "HH:MM" on the event's first day; None for all-day events and
    /// on the later days of a multi-day event.
    pub time: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CalendarState {
    pub status: Status,
    pub calendars: Vec<CalendarSummary>,
    /// Local date ("YYYY-MM-DD") -> that day's events: all-day first, then
    /// timed events by start.
    pub by_date: BTreeMap<NaiveDate, Vec<DayEvent>>,
    pub updated: Option<DateTime<Utc>>,
    /// From calendars.json: calendar names whose colour tints a day in the
    /// week strip, highest first. It travels with the rest of the calendar
    /// state rather than with the identity card, so editing it reaches the
    /// window on the next poll instead of at the next launch.
    pub wash_priority: Vec<String>,
}

impl CalendarState {
    /// The wash priority, which `build` leaves empty since it is config
    /// rather than anything fetched.
    pub fn with_wash(mut self, wash: Vec<String>) -> Self {
        self.wash_priority = wash;
        self
    }

    pub fn starting(cfgs: &[CalConfig]) -> Self {
        CalendarState {
            status: if cfgs.is_empty() { Status::NoConfig } else { Status::Starting },
            calendars: cfgs
                .iter()
                .map(|c| CalendarSummary {
                    name: c.name.clone(),
                    color: color(c.color.as_deref()),
                    next: None,
                    error: None,
                })
                .collect(),
            by_date: BTreeMap::new(),
            updated: None,
            wash_priority: Vec::new(),
        }
    }
}

/// One calendar's input to `build`.
pub struct Fetched<'a> {
    pub cfg: &'a CalConfig,
    pub instances: &'a [Instance],
    pub error: Option<String>,
}

/// Local calendar date of an instance's end, as pong: an all-day DTEND is
/// exclusive; a timed event ending exactly at midnight does not reach into
/// that day; no end means the start date.
fn last_day<L: TimeZone>(inst: &Instance, first: NaiveDate, local: &L) -> NaiveDate {
    let last = match &inst.end {
        None => first,
        Some(When::Date(d)) => *d - Span::days(1),
        Some(end) => {
            let e = end.to_local(local);
            let d = e.date_naive();
            if e.time() == NaiveTime::MIN && d > first { d - Span::days(1) } else { d }
        }
    };
    last.max(first)
}

/// Fold fetched instances into the window state. Pure: `now` and the local
/// zone are passed in.
pub fn build<L: TimeZone>(fetched: &[Fetched], now: DateTime<Utc>, local: &L) -> CalendarState
where
    L::Offset: std::fmt::Display,
{
    let mut by_date: BTreeMap<NaiveDate, Vec<DayEvent>> = BTreeMap::new();
    let mut calendars = Vec::new();

    for f in fetched {
        let col = color(f.cfg.color.as_deref());
        let mut next: Option<(DateTime<Utc>, NextEvent)> = None;

        for inst in f.instances {
            let start = inst.start.to_local(local);
            let first = match &inst.start {
                When::Date(d) => *d,
                _ => start.date_naive(),
            };
            let time = (!inst.start.is_date()).then(|| start.format("%H:%M").to_string());

            let mut day = first;
            while day <= last_day(inst, first, local) {
                by_date.entry(day).or_default().push(DayEvent {
                    color: col,
                    name: f.cfg.name.clone(),
                    summary: inst.summary.clone(),
                    time: if day == first { time.clone() } else { None },
                });
                day += Span::days(1);
            }

            let start_utc = start.with_timezone(&Utc);
            if start_utc >= now && next.as_ref().is_none_or(|(t, _)| start_utc < *t) {
                next = Some((
                    start_utc,
                    NextEvent {
                        start: start.to_rfc3339(),
                        all_day: inst.start.is_date(),
                        time: time.clone(),
                        summary: inst.summary.clone(),
                        location: inst.location.clone(),
                    },
                ));
            }
        }

        calendars.push(CalendarSummary {
            name: f.cfg.name.clone(),
            color: col,
            next: next.map(|(_, n)| n),
            error: f.error.clone(),
        });
    }

    // All-day context first ("this day is X"), then timed by start. Stable,
    // so ties keep calendar order.
    for events in by_date.values_mut() {
        events.sort_by(|a, b| (a.time.is_some(), &a.time).cmp(&(b.time.is_some(), &b.time)));
    }

    CalendarState {
        status: if fetched.is_empty() { Status::NoConfig } else { Status::Ok },
        calendars,
        by_date,
        updated: Some(now),
        wash_priority: Vec::new(),
    }
}

// ---------------------------------------------------------------------------
// Network

/// Fetch and expand one calendar.
pub async fn fetch_one(client: &reqwest::Client, cfg: &CalConfig, now: DateTime<Utc>) -> Result<Vec<Instance>, String> {
    if cfg.url.trim().is_empty() {
        return Err("no url".into());
    }
    let text = client
        .get(cfg.url.trim())
        .timeout(TIMEOUT)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        // never echo the URL: it is a secret
        .map_err(|e| e.without_url().to_string())?
        .text()
        .await
        .map_err(|e| e.without_url().to_string())?;
    let events = ics::parse(&text);
    Ok(ics::expand(
        &events,
        now - Span::days(LOOKBACK_DAYS),
        now + Span::days(LOOKAHEAD_DAYS),
        &chrono::Local,
    ))
}

// ---------------------------------------------------------------------------
// Writing: `udash --add-calendar` today, the settings panel later

/// A cheap fingerprint of `calendars.json`: modified time and length. The
/// calendar poller compares it each tick, so an edit — by hand or by
/// `--add-calendar` — is picked up without a file watcher and without a
/// restart.
pub fn config_stamp() -> Option<(std::time::SystemTime, u64)> {
    let m = fs::metadata(config_path()).ok()?;
    Some((m.modified().ok()?, m.len()))
}

/// A stored URL as it is safe to print: the host and how long the address
/// is, nothing more. The whole string is a secret — anyone holding it can
/// read the calendar — so nothing in udash ever shows part of one. Showing
/// the tail would be no safer and no more use either: every Google secret
/// address ends "/basic.ics", so five of them would read alike. The name
/// beside it is what tells calendars apart.
pub fn mask_url(url: &str) -> String {
    let url = url.trim();
    if url.is_empty() {
        return "(no address)".into();
    }
    let host = url.split("://").nth(1).and_then(|rest| rest.split('/').next()).unwrap_or("?");
    format!("{host} · {}-character address", url.chars().count())
}

/// The most calendars `--add-calendar` will add. The calendars page lays
/// one out per 2×2 tile group, and the lattice holds 28 of those; 20 leaves
/// room for a hand-edited file to run over without the page overflowing.
pub const MAX_CALENDARS: usize = 20;

/// Insert one calendar into a parsed `calendars.json`, leaving every other
/// key alone — the template's `_comment` included, and anything a later
/// version puts there. Pure, so the rules are testable without a config
/// folder; `add_to_file` is the one that touches disk.
pub fn insert_calendar(
    doc: &mut serde_json::Value,
    name: &str,
    url: &str,
    color_name: Option<&str>,
    wash: bool,
) -> Result<(), String> {
    let name = name.trim();
    let url = url.trim();
    if name.is_empty() {
        return Err("a calendar needs a name".into());
    }
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("a calendar URL starts with https:// — paste the secret iCal address".into());
    }
    let color_name = color_name.map(str::trim).filter(|c| !c.is_empty());
    if let Some(c) = color_name {
        if color(Some(c)).is_none() {
            return Err(format!("{c:?} is not a colour udash knows; try a Google palette name or #rrggbb"));
        }
    }
    if doc.is_null() {
        *doc = serde_json::json!({});
    }
    let obj = doc.as_object_mut().ok_or("calendars.json does not hold a JSON object")?;
    let list = obj
        .entry("calendars")
        .or_insert_with(|| serde_json::json!([]))
        .as_array_mut()
        .ok_or("the \"calendars\" key is not a list")?;
    if list.len() >= MAX_CALENDARS {
        return Err(format!("udash holds at most {MAX_CALENDARS} calendars; remove one first"));
    }
    for c in list.iter() {
        if c.get("name").and_then(|v| v.as_str()).map(str::trim) == Some(name) {
            return Err(format!("a calendar called {name:?} is already there"));
        }
        if c.get("url").and_then(|v| v.as_str()).map(str::trim) == Some(url) {
            return Err("that address is already on the list".into());
        }
    }
    let mut entry = serde_json::Map::new();
    entry.insert("name".into(), name.into());
    entry.insert("url".into(), url.into());
    if let Some(c) = color_name {
        entry.insert("color".into(), c.into());
    }
    list.push(serde_json::Value::Object(entry));
    if wash {
        let w = obj
            .entry("wash_priority")
            .or_insert_with(|| serde_json::json!([]))
            .as_array_mut()
            .ok_or("the \"wash_priority\" key is not a list")?;
        if !w.iter().any(|v| v.as_str().map(str::trim) == Some(name)) {
            w.push(name.into());
        }
    }
    Ok(())
}

/// Remove one calendar by name, and drop that name from `wash_priority` —
/// leaving it there would tint days for a calendar that no longer exists.
/// Pure, like `insert_calendar`; `remove_from_file` touches disk.
pub fn remove_calendar(doc: &mut serde_json::Value, name: &str) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("which calendar? give its name".into());
    }
    let obj = doc.as_object_mut().ok_or("calendars.json does not hold a JSON object")?;
    let list = obj
        .get_mut("calendars")
        .and_then(|v| v.as_array_mut())
        .ok_or("calendars.json has no \"calendars\" list")?;
    let before = list.len();
    list.retain(|c| c.get("name").and_then(|v| v.as_str()).map(str::trim) != Some(name));
    if list.len() == before {
        return Err(format!("no calendar called {name:?}"));
    }
    if let Some(w) = obj.get_mut("wash_priority").and_then(|v| v.as_array_mut()) {
        w.retain(|v| v.as_str().map(str::trim) != Some(name));
    }
    Ok(())
}

/// Read, edit, write back. The write is atomic — a temporary file beside it,
/// then a rename — so an interrupted write cannot leave a half-written
/// config where five calendars used to be.
fn edit_file(edit: impl FnOnce(&mut serde_json::Value) -> Result<(), String>) -> Result<(), String> {
    let path = config_path();
    let text = fs::read_to_string(&path).unwrap_or_else(|_| "{}".into());
    let mut doc: serde_json::Value = serde_json::from_str(&text)
        .map_err(|e| format!("{} is not valid JSON ({e}) — fix it by hand first", path.display()))?;
    edit(&mut doc)?;
    write_private(&path, &(serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())? + "\n"))
}

pub fn add_to_file(name: &str, url: &str, color_name: Option<&str>, wash: bool) -> Result<(), String> {
    edit_file(|doc| insert_calendar(doc, name, url, color_name, wash))
}

pub fn remove_from_file(name: &str) -> Result<(), String> {
    edit_file(|doc| remove_calendar(doc, name))
}

/// Write 0600 where the OS has modes. On Windows the file has no such bit
/// and leans on the user profile's own permissions instead.
fn write_private(path: &std::path::Path, body: &str) -> Result<(), String> {
    use std::io::Write;
    let tmp = path.with_extension("json.tmp");
    {
        let mut opts = fs::OpenOptions::new();
        opts.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut f = opts.open(&tmp).map_err(|e| format!("cannot write {}: {e}", tmp.display()))?;
        f.write_all(body.as_bytes()).map_err(|e| format!("cannot write {}: {e}", tmp.display()))?;
        let _ = f.sync_all();
    }
    fs::rename(&tmp, path).map_err(|e| format!("cannot replace {}: {e}", path.display()))
}

// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use chrono_tz::Europe::London;

    const FIXTURE: &str = include_str!("../tests/fixtures/calendar.ics");

    fn utc(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }

    fn d(m: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, m, day).unwrap()
    }

    fn state_at(now: &str) -> CalendarState {
        let now = utc(now);
        let events = ics::parse(FIXTURE);
        let inst = ics::expand(&events, now - Span::days(LOOKBACK_DAYS), now + Span::days(LOOKAHEAD_DAYS), &London);
        let cfg = CalConfig { name: "Jog".into(), url: String::new(), color: Some("pistachio".into()) };
        build(&[Fetched { cfg: &cfg, instances: &inst, error: None }], now, &London)
    }

    #[test]
    fn colours() {
        assert_eq!(color(Some("Mango")), Some([255, 173, 70]));
        assert_eq!(color(Some("#0a0B0c")), Some([10, 11, 12]));
        assert_eq!(color(Some("#123")), None);
        assert_eq!(color(Some("chartreuse")), None);
        assert_eq!(color(None), None);
    }

    #[test]
    fn next_event_is_the_soonest_upcoming() {
        // Fri 23 Oct 2026, 08:00 London (07:00Z)
        let s = state_at("2026-10-23T07:00:00Z");
        let next = s.calendars[0].next.as_ref().unwrap();
        assert_eq!(next.summary, "Dentist");
        // 14:00Z on 26 Oct: the clocks went back on the 25th, so London = UTC
        assert_eq!(next.time.as_deref(), Some("14:00"));
        assert!(!next.all_day);
        assert_eq!(s.calendars[0].color, Some([125, 188, 88]));
        assert_eq!(s.status, Status::Ok);
    }

    #[test]
    fn multi_day_events_land_on_every_day() {
        let s = state_at("2026-10-20T07:00:00Z");
        // holiday 28 Sep - 2 Oct is outside the 7-day lookback; the
        // conference spans 29-30 Oct with its time only on day one
        let conf = |day| {
            s.by_date.get(&day).unwrap().iter().find(|e| e.summary == "Conference").cloned().unwrap()
        };
        assert_eq!(conf(d(10, 29)).time.as_deref(), Some("09:00"));
        assert_eq!(conf(d(10, 30)).time, None);
        assert!(!s.by_date.get(&d(10, 31)).is_some_and(|v| v.iter().any(|e| e.summary == "Conference")));
    }

    #[test]
    fn ending_at_midnight_stays_on_one_day() {
        let s = state_at("2026-10-20T07:00:00Z");
        assert!(s.by_date[&d(10, 27)].iter().any(|e| e.summary == "Late shift"));
        assert!(!s.by_date.get(&d(10, 28)).is_some_and(|v| v.iter().any(|e| e.summary == "Late shift")));
    }

    #[test]
    fn all_day_end_is_exclusive() {
        let s = state_at("2026-10-01T07:00:00Z");
        let has = |day| s.by_date.get(&day).is_some_and(|v| v.iter().any(|e| e.summary == "Holiday"));
        assert!(has(d(9, 28)) && has(d(10, 2)));
        assert!(!has(d(10, 3)));
    }

    #[test]
    fn day_order_is_all_day_first_then_by_time() {
        let s = state_at("2026-10-01T07:00:00Z");
        // Fri 2 Oct: Holiday (all-day), Bins out (all-day), nothing timed;
        // Tue 27 Oct: Run club 07:00, Late shift 20:00
        let s27 = state_at("2026-10-26T07:00:00Z");
        let order: Vec<&str> = s27.by_date[&d(10, 27)].iter().map(|e| e.summary.as_str()).collect();
        assert_eq!(order, ["Run club", "Late shift"]);
        let fri: Vec<Option<&str>> = s.by_date[&d(10, 2)].iter().map(|e| e.time.as_deref()).collect();
        assert!(fri.iter().all(Option::is_none));
    }

    #[test]
    fn no_calendars_reads_as_no_config() {
        let s = build::<chrono_tz::Tz>(&[], utc("2026-10-23T07:00:00Z"), &London);
        assert_eq!(s.status, Status::NoConfig);
        assert_eq!(CalendarState::starting(&[]).status, Status::NoConfig);
    }

    #[test]
    fn duration_events_get_an_end() {
        let s = state_at("2026-10-20T07:00:00Z");
        let call = s.by_date[&d(10, 22)].iter().find(|e| e.summary == "Call").unwrap();
        assert_eq!(call.time.as_deref(), Some("11:00")); // 10:00Z in BST
    }

    // --- writing calendars.json -------------------------------------------

    fn doc(json: &str) -> serde_json::Value {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn insert_leaves_every_other_key_alone() {
        let mut d = doc(r#"{"_comment":"keep me","calendars":[{"name":"Jog","url":"https://x/a.ics"}],"wash_priority":["Jog"]}"#);
        insert_calendar(&mut d, "Work", "https://example.test/secret/basic.ics", Some("cobalt"), false).unwrap();
        assert_eq!(d["_comment"], "keep me");
        assert_eq!(d["calendars"].as_array().unwrap().len(), 2);
        assert_eq!(d["calendars"][1]["color"], "cobalt");
        // without the flag the wash priority is untouched
        assert_eq!(d["wash_priority"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn insert_into_the_first_run_template() {
        let mut d = doc(r#"{"_comment":"c","calendars":[],"wash_priority":[]}"#);
        insert_calendar(&mut d, " Work ", "https://example.test/a.ics", None, true).unwrap();
        assert_eq!(d["calendars"][0]["name"], "Work"); // trimmed
        assert!(d["calendars"][0].get("color").is_none()); // no key rather than null
        assert_eq!(d["wash_priority"][0], "Work");
    }

    #[test]
    fn insert_refuses_duplicates_and_nonsense() {
        let mut d = doc(r#"{"calendars":[{"name":"Jog","url":"https://x/a.ics"}]}"#);
        assert!(insert_calendar(&mut d, "Jog", "https://x/b.ics", None, false).is_err(), "duplicate name");
        assert!(insert_calendar(&mut d, "Other", "https://x/a.ics", None, false).is_err(), "duplicate url");
        assert!(insert_calendar(&mut d, "", "https://x/c.ics", None, false).is_err(), "no name");
        assert!(insert_calendar(&mut d, "Two", "x/c.ics", None, false).is_err(), "not a url");
        assert!(insert_calendar(&mut d, "Two", "https://x/c.ics", Some("puce"), false).is_err(), "unknown colour");
        assert!(insert_calendar(&mut d, "Two", "https://x/c.ics", Some("#ff8800"), false).is_ok(), "hex colour");
        assert_eq!(d["calendars"].as_array().unwrap().len(), 2, "only the valid one landed");
    }

    #[test]
    fn insert_stops_at_the_limit() {
        let mut d = doc(r#"{"calendars":[]}"#);
        for i in 0..MAX_CALENDARS {
            insert_calendar(&mut d, &format!("C{i}"), &format!("https://x/{i}.ics"), None, false).unwrap();
        }
        assert!(insert_calendar(&mut d, "One more", "https://x/more.ics", None, false).is_err());
        assert_eq!(d["calendars"].as_array().unwrap().len(), MAX_CALENDARS);
    }

    #[test]
    fn insert_adds_a_wash_name_once() {
        let mut d = doc(r#"{"calendars":[],"wash_priority":["Work"]}"#);
        insert_calendar(&mut d, "Work", "https://x/a.ics", None, true).unwrap();
        assert_eq!(d["wash_priority"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn remove_takes_the_calendar_and_its_wash_name() {
        let mut d = doc(r#"{"_comment":"keep me","calendars":[{"name":"Jog","url":"https://x/a.ics"},{"name":"Work","url":"https://x/b.ics"}],"wash_priority":["Work","Jog"]}"#);
        remove_calendar(&mut d, " Work ").unwrap(); // trimmed, like insert
        assert_eq!(d["_comment"], "keep me");
        let names: Vec<&str> = d["calendars"].as_array().unwrap().iter().map(|c| c["name"].as_str().unwrap()).collect();
        assert_eq!(names, ["Jog"]);
        // a name left in wash_priority would tint days for a calendar that
        // is no longer fetched
        assert_eq!(d["wash_priority"].as_array().unwrap().len(), 1);
        assert_eq!(d["wash_priority"][0], "Jog");
    }

    #[test]
    fn remove_refuses_what_it_cannot_find() {
        let mut d = doc(r#"{"calendars":[{"name":"Jog","url":"https://x/a.ics"}]}"#);
        assert!(remove_calendar(&mut d, "jog").is_err(), "names are exact, not case-folded");
        assert!(remove_calendar(&mut d, "Nope").is_err(), "unknown name");
        assert!(remove_calendar(&mut d, "").is_err(), "no name");
        assert_eq!(d["calendars"].as_array().unwrap().len(), 1, "nothing was taken");
        let mut empty = doc("{}");
        assert!(remove_calendar(&mut empty, "Jog").is_err(), "no list at all");
    }

    #[test]
    fn add_then_remove_comes_back_to_where_it_started() {
        let before = r#"{"_comment":"c","calendars":[{"name":"Jog","url":"https://x/a.ics"}],"wash_priority":["Jog"]}"#;
        let mut d = doc(before);
        insert_calendar(&mut d, "Work", "https://x/b.ics", Some("cobalt"), true).unwrap();
        remove_calendar(&mut d, "Work").unwrap();
        assert_eq!(d, doc(before));
    }

    #[test]
    fn insert_refuses_a_config_that_is_not_an_object() {
        let mut d = doc("[]");
        assert!(insert_calendar(&mut d, "Work", "https://x/a.ics", None, false).is_err());
    }

    #[test]
    fn every_named_colour_resolves() {
        for n in COLOR_NAMES {
            assert!(color(Some(n)).is_some(), "{n} is listed but not matched");
        }
    }

    #[test]
    fn masked_urls_keep_the_secret() {
        let url = "https://calendar.google.com/calendar/ical/abcdef0123456789/private-0123456789abcdef/basic.ics";
        let m = mask_url(url);
        assert!(m.starts_with("calendar.google.com "), "{m}");
        assert!(!m.contains("abcdef"), "{m}");
        assert!(m.contains(&url.len().to_string()), "{m}");
        assert_eq!(mask_url("  "), "(no address)");
    }
}
