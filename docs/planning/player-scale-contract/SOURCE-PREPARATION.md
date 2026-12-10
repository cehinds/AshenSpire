# Atomic player source preparation

The first preparation unit is pure and remains unhooked from live rendering. It does not select candidates, change authored preferences, alter the art pin or replace current default frames. [Default-source acceptance](DEFAULT-SOURCE-ACCEPTANCE.md) still requires combat/Studio wiring and actual local-authoring proof.

`CreatePlayerSourceSession` accepts original descriptor metadata, a borrowed original raster bank, an injected loader and a commit notification. It reuses the existing source-plan projection rather than recalculating crop, anatomy scale or root placement. A selected set prepares every full/mobile member. Failure aborts that set's unfinished siblings, releases its owned handles and returns the whole set to originals; another complete independent set can succeed.

| Operation | Contract |
| --- | --- |
| `current` | Non-owning read of immutable metadata and a shallow-frozen opaque raster map. |
| `refresh({plan,revision})` | Captures metadata before awaiting; prepares a pending bank. Returns readiness, not a visible commit. A newer generation cancels stale preparation. |
| `acquire(owner)` | Explicit actual-playback ownership of the current snapshot. Timing queries and unused reaction factories must not acquire. |
| `release(lease)` | Idempotently drops that lease's ownership, including after session disposal. |
| `settle()` | Commits a prepared bank only with zero live leases, then notifies the caller. No guessed expiry timer exists. |
| `dispose()` | Cancels pending work and releases unused owned resources. A currently leased bank survives until its final explicit release. |

Each loader invocation receives a frozen raster descriptor and abort signal and transfers `{resource,release}`. The resource may be a decoded DOM object; it is neither cloned nor deep-frozen. The caller must supply the real identity/native-resource validation in the later loader integration. The original raster bank stays borrowed: its owner must retain it through disposal and all outstanding leases. A complete cross-family original context can provide `sourceContext.originalPaths`; partial contexts keep their entire atomic set original.

Ten controlled deferred tests cover both variants, independent whole-set rollback, caller mutation, stale generations, active leases, pending-bank disposal, missing resources and early failed-set sibling cancellation. Two lifecycle regressions were observed failing before their fixes. Seven existing selection tests also pass. Root and independent source reviews found no remaining consequential issue in this pure unit; this is not an authenticated loader, native clock or live Studio integration result.

Current gates: focused17/0 and core168/0 pass; content/style/literal/plantsite/diff checks pass with the existing plantsite qualifications. The single standalone build passes4/4 aliases at0.7.5.751, digest`6d136556fb`. This unhooked module is parsed/exercised by the Node tests, not claimed as browser-loaded by that build. All64 non-metadata observer inputs remain byte-identical; the65th input is the expected derived build stamp750→751. The earlier Rogue/HUD sandbox56/0 retains its original scope. No new UI or source activation is claimed.

External receipts: `phase2-step1-source-ready.json`, `PHASE2-STEP1-INDEPENDENT-SOURCE-REVIEW.json`, the two fail-before logs and `phase2-step1-final-*` beneath the evidence root named in [VALIDATION.md](VALIDATION.md).
