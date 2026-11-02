import { Component, type ReactNode } from "react";
import { BRAND } from "../brand";

/** A render failure should not leave a blank window. */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[mnemoteca] interface error:", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        style={{
          height: "100%",
          display: "grid",
          placeItems: "center",
          background: "#f4f1e9",
          fontFamily: "'Inter Variable', system-ui, sans-serif",
          color: "#15181d",
          padding: 32,
        }}
      >
        <div style={{ maxWidth: 460, textAlign: "center" }}>
          <div style={{ fontFamily: "'EB Garamond', serif", fontSize: 30, marginBottom: 8 }}>
            {BRAND.name} hit a snag
          </div>
          <p style={{ fontSize: 13, color: "#6a6f78", lineHeight: 1.6, marginBottom: 18 }}>
            The interface failed to render. Your library on disk is untouched — reloading will pick
            up where you left off.
          </p>
          <code
            style={{
              display: "block",
              fontFamily: "ui-monospace, monospace",
              fontSize: 11,
              background: "#fffdf8",
              border: "1px solid #e7e1d4",
              borderRadius: 8,
              padding: 10,
              marginBottom: 18,
              textAlign: "left",
              whiteSpace: "pre-wrap",
            }}
          >
            {this.state.error.message}
          </code>
          <button
            onClick={() => window.location.reload()}
            style={{
              height: 34,
              padding: "0 16px",
              borderRadius: 8,
              border: "1px solid #15181d",
              background: "#15181d",
              color: "#fbf9f4",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            Reload the window
          </button>
        </div>
      </div>
    );
  }
}
