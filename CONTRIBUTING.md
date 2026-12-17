# Contributing

Loci (called Mnemoteca until 0.4; the crates and the command line keep that name) is a local-first desktop app. Two rules shape every change:

1. **Nothing leaves the machine.** Indexing, search and answers run locally; optional model weights download only on explicit request, and the optional Ask model must be on loopback. No telemetry, no remote fonts or assets.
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
pnpm test                                    # unit + component tests
pnpm build                                   # tsc --noEmit + vite build
pnpm preview & BASE=http://localhost:4173/ pnpm test:ui   # browser smoke suite
for c in crates/mnemoteca-core crates/mnemoteca-cli src-tauri; do
  cargo fmt --manifest-path $c/Cargo.toml -- --check
  cargo clippy --manifest-path $c/Cargo.toml --all-targets -- -D warnings
done
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml
cargo test --manifest-path crates/mnemoteca-cli/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

The toolchain is pinned in `rust-toolchain.toml`; bump it deliberately, with any lint fixes. CI
runs all of the above plus a dependency audit and the Linux package build.

## Changing a type that crosses IPC

Structs sent to the interface derive `ts_rs::TS` behind the `ts` feature. After changing one, run
`cargo test --manifest-path crates/mnemoteca-core/Cargo.toml --features ts export_bindings` and
commit `src/lib/generated`; CI fails if they differ. Rust doc comments become JSDoc there, so never
write a star followed by a slash in them.

## Changing the schema or extraction

Add a numbered migration in `store.rs` (never edit a shipped one) and bump `SCHEMA_VERSION`. If
extraction output changes for existing files, bump `INDEX_VERSION` in `indexer.rs` so they are
processed again (see `INCREMENTAL.md`).

## Translations

English strings live in `src/lib/i18n.ts`; each other language is one file in
`src/lib/locales/` (see `es.ts`). To add one:

1. Copy `es.ts` to `<code>.ts` and translate the values. Keep every `{placeholder}`.
2. Register it in `catalogs` and in `LANGUAGES` (named in its own language) in `i18n.ts`.
3. Add it to the catalog test in `i18n.test.ts`: `missingKeys()` must be empty and
   `placeholderMismatches()` must find nothing.

Some habits keep strings translatable:

- Call `t()` while rendering, never at module scope; a constant built at import keeps the
  language it was built in. For tables of labels, store keys or use getters (see `KIND_LABEL`).
- Counts go through `tn("count.files", n)`, which picks the singular or plural form, rather
  than appending an `s`.
- Give each sentence its own key with placeholders instead of joining fragments, so a
  translation can reorder it.
- Dates use `toLocaleDateString(locale(), …)`, not `undefined`, so they follow the setting.

File names, tags and the diagnostics report are never translated.

## Adding a file format

1. Add the extension to the right list and `Format` variant in `crates/mnemoteca-core/src/extract.rs`.
2. Implement extraction next to the existing ones (`xml_to_text` for Office-style packages,
   `strip_html`, `strings_fallback` for binaries).
3. Fill `Meta` (pages, dimensions, OCR flag) so the inspector can show it.
4. Add a unit test that builds a real file — see `extracts_docx_from_a_real_zip`.
5. Add the format to the table in `README.md` and to the Reading panel in `src/views/SettingsView.tsx`.
6. Bump `INDEX_VERSION` so existing files of that type are read again.

## Adding a screen or component

- Prefer the shared tokens in `src/styles/tokens.css`; translucent colours go through the RGB
  channel tokens (`rgba(var(--hi), .6)`) so both themes work. Check daylight and night.
- Each area or view has its own stylesheet under `src/styles/`.
- Motion comes from `src/lib/motion.ts`. Every animation needs a reason — explain it in the PR.
- Overlays must trap focus (`useFocusTrap`) and close on `Escape`.
- Add copy to `src/brand.ts` rather than scattering strings.
- Keep the browser mock (`src/lib/mock.ts`) in step with any new command, so `pnpm dev` still works.
- Every control needs a visible keyboard focus (the global ring covers buttons and roles) and a
  label; add a smoke assertion in `scripts/ui-smoke.mjs` for new views.

## Commit style

Conventional prefixes (`core:`, `ui:`, `tauri:`, `fix:`, `docs:`, `test:`, `ci:`…) with short
imperative subjects, and a body when the *why* is not obvious. One logical change per commit;
release notes are generated from these (`cliff.toml`).

Before a release, refresh the third-party notices the app ships with
`python scripts/notices.py` (after `pnpm install` and a cargo fetch), and the screenshots with
`node scripts/shots.mjs` against `pnpm preview`.

## Reporting bugs

Include the platform, the file type involved, whether OCR is installed, and the index report from
the last run (Settings → Shelves shows file counts and timestamps).

## Licence

Loci is licensed under the Apache License, Version 2.0. Unless you say otherwise, anything you
submit for inclusion is offered under the same licence (section 5 of the licence), with no extra
terms or conditions.
