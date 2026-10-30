import { useState } from "react";
import { api, shelfFromPath } from "../lib/bridge";
import { FolderIcon } from "./Icons";

interface ShelfDialogProps {
  onCancel: () => void;
  onCreate: (name: string, path: string) => Promise<void>;
}

export function ShelfDialog({ onCancel, onCreate }: ShelfDialogProps) {
  const [path, setPath] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const pick = async () => {
    const picked = await api.pickFolder();
    if (picked) {
      setPath(picked);
      if (!name) setName(shelfFromPath(picked));
    }
  };

  const submit = async () => {
    if (!path.trim()) {
      setError("Choose a folder first.");
      return;
    }
    setSaving(true);
    try {
      await onCreate(name.trim() || shelfFromPath(path), path.trim());
    } catch (e) {
      setError(String(e));
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(20,33,61,0.28)",
        display: "grid",
        placeItems: "center",
        zIndex: 40,
      }}
      onClick={onCancel}
    >
      <div
        className="fade-in"
        style={{
          width: 480,
          background: "var(--paper)",
          borderRadius: 14,
          boxShadow: "var(--shadow-lg)",
          padding: "26px 26px 22px",
        }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Add a shelf"
      >
        <h2 style={{ fontFamily: "Garamond, Georgia, serif", fontWeight: 400, fontSize: 26, margin: "0 0 6px" }}>
          Add a shelf
        </h2>
        <p style={{ color: "var(--stone)", margin: "0 0 18px", fontSize: 13.5 }}>
          Point Mnemoteca at a folder. Everything readable inside becomes part of the library.
        </p>

        <label style={{ display: "block", fontSize: 12, color: "var(--stone)", marginBottom: 6 }}>
          Folder
        </label>
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <input
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="~/Documents/research"
            style={{
              flex: 1,
              padding: "10px 12px",
              border: "1px solid var(--line-strong)",
              borderRadius: 8,
              background: "var(--parchment)",
              outline: "none",
            }}
          />
          <button className="btn btn--ghost" onClick={pick}>
            <FolderIcon size={15} />
            Browse
          </button>
        </div>

        <label style={{ display: "block", fontSize: 12, color: "var(--stone)", marginBottom: 6 }}>
          Shelf name
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Research"
          style={{
            width: "100%",
            padding: "10px 12px",
            border: "1px solid var(--line-strong)",
            borderRadius: 8,
            background: "var(--parchment)",
            outline: "none",
            marginBottom: 18,
          }}
        />

        {error && <p style={{ color: "var(--oxblood)", fontSize: 13, margin: "0 0 12px" }}>{error}</p>}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button className="btn btn--ghost" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn" onClick={submit} disabled={saving}>
            {saving ? "Adding…" : "Add shelf"}
          </button>
        </div>
      </div>
    </div>
  );
}
