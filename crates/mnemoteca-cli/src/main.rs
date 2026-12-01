//! `mnemoteca` - search your library from a terminal, or serve it to an AI
//! assistant over MCP (stdio). Always read-only: it opens the desktop app's
//! library with a query_only connection and never writes, downloads or
//! sends anything over the network.

mod mcp;

use mnemoteca_core::{Store, TextEmbedder, Vectors};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

const USAGE: &str = "\
mnemoteca - read-only access to your Mnemoteca library

USAGE:
    mnemoteca search <query> [--limit N] [--json]
    mnemoteca ask <question> [--json]
    mnemoteca card <id> [--json]
    mnemoteca shelves [--json]
    mnemoteca stats [--json]
    mnemoteca mcp                 serve the library to an MCP client over stdio

OPTIONS:
    --library <file>   library.db to open (default: the desktop app's, or
                       $MNEMOTECA_LIBRARY)
    --limit <n>        results to show (default 10)
    --json             machine-readable output

The query language is the app's: \"exact phrase\", -exclude, kind:pdf,
ext:md, shelf:work, tag:x, after:2024-03, before:2025, size:>5mb, has:ocr.
";

pub struct Opts {
    pub library: PathBuf,
    pub limit: usize,
    pub json: bool,
    pub rest: Vec<String>,
}

fn default_library() -> Option<PathBuf> {
    if let Ok(p) = std::env::var("MNEMOTECA_LIBRARY") {
        return Some(PathBuf::from(p));
    }
    // Tauri's app_data_dir: <platform data dir>/<bundle identifier>.
    let base = if cfg!(windows) {
        std::env::var_os("APPDATA").map(PathBuf::from)
    } else if cfg!(target_os = "macos") {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/Application Support"))
    } else {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
    }?;
    Some(base.join("com.mnemoteca.desktop").join("library.db"))
}

pub fn parse(args: &[String]) -> Result<(String, Opts), String> {
    let mut command = None;
    let mut opts = Opts {
        library: PathBuf::new(),
        limit: 10,
        json: false,
        rest: Vec::new(),
    };
    let mut library = None;
    let mut it = args.iter();
    while let Some(a) = it.next() {
        match a.as_str() {
            "--json" => opts.json = true,
            "--limit" => {
                opts.limit = it
                    .next()
                    .and_then(|v| v.parse().ok())
                    .filter(|n| (1..=200).contains(n))
                    .ok_or("--limit needs a number from 1 to 200")?
            }
            "--library" => {
                library = Some(PathBuf::from(it.next().ok_or("--library needs a path")?))
            }
            "-h" | "--help" | "help" => return Ok(("help".into(), opts)),
            _ if command.is_none() => command = Some(a.clone()),
            _ => opts.rest.push(a.clone()),
        }
    }
    opts.library = library
        .or_else(default_library)
        .ok_or("could not find the library; pass --library")?;
    Ok((command.unwrap_or_else(|| "help".into()), opts))
}

pub fn open(path: &Path) -> Result<Store, String> {
    if !path.exists() {
        return Err(format!(
            "no library at {} - open the desktop app once, or pass --library",
            path.display()
        ));
    }
    Store::open_reader(path).map_err(|e| e.to_string())
}

/// The text model, if the desktop app downloaded it next to the library.
pub fn text_model(library: &Path) -> Option<TextEmbedder> {
    TextEmbedder::load(&library.parent()?.join("models"))
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("mnemoteca: {e}");
            ExitCode::FAILURE
        }
    }
}

fn run(args: &[String]) -> Result<(), String> {
    let (command, opts) = parse(args)?;
    if command == "help" {
        print!("{USAGE}");
        return Ok(());
    }
    let store = open(&opts.library)?;
    let text = opts.rest.join(" ");
    match command.as_str() {
        "search" => {
            if text.trim().is_empty() {
                return Err("search needs a query".into());
            }
            let model = text_model(&opts.library);
            let qv = model.as_ref().and_then(|m| {
                m.embed_query(&mnemoteca_core::query::Query::parse(&text).semantic_text())
            });
            let result = store
                .search_full(
                    &text,
                    Vectors {
                        text: qv.as_deref(),
                        image: None,
                    },
                    opts.limit,
                    None,
                    None,
                )
                .map_err(|e| e.to_string())?;
            if opts.json {
                println!("{}", serde_json::to_string_pretty(&result).unwrap());
            } else {
                if let Some(s) = &result.suggestion {
                    println!("No matches. Did you mean: {s}");
                }
                for (i, h) in result.hits.iter().enumerate() {
                    println!("{:>2}. {}  [{}]  #{}", i + 1, h.title, h.kind, h.card_id);
                    println!("    {}", h.path);
                    let snippet = h.snippet.replace(['«', '»'], "").replace('\n', " ");
                    println!("    {}", snippet.chars().take(160).collect::<String>());
                    if h.more_passages > 0 {
                        println!(
                            "    (+{} more matching passages in this file)",
                            h.more_passages
                        );
                    }
                }
            }
        }
        "ask" => {
            let model = text_model(&opts.library);
            let answer = store
                .answer(&text, None, model.as_ref(), None)
                .map_err(|e| e.to_string())?;
            if opts.json {
                println!("{}", serde_json::to_string_pretty(&answer).unwrap());
            } else if answer.sentences.is_empty() {
                println!("Not found in your library.");
            } else {
                for s in &answer.sentences {
                    println!("{} [{}]", s.text, s.source);
                }
                println!();
                for s in &answer.sources {
                    println!("[{}] {}  {}", s.n, s.title, s.path);
                }
            }
        }
        "card" => {
            let id: i64 = text.trim().parse().map_err(|_| "card needs a numeric id")?;
            let card = store
                .card(id)
                .map_err(|e| e.to_string())?
                .ok_or("no such card")?;
            if opts.json {
                println!("{}", serde_json::to_string_pretty(&card).unwrap());
            } else {
                println!("{}\n{}\n\n{}", card.card.title, card.card.path, card.body);
            }
        }
        "shelves" => {
            let shelves = store.shelves().map_err(|e| e.to_string())?;
            if opts.json {
                println!("{}", serde_json::to_string_pretty(&shelves).unwrap());
            } else {
                for s in shelves {
                    println!(
                        "{:>3}  {:<24} {:>7} cards  {}",
                        s.id, s.name, s.cards, s.path
                    );
                }
            }
        }
        "stats" => {
            let stats = store.stats().map_err(|e| e.to_string())?;
            if opts.json {
                println!("{}", serde_json::to_string_pretty(&stats).unwrap());
            } else {
                println!(
                    "{} shelves, {} cards, {} passages, {} photos with visual vectors",
                    stats.shelves, stats.cards, stats.chunks, stats.visual
                );
            }
        }
        "mcp" => mcp::serve(&store, text_model(&opts.library).as_ref())?,
        other => return Err(format!("unknown command {other:?}; try --help")),
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(s: &str) -> Vec<String> {
        s.split_whitespace().map(str::to_string).collect()
    }

    #[test]
    fn parses_commands_options_and_query_words() {
        let (cmd, o) = parse(&args("search tax receipt --limit 5 --json --library x.db")).unwrap();
        assert_eq!(cmd, "search");
        assert_eq!(o.rest, ["tax", "receipt"]);
        assert_eq!((o.limit, o.json), (5, true));
        assert_eq!(o.library, PathBuf::from("x.db"));
        assert!(parse(&args("search x --limit 0 --library x.db")).is_err());
        assert_eq!(parse(&args("--library x.db")).unwrap().0, "help");
    }

    #[test]
    fn refuses_to_create_a_library_that_is_not_there() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("missing.db");
        assert!(open(&path).is_err());
        assert!(!path.exists());
    }
}
