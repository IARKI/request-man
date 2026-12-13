//! SQLite storage. The frontend still loads and saves whole documents by name ("collections", "flows", ...);
//! this module turns each document into rows of real tables and back, so the data can be queried and
//! stays consistent (every save is one transaction). Anything a table has no column for is kept in the
//! row's `extra` column, so a newer or older version of the app never loses fields it does not know.

use rusqlite::{params_from_iter, types::Value as Sql, Connection, Transaction};
use serde_json::{json, Map, Value};
use std::path::Path;
use std::sync::Mutex;

/// The open database, shared by every command.
pub struct Db(pub Mutex<Connection>);

type Res<T> = Result<T, String>;
fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

const SCHEMA_VERSION: i64 = 1;

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kv (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (scope, key));

CREATE TABLE IF NOT EXISTS folders (
  parent_id TEXT, position INTEGER NOT NULL, id TEXT NOT NULL, name TEXT, variables TEXT, extra TEXT);
CREATE INDEX IF NOT EXISTS folders_id ON folders (id);
CREATE INDEX IF NOT EXISTS folders_parent ON folders (parent_id, position);

CREATE TABLE IF NOT EXISTS requests (
  folder_id TEXT NOT NULL, position INTEGER NOT NULL, id TEXT NOT NULL, name TEXT, method TEXT, url TEXT,
  params TEXT, headers TEXT, body TEXT, auth TEXT, pre_script TEXT, post_script TEXT, pre_flow TEXT, extra TEXT);
CREATE INDEX IF NOT EXISTS requests_id ON requests (id);
CREATE INDEX IF NOT EXISTS requests_folder ON requests (folder_id, position);

CREATE TABLE IF NOT EXISTS env_collections (position INTEGER NOT NULL, id TEXT NOT NULL, name TEXT, mode TEXT, extra TEXT);
CREATE TABLE IF NOT EXISTS environments (collection_id TEXT NOT NULL, position INTEGER NOT NULL, id TEXT NOT NULL, name TEXT, color TEXT, extra TEXT);
CREATE INDEX IF NOT EXISTS environments_collection ON environments (collection_id, position);
CREATE TABLE IF NOT EXISTS env_variables (environment_id TEXT NOT NULL, position INTEGER NOT NULL, key TEXT, value TEXT, secret INTEGER, extra TEXT);
CREATE INDEX IF NOT EXISTS env_variables_env ON env_variables (environment_id, position);
CREATE TABLE IF NOT EXISTS combos (position INTEGER NOT NULL, id TEXT NOT NULL, name TEXT, env_ids TEXT, extra TEXT);

CREATE TABLE IF NOT EXISTS flows (position INTEGER NOT NULL, id TEXT NOT NULL, name TEXT, start TEXT, start_pos TEXT, extra TEXT);
CREATE TABLE IF NOT EXISTS flow_blocks (
  flow_id TEXT NOT NULL, position INTEGER NOT NULL, id TEXT NOT NULL, type TEXT, key TEXT, name TEXT, source TEXT, env TEXT,
  next TEXT, on_error TEXT, branches TEXT, else_to TEXT, outcome TEXT, message TEXT, outputs TEXT,
  use_in_session INTEGER, save_to_env INTEGER, pos TEXT, extra TEXT);
CREATE INDEX IF NOT EXISTS flow_blocks_flow ON flow_blocks (flow_id, position);

CREATE TABLE IF NOT EXISTS history (
  position INTEGER NOT NULL, id TEXT NOT NULL, at INTEGER, request TEXT, url TEXT, status INTEGER, status_text TEXT,
  error TEXT, time_ms INTEGER, size_bytes INTEGER, environments TEXT, extra TEXT);
CREATE INDEX IF NOT EXISTS history_at ON history (at);

CREATE TABLE IF NOT EXISTS session_tabs (position INTEGER NOT NULL, draft TEXT, snapshot TEXT, extra TEXT);
CREATE TABLE IF NOT EXISTS request_envs (request_id TEXT NOT NULL, env_ids TEXT);
";

pub fn open(path: &Path) -> Res<Connection> {
    let conn = Connection::open(path).map_err(err)?;
    init(&conn)?;
    Ok(conn)
}

pub fn init(conn: &Connection) -> Res<()> {
    conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;").map_err(err)?;
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(err)?;
    if version > SCHEMA_VERSION {
        return Err(format!("This data was written by a newer RequestMan (database version {version}). Update the app to open it."));
    }
    if version < SCHEMA_VERSION {
        conn.execute_batch(SCHEMA).map_err(err)?;
        conn.execute_batch(&format!("PRAGMA user_version = {SCHEMA_VERSION}")).map_err(err)?;
    }
    Ok(())
}

/* ------------------------------ column mapping ------------------------------ */

#[derive(Clone, Copy, PartialEq)]
enum K {
    Text,
    Num,
    Bool,
    Json,
}

/// A table column and the JSON key it holds. `nullable` columns come back as `null` when empty, others are left out.
struct Col {
    name: &'static str,
    key: &'static str,
    kind: K,
    nullable: bool,
}
const fn c(name: &'static str, key: &'static str, kind: K) -> Col {
    Col { name, key, kind, nullable: false }
}
const fn n(name: &'static str, key: &'static str, kind: K) -> Col {
    Col { name, key, kind, nullable: true }
}

fn to_sql(kind: K, v: Option<&Value>) -> Sql {
    match (kind, v) {
        (_, None) | (_, Some(Value::Null)) => Sql::Null,
        (K::Text, Some(Value::String(s))) => Sql::Text(s.clone()),
        (K::Num, Some(Value::Number(x))) => x.as_i64().map(Sql::Integer).unwrap_or_else(|| Sql::Real(x.as_f64().unwrap_or(0.0))),
        (K::Bool, Some(Value::Bool(b))) => Sql::Integer(*b as i64),
        // A value of an unexpected type is kept as JSON text rather than dropped.
        (_, Some(other)) => Sql::Text(serde_json::to_string(other).unwrap_or_default()),
    }
}

fn from_sql(col: &Col, v: Sql) -> Option<Value> {
    match v {
        Sql::Null => col.nullable.then_some(Value::Null),
        Sql::Integer(i) => Some(match col.kind {
            K::Bool => Value::Bool(i != 0),
            _ => json!(i),
        }),
        Sql::Real(f) => Some(json!(f)),
        Sql::Text(s) => Some(match col.kind {
            K::Json => serde_json::from_str(&s).unwrap_or(Value::String(s)),
            _ => Value::String(s),
        }),
        Sql::Blob(_) => None,
    }
}

fn json_text(kind: K, v: Option<&Value>) -> Sql {
    if kind == K::Json {
        match v {
            None | Some(Value::Null) => Sql::Null,
            Some(x) => Sql::Text(serde_json::to_string(x).unwrap_or_default()),
        }
    } else {
        to_sql(kind, v)
    }
}

/// Insert one object as a row: `fixed` columns first (parent id, position), then the mapped columns, then `extra`.
fn insert(tx: &Transaction, table: &str, fixed: Vec<(&str, Sql)>, cols: &[Col], skip: &[&str], obj: &Map<String, Value>) -> Res<()> {
    let mut names: Vec<&str> = fixed.iter().map(|(k, _)| *k).collect();
    let mut vals: Vec<Sql> = fixed.into_iter().map(|(_, v)| v).collect();
    for col in cols {
        names.push(col.name);
        vals.push(json_text(col.kind, obj.get(col.key)));
    }
    let known: Vec<&str> = cols.iter().map(|c| c.key).chain(skip.iter().copied()).collect();
    let extra: Map<String, Value> = obj.iter().filter(|(k, _)| !known.contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect();
    names.push("extra");
    vals.push(if extra.is_empty() { Sql::Null } else { Sql::Text(Value::Object(extra).to_string()) });
    let sql = format!("INSERT INTO {table} ({}) VALUES ({})", names.join(", "), vec!["?"; names.len()].join(", "));
    tx.execute(&sql, params_from_iter(vals)).map_err(err)?;
    Ok(())
}

/// Read rows of `table` matching `where_sql`, in order, as objects.
fn select(conn: &Connection, table: &str, cols: &[Col], where_sql: &str, args: Vec<Sql>) -> Res<Vec<Map<String, Value>>> {
    let list: Vec<&str> = cols.iter().map(|c| c.name).collect();
    let sql = format!("SELECT {}, extra FROM {table} {where_sql}", list.join(", "));
    let mut stmt = conn.prepare(&sql).map_err(err)?;
    let rows = stmt
        .query_map(params_from_iter(args), |row| {
            let mut m = Map::new();
            for (i, col) in cols.iter().enumerate() {
                if let Some(v) = from_sql(col, row.get::<_, Sql>(i)?) {
                    m.insert(col.key.to_string(), v);
                }
            }
            let extra: Option<String> = row.get(cols.len())?;
            if let Some(Ok(Value::Object(e))) = extra.map(|s| serde_json::from_str::<Value>(&s)) {
                for (k, v) in e {
                    m.entry(k).or_insert(v);
                }
            }
            Ok(m)
        })
        .map_err(err)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(err)
}

fn s(v: &str) -> Sql {
    Sql::Text(v.to_string())
}
fn pos(i: usize) -> Sql {
    Sql::Integer(i as i64)
}
fn arr(v: Option<&Value>) -> Vec<Map<String, Value>> {
    v.and_then(Value::as_array).map(|a| a.iter().filter_map(|x| x.as_object().cloned()).collect()).unwrap_or_default()
}
fn id_of(o: &Map<String, Value>) -> String {
    o.get("id").and_then(Value::as_str).unwrap_or_default().to_string()
}

/* --------------------------------- columns --------------------------------- */

const FOLDER: [Col; 3] = [c("id", "id", K::Text), c("name", "name", K::Text), c("variables", "variables", K::Json)];
const REQUEST: [Col; 11] = [
    c("id", "id", K::Text),
    c("name", "name", K::Text),
    c("method", "method", K::Text),
    c("url", "url", K::Text),
    c("params", "params", K::Json),
    c("headers", "headers", K::Json),
    c("body", "body", K::Json),
    c("auth", "auth", K::Json),
    c("pre_script", "preScript", K::Text),
    c("post_script", "postScript", K::Text),
    c("pre_flow", "preFlow", K::Json),
];
const ENV_COLLECTION: [Col; 3] = [c("id", "id", K::Text), c("name", "name", K::Text), c("mode", "mode", K::Text)];
const ENVIRONMENT: [Col; 3] = [c("id", "id", K::Text), c("name", "name", K::Text), c("color", "color", K::Text)];
const ENV_VARIABLE: [Col; 3] = [c("key", "key", K::Text), c("value", "value", K::Text), c("secret", "secret", K::Bool)];
const COMBO: [Col; 3] = [c("id", "id", K::Text), c("name", "name", K::Text), c("env_ids", "envIds", K::Json)];
const FLOW: [Col; 4] = [c("id", "id", K::Text), c("name", "name", K::Text), n("start", "start", K::Text), c("start_pos", "startPos", K::Json)];
const BLOCK: [Col; 16] = [
    c("id", "id", K::Text),
    c("type", "type", K::Text),
    c("key", "key", K::Text),
    c("name", "name", K::Text),
    c("source", "source", K::Json),
    c("env", "env", K::Json),
    n("next", "next", K::Text),
    n("on_error", "onError", K::Text),
    c("branches", "branches", K::Json),
    n("else_to", "else", K::Text),
    c("outcome", "outcome", K::Text),
    c("message", "message", K::Text),
    c("outputs", "outputs", K::Json),
    c("use_in_session", "useInSession", K::Bool),
    c("save_to_env", "saveToEnv", K::Bool),
    c("pos", "pos", K::Json),
];
const HISTORY: [Col; 10] = [
    c("id", "id", K::Text),
    c("at", "at", K::Num),
    c("request", "request", K::Json),
    c("url", "url", K::Text),
    n("status", "status", K::Num),
    c("status_text", "statusText", K::Text),
    n("error", "error", K::Text),
    n("time_ms", "timeMs", K::Num),
    n("size_bytes", "sizeBytes", K::Num),
    c("environments", "environments", K::Json),
];
const TAB: [Col; 2] = [c("draft", "draft", K::Json), n("snapshot", "snapshot", K::Text)];

/* ------------------------------- folders tree ------------------------------- */

fn save_folders(tx: &Transaction, parent: Option<&str>, list: &[Map<String, Value>]) -> Res<()> {
    for (i, f) in list.iter().enumerate() {
        let parent_sql = parent.map(s).unwrap_or(Sql::Null);
        insert(tx, "folders", vec![("parent_id", parent_sql), ("position", pos(i))], &FOLDER, &["folders", "requests"], f)?;
        let id = id_of(f);
        for (j, r) in arr(f.get("requests")).iter().enumerate() {
            insert(tx, "requests", vec![("folder_id", s(&id)), ("position", pos(j))], &REQUEST, &[], r)?;
        }
        save_folders(tx, Some(&id), &arr(f.get("folders")))?;
    }
    Ok(())
}

fn load_folders(conn: &Connection, parent: Option<&str>) -> Res<Vec<Value>> {
    let (w, args) = match parent {
        Some(p) => ("WHERE parent_id = ? ORDER BY position", vec![s(p)]),
        None => ("WHERE parent_id IS NULL ORDER BY position", vec![]),
    };
    let mut out = Vec::new();
    for mut f in select(conn, "folders", &FOLDER, w, args)? {
        let id = id_of(&f);
        let requests = select(conn, "requests", &REQUEST, "WHERE folder_id = ? ORDER BY position", vec![s(&id)])?;
        f.insert("requests".into(), requests.into_iter().map(Value::Object).collect());
        f.insert("folders".into(), Value::Array(load_folders(conn, Some(&id))?));
        out.push(Value::Object(f));
    }
    Ok(out)
}

/* --------------------------------- save / load -------------------------------- */

const NAMES: [&str; 7] = ["collections", "environments", "history", "settings", "session", "requestenvs", "flows"];

fn saved_key(name: &str) -> String {
    format!("saved:{name}")
}

pub fn is_saved(conn: &Connection, name: &str) -> Res<bool> {
    conn.query_row("SELECT 1 FROM meta WHERE key = ?", [saved_key(name)], |_| Ok(())).map(|_| true).or_else(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => Ok(false),
        e => Err(err(e)),
    })
}

fn kv_put(tx: &Transaction, scope: &str, key: &str, v: &Value) -> Res<()> {
    tx.execute("INSERT OR REPLACE INTO kv (scope, key, value) VALUES (?, ?, ?)", [scope, key, &v.to_string()]).map_err(err)?;
    Ok(())
}

fn kv_all(conn: &Connection, scope: &str) -> Res<Map<String, Value>> {
    let mut stmt = conn.prepare("SELECT key, value FROM kv WHERE scope = ? ORDER BY key").map_err(err)?;
    let rows = stmt.query_map([scope], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).map_err(err)?;
    let mut m = Map::new();
    for r in rows {
        let (k, v) = r.map_err(err)?;
        m.insert(k, serde_json::from_str(&v).unwrap_or(Value::String(v)));
    }
    Ok(m)
}

fn clear(tx: &Transaction, tables: &[&str], scopes: &[&str]) -> Res<()> {
    for t in tables {
        tx.execute(&format!("DELETE FROM {t}"), []).map_err(err)?;
    }
    for sc in scopes {
        tx.execute("DELETE FROM kv WHERE scope = ?", [sc]).map_err(err)?;
    }
    Ok(())
}

/// Replace everything of one document with `content`, in one transaction.
pub fn save(conn: &mut Connection, name: &str, content: &str) -> Res<()> {
    if !NAMES.contains(&name) {
        return Err(format!("Unknown data file: {name}"));
    }
    let doc: Value = serde_json::from_str(content).map_err(|e| format!("Invalid JSON: {e}"))?;
    let root = doc.as_object().ok_or("Expected a JSON object")?;
    let tx = conn.transaction().map_err(err)?;
    match name {
        "collections" => {
            clear(&tx, &["folders", "requests"], &[])?;
            save_folders(&tx, None, &arr(root.get("collections")))?;
        }
        "environments" => {
            clear(&tx, &["env_collections", "environments", "env_variables", "combos"], &["environments"])?;
            for (i, col) in arr(root.get("collections")).iter().enumerate() {
                insert(&tx, "env_collections", vec![("position", pos(i))], &ENV_COLLECTION, &["environments"], col)?;
                for (j, env) in arr(col.get("environments")).iter().enumerate() {
                    insert(&tx, "environments", vec![("collection_id", s(&id_of(col))), ("position", pos(j))], &ENVIRONMENT, &["variables"], env)?;
                    for (k, v) in arr(env.get("variables")).iter().enumerate() {
                        insert(&tx, "env_variables", vec![("environment_id", s(&id_of(env))), ("position", pos(k))], &ENV_VARIABLE, &[], v)?;
                    }
                }
            }
            for (i, combo) in arr(root.get("combos")).iter().enumerate() {
                insert(&tx, "combos", vec![("position", pos(i))], &COMBO, &[], combo)?;
            }
            kv_put(&tx, "environments", "selected", root.get("selected").unwrap_or(&json!([])))?;
        }
        "history" => {
            clear(&tx, &["history"], &[])?;
            for (i, e) in arr(root.get("entries")).iter().enumerate() {
                insert(&tx, "history", vec![("position", pos(i))], &HISTORY, &[], e)?;
            }
        }
        "settings" => {
            clear(&tx, &[], &["settings"])?;
            for (k, v) in root {
                kv_put(&tx, "settings", k, v)?;
            }
        }
        "session" => {
            clear(&tx, &["session_tabs"], &["session"])?;
            for (i, t) in arr(root.get("tabs")).iter().enumerate() {
                insert(&tx, "session_tabs", vec![("position", pos(i))], &TAB, &[], t)?;
            }
            kv_put(&tx, "session", "activeId", root.get("activeId").unwrap_or(&Value::Null))?;
        }
        "requestenvs" => {
            clear(&tx, &["request_envs"], &[])?;
            if let Some(map) = root.get("byRequest").and_then(Value::as_object) {
                for (rid, ids) in map {
                    tx.execute("INSERT INTO request_envs (request_id, env_ids) VALUES (?, ?)", [rid, &ids.to_string()]).map_err(err)?;
                }
            }
        }
        "flows" => {
            clear(&tx, &["flows", "flow_blocks"], &[])?;
            for (i, f) in arr(root.get("flows")).iter().enumerate() {
                insert(&tx, "flows", vec![("position", pos(i))], &FLOW, &["blocks"], f)?;
                for (j, b) in arr(f.get("blocks")).iter().enumerate() {
                    insert(&tx, "flow_blocks", vec![("flow_id", s(&id_of(f))), ("position", pos(j))], &BLOCK, &[], b)?;
                }
            }
        }
        _ => unreachable!(),
    }
    tx.execute("INSERT OR REPLACE INTO meta (key, value) VALUES (?, '1')", [saved_key(name)]).map_err(err)?;
    tx.commit().map_err(err)
}

/// The document as JSON text, or None if it was never saved.
pub fn load(conn: &Connection, name: &str) -> Res<Option<String>> {
    if !NAMES.contains(&name) {
        return Err(format!("Unknown data file: {name}"));
    }
    if !is_saved(conn, name)? {
        return Ok(None);
    }
    let doc = match name {
        "collections" => json!({ "collections": load_folders(conn, None)? }),
        "environments" => {
            let mut cols = Vec::new();
            for mut col in select(conn, "env_collections", &ENV_COLLECTION, "ORDER BY position", vec![])? {
                let mut envs = Vec::new();
                for mut env in select(conn, "environments", &ENVIRONMENT, "WHERE collection_id = ? ORDER BY position", vec![s(&id_of(&col))])? {
                    let vars = select(conn, "env_variables", &ENV_VARIABLE, "WHERE environment_id = ? ORDER BY position", vec![s(&id_of(&env))])?;
                    env.insert("variables".into(), vars.into_iter().map(Value::Object).collect());
                    envs.push(Value::Object(env));
                }
                col.insert("environments".into(), Value::Array(envs));
                cols.push(Value::Object(col));
            }
            let combos: Vec<Value> = select(conn, "combos", &COMBO, "ORDER BY position", vec![])?.into_iter().map(Value::Object).collect();
            let selected = kv_all(conn, "environments")?.remove("selected").unwrap_or(json!([]));
            json!({ "collections": cols, "combos": combos, "selected": selected })
        }
        "history" => {
            let entries: Vec<Value> = select(conn, "history", &HISTORY, "ORDER BY position", vec![])?.into_iter().map(Value::Object).collect();
            json!({ "entries": entries })
        }
        "settings" => Value::Object(kv_all(conn, "settings")?),
        "session" => {
            let tabs: Vec<Value> = select(conn, "session_tabs", &TAB, "ORDER BY position", vec![])?.into_iter().map(Value::Object).collect();
            json!({ "tabs": tabs, "activeId": kv_all(conn, "session")?.remove("activeId").unwrap_or(Value::Null) })
        }
        "requestenvs" => {
            let mut stmt = conn.prepare("SELECT request_id, env_ids FROM request_envs ORDER BY rowid").map_err(err)?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?))).map_err(err)?;
            let mut m = Map::new();
            for r in rows {
                let (k, v) = r.map_err(err)?;
                m.insert(k, v.and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(json!([])));
            }
            json!({ "byRequest": m })
        }
        "flows" => {
            let mut flows = Vec::new();
            for mut f in select(conn, "flows", &FLOW, "ORDER BY position", vec![])? {
                let blocks = select(conn, "flow_blocks", &BLOCK, "WHERE flow_id = ? ORDER BY position", vec![s(&id_of(&f))])?;
                f.insert("blocks".into(), blocks.into_iter().map(|b| Value::Object(prune_block(b))).collect());
                flows.push(Value::Object(f));
            }
            json!({ "flows": flows })
        }
        _ => unreachable!(),
    };
    Ok(Some(doc.to_string()))
}

/// One table holds all three block kinds, so drop the columns a kind does not use. Without this a Final
/// block would come back with an empty `key`, `source` and so on.
fn prune_block(mut b: Map<String, Value>) -> Map<String, Value> {
    let keep: &[&str] = match b.get("type").and_then(Value::as_str) {
        Some("request") => &["key", "source", "env", "next", "onError"],
        Some("decision") => &["name", "branches", "else"],
        Some("final") => &["name", "outcome", "message", "outputs", "useInSession", "saveToEnv"],
        _ => return b,
    };
    for k in ["key", "name", "source", "env", "next", "onError", "branches", "else", "outcome", "message", "outputs", "useInSession", "saveToEnv"] {
        if !keep.contains(&k) {
            b.remove(k);
        }
    }
    b
}

/* ---------------------------- moving old JSON files in ---------------------------- */

/// If `name` was never saved to the database and an old `<name>.json` exists in `dir`, import it and move the
/// file to `dir/legacy-json/` as a backup. Returns an error (leaving the file in place) if it cannot be read,
/// so the app does not treat the data as missing and overwrite it.
pub fn migrate_legacy(conn: &mut Connection, dir: &Path, name: &str) -> Res<()> {
    if !NAMES.contains(&name) {
        return Err(format!("Unknown data file: {name}"));
    }
    let file = dir.join(format!("{name}.json"));
    if !file.exists() || is_saved(conn, name)? {
        return Ok(());
    }
    let text = std::fs::read_to_string(&file).map_err(|e| format!("Could not read the old {name}.json: {e}"))?;
    save(conn, name, &text).map_err(|e| format!("Could not move the old {name}.json into the database: {e}. The file was left untouched."))?;
    let backup = dir.join("legacy-json");
    std::fs::create_dir_all(&backup).map_err(err)?;
    std::fs::rename(&file, backup.join(format!("{name}.json"))).map_err(err)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mem() -> Connection {
        let c = Connection::open_in_memory().unwrap();
        init(&c).unwrap();
        c
    }

    fn roundtrip(name: &str, doc: Value) {
        let mut c = mem();
        assert_eq!(load(&c, name).unwrap(), None, "never saved means None");
        save(&mut c, name, &doc.to_string()).unwrap();
        let back: Value = serde_json::from_str(&load(&c, name).unwrap().unwrap()).unwrap();
        assert_eq!(back, doc, "{name} changed on the way through");
        // saving again replaces rather than duplicates
        save(&mut c, name, &doc.to_string()).unwrap();
        let again: Value = serde_json::from_str(&load(&c, name).unwrap().unwrap()).unwrap();
        assert_eq!(again, doc);
    }

    fn req(id: &str) -> Value {
        json!({ "id": id, "name": "Login", "method": "POST", "url": "https://x.test/{{p}}", "params": [{"id":"1","key":"a","value":"b","enabled":true}],
          "headers": [], "body": {"type":"json","content":"{\"a\":1}","fields":[]}, "auth": {"type":"bearer","token":"t"},
          "preScript": "rm.log(1)", "postScript": "", "preFlow": {"flowId":"f","when":"every","onFailure":"stop"}, "futureField": {"x": [1, 2]} })
    }

    #[test]
    fn collections_nested_with_unknown_fields() {
        roundtrip(
            "collections",
            json!({ "collections": [
              { "id": "c1", "name": "Shop", "variables": [{"key":"k","value":"v","secret":false}], "newThing": true,
                "requests": [req("r1"), { "id": "r2", "name": "Plain", "method": "GET", "url": "", "params": [], "headers": [], "body": {"type":"none","content":"","fields":[]}, "auth": {"type":"none"} }],
                "folders": [ { "id": "c2", "name": "Auth", "requests": [req("r3")], "folders": [] } ] },
              { "id": "c3", "name": "Empty", "requests": [], "folders": [] } ] }),
        );
    }

    #[test]
    fn environments_combos_and_selection() {
        roundtrip(
            "environments",
            json!({ "collections": [ { "id": "ec", "name": "Stage", "mode": "many", "environments": [
                { "id": "e1", "name": "Dev", "color": "#fff", "variables": [ {"key":"a","value":"1","secret":false}, {"key":"s","value":"x","secret":true} ] },
                { "id": "e2", "name": "Prod", "color": "#000", "variables": [] } ] } ],
              "combos": [ { "id": "cb", "name": "Both", "envIds": ["e1", "e2"] } ], "selected": ["e1"] }),
        );
    }

    #[test]
    fn history_keeps_nulls_and_order() {
        roundtrip(
            "history",
            json!({ "entries": [
              { "id": "h2", "at": 1700000002000_i64, "request": req("r1"), "url": "https://x", "status": 200, "statusText": "OK", "error": null, "timeMs": 12, "sizeBytes": 400, "environments": ["Dev"] },
              { "id": "h1", "at": 1700000001000_i64, "request": req("r1"), "url": "https://x", "status": null, "statusText": "", "error": "refused", "timeMs": null, "sizeBytes": null, "environments": [] } ] }),
        );
    }

    #[test]
    fn settings_session_requestenvs() {
        roundtrip("settings", json!({ "timeoutSec": 30, "followRedirects": true, "verifySsl": true, "proxy": "", "theme": "dark", "envPerRequest": false }));
        roundtrip("session", json!({ "tabs": [ { "draft": req("r1"), "snapshot": null }, { "draft": req("r2"), "snapshot": "{\"a\":1}" } ], "activeId": "r2" }));
        roundtrip("requestenvs", json!({ "byRequest": { "r1": ["e1", "e2"], "r2": [] } }));
    }

    #[test]
    fn flows_blocks_come_back_with_only_their_own_fields() {
        roundtrip(
            "flows",
            json!({ "flows": [ { "id": "f1", "name": "Auth", "start": "b1", "startPos": {"x":0,"y":80}, "blocks": [
              { "id": "b1", "type": "request", "key": "login", "source": {"kind":"linked","requestId":"r1","runOwnPreFlow":false}, "env": {"mode":"inherit"}, "next": "b2", "onError": null, "pos": {"x":1,"y":2} },
              { "id": "b2", "type": "decision", "name": "Ok?", "branches": [ {"id":"br","name":"OK","match":"all","conditions":[{"id":"c","source":{"kind":"status"},"op":"equals","value":"200"}],"to":"b3"} ], "else": "b3", "pos": {"x":3,"y":4} },
              { "id": "b3", "type": "final", "name": "Done", "outcome": "success", "message": "hi", "outputs": [{"key":"t","value":"{{x}}"}], "useInSession": true, "saveToEnv": false, "pos": {"x":5,"y":6} } ] },
              { "id": "f2", "name": "Empty", "start": null, "blocks": [] } ] }),
        );
    }

    #[test]
    fn a_failed_save_changes_nothing() {
        let mut c = mem();
        let good = json!({ "entries": [ { "id": "h1", "at": 1, "request": {}, "url": "u", "status": 1, "statusText": "", "error": null, "timeMs": 1, "sizeBytes": 1, "environments": [] } ] });
        save(&mut c, "history", &good.to_string()).unwrap();
        assert!(save(&mut c, "history", "not json").is_err());
        assert!(save(&mut c, "nope", "{}").is_err());
        let back: Value = serde_json::from_str(&load(&c, "history").unwrap().unwrap()).unwrap();
        assert_eq!(back, good);
    }

    #[test]
    fn tables_hold_real_rows() {
        let mut c = mem();
        save(&mut c, "collections", &json!({ "collections": [ { "id": "c", "name": "A", "requests": [req("r1")], "folders": [] } ] }).to_string()).unwrap();
        let (m, url): (String, String) = c.query_row("SELECT method, url FROM requests WHERE id = 'r1'", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!((m.as_str(), url.as_str()), ("POST", "https://x.test/{{p}}"));
    }

    #[test]
    fn legacy_json_files_are_moved_in_once_and_kept_as_backup() {
        let dir = std::env::temp_dir().join(format!("requestman-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let doc = json!({ "flows": [ { "id": "f", "name": "Old", "start": null, "blocks": [] } ] });
        std::fs::write(dir.join("flows.json"), doc.to_string()).unwrap();
        let mut c = mem();
        migrate_legacy(&mut c, &dir, "flows").unwrap();
        assert!(!dir.join("flows.json").exists());
        assert!(dir.join("legacy-json").join("flows.json").exists());
        assert_eq!(serde_json::from_str::<Value>(&load(&c, "flows").unwrap().unwrap()).unwrap(), doc);
        // nothing to do the second time, and a name with no file stays unsaved
        migrate_legacy(&mut c, &dir, "flows").unwrap();
        migrate_legacy(&mut c, &dir, "history").unwrap();
        assert_eq!(load(&c, "history").unwrap(), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_broken_legacy_file_is_reported_and_left_alone() {
        let dir = std::env::temp_dir().join(format!("requestman-test-bad-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("collections.json"), "{ broken").unwrap();
        let mut c = mem();
        assert!(migrate_legacy(&mut c, &dir, "collections").is_err());
        assert!(dir.join("collections.json").exists());
        assert_eq!(load(&c, "collections").unwrap(), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// Run by hand against a copy of real data: `RM_SAMPLE_DIR=/path cargo test real_files -- --ignored`.
    #[test]
    #[ignore]
    fn real_files_survive_the_move() {
        let dir = std::path::PathBuf::from(std::env::var("RM_SAMPLE_DIR").expect("set RM_SAMPLE_DIR"));
        let mut c = mem();
        for name in NAMES {
            let file = dir.join(format!("{name}.json"));
            let Ok(text) = std::fs::read_to_string(&file) else { continue };
            let before: Value = serde_json::from_str(&text).unwrap();
            migrate_legacy(&mut c, &dir, name).unwrap();
            let after: Value = serde_json::from_str(&load(&c, name).unwrap().unwrap()).unwrap();
            assert_eq!(after, before, "{name}");
            println!("{name}: ok");
        }
    }

    #[test]
    fn a_newer_database_is_refused() {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch("PRAGMA user_version = 99").unwrap();
        assert!(init(&c).unwrap_err().contains("newer RequestMan"));
    }
}
