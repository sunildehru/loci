# Contributing

Mnemoteca is a local-first desktop app. Two rules shape every change:

1. **Nothing leaves the machine.** Indexing and search run locally; optional PaddleOCR/CLIP weights download only on explicit request. No telemetry, no remote fonts or assets.
2. **Every file is a card.** New formats must degrade gracefully — a file with no readable text is
   still indexed by name and metadata.

## Setup

```bash
pnpm install
cd crates/mnemoteca-core && cargo fetch && cd ../..
pnpm dev            # browser preview, no Rust toolchain needed
pnpm tauri dev      # the real window
```

Linux system packages: `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev build-essential`.
Photo OCR uses Apple Vision (macOS), Windows Media OCR, optional PaddleOCR weights, or system `tesseract-ocr`.

## Before opening a pull request

```bash
pnpm test
pnpm build                                   # tsc --noEmit + vite build
cargo fmt --manifest-path crates/mnemoteca-core/Cargo.toml
cargo clippy --manifest-path crates/mnemoteca-core/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml
```

CI runs exactly these commands (`.github/workflows/ci.yml`), plus the desktop type-check on a
machine with the GTK libraries installed.

## Adding a file format

1. Add the extension to the right list and `Format` variant in `crates/mnemoteca-core/src/extract.rs`.
2. Implement extraction next to the existing ones (`xml_to_text` for Office-style packages,
   `strip_html`, `strings_fallback` for binaries).
3. Fill `Meta` (pages, dimensions, OCR flag) so the inspector can show it.
4. Add a unit test that builds a real file — see `extracts_docx_from_a_real_zip`.
5. Add the format to the table in `README.md` and to the Reading panel in `src/views/SettingsView.tsx`.

## Adding a screen or component

- Prefer the shared tokens in `src/styles.css` for surfaces and typography.
- Motion comes from `src/lib/motion.ts`. Every animation needs a reason — explain it in the PR.
- Overlays must trap focus (`useFocusTrap`) and close on `Escape`.
- Add copy to `src/brand.ts` rather than scattering strings.
- Keep the browser mock (`src/lib/mock.ts`) in step with any new command, so `pnpm dev` still works.

## Commit style

Short imperative subjects, a body when the *why* is not obvious. One logical change per commit.

## Reporting bugs

Include the platform, the file type involved, whether OCR is installed, and the index report from
the last run (Settings → Shelves shows file counts and timestamps).

## Licence

Mnemoteca is licensed under the Apache License, Version 2.0. Unless you say otherwise, anything you
submit for inclusion is offered under the same licence (section 5 of the licence), with no extra
terms or conditions.
