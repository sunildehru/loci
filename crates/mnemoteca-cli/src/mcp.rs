//! A minimal Model Context Protocol server over stdio (JSON-RPC 2.0, one
//! message per line). Read-only tools: search, ask, get_card, list_shelves.
//! It runs only when the user starts it, e.g. from an MCP client config:
//!
//! ```json
//! { "mcpServers": { "mnemoteca": { "command": "mnemoteca", "args": ["mcp"] } } }
//! ```

use mnemoteca_core::{Store, TextEmbedder, Vectors};
use serde_json::{json, Value};
use std::io::{BufRead, Write};

const PROTOCOL: &str = "2025-06-18";

pub fn serve(store: &Store, model: Option<&TextEmbedder>) -> Result<(), String> {
    let stdin = std::io::stdin();
    let mut out = std::io::stdout().lock();
    for line in stdin.lock().lines() {
        let line = line.map_err(|e| e.to_string())?;
        if line.trim().is_empty() {
            continue;
        }
        if let Some(reply) = handle(store, model, &line) {
            writeln!(out, "{reply}").map_err(|e| e.to_string())?;
            out.flush().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// One request in, at most one response out (notifications get none).
pub fn handle(store: &Store, model: Option<&TextEmbedder>, line: &str) -> Option<Value> {
    let msg: Value = match serde_json::from_str(line) {
        Ok(v) => v,
        Err(_) => return Some(error(Value::Null, -32700, "parse error")),
    };
    let id = msg.get("id").cloned();
    let method = msg["method"].as_str().unwrap_or("");
    let id = id?; // notifications (no id) are acknowledged by silence
    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": PROTOCOL,
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "mnemoteca", "version": env!("CARGO_PKG_VERSION") },
            "instructions": "Read-only search over the user's local Mnemoteca library. \
                Supports the app's query language (\"phrase\", -word, kind:pdf, after:2024-03, tag:x)."
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => call(store, model, &msg["params"]),
        _ => Err((-32601, format!("method not found: {method}"))),
    };
    Some(match result {
        Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
        Err((code, m)) => error(id, code, &m),
    })
}

fn error(id: Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

fn tools() -> Value {
    json!([
        {
            "name": "search",
            "description": "Search the user's local library of files. Returns titles, paths, card ids and matching snippets.",
            "inputSchema": { "type": "object", "properties": {
                "query": { "type": "string", "description": "Words, \"phrases\", -exclusions and filters like kind:pdf or after:2024-03" },
                "limit": { "type": "integer", "minimum": 1, "maximum": 50, "default": 10 }
            }, "required": ["query"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "ask",
            "description": "Answer a question with sentences quoted verbatim from the user's files, with numbered sources.",
            "inputSchema": { "type": "object", "properties": {
                "question": { "type": "string" }
            }, "required": ["question"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "get_card",
            "description": "Full extracted text of one card (file) by id, as returned by search.",
            "inputSchema": { "type": "object", "properties": {
                "id": { "type": "integer" }
            }, "required": ["id"] },
            "annotations": { "readOnlyHint": true }
        },
        {
            "name": "list_shelves",
            "description": "The folders (shelves) in the library with card counts.",
            "inputSchema": { "type": "object", "properties": {} },
            "annotations": { "readOnlyHint": true }
        }
    ])
}

fn text(content: String) -> Value {
    json!({ "content": [{ "type": "text", "text": content }] })
}

fn call(
    store: &Store,
    model: Option<&TextEmbedder>,
    params: &Value,
) -> Result<Value, (i64, String)> {
    let args = &params["arguments"];
    let fail = |e: mnemoteca_core::Error| (-32000, e.to_string());
    match params["name"].as_str().unwrap_or("") {
        "search" => {
            let query = args["query"]
                .as_str()
                .ok_or((-32602, "query is required".to_string()))?;
            let limit = args["limit"].as_u64().unwrap_or(10).clamp(1, 50) as usize;
            let qv = model.and_then(|m| {
                m.embed_query(&mnemoteca_core::query::Query::parse(query).semantic_text())
            });
            let r = store
                .search_full(
                    query,
                    Vectors {
                        text: qv.as_deref(),
                        image: None,
                    },
                    limit,
                    None,
                    None,
                )
                .map_err(fail)?;
            let mut s = String::new();
            for h in &r.hits {
                // Tells an assistant the card is worth reading in full.
                let more = match h.more_passages {
                    0 => String::new(),
                    n => format!(", {n} more matching passages"),
                };
                s.push_str(&format!(
                    "#{} {} ({}{})\n{}\n{}\n\n",
                    h.card_id,
                    h.title,
                    h.kind,
                    more,
                    h.path,
                    h.snippet.replace(['«', '»'], "")
                ));
            }
            if s.is_empty() {
                s = match r.suggestion {
                    Some(sug) => format!("No matches. Did you mean: {sug}"),
                    None => "No matches.".into(),
                };
            }
            Ok(text(s))
        }
        "ask" => {
            let q = args["question"]
                .as_str()
                .ok_or((-32602, "question is required".to_string()))?;
            let a = store.answer(q, None, model, None).map_err(fail)?;
            if a.sentences.is_empty() {
                return Ok(text("Not found in your library.".into()));
            }
            let mut s = String::new();
            for sent in &a.sentences {
                s.push_str(&format!("{} [{}]\n", sent.text, sent.source));
            }
            s.push('\n');
            for src in &a.sources {
                s.push_str(&format!(
                    "[{}] #{} {} - {}\n",
                    src.n, src.card_id, src.title, src.path
                ));
            }
            Ok(text(s))
        }
        "get_card" => {
            let id = args["id"]
                .as_i64()
                .ok_or((-32602, "id is required".to_string()))?;
            let card = store
                .card(id)
                .map_err(fail)?
                .ok_or((-32000, "no such card".to_string()))?;
            let body: String = card.body.chars().take(60_000).collect();
            Ok(text(format!(
                "{}\n{}\n\n{}",
                card.card.title, card.card.path, body
            )))
        }
        "list_shelves" => {
            let shelves = store.shelves().map_err(fail)?;
            Ok(text(
                shelves
                    .iter()
                    .map(|s| format!("{} - {} cards - {}", s.name, s.cards, s.path))
                    .collect::<Vec<_>>()
                    .join("\n"),
            ))
        }
        other => Err((-32602, format!("unknown tool {other}"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn library() -> (tempfile::TempDir, Store) {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("library.db");
        let w = Store::open(&db).unwrap();
        w.add_shelf("Notes", dir.path().to_str().unwrap()).unwrap();
        let body = "Monthly rent is 950 EUR, due on the first.";
        w.put_card(
            1,
            "/n/lease.md",
            "Lease",
            "md",
            "doc",
            "{}",
            1,
            1,
            body,
            &[body.into()],
        )
        .unwrap();
        drop(w);
        let r = Store::open_reader(&db).unwrap();
        (dir, r)
    }

    fn rpc(store: &Store, v: Value) -> Value {
        handle(store, None, &v.to_string()).unwrap()
    }

    #[test]
    fn speaks_the_mcp_handshake_and_lists_read_only_tools() {
        let (_d, s) = library();
        let init = rpc(
            &s,
            json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}),
        );
        assert_eq!(init["result"]["serverInfo"]["name"], "mnemoteca");
        assert!(handle(
            &s,
            None,
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#
        )
        .is_none());
        let tools = rpc(&s, json!({"jsonrpc":"2.0","id":2,"method":"tools/list"}));
        let tools = tools["result"]["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 4);
        assert!(tools
            .iter()
            .all(|t| t["annotations"]["readOnlyHint"] == true));
    }

    #[test]
    fn search_and_ask_answer_from_the_library() {
        let (_d, s) = library();
        let r = rpc(
            &s,
            json!({"jsonrpc":"2.0","id":3,"method":"tools/call",
            "params":{"name":"search","arguments":{"query":"rent"}}}),
        );
        let t = r["result"]["content"][0]["text"].as_str().unwrap();
        assert!(t.contains("#1 Lease") && t.contains("950 EUR"));
        let r = rpc(
            &s,
            json!({"jsonrpc":"2.0","id":4,"method":"tools/call",
            "params":{"name":"ask","arguments":{"question":"how much is the monthly rent"}}}),
        );
        let t = r["result"]["content"][0]["text"]
            .as_str()
            .unwrap_or_else(|| panic!("{r}"));
        assert!(t.starts_with("Monthly rent is 950 EUR"), "{t}");
    }

    #[test]
    fn errors_are_json_rpc_errors() {
        let (_d, s) = library();
        assert_eq!(
            handle(&s, None, "{not json").unwrap()["error"]["code"],
            -32700
        );
        let r = rpc(
            &s,
            json!({"jsonrpc":"2.0","id":5,"method":"resources/list"}),
        );
        assert_eq!(r["error"]["code"], -32601);
        let r = rpc(
            &s,
            json!({"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"search","arguments":{}}}),
        );
        assert_eq!(r["error"]["code"], -32602);
    }

    #[test]
    fn the_cli_connection_cannot_write() {
        let (_d, s) = library();
        assert!(s.set_note(1, "should fail").is_err());
    }
}
