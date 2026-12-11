# Atomic player source preparation

The preparation session and authenticated loader remain unhooked from live rendering. It does not select candidates, change authored preferences, alter the art pin or replace current default frames. [Default-source acceptance](DEFAULT-SOURCE-ACCEPTANCE.md) still requires combat/Studio wiring and actual local-authoring proof.

`CreatePlayerSourceSession` accepts original descriptor metadata, a borrowed original raster bank, an injected loader and a commit notification. It reuses the existing source-plan projection rather than recalculating crop, anatomy scale or root placement. A selected set prepares every full/mobile member. Failure aborts that set's unfinished siblings, releases its owned handles and returns the whole set to originals; another complete independent set can succeed.

| Operation | Contract |
| --- | --- |
| `current` | Non-owning read of immutable metadata and a shallow-frozen opaque raster map. |
| `refresh({plan,revision})` | Captures metadata before awaiting; prepares a pending bank. Returns readiness, not a visible commit. A newer generation cancels stale preparation. |
| `acquire(owner)` | Explicit actual-playback ownership of the current snapshot. Timing queries and unused reaction factories must not acquire. |
| `release(lease)` | Idempotently drops that lease's ownership, including after session disposal. |
| `settle()` | Commits a prepared bank only with zero live leases, then notifies the caller. No guessed expiry timer exists. |
| `dispose()` | Cancels pending work and releases unused owned resources. A currently leased bank survives until its final explicit release. |

Each loader invocation receives a frozen raster descriptor and abort signal and transfers `{resource,release}`. The resource may be a decoded DOM object; it is neither cloned nor deep-frozen. The new authenticated loader below supplies real encoded-byte/native validation; live consumers still have to use it. The original raster bank stays borrowed: its owner must retain it through disposal and all outstanding leases. A complete cross-family original context can provide `sourceContext.originalPaths`; partial contexts keep their entire atomic set original.

Ten controlled deferred tests cover both variants, independent whole-set rollback, caller mutation, stale generations, active leases, pending-bank disposal, missing resources and early failed-set sibling cancellation. Two lifecycle regressions were observed failing before their fixes. Seven existing selection tests also pass. Root and independent source reviews found no remaining consequential issue in this pure unit; this is not an authenticated loader, native clock or live Studio integration result.

Session-checkpoint gates: focused17/0 and core168/0 pass; content/style/literal/plantsite/diff checks pass with the existing plantsite qualifications. The single standalone build passes4/4 aliases at0.7.5.751, digest`6d136556fb`. This unhooked module is parsed/exercised by the Node tests, not claimed as browser-loaded by that build. All64 non-metadata observer inputs remain byte-identical; the65th input is the expected derived build stamp750→751. The earlier Rogue/HUD sandbox56/0 retains its original scope. No new UI or source activation is claimed.

External receipts: `phase2-step1-source-ready.json`, `PHASE2-STEP1-INDEPENDENT-SOURCE-REVIEW.json`, the two fail-before logs and `phase2-step1-final-*` beneath the evidence root named in [VALIDATION.md](VALIDATION.md).


## Authenticated raster loader

`CreatePlayerSourceRasterLoader` consumes the session descriptor without adding placement geometry. It captures the canonical/variant identity, resolved URL, expected hash/native tuple and context revision before awaiting. Full and lite identity must match the effective calibration independently. It fetches readable encoded bytes, copies them into a private Uint8Array, uses the existing shared SHA-256 helper before decoding, and checks decoded native dimensions. The default decoder reads only those verified bytes through its own Blob URL.

Every successful call transfers an opaque image/receipt and idempotent release. Aborted requests stop later stages; ignored late decoder results are released. Abort listeners detach at successful handoff so later signal abort cannot invalidate an image held by playback. Only newly owned image resources/URLs are cleared; original caches and resolved overlay/data/source URLs remain borrowed. Unreadable file URLs reject to whole-set fallback rather than weakening authentication.

Fourteen new tests cover exact full/lite fixture bytes, metadata/hash/native failures, unreadable responses, every asynchronous abort boundary, late cleanup, immutable request capture and default ownership. Together with the session/selection tests,31/31 pass. Root and independent bounded review found no consequential issue in source SHA `93e98ae15e566a4632cf3a2e781de9ea620871359fadf67c69f370192f23d6d4`. All65 ordinary observer inputs remain unchanged before the new build. This is an authenticated-loader unit result, not browser decoder, combat, Studio or source-activation acceptance. Final gates pass: core168/0, content/style/literal4777/diff and plantsites311 with unchanged known qualifications; standalone0.7.5.752 digest `9801ee2141` refreshes4/4 aliases. All64 non-metadata observer inputs remain exact; only the derived ordinal changes751→752. Previous751 outputs are preserved in a separate verified archive, and752 metadata remains unstaged. The unhooked new module is exercised by Node tests; build success does not claim it was browser-loaded.

Evidence: `phase2-loader-source-ready.json`, `PHASE2-LOADER-INDEPENDENT-SOURCE-REVIEW.json` and `phase2-loader-final-gates.json` beneath the same external evidence root. The next implementation connects raw class/profile contexts and complete resource ownership to actual combat, then Studio consumes that same prepared context.
