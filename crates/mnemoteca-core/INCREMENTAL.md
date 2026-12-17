# Incremental indexing

Each successful scan records an additive `index_fingerprints` row for its card: file size, modification time at the filesystem's available nanosecond resolution, an extraction/pipeline version, and a conservative retry flag. Matching rows skip extraction, chunk rebuilding, text embedding and image embedding; these files count as `skipped`, not `updated`. Cards without a fingerprint, including pre-migration cards, are processed once. Public card fields and existing indexing APIs are unchanged.

Image signatures are computed once per scan. They include OCR opt-in/opt-out, every currently usable OCR engine (native, Paddle and Tesseract, including fallback engines), visual model availability, the core package version, and the pinned model-manifest checksums. No model-file hashing is performed per image by the incremental check. Model verification remains the recognizer/model loader's responsibility. Changing the pinned model set or `INDEX_VERSION` invalidates image fingerprints; changes to non-image extraction require an `INDEX_VERSION` bump.

An available OCR engine returning no text leaves the image retryable, because the current OCR facade cannot distinguish a genuinely blank photo from a transient recognition failure. Consequently blank photos with enabled, usable OCR are deliberately processed again on every scan. An enabled OCR facade with no usable engines can be cached: an availability transition invalidates that cache. Missing/failed visual embeddings are likewise retryable when visual recognition is requested. Disabling visual recognition refreshes the card and removes its previous vector. A direct `put_card` refresh invalidates its fingerprint; extraction errors never certify a new fingerprint.

A fingerprint is recorded only if size and modification time still match after processing. Unavailable timestamps disable caching. This is a metadata-based optimization, not content-addressed storage: edits that preserve both size and the exact filesystem timestamp are not detectable; filesystem timestamp precision may be coarser than nanoseconds. Native OCR/Tesseract binary upgrades that leave the engine identity and availability unchanged are not detected automatically; a pipeline-version bump forces reprocessing. Model manifests are pinned, so arbitrary unverified model substitutions are unsupported.

Fingerprint rows are foreign-key children of cards and disappear when cards or shelves are deleted. Existing card/chunk/vector refresh transactions remain intact, and interrupted processing before fingerprint persistence simply causes a safe retry on the next scan.

## 0.4 changes

- `INDEX_VERSION` is `index-v3` (v2: content hashes and photo dHashes for duplicate detection;
  v3: scanned-PDF titles skip page markers). Upgrading processes every file once.
- Image signatures also include the Tesseract language list and the shelf's photo-privacy rules
  (keep/round GPS, keep camera details), so changing either re-reads that shelf's photos.
- Learned passage vectors are *not* part of any signature: installing the meaning model does not
  re-extract files. Missing vectors are backfilled (`chunks_missing_vectors`) and new or changed
  files are embedded while indexing.
- Excluded paths (rules, `.gitignore`) are not visited, so their cards are removed by the
  completed scan's missing-file sweep like deleted files.
- The file watcher only decides *when* to scan; what is re-read is still decided here.
