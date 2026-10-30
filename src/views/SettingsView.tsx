import { brand } from "../brand";
import { isDesktop } from "../lib/bridge";
import type { LibraryState } from "../lib/types";

interface SettingsViewProps {
  state: LibraryState | null;
}

export function SettingsView({ state }: SettingsViewProps) {
  return (
    <div className="view view--narrow fade-in">
      <div className="hero" style={{ marginBottom: 26 }}>
        <h1>Settings</h1>
        <p>Mnemoteca keeps everything on this machine. There is no account, no sync, no telemetry.</p>
      </div>

      <section className="settings-block">
        <h2>Privacy</h2>
        <p>
          Your library is a single SQLite file in this app's data folder. Nothing is uploaded, and
          there is no network client in the build. Deleting that file deletes the index; your
          original files are never modified.
        </p>
        <dl>
          <div className="kv">
            <dt>Index location</dt>
            <dd>App data folder → library.db (SQLite, WAL mode)</dd>
          </div>
          <div className="kv">
            <dt>Original files</dt>
            <dd>Read-only. Mnemoteca never writes to or moves your documents.</dd>
          </div>
          <div className="kv">
            <dt>Network</dt>
            <dd>None. No model downloads, no crash reporting, no update pings.</dd>
          </div>
          <div className="kv">
            <dt>Search</dt>
            <dd>SQLite FTS5 (BM25) with a deterministic vector sketch for re-ranking.</dd>
          </div>
        </dl>
      </section>

      <section className="settings-block">
        <h2>Library</h2>
        <dl>
          <div className="kv">
            <dt>Shelves</dt>
            <dd>{state?.stats.shelves ?? 0}</dd>
          </div>
          <div className="kv">
            <dt>Cards</dt>
            <dd>{state?.stats.cards.toLocaleString() ?? 0}</dd>
          </div>
          <div className="kv">
            <dt>Passages</dt>
            <dd>{state?.stats.chunks.toLocaleString() ?? 0}</dd>
          </div>
          <div className="kv">
            <dt>Formats read</dt>
            <dd>Markdown, plain text, source code, CSV/JSON/YAML, PDF (text layer)</dd>
          </div>
          <div className="kv">
            <dt>Skipped for now</dt>
            <dd>Images, scanned PDFs, video — they need OCR, which is on the roadmap.</dd>
          </div>
        </dl>
      </section>

      <section className="settings-block">
        <h2>Keyboard</h2>
        <dl>
          <div className="kv">
            <dt>⌘K / Ctrl K</dt>
            <dd>Focus search</dd>
          </div>
          <div className="kv">
            <dt>↑ ↓</dt>
            <dd>Move through results</dd>
          </div>
          <div className="kv">
            <dt>↵</dt>
            <dd>Open the selected card</dd>
          </div>
          <div className="kv">
            <dt>Esc</dt>
            <dd>Close the card, or clear the search</dd>
          </div>
        </dl>
      </section>

      <section className="settings-block">
        <h2>About</h2>
        <p style={{ fontStyle: "italic", fontFamily: "Garamond, Georgia, serif", fontSize: 18 }}>
          {brand.etymology}
        </p>
        <dl>
          <div className="kv">
            <dt>Version</dt>
            <dd>{brand.version}</dd>
          </div>
          <div className="kv">
            <dt>Build</dt>
            <dd>{isDesktop ? "Desktop (Tauri + Rust core)" : "Browser preview (sample library)"}</dd>
          </div>
          <div className="kv">
            <dt>Engine</dt>
            <dd>mnemoteca-core — Rust, SQLite FTS5, hashed-384 sketches</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
