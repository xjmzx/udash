//! The clock view's bitcoin row: seven figures from a bitview server.
//!
//! bitview.space needs no key. `bitcoin.json` can name another server, since
//! bitview also runs beside your own node, or none, which turns it off.

use std::fs;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::time::Instant;

use crate::config;

const REFRESH: Duration = Duration::from_secs(10 * 60);
/// How often the poller looks for an edit to `bitcoin.json`.
pub const TICK: Duration = Duration::from_secs(2);
/// A failed fetch is tried again after this, rather than a full refresh
/// later: the network is often not up yet when a desktop starts udash.
const RETRY: Duration = Duration::from_secs(2 * 60);
/// Figures older than this are dropped, so a dead server cannot keep showing
/// an old price as if it were current.
const MAX_AGE: Duration = Duration::from_secs(6 * 60 * 60);
const TIMEOUT: Duration = Duration::from_secs(10);

const BITVIEW: &str = "https://bitview.space";
const CONFIG_COMMENT: &str = "The bitcoin row on the clock view. \"bitview\" \
is the server its figures come from: https://bitview.space, or your own. Empty \
turns the row off. udash notices an edit, no restart needed.";

// ---------------------------------------------------------------------------
// Config

#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct BitcoinConfig {
    bitview: String,
}

impl Default for BitcoinConfig {
    fn default() -> Self {
        BitcoinConfig { bitview: BITVIEW.into() }
    }
}

impl BitcoinConfig {
    /// The server's address, or None when the row is off.
    fn base(&self) -> Option<&str> {
        Some(self.bitview.trim().trim_end_matches('/')).filter(|b| !b.is_empty())
    }
}

pub fn config_path() -> std::path::PathBuf {
    config::config_dir().join("bitcoin.json")
}

pub fn ensure_config() {
    let path = config_path();
    if !path.exists() {
        let body = serde_json::json!({ "_comment": CONFIG_COMMENT, "bitview": BITVIEW });
        let _ = fs::write(&path, serde_json::to_string_pretty(&body).unwrap() + "\n");
    }
}

/// `bitcoin.json`, or None when it is missing or does not parse.
pub fn load_config() -> Option<BitcoinConfig> {
    let text = fs::read_to_string(config_path()).ok()?;
    match serde_json::from_str(&text) {
        Ok(cfg) => Some(cfg),
        Err(e) => {
            eprintln!("[udash] bitcoin/bad-config path={} err={e}", config_path().display());
            None
        }
    }
}

/// Modified time and length of `bitcoin.json`, as `calendar::config_stamp`.
pub fn config_stamp() -> Option<(std::time::SystemTime, u64)> {
    let m = fs::metadata(config_path()).ok()?;
    Some((m.modified().ok()?, m.len()))
}

// ---------------------------------------------------------------------------
// State sent to the window

/// One figure: "FEE", "3", "SAT/VB".
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Item {
    pub label: &'static str,
    /// "—" when the server did not say.
    pub text: String,
    pub unit: Option<&'static str>,
    /// A change's direction, drawn as an arrow; None for one that rounds to nothing, and for
    /// everything that is not a change.
    pub up: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct BitcoinState {
    /// All seven, or none when the row is off or nothing has arrived.
    pub items: Vec<Item>,
}

fn figure(label: &'static str, text: Option<String>, unit: Option<&'static str>) -> Item {
    // a dash has no unit
    let unit = unit.filter(|_| text.is_some());
    Item { label, text: text.unwrap_or("—".into()), unit, up: None }
}

// ---------------------------------------------------------------------------
// Figures

async fn json(client: &reqwest::Client, url: &str) -> Result<Value, String> {
    let sent = client.get(url).timeout(TIMEOUT).send().await;
    let reply = sent.and_then(|r| r.error_for_status()).map_err(|e| e.to_string())?;
    reply.json().await.map_err(|e| e.to_string())
}

/// The bitcoin figures. One that fails is a dash; only all of them
/// failing counts as a failed fetch.
async fn fetch(client: &reqwest::Client, base: &str) -> Result<Vec<Item>, String> {
    let get = |path: &'static str| async move { json(client, &format!("{base}{path}")).await };
    let (price, hours, drawdown, fees, difficulty, hashrate) = tokio::join!(
        get("/api/v1/prices"),
        // this hour and the 24 before it
        get("/api/series/price/hour1?start=-25"),
        get("/api/series/price_drawdown/day1/latest"),
        get("/api/v1/fees/recommended"),
        get("/api/v1/difficulty-adjustment"),
        get("/api/series/hashrate_sma_1w/day1/latest"),
    );
    let first_error = price.as_ref().err().cloned();
    let ok = |r: Result<Value, String>| r.unwrap_or(Value::Null);
    let items = bitcoin_items(&ok(price), &ok(hours), &ok(drawdown), &ok(fees), &ok(difficulty), &ok(hashrate));
    if items.iter().all(|i| i.text == "—") {
        return Err(first_error.unwrap_or("no figures in the replies".into()));
    }
    Ok(items)
}

/// Always all seven, so each keeps its column whatever else is missing.
fn bitcoin_items(price: &Value, hours: &Value, drawdown: &Value, fees: &Value, difficulty: &Value, hashrate: &Value) -> Vec<Item> {
    let usd = price["USD"].as_f64();
    // short of 25 hours, the first is not a day ago
    let day_ago = hours["data"].as_array().filter(|d| d.len() == 25).and_then(|d| d[0].as_f64()).filter(|p| *p > 0.0);
    let change = usd.zip(day_ago).map(|(now, then)| (now / then - 1.0) * 100.0);
    // what reads as 0.0% has no direction
    let up = change.filter(|c| c.abs() >= 0.05).map(|c| c > 0.0);
    vec![
        figure("BTC", usd.map(|p| format!("${}", thousands(p))), None),
        Item { up, ..figure("24H", change.map(|c| format!("{:.1}%", c.abs())), None) },
        figure("FROM HIGH", drawdown.as_f64().map(signed), None),
        figure("FEE", fees["fastestFee"].as_f64().map(|f| f.to_string()), Some("SAT/VB")),
        figure("DIFFICULTY", difficulty["difficultyChange"].as_f64().map(signed), None),
        figure("ADJUSTS IN", difficulty["remainingBlocks"].as_f64().map(thousands), Some("BLOCKS")),
        figure("HASHRATE", hashrate.as_f64().map(|h| thousands(h / 1e18)), Some("EH/S")),
    ]
}

/// "10,942": rounded to a whole number, with separators.
fn thousands(n: f64) -> String {
    let digits = format!("{:.0}", n.abs());
    let mut out = String::new();
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    if n < 0.0 && digits != "0" { format!("-{out}") } else { out }
}

/// "+1.3%" or "−5.5%", with a real minus sign.
fn signed(pct: f64) -> String {
    let sign = if pct < 0.0 { "−" } else { "+" };
    format!("{sign}{:.1}%", pct.abs())
}

// ---------------------------------------------------------------------------
// Polling

pub struct Bitcoin {
    cfg: BitcoinConfig,
    /// The last good figures, and when they arrived.
    got: Option<(Vec<Item>, Instant)>,
    due: Instant,
}

impl Bitcoin {
    /// Also how an edited config is taken up: the figures belong to the
    /// server they came from.
    pub fn new(cfg: BitcoinConfig) -> Self {
        Bitcoin { cfg, got: None, due: Instant::now() }
    }

    /// Fetch if it is time to. A failure keeps the last good figures.
    pub async fn poll(&mut self, client: &reqwest::Client) {
        let Some(base) = self.cfg.base().filter(|_| Instant::now() >= self.due) else { return };
        let wait = match fetch(client, base).await {
            Ok(items) => {
                self.got = Some((items, Instant::now()));
                REFRESH
            }
            Err(e) => {
                eprintln!("[udash] bitcoin/fetch-fail err={e}");
                RETRY
            }
        };
        self.due = Instant::now() + wait;
    }

    pub fn state(&self) -> BitcoinState {
        let fresh = self.got.as_ref().filter(|(_, at)| at.elapsed() <= MAX_AGE);
        BitcoinState { items: fresh.map(|(items, _)| items.clone()).unwrap_or_default() }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn on_unless_the_server_is_blank() {
        let base = |v: Value| serde_json::from_value::<BitcoinConfig>(v).unwrap().base().map(String::from);
        assert_eq!(base(json!({})).as_deref(), Some(BITVIEW));
        assert_eq!(base(json!({"bitview": " http://localhost:3110/ "})).as_deref(), Some("http://localhost:3110"));
        assert_eq!(base(json!({"bitview": " "})), None);
    }

    #[test]
    fn seven_figures_whatever_is_missing() {
        let texts = |items: &[Item]| items.iter().map(|i| i.text.clone()).collect::<Vec<_>>();
        let mut hours = vec![40000.0; 25];
        hours[24] = 41999.0;
        let all = bitcoin_items(
            &json!({"time": 1, "USD": 42000.4}),
            &json!({"data": hours}),
            &json!(-62.8061),
            &json!({"fastestFee": 1}),
            &json!({"difficultyChange": -5.453, "remainingBlocks": 1475}),
            &json!(8.6666e20),
        );
        assert_eq!(texts(&all), ["$42,000", "5.0%", "−62.8%", "1", "−5.5%", "1,475", "867"]);
        assert_eq!(all[1].up, Some(true));
        assert_eq!(all[3].unit, Some("SAT/VB"));

        // no day of history: a price, and a dash rather than a made-up change
        let n = Value::Null;
        let some = bitcoin_items(&json!({"USD": 5}), &json!({"data": [4.0]}), &n, &n, &n, &n);
        assert_eq!(texts(&some), ["$5", "—", "—", "—", "—", "—", "—"]);
        assert_eq!((some[1].up, some[3].unit), (None, None));

        // flat: no arrow and no colour
        let flat = bitcoin_items(&json!({"USD": 40001}), &json!({"data": vec![40000.0; 25]}), &n, &n, &n, &n);
        assert_eq!((flat[1].text.as_str(), flat[1].up), ("0.0%", None));
    }

    #[test]
    fn numbers() {
        assert_eq!(thousands(999.4), "999");
        assert_eq!(thousands(1234567.0), "1,234,567");
        assert_eq!(thousands(-1234.0), "-1,234");
        assert_eq!(signed(0.04), "+0.0%");
    }
}
