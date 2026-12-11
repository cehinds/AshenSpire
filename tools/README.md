# tools/

Authoring tools (Pose Studio, Workbench, editor, UI Studio) live on the `tools-archive` branch.

Index of the tools, written 2026-10-17 by hand from each tool's own header comment (no generator yet; add the row when a tool is added) and from
`git grep -l -F "<name>.mjs" -- ":!tools/<name>.mjs" ":!tools/README.md"` over tracked files (this index names every tool, so it is excluded) (substring match, so a short name can
pick up a longer one). Nothing is deleted; tools nothing references live in `tools/attic/` (owner, 2026-10-17; the Attic section below). Common ones run as `npm run <script>` (package.json, DEVELOPER.md).
Callers: `wf` workflow, `tests` file under tests/, `tools` other file under tools/, `docs` markdown, `other` anything else;
`+N` = more callers than shown. A row with several names groups the tools that have no header comment and share a name
prefix; its callers are the union.

`tools/attic/`: tools nothing references, kept runnable; see the Attic section.

The `toolsIndexed` suite in `tests/registry.json` enforces this index (`tests/data-driven.test.mjs` runs it).
Every tracked top-level `tools/*.mjs`, `*.cjs`, `*.py`, `*.sh`, `*.ps1` and `*.bat` needs a table row.
So does every top-level subfolder, and every `tools/attic/` tool (in the Attic section).
A row names its tool backticked in the first column, and every such name must still be tracked.
Add the row in the same change that adds, moves or deletes a tool.

## Tools something references (252 tool files, plus the 15 subfolders)

| Tool | What it does (its header comment) | Who calls it |
| --- | --- | --- |
| `card-art/` (2 files) | Shared by the editor and gallery. All geometry uses the 512 x 640 art crop. | tests layered-card-art; tools export-layered-card-art |
| `card-layers/` (7 files) | Open '/tools/card-layers/index.html#editor' on the existing source-preview server. | tools card-layout-save-qa, card-master-qa, card-rank-layers/preview.html; other workbench/tools.json |
| `character-replay.mjs` | tools/character-replay.mjs - seeded fight replays for every enemy (CM0). `--check` compares with the snapshot; after an intended behaviour change run `--write` in the same PR (docs/score-studio/CHARACTER-MODEL.md, CM0 snapshot file). | tests character-replay |
| `card-rank-layers/` (2 files) | Open '/tools/card-rank-layers/preview.html' on the repository preview server. | tools card-layout-save-qa, card-rank-layers-qa; other workbench/tools.json |
| `card-solid-bb/` (2 files) | Implementation notes for 'feature/card-solid-bb'. The screenshots and 'report.json' | tools card-layers/index.html; other workbench/tools.json |
| `code-index/` (4 files) | The scanner modules behind code-index.mjs: a tokenizer, the table, list and call-site readers, and the index builder. | tools code-index; tests code-index |
| `code-quality/` | Checks callable names across authored source and formatting and types at enrolled boundaries. | npm code:check, code:format |
| `combat-audit/` (16 files) | This audit found and fixed the primary Quit menu action and two measured initialization costs: the Settings card… | tests combat-audit-card-condition-contracts, combat-audit-card-effect-contracts, combat-audit-cards +6; docs docs/handoffs/full-combat-audit.md, docs/preview/full-combat-audit/README.md, docs/preview/full-combat-audit/accepted-stance-followup.md +2 |
| `hud-component-studio/` (1295 files) | From this directory, run 'python -m http.server 8360 --bind 127.0.0.1' and open http://localhost:8360/. On Windows,… | docs CREDITS.md, docs/ai/CHARACTER-CREATION-HANDOFF.md, docs/design/character-creation/README.md +1; other docs/component-catalog.html, workbench/tools.json |
| `lib/` (7 files) | tools/lib/build-lock — one writer of the generated trees across processes. | tests build-lock, build-steps, class-smash-qa-notices +4; tools config-build, content-build, engine-export +2; other .gitignore, editor/server.mjs +12 |
| `mechanics/` | The parts of mechanics-readme-counts.mjs: the counts reader and its config. | tools mechanics-readme-counts |
| `mg/` | The parts of the MG session tools: queue, clean, done and next helpers with their config. | tools mg-clean, mg-done, mg-next |
| `owner/` (19 files) | The owner's no-code commands: `npm run play`, `check`, `ship`, `sync`, driven by ownerTools.json, ownerText.json and ownerDiff.json (docs/OWNER-EDITING.md). | npm play, check, ship, sync; tests owner-tools |
| `score/` (4 files) | tools/score/alt — the "alt" cut of a score (owner, 2026-09-26: "alt | tests music-score; docs CREDITS.md, DEVELOPER.md, SPEC.md +5; other music/score/_motifs.mjs, music/score/boss.mjs +13 |
| `scenarios/` (1 file) | JSON gate scenarios that tools/gate-scenario.mjs plays. | tools gate-scenario |
| `score-studio/` (4 files) | Interactive Score Studio: procedural card art grid, weights editor, Art & Layers stack, and live combat sandbox (`npm run studio`). | npm studio; tools serve, score-studio-save |
| `studio-mockup-parity/` (8 files) | The parts of studio-mockup-parity.mjs: page readers, box and style compare, pixel diff, report. | tools studio-mockup-parity |
| `workspace-dev/` (9 files) | The Studio workspace dev loop: focused tests, mockup parity check, labels, literal register, merge (`npm run ws:*`). | npm ws:test, ws:check, ws:labels, ws:register, ws:merge |
| `about-changelog.mjs` | Focused contract for #189. CHANGELOG.md is authored; the generated browser | wf sync-dev-to-alternative-dev, build-stamp, ci +2; tests build-stamp, check-order-pending; tools build-stamp, plantsites-baseline.json, pr-restamp +1; docs .claude/skills/finish/SKILL.md, DEVELOPER.md, docs/FINISH.md +11; other src/content/changelog.generated.js, src/content/changelog.js +1 |
| `actionreach.mjs` | actionreach — is the way OUT of a screen on screen when the screen | tools flaskbox, mapreach, menufit +2 |
| `active-catalog.mjs` | Scans authored JSON/CSV sources to build and verify the active catalog (`games/ashenspire/derived/activeCatalog.json`). | tests enemies-section-and-card-text; tools active-catalog.json |
| `advanced-config-preview.mjs` | Browser witness for Settings > Advanced configuration. | tests advanced-settings-groups |
| `ai-disclosure.mjs` | ai-disclosure — the store surface of the AI-use acknowledgement and | docs SPEC.md, docs/SPEC-RECONCILE.md, docs/spec-audit/SPEC-AUDIT.md; other src/content/aiDisclosure.js |
| `alternative-animation-build.py` | Build the first alternative sprite study and portable authoring projects. | (none) |
| `alternative-animation-registry.py` | Refresh explicit authoring coverage from normalized, class-specific families. | tools alternative-animation-build.py, alternative_animation_family.py |
| `alternative-art-build.py` | Export the reviewed idle collection; never infer animation/action anchors. | wf sync-dev-to-alternative-dev; tools bundle; docs CREDITS.md, DEVELOPER.md, docs/ART-EXPORT-POLICY.md; other src/content/sceneThemes.js, src/ui/alternativeArtCatalog.js |
| `alternative-base-actions-build.py` | Export the scoped class-default strike/defense/power study. | tools alternative-card-actions-build.py |
| `alternative-branches.mjs` | Shared naming rules for optional alternative development/test pairs. | wf dev-preview, receipts; tests alternative-branches, settings-revamp; tools pages-site, sync-alternatives |
| `alternative-card-actions-build.py` | Normalize whole animation sheets and export class-default card actions. | other src/content/alternativeCardAnimations.js |
| `alternative-herald-animation-build.py` | Rebuild this class study through the shared export pipeline. | (none) |
| `alternative-rogue-animation-build.py` | Rebuild this class study through the shared export pipeline. | (none) |
| `alternative-stances-build.py` | Normalize held stances, preserve provenance, and export portable Workshop/Pose Studio projects. | other src/content/alternativeStances.js |
| `alternative-starseer-animation-build.py` | Rebuild this class study through the shared export pipeline. | (none) |
| `alternative-sync.py` | Prepare a real dev merge, retaining the alternative's presentation boundary. | wf sync-dev-to-alternative-dev; tests test_alternative_sync.py; docs docs/ALTERNATIVE-SYNC.md |
| `alternative_animation_family.py` | Shared transparent-frame and portable-project export for alternative studies. | tools alternative-herald-animation-build.py, alternative-rogue-animation-build.py, alternative-starseer-animation-build.py (Python import) |
| `armoury-arrival-figure.mjs` | Armoury tab reachability and visible character/card geometry in a real browser. | wf ci; tools gatelist, watched-probes.json, watched; other docs/architecture-handoff/wireframe-gallery.html, src/ui/screens/equipment.js |
| `art-authoring.mjs` | art-authoring — the authoring tools that still live here, and why | tools card-effect-art-build, card-effect-art-check, card-effect-layers-check +14; docs DEVELOPER.md, docs/ART-REPO-PLAN.md, docs/EXTERNAL-ASSETS-PLAN.md +1 |
| `art-export-plan.mjs` | A JSON bridge for authoring tools in other languages. Pixel limits and | tests art-resolution-policy; tools alternative-art-build.py; docs docs/ART-EXPORT-POLICY.md |
| `art-intake.mjs` | art-intake — which files in a pull request belong to the art | wf art-migrate; tests art-intake; docs CONTRIBUTING.md |
| `art-manifest.mjs` | art-manifest — the data-driven art manifest: one entry per asset id, | wf art-migrate; tests art-manifest, asset-pack, fetch-art; tools art-intake, asset-pack, buildversion +2; docs CONTRIBUTING.md, DEVELOPER.md, docs/ART-REPO-PLAN.md +3; other art-manifest.json, editor/server.mjs |
| `art-source.mjs` | art-source — where a tool reads the art packs' files. | wf action, ci +4; tests art-source, book-art, bow-animation +18; tools art-authoring, asset-pack, buildversion +22; docs DEVELOPER.md, docs/ART-REPO-PLAN.md, docs/EXTERNAL-ASSETS-PLAN.md; other docs/design/class-armor-rear-2026-10-06/sources/shared-armor.test.snapshot.mjs, docs/design/combat-depth-2026-10-05/build-library.py +6 |
| `art_authoring.py` | Mutable AI-Art authoring roots; never write verified runtime caches. | tools alternative-animation-build.py, alternative-art-build.py, alternative-stances-build.py +7 (Python import) |
| `artifact-provenance.mjs` | artifact-provenance — WHICH TREE DID THIS MEASUREMENT ACTUALLY SEE? | tools actionreach, ai-disclosure, axisfit +22 |
| `asset-catalog.mjs` | asset-catalog - the asset catalog (engine/contracts/asset-catalog.schema.json). | tests asset-catalog, maps-json; tools build-game; other games/ashenspire/assets/catalog.summary.json |
| `asset-css.mjs` | asset-css — the web edition's CSS assets, moved out of the inlined | tests asset-css; tools buildversion, bundle, verify-external; docs DEVELOPER.md, docs/EXTERNAL-ASSETS-PLAN.md; other src/ui/assetPacks.js |
| `asset-data.mjs` | asset-data — where the non-art files that used to sit beside the art | tools concept-cutout, equipment-blender.py, palette-audit.py +3; docs docs/ART-REPO-PLAN.md |
| `asset-pack.mjs` | asset-pack — the pack format: a content-addressed object store and | tests alternative-selected-stances, art-tier, asset-pack +7; tools art-manifest, buildversion, bundle +7; docs DEVELOPER.md, docs/EXTERNAL-ASSETS-PLAN.md; other .gitignore, desktop/windows/build-installer.mjs +3 |
| `assetmime.mjs` | assetmime — which files under assets/ are shippable art, and as what. | tests mobile-performance; tools art-manifest, asset-pack, buildversion +1; docs docs/ART-REPO-PLAN.md, docs/EXTERNAL-ASSETS-PLAN.md, docs/MOBILE-PERFORMANCE.md; other workbench/core/assets.mjs, workbench/server.mjs |
| `attack-source-audit.mjs` | Reviewable projection of the sole authored tag junction, not another registry. | tests run-node; docs DEVELOPER.md, docs/COMBAT-TAG-SOURCES.md |
| `attribute-migrate.mjs` | CLI and local Studio backend for attribute authoring and safe retroactive migration with diff preview and backups. | tests attribute-migration-leftovers, dynamic-attributes |
| `axisfit.mjs` | axisfit — LAW 5's machine check. On a narrow shape, every scroll | tests engine.test.js; tools mobilefit, pairsweep +2; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/ui/handAxis.js +3 |
| `backdrops-blender.py` | tools/backdrops-blender.py — procedural act backdrops, rendered in Blender. | tools equipment-blender.py, sprites-blender.py; docs CREDITS.md; other docs/architecture-handoff/wireframe-gallery.html, src/ui/uiContent.js, styles/combat.css |
| `balance-intent.mjs` | balance-intent — per-enemy intent DPS and self-heal, as printed by | tests balance-intent; tools balance |
| `balance-runs-check.mjs` | THE RECORDED REPORT'S CONFIGURATION, CHECKED AGAINST CONTENT. | tests balance-runs-check; tools balance; docs DEVELOPER.md |
| `balance.mjs` | balance — headless balance analysis (SPEC §9 M3). | tests balance-doc, balance-runs-check, card-cost-fastpath +3; tools balance-intent, balance-runs-check; docs DEVELOPER.md, docs/BALANCE.md, docs/FINISH.md +2; other src/engine/runCombat.js, src/model/encounterTier.js |
| `base-cards.mjs` | JSON is the authoring source; this projection supports import-only/file:// builds. | tests base-card-pack-source, base-card-pack, engine-export; tools content-build, engine-export, game-config; docs DEVELOPER.md, docs/ai/json-game-modules/CONTINUE.md, games/ashenspire/packs/base-cards/guide.md; other src/content/generated/baseCards.js, workbench/core/files.mjs |
| `browser.mjs` | browser — THE ONE HOME FOR "START A BROWSER AND TAKE ITS PROFILE | wf ci; tests battlefield-layout.browser, browser-launch-floor, browser-serve +12; tools about-changelog, actends, actionreach +148; docs DEVELOPER.md, docs/BOOK-ART.md, docs/BOOK-LIBRARY.md +14; other docs/preview/display-appearance-0.7.1.1163/capture.mjs, pose-studio/stances/update-stances/sequence-review/check-player.mjs +3 |
| `build-game.mjs` | build-game - compiles every authored JSON layer into one serialized, deterministic artifact | tests build-game; tools ui-validate; docs CHANGELOG.md, docs/ai/json-game-modules/MECHANICS-ARCHITECTURE.md, engine/export/README.md +1; other .gitignore, games/ashenspire/build.summary.json +2 |
| `build-stamp.mjs` | build-stamp — THE BUILD NUMBER IS PRODUCED AFTER THE MERGE, NOT BEFORE IT. | wf build-stamp; tests build-stamp; tools about-changelog, receipts; docs DEVELOPER.md |
| `buildstamp-shot-selftest.mjs` | buildstamp-shot-selftest — the known-bad corpus for the INK gate. | tools buildstamp-shot |
| `buildstamp-shot.mjs` | buildstamp-shot — IS THE BUILD VERSION ACTUALLY ON THE SCREEN? | wf ci; tools buildstamp-shot-selftest, buildversion-selftest, buildversion +2; other src/ui/components/buildstamp.js |
| `buildversion-selftest.mjs` | buildversion-selftest — the known-bad corpus for the version check. | wf ci; tests buildversion-shard; tools buildversion; docs docs/ART-REPO-PLAN.md, docs/EXTERNAL-ASSETS-PLAN.md, docs/FINISH.md |
| `buildversion.mjs` | buildversion — DERIVE the build version, and hold the line that | wf ci, dev-preview, pages-builds; tests alternative-branches, build-identity, buildversion-schema-versions; tools about-changelog, ai-disclosure, art-source +20; docs docs/ARCHITECTURE-MAP.md, docs/ART-REPO-PLAN.md, docs/COMBAT-EQUIPMENT-RULES.md +10; other .gitignore, buildordinal.json +8 |
| `bundle-cycles.mjs` | tools/bundle-cycles.mjs — find named imports that the bundler turns into a load-time destructure of a module that is still loading. | tests jev, run-node; tools jev; docs docs/ai/tasks/CARD-UPGRADES-2026-10-28.md |
| `bundle.mjs` | bundle — produce the built game: the pack-shaped HTML at | wf ci, dev-preview; tests alternative-art, build-identity, combat-audit-runtime +8; tools ai-disclosure, art-manifest, art-source +26; docs DEVELOPER.md, SPEC.md, desktop/windows/README.md +8; other buildordinal.json, desktop/windows/build-installer.mjs +20 |
| `bundle.test.mjs` | bundle.test — the parse gate's own fixtures (#77 property 4). | wf ci, worker-check; tests run-node-lanes, run-node; tools art-source, hud-component-studio/README.md, linkcheck; docs DEVELOPER.md, docs/ART-REPO-PLAN.md, docs/EXTERNAL-ASSETS-PLAN.md +2 |
| `card-budget-report.mjs` | Card budget survey (2026-11-18): previews and plays every Core card per starting class in a neutral fight and prints the authored and final values with where each number comes from. | npm balance:card-budget; docs docs/balance/card-budget-2026-11-18.md |
| `card-limits.mjs` | Fails, naming each card, when a card has more effects or drawbacks than CARD_LIMITS in actionCosts.json allows. | tests card-limits; tools owner/ownerTools.json (npm run check) |
| `card-art-contact-sheets.py` | QA montage of existing artwork, never an artwork-generation step. | docs docs/EXTENDED-CARD-ART.md |
| `card-cutout-assets.mjs` | Branch-owned PNGs use the same verified common-pack path as alternative art | tests layered-card-art; tools asset-pack, buildversion, bundle; docs docs/card-art-composition.md |
| `card-components.mjs`, `card-layout-save.mjs` | (no header comment) | tests card-object-ids; tools buildversion, bundle, card-components.test +5; docs docs/ai/session-continuations/2026-10-08/card-layers-and-rank.md, docs/ai/session-continuations/2026-10-08/combat-mechanics-and-formulas-status.md; other src/content/cardComponents.generated.js, workbench/core/files.mjs +4 |
| `card-components.test.mjs` | (no header comment) | tests run-node (discovered: every *.test.mjs) |
| `card-drag-targeting.mjs` | card-drag-targeting — browser acceptance for #150 + #198 + #311 | tools hybrid-input-parity, plantsites-baseline.json |
| `card-one-shape.mjs` | card-one-shape — THE PLAYING CARD HAS ONE SHAPE, MEASURED ON REAL | tests card-size-tuning; docs docs/COMPONENT-CATALOG.md, docs/COMPONENT-MODEL-ARCHITECTURE.md; other docs/component-catalog.html, docs/tag-model/tables/presentation/components.csv |
| `card-value-index-oracle.mjs` | Record the independent pre-index implementation against compact controlled operands. | tests card-value-tag-index |
| `catalog-json.mjs` | Encode repeated JSON string tokens, not JavaScript. Author JSON stays readable. | tests buildversion-schema-versions, catalog-json, game-profile-cli +1; tools content-build, game-config |
| `changelog-fragments.mjs` | changelog-fragments — ONE RECEIPT FILE PER PULL REQUEST, FOLDED AFTER MERGE. | tests changelog-fragments, receipts-root; tools build-stamp, changelog-fragments.json, receipts +1; docs DEVELOPER.md, changelog.d/README.md |
| `character-creation-check.mjs` | Focused real-Chromium verification of character creation's stats step. | tests card-size-tuning; tools modal-shell-contract; docs DEVELOPER.md; other .gitignore, docs/architecture-handoff/pre-existing-changes.txt |
| `characters-convert.mjs` | Players and enemies in one shape (owner 2026-10-17): games/ashenspire/packs/core/characters.json. | tools enemy-decks-convert; docs engine/modules/characters/guide.md |
| `check-feature-pages.mjs` | Verify public delivery only. Never download or execute a feature game's HTML. | wf pages-builds; tests art-migrate-trigger, check-feature-pages |
| `class-loadouts.mjs` | Observed-red contract: equipment-bound core roles plus one class signature. | tests engine.test.js; tools cross-class-equipment, plantsites-baseline.json |
| `class-smash-export.py` | Export approved whole-strip class Smash art with one shared world registration. | tests class-smash-export; docs docs/ART-AUTHORING.md; other src/content/classSmashAnimations.js |
| `click-impact-card.mjs` | (no header comment) | tests click-impact-card; tools click-impact-probe, combat-action-row, motion-probe +1 |
| `click-impact-probe.mjs` | click-impact-probe — how long from the click that plays a card | wf quick-start; tests beat-order, click-impact; tools map-tap-latency; docs DEVELOPER.md, docs/FINISH.md, docs/preview/combat-targeting-1115/README.md +2; other docs/preview/combat-targeting-1127/results.json, src/ui/fx.js |
| `click-impact-rounds.mjs` | tools/click-impact-rounds.mjs — the click-impact probe's judgement, apart from the drive | tests click-impact-rounds; tools click-impact-probe |
| `click-impact-stages.mjs` | Independent acceptance policy: the current ordered presentation owes one gap at each stage boundary and half-rate sprites. | tests click-impact-stages; tools click-impact-probe |
| `closedsets.mjs` | closedsets — Viki, 2026-08-08. | tests closedsets, run-node, spell-damage-dealt-mult; tools doorplant, onevocab; docs docs/plan-progression-and-property-system.md; other src/buildversion.js, src/content/encounters/weald.js +2 |
| `collect-feature-previews.mjs` | Trusted Pages collector: download data only; never run a feature checkout. | wf pages-builds; tests art-migrate-trigger, collect-feature-previews; tools combat-audit/hosted-preview |
| `content-editor-validate.mjs` | Checks a content file's new text before it is saved, with the same checks the owner's tools use. | tests studio-play-boss; tools content-editor-save |
| `custom-tag-nodes.mjs` | A custom tag made in Score Studio becomes a node of the tag tree at build time, so the tag validator and stamping accept it. | tests custom-tag-nodes; tools content-build |
| `code-index.mjs` | code-index.mjs: writes docs/score-studio/code-index.json, the map from each effect op, trigger event, status, schema and kind to the code that handles it. | npm code:index; tests code-index; docs docs/score-studio/code-index.json |
| `combat-canvas-qa.mjs` | Combat canvas layout probe: inside a form factor every combat element is laid out in the fixed canvas, so fresh loads and resize chains agree in canvas px. | npm qa:combat-canvas; docs docs/design/fixed-form-factor-layouts.md |
| `combat-expansion-smoke.mjs`, `combat-layer-qa.mjs` | (no header comment) | tests combat-expansion-bot, battlefield-stage-threads; tools card-effect-art-build, balance; docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md +8; other src/content/combatEffectArt.js |
| `combat-formation-extra-qa.cjs` | (no header comment) | tests fetch-art |
| `combat-layer-contract.mjs` | Shared by the rendered-layer probe and its source-side known-bad regression. | tests combat-fade-order; tools combat-layer-qa |
| `combat-log-touch-qa.mjs` | Exercise the log with browser-native taps/drags. No app state injection. | tests combat-log-modal |
| `combat-mobile-touch-qa.mjs` | Real touch gestures against the authored starting hand. No combat state is | tests combat-inspect-visibility |
| `combat-power-report.mjs` | Combat-power table (2026-11-21): measures every Core card and item in a neutral fight, scores it with src/model/combatPower.js and writes src/content/generated/combatPower.js. | npm combat-power, combat-power:check; tests combat-power, core-starting-decks |
| `concept-cutout.mjs` | concept-cutout — turn the four class concept paintings into the | tools component-refs, painted-poses, pose-cutout +2; docs CREDITS.md, asset-data/classes/SUCCESSOR-CONTRACT.md, docs/ART-REPO-PLAN.md +4; other asset-data/classes/rejected-inputs.json, asset-data/sprites/class-sprites.manifest.json +2 |
| `config-build.mjs` | config-build — compile content/config/**.json into | wf sync-dev-to-alternative-dev; tests build-lock, deck-editor-costs, engine-export +3; tools content-build, engine-export, launch +1; docs DEVELOPER.md, content/config/README.md, docs/COMPONENT-MODEL-ARCHITECTURE.md +8; other package.json, src/config/generated/ui.js +14 |
| `content-editor-check.mjs`, `content-editor-config.mjs`, `content-editor-error.mjs`, `content-editor-files.mjs`, `content-editor-gate.mjs`, `content-editor-hash.mjs`, `content-editor-path-lock.mjs`, `content-editor-request.mjs`, `content-editor-save.mjs` | Score Studio Game content tab server side: /__content/ read, write and check routes (localhost, --editor-write only), configured by score-studio/contentEditor/contentApi.json. | tools serve; tests content-editor-save, content-editor-fields, content-editor-config |
| `content-editor-build.mjs` | After a balance file is saved, rebuilds the generated modules the game reads from it. | tools content-editor-save; tests content-editor-save |
| `content-editor-changes.mjs` | Score Studio change list: each content file changed since dev, one row per changed field. | tools content-editor-save; tests content-editor-ship |
| `content-editor-ship.mjs` | Ship from Score Studio: checks the game data, then runs the owner ship script and keeps its output. | tools content-editor-save; tests content-editor-ship |
| `content-editor-source-scan.mjs` | Reads just enough JavaScript to name the keys of an object passed to a string lookup. | tools content-editor-string-usage |
| `content-editor-string-usage.mjs` | Finds the uiStrings ids code asks for and the {tokens} each call passes, for the Wording section. | tools content-editor-save; tests content-editor-string-usage |
| `content-editor-usage-scan.mjs` | Splits one game file into named entries and lists every id each entry names. | tools content-editor-usage |
| `content-editor-usage.mjs` | Where used: every saved game entry that names an id, for Score Studio. | tools content-editor-save; tests content-editor-usage |
| `confirmation-modal.mjs` | Focused acceptance for QA remediation #4: Load and Quit Without Saving use | tools escape-back, plantsites-baseline.json; docs DEVELOPER.md, docs/COMPONENT-CATALOG.md |
| `conhp.mjs` | conhp — D22 Constitution/HP authority contract. | tests fixtures/run-save-vigour-window.json; tools onevocab, runcreation, saveroundtrip; other docs/architecture-handoff/pre-existing-changes.txt |
| `content-build.mjs` | content-build — compile authored JSON/CSV content into ES modules, | tests build-lock, engine-export, engine.test.js +1; tools config-build, dirorder, doorplant +8; docs DEVELOPER.md, SPEC.md, content/config/README.md +12; other docs/architecture-handoff/source-map.json, docs/design/class-armor-rear-2026-10-06/sources/outfits.js +59 |
| `contentreach.mjs` | contentreach — CAN A PLAYER EVER GET THIS CARD, RELIC OR EVENT? | tests contentreach; docs SPEC.md, docs/FINISH.md |
| `contrast-audit.mjs` | contrast-audit — what the eye actually gets: WCAG contrast of the | wf ci; tests contrast-title-continue, engine.test.js; tools buildstamp-shot, mapreach, pairsweep +1; docs SPEC.md, docs/FINISH.md, docs/RELEASE-CHECKLIST.md +1; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/main.js +2 |
| `convert-card-art.py` | Format/size conversion only. The authored PNG master remains unchanged. | tools export-extended-card-art |
| `core-entry-fixture.mjs` | The shortest real-input route (New Game, Begin, any key, Enter) and its input budget, then the leftmost | tests core-entry-fixture; tools click-impact-probe, quick-start-inputs |
| `coresim.mjs` | tools/coresim.mjs — a headless Act 1 simulator for the Core 2 ruleset. | tests coresim |
| `creationbrief.mjs` | creationbrief — D26's short form, observed on glass. | tools browser, foldsurvivors, release-shots; docs CHANGELOG.md, DEVELOPER.md; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/content/changelog.generated.js +3 |
| `credits-check.mjs` | credits-check — does every asset directory have a CREDITS row, and | wf ci; tests run-node; docs CREDITS.md, SPEC.md, docs/ART-REPO-PLAN.md +4 |
| `css-strip.mjs` | tools/css-strip.mjs — drop /* … */ comments from CSS the bundle inlines. | tests boot-splash, historical-ui-icons; tools buildversion, bundle |
| `debug-config.mjs` | Compiles the JSON files the game's debugger reads into importable modules; `--check` fails when one is stale. | tools content-build |
| `generate-cards.mjs` | Card generator CLI (2026-11-21): prints generated card definitions of a target combat power as JSON; writes nothing. | npm cards:generate; tests card-generator |
| `js-preamble.mjs` | Omit ordinary leading module comments from emitted JavaScript, stopping at the first code token and preserving licenses and directives. | tests js-preamble; tools buildversion, bundle |
| `deploy-lists-io.mjs` | Shared config, JSON read and write helpers for the deployable-lists tools. | tools deploy-overlay, deploy-lists-migrate; tests deploy-overlay |
| `deploy-lists-migrate.mjs` | Moves each Studio deck's item keys into a loadout; `--write` saves both files. | tests deploy-overlay |
| `deploy-overlay.mjs` | Applies a local deploy manifest over the Studio lists without touching them, and promotes chosen lists. | tools content-build, build-game, studio-deploy-routes; tests deploy-overlay |
| `derived-tables.mjs` | Derived, read-only tables of the resolved Core profile (owner 2026-10-17): every character's attributes | tests derived-tables |
| `desktop_scene_export.py` | Re-encode only reviewed desktop scene layers; phone exports stay byte-identical. | tools alternative-art-build.py (Python import) |
| `dirorder.mjs` | dirorder — the one home for "what order do we read a directory in?" | wf ci; tools art-manifest, asset-pack, buildversion +7; docs SPEC.md, docs/EXTERNAL-ASSETS-PLAN.md |
| `disabled-reason.mjs` | disabled-reason — "A disabled Next button shows its reason as | tests disabled-reason; docs docs/COMPONENT-CATALOG.md, docs/FINISH.md; other docs/component-catalog.html, docs/tag-model/tables/presentation/components.csv +1 |
| `display-art-library.mjs` | Organize existing, hash-verified exports without repainting or re-encoding them. | wf sync-dev-to-alternative-dev; docs assets-display/README.md, docs/ai/session-continuations/2026-10-08/pr-integration-and-promotion.md |
| `displayfirst.mjs` | displayfirst — FULLSCREEN IS THE FIRST THING A PLAYER MEETS UNDER | wf ci; tests advanced-settings-groups; tools flask-menu-probe, hudparity, plantsites-baseline.json; docs docs/framework-migration-checklist.md; other src/ui/components/settingsPreview.js, src/ui/screens/settings.js |
| `doorplant.mjs` | doorplant — the same-door selftest harness: plant a known-bad in a | wf ci, dev-preview; tests doorplant-shard, doorplant-source-roots, motion-probe-alternative +1; tools about-changelog, actionreach, armoury-picked-up +59; docs DEVELOPER.md, docs/FINISH.md |
| `doublescroll.mjs` | doublescroll — TWO THUMBS SIDE BY SIDE IN ONE DOOR. Constantine, | wf ci |
| `dynamic-imports.mjs` | tools/dynamic-imports.mjs — find dynamic import() calls in module source, in code only (not comments or strings). | tests bundle-dynamic-import; tools bundle, bundle-cycles |
| `enemy-back-motion-normalize.py` | Conservative grid-aware export. Never redraw, mask or overwrite master artwork. | (none) |
| `enemy-back-normalize.py` | Mechanical proposal export: fixed cells, one scale, no inferred pixels. | (none) |
| `enemy-decks-convert.mjs` | Re-runnable conversion: legacy weighted 'moves' enemies (src/content/enemies/act1-3.js) -> enemies-module | docs docs/plans/enemy-decks.md, engine/modules/characters/guide.md, engine/modules/enemies/guide.md |
| `enemy-level-cards.mjs` | Generate or check deterministic Core enemy level-card lists. | tests enemy-level-cards; tools enemy-level-cards.config.json; docs plans/enemy-level-scaling.md |
| `enemy-level-content.mjs` | Focused inert-content gate for issue #238. | tests content-validators; docs docs/FINISH.md |
| `enemy-roster-table.mjs` | tools/enemy-roster-table.mjs - read-only markdown roster of Core enemies (default: the 32 Codex enemies). | tests alternative-art, gear-module; docs docs/content/codex-art-buildout-2026-11-18.md |
| `character-sheets.mjs` | tools/character-sheets.mjs - one editable sheet per Core character, players and enemies (owner request 2026-11-01). | tests character-sheets; tools jev; docs CONTRIBUTING.md, DEVELOPER.md, games/ashenspire/packs/core/characters/_reference.md; other games/ashenspire/packs/core/characters/_reference.json, games/ashenspire/packs/core/characters/ashRevenant.json, games/ashenspire/packs/core/characters/ashheartDragon.json +31 |
| `enemy-sheets.mjs` | Old name of tools/character-sheets.mjs, kept so a remembered command still works. | tools character-sheets.mjs |
| `enemy-turn-probe.mjs` | enemy-turn-probe — how long the enemies' turn takes, in a real browser | (none) |
| `engine-export.mjs` | engine-export — the game's data as engine-ready JSON. | tests build-lock, engine-export; docs docs/ENGINE-EXPORT.md, docs/ai/json-game-modules/IMPLEMENTATION.md, docs/ai/json-game-modules/PSEUDOCODE.md +3; other .gitignore, docs/engine-export/unity/AshenSpireExportImporter.cs +4 |
| `equipment-blender.py` | tools/equipment-blender.py — armament + armour-set sprites, rendered in Blender. | tests engine.test.js, run-node; tools attic/class-material-leaks, palette-audit.py, poses-blender.py +1; docs CREDITS.md, asset-data/classes/LOOK-REFERENCE-ROGUE.md, asset-data/classes/SILHOUETTE-SUCCESSOR-CONTRACT.md +3; other asset-data/classes/build_rogue.proposal.py, asset-data/classes/rejected-inputs.json, games/ashenspire/content/weapons.csv +1 |
| `escape-back.mjs` | escape-back — Escape and pad B back out of every screen, measured | tests escape-back; docs DEVELOPER.md, docs/FINISH.md; other src/ui/input.js, src/ui/screens/map.js |
| `export-extended-card-art.mjs` | (no header comment) | tests extended-card-artwork; docs docs/EXTENDED-CARD-ART.md; other src/ui/extendedCardArtwork.js |
| `export-reviewed-card-art.mjs` | Compile the approved review snapshot. PNGs remain separately addressable. | tests reviewed-card-art; docs docs/card-art-composition.md; other src/content/reviewedCardArt.generated.js |
| `external-play-art-state.mjs` | (no header comment) | tests external-play-network; tools external-play |
| `external-play.mjs` | external-play — load the DE-INLINED build in a real browser and | wf dev-preview; tests external-play-network; tools verify-external, verify-shipped; docs DEVELOPER.md, dist/README.md, docs/EXTERNAL-ASSETS-PLAN.md |
| `feature-parity.mjs` | Writes what a player reads about statuses and cards in the Core game, to compare before and after a refactor. | npm run parity:features |
| `feature-preview.mjs` | Keep feature-only README evidence removable without touching release content. | tests feature-preview; docs CONTRIBUTING.md, docs/handoffs/full-combat-audit.md, docs/preview/full-combat-audit/VIEWPORT-CAPTURES.md |
| `fetch-art.mjs` | fetch-art — fetch the pinned art release, one pack at a time, and check it. | wf action, ci, dev-preview +2; tests art-source, build-identity, fetch-art; tools art-authoring, art-manifest, art-source +8; docs DEVELOPER.md, dist/README.md, docs/ARCHITECTURE-MAP.md +11; other .gitignore, desktop/windows/fetch-hd-art.ps1 +8 |
| `flask-action-contract.mjs` | Placement-agnostic flask interaction contract. Selection opens a menu; it | tests run-node; tools flask-menu-probe, plantsites-baseline.json; docs DEVELOPER.md, docs/FINISH.md, docs/RELEASE-CHECKLIST.md |
| `flask-menu-cancel.mjs` | Runtime parity probe: gamepad Cancel is synthesized as window-targeted | tools modal-shell-contract, plantsites-baseline.json |
| `flask-menu-probe.mjs` | flask-menu-probe — every flask menu, opened in Chromium. | wf ci; tools flask-action-contract, plantsites-baseline.json; docs DEVELOPER.md, docs/FINISH.md; other src/main.js |
| `flask-reallocation.mjs` | Fixed-capacity Crimson/Azure charge contract. This intentionally starts red: | tools flaskbox |
| `flaskbox.mjs` | flaskbox — A FLASK THAT IS A CONTROL HAS ONE BOX, AND IT IS AT THE | tools flask-reallocation, placement, plantsites-baseline.json +1; other src/ui/screens/rest.js |
| `flaskpresentation.mjs` | Contract for data-owned, non-color-only flask identity on every major surface. | tools flaskbox |
| `footer-paint.mjs` | The transparent padding of authored PNG/WebP components is not missing ink. | tests footer-paint; tools hintstrip |
| `framework-data-build.mjs` | framework-data-build — compile content/framework/*.json into | tests build-lock, engine-export; tools content-build, engine-export, framework-gate; docs DEVELOPER.md, docs/ENGINE-EXPORT.md, docs/framework-cutover-report.md +1; other editor/server.mjs, editor/tests/studio.test.mjs +10 |
| `framework-gate.mjs` | framework-gate — the cutover gate runner (framework contract: | tools content-build; docs docs/framework-cutover-report.md, docs/framework-migration-checklist.md |
| `full-run-probe.mjs` | full-run-probe — one whole run, played in Chromium from the title | wf ci; tests full-run-probe; docs DEVELOPER.md, docs/FINISH.md |
| `fullscreen-control.mjs` | Deterministic controller checks for Settings > Fullscreen. No browser claims: | wf ci; tools plantsites-baseline.json; docs SPEC.md |
| `game-config.mjs` | Compile source JSON to importable JS for the repository's import-only bundler. | wf feature-preview; tests base-card-pack, enemies-module, engine-export +4; tools build-game, content-build, derived-tables +2; docs DEVELOPER.md, docs/ENGINE-EXPORT.md, docs/ai/json-game-modules/ARCHITECTURE.md +32; other src/content/generated/gameProfiles.js, workbench/core/files.mjs +6 |
| `gate-scenario.mjs` | gate-scenario: plays a JSON gate scenario through a startup-gate page. | tools plants/, scenarios/ |
| `gatelist.mjs` | gatelist — WHICH INSTRUMENTS DOES A GATE ACTUALLY RUN, AND DOES IT | wf ci; tests run-node; tools plantsites-baseline.json, watched |
| `gesture-cancel.mjs` | gesture-cancel — the gesture lifecycle, observed: a cancelled drag | tools card-drag-targeting, inspecthold, plantsites-baseline.json |
| `git-artifact.mjs` | Read a committed artifact regardless of whether Git stores its bytes or an | wf pages-builds; tools git-artifact.test, pages-site |
| `git-artifact.test.mjs` | (no header comment) | wf ci |
| `gracerefill.mjs` | gracerefill — what a grace hands back, and proof it refuses. | tests run-node; docs SPEC.md; other src/model/gracerefill.js, src/model/validate.js +2 |
| `hand-resize-probe.mjs` | Browser regression: observe real hand width changes without writing styles | tests card-two-beats |
| `hand-side-probe.mjs` | hand-side-probe — WHICH SIDE OF THE MODEL IS AN ARMAMENT DRAWN ON? | wf ci; tools plantsites-baseline.json; docs docs/ART-REPO-PLAN.md, docs/EXTERNAL-ASSETS-PLAN.md |
| `handlayout.mjs` | handlayout — the hand-layout word (C2), measured: overlap FITS, | tests card-two-beats; tools inspecthold, overlapreader +1; other src/model/validate.js, src/ui/components/hand.js +1 |
| `head-meta.mjs` | head-meta — the web/share metadata the bundle carries (FINISH §13). | tests web-meta; tools buildversion, bundle, og-image; docs docs/EXTERNAL-ASSETS-PLAN.md |
| `hintstrip.mjs` | hintstrip — THE COMBAT ACTION ROW SITS UNDER THE CARDS, WHOLE, AND | wf ci; tests doorplant-shard, run-node; tools gatelist, plantsites-baseline.json; docs docs/FINISH.md; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/ui/components/hand.js +1 |
| `hit-reaction-legacy.mjs` | The one-time migration of the fixed hit-feel keys to reaction rules (combatFeel.json). | tests hit-reaction; tools hit-reaction-legacy.json |
| `holdconfirm.mjs` | holdconfirm — THE SECOND BEAT: WHICH ACTIONS TAKE ONE, WHICH FORM, | tests card-two-beats, confirmation-modal; tools armoury-picked-up, controlstrip, release-shots; other src/main.js, src/model/consequence.js +7 |
| `hud-layout-css.mjs` | hud-layout-css — compile content/hud-layout/<form-factor>.json into | tests hud-layout-css, run-node; tools content-build, hud-component-studio/README.md, hud-layout-tokens +1; docs DEVELOPER.md, docs/hud-layout-tokens.md; other docs/design/battlefield-options-2026-10-16/visual-preview.html, styles/hud-layout.generated.css +4 |
| `hud-layout-tokens.mjs` | hud-layout-tokens — the HUD layout token allowlist and its | tests hud-layout-css; tools content-build, hud-component-studio/css-export.js, hud-layout-css; docs DEVELOPER.md |
| `hybrid-input-parity.mjs` | hybrid-input-parity — same-door acceptance for AshenSpire #204. | tests qa-evidence-size; tools card-drag-targeting, plantsites-baseline.json; other docs/design/battlefield-options-2026-10-16/visual-preview.html, docs/preview/hybrid-input-parity-manifest.json +2 |
| `import-subclass-catalog.mjs` | Import a portable Score Studio subclass catalog into this checkout's playable content. Run `npm run cards:import-subclasses -- <catalog.json> [--no-rebuild]`; validates and rebuilds by default. | npm cards:import-subclasses; docs docs/SCORE-SUBCLASS-CATALOGS.md |
| `inspecthold.mjs` | inspecthold — hold-to-inspect on the hand, observed: a read can | tools creationbrief, handlayout +2; docs docs/preview/shared-card-inspection/README.md; other src/ui/components/holdconfirm.js, src/ui/input.js |
| `jev.mjs` | tools/jev.mjs — the deterministic-first gate: triage logs against tools/jev.rules.json, run the fast checks, regen, restamp, devmerge. | tests jev; docs .claude/skills/jev/SKILL.md, DEVELOPER.md, docs/ai/AI-ROUTING.md |
| `launch.mjs` | launch — the one-click launcher. | wf sync-dev-to-alternative-dev, ci, dev-preview +3; tests build-lock; tools actionreach, asset-pack, axisfit +29; docs .claude/skills/finish/SKILL.md, DEVELOPER.md, content/config/README.md +24; other .gitignore, docs/architecture-handoff/source-map.json +10 |
| `layered-art.mjs` | (no header comment) | tests display-art-cache, layered-art-pack; tools asset-pack, buildversion, bundle +1 |
| `level-lists.mjs` | Level lists (2026-11-21): writes src/content/generated/levelLists.js, the cards and items per level from the combat-power ranks. | npm level-lists, level-lists:check |
| `level-pace-sim.mjs` | Character level reached at the end of each act, walked over the real act maps (owner 2026-11-18 pace targets). | docs docs/balance/level-pace-2026-11-18.md |
| `literal-asset-references.mjs` | Checks missing literal assets; only exact, explicitly optional generated recipient atlas properties may use the static fallback. | tools bundle; tests literal-asset-references; docs RECIPIENT-EFFECTS |
| `mechanics-readme-counts.mjs` | Writes the mechanics README counts block; `--check` compares. | tests mechanics-readme-counts |
| `mg-clean.mjs` | Lists session cleanup; `--apply` removes scratch and merged worktrees. | other tools/mg/mgConfig.json |
| `mg-done.mjs` | Marks MG slices done: `node tools/mg-done.mjs <slice>... --evidence "<text>"`. | other tools/mg/mgConfig.json |
| `mg-next.mjs` | MG session tooling. `--seed` writes the queue; otherwise prints the next slice. | other tools/mg/mgConfig.json |
| `progression-studio-save.mjs` | Local repo read/write helpers for Enemy Progression and CR. | tools serve |
| `recipient-effects-export.py` | Validates and stages approved three-frame PNG strips, tier copies, source hashes and provenance for art intake. | docs RECIPIENT-EFFECTS |
| `recipient-effects-hit-reaction.mjs` | Plays one hit reaction on the preview page's figures with the game's own resolver and fx runtime. | tests sfx-connect-sink.json; tools recipient-effects-runtime-preview, recipient-effects-hit-reaction.json |
| `recipient-effects-runtime-preview.mjs` | Drives the Effects Timing editor and previews drafts with the production effect scheduler and renderer. | tools recipient-effects-runtime-preview.html |
| `recipient-effects-save.mjs` | Reads and saves revision-checked Effects Timing settings and rebuilds the generated config. | tools serve |
| `layered-environment-build.mjs` | Publish native-size reviewed components; never read authoring PNGs at runtime. | tests layered-environment-build; docs CREDITS.md; other src/content/layeredEnvironments.js |
| `linkcheck.mjs` | linkcheck — every named import in the tree resolves to a real | wf dev-preview; tests linkcheck-batch-sharing, run-node-lanes, run-node +1; tools gatelist; docs DEVELOPER.md; other src/ui/screens/rest.js |
| `local-checks.mjs` | Shared finite local QA payload. Run in an owned background worker when needed. | tests local-checks-snapshot; docs docs/local-background-checks.md |
| `lowpoly-blender.py` | tools/lowpoly-blender.py — low-poly 3D class figures, rigged and posed. | tools lowpoly-components.json, painted-poses, pose-sprites; docs CREDITS.md; other .gitignore |
| `map-camera-persistence.mjs` | Same-door gate for issue #38: a player-chosen map zoom and vertical camera | wf map-camera; tests map-tap-main-thread; tools full-run-probe, tutorial-reach; docs DEVELOPER.md, docs/FINISH.md |
| `map-tap-latency.mjs` | map-tap-latency — how long does a phone tap on a map node take to | tests map-tap-main-thread; other docs/qa/map-tap-latency/result.json |
| `map-two-axis-pan.mjs` | Issue #1168: the opt-in/default two-axis map camera moves horizontally and | wf dev-preview; tests map-two-axis-pan-scale |
| `mapfog.mjs` | mapfog — does the fog cover the right things, and does the screen | tests engine.test.js; tools actends, browser, pairsweep; docs engine/modules/routes/guide.md; other src/model/map/mapknowledge.js |
| `mapplan.mjs` | mapplan — the data-driven tooling for map config (SPEC §6). | tests engine.test.js; docs SPEC.md, docs/framework-migration-checklist.md; other src/content/mapconfig.js, src/engine/mapgen.js +5 |
| `maps-validate.mjs` | maps-validate - validates the JSON map layer. | tests build-game, maps-json; tools build-game; other package.json |
| `markhome.mjs` | markhome — card text marks may not be keyed to one of their two | tests run-node |
| `measure-classes.mjs` | measure-classes — instrumented per-class win-rate measurement | tests run-node-lanes, sim-parity, simbot-decisions +1; docs docs/balance-sims/starseerkit-decision.md, docs/balance-sims/sweep-bleed-threshold.md, docs/FINISH.md, docs/RELEASE-CHECKLIST.md; other src/engine/runCombat.js |
| `measure.mjs` | tools/measure.mjs — measured counts against budgets, so a performance PR can show before/after numbers instead of an argument. | tests perf-tools |
| `mechanics-browser.mjs` | Compile authored calculation mechanics into the browser graph. | tests mechanics-bindings; tools content-build; docs engine/mechanics/combat.accuracy/guide.md, engine/mechanics/combat.actionCosts/guide.md, engine/mechanics/combat.perception/guide.md +4; other src/content/generated/fixCoreProtection.js |
| `mechanics-generate.mjs` | mechanics-generate — one mechanic folder per behaviour tag and per status. | tests mechanics; docs engine/mechanics/README.md; other engine/contracts/mechanic.schema.json |
| `menufit.mjs` | menufit — the two surfaces a player manages a RUN from: the Armoury | tools mapreach, plantsites-baseline.json, release-shots +1; other src/ui/screens/equipment.js |
| `mobileart-policy.mjs` | mobileart-policy — the one home for what "mobile art" means. | tests alternative-art, alternative-card-animation, alternative-selected-stances +3; tools art-export-plan, art-manifest, buildversion +5; docs docs/ART-EXPORT-POLICY.md, docs/EXTERNAL-ASSETS-PLAN.md, docs/MOBILE-PERFORMANCE.md +1 |
| `mobilefit.mjs` | mobilefit — can a finger reach the combat controls, at every shape | tools axisfit, mapreach, screenreach +2; docs docs/ai/session-continuations/2026-10-08/combat-mechanics-and-formulas-status.md; other docs/design/battlefield-options-2026-10-16/visual-preview.html, styles/combat.css |
| `modal-shell-contract.mjs` | modal-shell-contract — the shell is the only chrome, and the count | tests wireframe-confirmation; tools textfit; other docs/architecture-handoff/source-map.json, docs/design/battlefield-options-2026-10-16/visual-preview.html +2 |
| `motion-probe.mjs` | motion-probe — idle life and reduced motion, measured in a real | wf ci; tests motion-probe-alternative, motion-probe-boundary, motion-probe-fixed-rest +1; tools plantsites-baseline.json; docs DEVELOPER.md, docs/FINISH.md, docs/ai/session-continuations/2026-10-08/combat-mechanics-and-formulas-status.md +1; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/ui/assets.js +1 |
| `music-silence-probe.mjs` | music-silence-probe — headless proof that the engine can tell | tests engine.test.js; tools webaudio-stub |
| `music-toggle-parity.mjs` | Issue #230: music-only preference and Quick Menu/Settings parity. | wf ci; tools plantsites-baseline.json; other src/ui/components/card.js |
| `og-image.mjs` | og-image — the share image every build's og:image names. | tests web-meta; tools pages-site; docs docs/EXTERNAL-ASSETS-PLAN.md |
| `onevocab.mjs` | onevocab — Sten, 2026-08-15. | tests run-node; tools conhp, equipment-surface-receipts, plantsites-baseline.json +2 |
| `openrouter.mjs` | tools/openrouter.mjs — ask a model through OpenRouter from the command line. | tests openrouter; tools lib/openrouter; docs CHANGELOG.md, DEVELOPER.md; other src/content/changelog.generated.js |
| `pages-offline.mjs` | pages-offline — the Pages service worker in a real Chromium | wf dev-preview; tests pages-offline-entry, pages-sw; tools pages-store; docs DEVELOPER.md, docs/EXTERNAL-ASSETS-PLAN.md |
| `pages-site.mjs` | pages-site — assemble the GitHub Pages site that lists EVERY branch's | wf pages-builds; tests alternative-branches, check-feature-pages, collect-feature-previews +4; tools art-source, collect-feature-previews, offline-play-qa +4; docs DEVELOPER.md, docs/EXTERNAL-ASSETS-PLAN.md, docs/offline-play.md +1; other .gitignore, src/model/offlineDownload.js +2 |
| `pages-studio.mjs` | pages-studio — Score Studio links and paths for the GitHub Pages site, read from pages-studio.json | tests pages-studio; tools pages-site |
| `pages-store.mjs` | pages-store — the Pages object store and the pages that read it | tests offline-zip, pages-sw; tools offline-play-qa, pages-offline, pages-site; docs DEVELOPER.md, docs/EXTERNAL-ASSETS-PLAN.md; other src/model/offlineDownload.js |
| `pages-sw.mjs` | pages-sw — the Pages service worker, as text (docs/EXTERNAL-ASSETS-PLAN.md | wf pages-builds; tests pages-sw; tools pages-offline, pages-site, pages-store; docs DEVELOPER.md, docs/EXTERNAL-ASSETS-PLAN.md, docs/FINISH.md; other src/ui/offlineInstall.js |
| `palette-audit.py` | tools/palette-audit.py — how far apart do the armour sets actually LOOK? | tests engine.test.js; tools equipment-blender.py, palette-check.sh, palette-probe.html |
| `palette-check.sh` | tools/palette-check.sh — gate on tools/palette-probe.html. | wf ci; tools gatelist, pages-site, palette-audit.py +1; docs docs/EXTERNAL-ASSETS-PLAN.md; other asset-data/equipment/manifest.json |
| `parchment.mjs` | parchment — writes the act plates: 'assets/map/parchment_actN.svg'. | tests engine.test.js; tools credits-check; docs CREDITS.md, docs/ART-REPO-PLAN.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md +1; other assets-mobile/map/parchment_act1.svg, assets-mobile/map/parchment_act2.svg +8 |
| `placement.mjs` | placement — ANCHORED PLACEMENT HAS ONE HOME, AND THE GAP HAS ONE | tools flask-menu-cancel, flaskbox, hintstrip +1; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/ui/components/flask.js +2 |
| `plants/` (1 file) | JSON plants that tools/gate-scenario.mjs loads into a startup-gate page. | tools gate-scenario |
| `plantsites.mjs` | Issue #498: 28 plant sites across 9 gates had drifted — their find-strings no | wf dev-preview; tools doorplant, placement, plantsites-baseline.json +2; docs DEVELOPER.md, docs/MOBILE-PERFORMANCE.md, docs/ai/AI-ROUTING.md +1; other package.json |
| `player-hud-clearance-qa.mjs` | Geometry and screenshots from the real screenshot route and mountCombat. | wf player-hud-clearance; docs docs/preview/full-combat-audit/resumed/css-followup.md |
| `player-hurt-registration.py` | Register each class's HURT outfit art onto its ready card figure. | tests player-hurt-registration-paths; other src/content/playerHurtFrames.js |
| `pointer-target.mjs` | Serialized into browser probes; chooses input coordinates without dispatching | tests pointer-target; tools click-impact-probe, combat-card-stability-qa, combat-layer-qa +4 |
| `pose-cutout.mjs` | pose-cutout — cut generated full-body combat poses out of their | tools concept-cutout; docs CREDITS.md, docs/ART-REPO-PLAN.md, docs/art-evidence/2026-09-03/poses/README.md +3; other asset-data/sprites/class-sprites.manifest.json |
| `pose-ship.mjs` | pose-ship — publish a subset of the pose sprites into assets/. | tests run-node; docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md; other asset-data/poses/pose-sprites.manifest.json, src/content/poseSprites.js |
| `pose-sprites.mjs` | pose-sprites — turn a folder of pose renders into shipped-shape sprites. | tools painted-poses, pose-ship; docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md |
| `poses-blender.py` | tools/poses-blender.py — low-poly class figures with REAL LIMBS, rendered in every combat position, in every tint. | (none) |
| `pr-restamp.mjs` | pr-restamp — merges a CHANGELOG receipt into dev's copy; its workflow is retired (receipts are changelog.d fragments). | tests pr-restamp; docs DEVELOPER.md |
| `profile-durability-probe.mjs` | profile-loss-e444d77 — Sten, 2026-08-06. | tests engine.test.js, run-node; tools buildversion, plantsites-baseline.json, saveroundtrip; docs docs/FINISH.md; other src/engine/save.js |
| `profile-first-run.mjs` | profile-first-run — Viki, 2026-08-08 (M7). | tests engine.test.js; tools browser |
| `prologue-editor-save.mjs` | A local authoring bridge for the opening editor. Only the final journey | tests prologue-editor-defaults; tools displayfirst, serve |
| `qa-sandbox.mjs` | Pre-PR browser QA sandbox: runs an acceptance spec (success and failure checks) at desktop and phone viewports, screenshots, optional before/after against `--base <ref>`; writes report.md. | tests qa-sandbox; docs CONTRIBUTING.md, docs/qa/SANDBOX-QA.md; other package.json (`qa:sandbox`) |
| `quick-start-inputs.mjs` | Count real native inputs from the default Core New Game menu to its first | wf quick-start; tests quick-start-tutorial-input, quick-start; tools map-camera-persistence; docs docs/FINISH.md |
| `readme-sync.mjs` | readme-sync — keeps the generated parts of README.md current. | wf readme-sync; tests readme-sync |
| `rear-qa-runtime.mjs` | Browser-test instrumentation only. The on-disk package stays unchanged; | tools combat-attached-details-qa, combat-card-stability-qa, combat-layer-qa +2 |
| `ratchet-max.mjs` | The shared rule of a shrink-only baseline: a register run lowers a max and never raises one without `--allow-raise`; also the exclude glob matcher for generated outputs. | tools score-studio-literal-baseline, separation-guard |
| `rebuild-matches.mjs` | rebuild-matches — does a build from THIS source reproduce what is | tools buildversion, bundle; docs docs/EXTERNAL-ASSETS-PLAN.md, docs/versioning.md; other src/buildversion.js |
| `receipts.mjs` | receipts — EVERY MERGED PULL REQUEST HAS A RECEIPT BEFORE IT IS PROMOTED. | wf receipts, worker-check; tests receipts-pr, receipts-root, receipts-window; tools about-changelog, build-stamp, equipment-surface-receipts +3; docs CHANGELOG.md, DEVELOPER.md, docs/FINISH.md +4; other package.json, src/model/equipmentPresentation.js +1 |
| `redraw-probe.mjs` | Measures how much DOM one small action rebuilds (owner, 2026-11-18): nodes added and removed, scroll position and focus kept. | npm qa:redraw-probe |
| `release-series.mjs` | Gate current CI/CD builds; archived downloads retain their original versions. | wf ci, dev-preview, pages-builds; docs docs/RELEASE-CHECKLIST.md |
| `release-shots-selftest.mjs` | release-shots-selftest — the known-bad corpus for release-shots. | tools release-shots |
| `release-shots.mjs` | release-shots — photograph the RELEASE BUILD, screen by screen, | wf ci; tests engine.test.js, run-node; tools axisfit, buildstamp-shot, contrast-audit +5; docs SPEC.md, docs/SPEC-RECONCILE.md, docs/preview/issue-185-5198e8a/README.md +3; other src/buildversion.js, src/main.js +2 |
| `restore-published-main.mjs` | Restore only verified, exact published main; no match retains the strict rebuild. Run `node tools/restore-published-main.mjs --out <dir>`. | wf pages-builds; tests restore-published-main |
| `reward-map-layout-qa.mjs` | Production reward/map mounts: column containment and touch response budget. | tools map-tap-latency |
| `rewards-studio-save.mjs` | Local repo read/write helpers for the Visual Rewards Designer. | tools serve |
| `rules-purity.mjs` | Keeps rules code free of the wall clock, unseeded randoms and storage; config `tools/rules-purity.json`, shrink-only baseline. | tests rules-purity, run-node |
| `rogue-parity.mjs` | Rogue full-slice contract. Source/model only: no browser and no generated build. | tests content-validators; docs docs/ART-REPO-PLAN.md, docs/FINISH.md |
| `rule-vocab.mjs` | Compiles the game's rule vocabularies (events, conditions, values, operators, actions) into one importable module; `--check` fails when it is stale. | tests rule-vocab-loader; docs docs/score-studio/RULE-BUILDER.md |
| `runcreation.mjs` | runcreation — WHO WROTE THIS NUMBER, AND WHAT DID THEY OVERWRITE? | tools onevocab, plantsites-baseline.json, saveroundtrip; other src/engine/save.js, src/model/healLedger.js |
| `runsim-selftest-policy.mjs` | One budget owner for the simulator and its outer test-suite wrapper. | tests run-node, runsim-selftest-completion; tools runsim |
| `runsim.mjs` | (no header comment) | tests a3-lean-retune, release-checklist, run-node-lanes +5; tools balance, contentreach, full-run-probe +10; docs DEVELOPER.md, SPEC.md, docs/BALANCE.md +9; other content/framework/mechanics.json, src/content/attributes.js +12 |
| `saveroundtrip.mjs` | saveroundtrip — IS A SAVE A FIXED POINT OF THE SAVE DOOR? | tests fixtures/run-save-vigour-window.json; tools buildversion, plantsites-baseline.json; other src/model/healLedger.js |
| `score-studio-literal-baseline.mjs` | Counts the literals in each Score Studio file for the literal ratchet; `--write` refreshes the allowlist maxes; `--allowlist <file>` picks another (the game one: `npm run literals:register-game`; tools and tests: `npm run literals:register-tools`; both only lower maxes unless `--allow-raise`). | tests score-studio-no-literals, suite literalRatchet |
| `score-studio-pack-cards.mjs` | The card half of a Studio Save: merges card changes by id into `games/ashenspire/packs/core/cards.json` and rebuilds, rolling back on a failure. | tools score-studio-save |
| `score-studio-projects.mjs` | Reads and writes the Studio's project files (one JSON workspace each); a write needs `--editor-write`. | tests score-studio-projects; tools serve |
| `score-studio-start-options.mjs` | Adds a start option to the New project dialog's list; written by `tools/serve.mjs` behind `--editor-write`. | tests score-studio-start-options, score-studio-start-option-save; tools serve |
| `score-studio-save.mjs` | Local repo read/write helpers for Score Studio (`scoring.json` and `cardArtLayers.json`), localhost-only. | tests score-studio; tools serve |
| `score-studio-text-dump.mjs` | Writes every word Score Studio shows to a file, so a text move can be proved unchanged with a diff. | npm run studio:text-dump |
| `screen-census.mjs` | screen-census — every player-facing screen in the tree, and what | tests run-node; tools refusal-audit |
| `screenreach.mjs` | (no header comment) | wf ci; tests combat-frame-reach, combat-target-layers, screenreach-overlap-fixture +1; tools actionreach, flaskbox, mapreach +4; docs CHANGELOG.md, DEVELOPER.md, SPEC.md +2; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/content/changelog.generated.js +2 |
| `screenshot.mjs` | screenshot — capture real screenshots of the game into docs/preview/. | wf ci; tests shot-match, shot-ready, write-atomic; tools armoury-picked-up, browser, lib/shot-match +4; docs DEVELOPER.md, SPEC.md, docs/ART-REPO-PLAN.md +4; other src/main.js, workbench/core/jobs.mjs +5 |
| `seedrefuses.mjs` | seedrefuses — the seed field keeps the promise printed on it. | tests engine.test.js; other src/ui/components/mapboard.js |
| `separation-guard.mjs` | Counts the places generic code names the game package (the word, its kinds, its ids incl. the class ids in `forbiddenIds.names`, imports of `src/` or `games/`). Scopes: `studio` (tools/score-studio), `engine` (engine/), `src-engine` (src/engine) and `src-model` (src/model); the two `src-` scopes set `importRoots` to `src/content/` and `games/`, so imports between rule files are not hits. `--check` fails when a file has more than its baseline (a PR step in `dev-preview.yml`); `--write` only lowers it (`npm run separation:register`); `--allow-raise` is refused when `CI` is set. | tests separation-guard |
| `selected-weapon-profile-export.mjs` | (no header comment) | docs CREDITS.md, docs/design/update-stances/delivery-status.md; other docs/design/update-stances/production-matrix.json |
| `serve.mjs` | serve — a zero-dependency static file server for local play. | wf ci, dev-preview +4; tests art-source, battlefield-layout.browser, final-wave-ui.browser +9; tools about-changelog, actends, actionreach +162; docs DEVELOPER.md, SPEC.md, dist/README.md +13; other docs/architecture-handoff/pre-existing-changes.txt, docs/preview/display-appearance-0.7.1.1163/capture.mjs +8 |
| `settingsreach.mjs` | settingsreach — can a tired human find the settings section they | tools artifact-provenance; other src/ui/screens/settings.js |
| `sfx-filename-convention.mjs` | Focused door for #47: SFX files bind by assets/sfx/<id>.ogg without a | tools art-source; docs DEVELOPER.md, docs/ART-REPO-PLAN.md, docs/EXTERNAL-ASSETS-PLAN.md |
| `sfx-gain-probe.mjs` | sfx-gain-probe — headless gain-target inspection for the SFX | tools sfx-filename-convention, sfx-loudness, webaudio-stub |
| `short-landscape-support.mjs` | short-landscape-support — #27's short-wide combat composition. | tools plantsites-baseline.json, uprightgate; other src/content/balance.js |
| `shotReady.mjs` | shotReady — "is every combatant's artwork on screen yet?", asked | tests shot-ready; tools screenshot; docs docs/FINISH.md; other docs/preview/display-appearance-0.7.1.1163/capture.mjs |
| `shotguard-probe.mjs` | shotguard-probe — prove, in a real browser, that a ?shot= boot cannot | wf ci; other src/main.js |
| `simbot.mjs` | simbot — what the simulator bots may play, asked of the engine. | tests ability-riders, base-card-pack, card-cost-fastpath +11; tools balance, combat-expansion-smoke +4; docs DEVELOPER.md |
| `simrun.mjs` | (no header comment) | tests simbot-decisions, simrun-loop; tools measure-classes, runsim; docs DEVELOPER.md, SPEC.md, docs/FINISH.md +1 |
| `size-budget.mjs` | tools/size-budget.mjs — measured byte counts of the build against budgets, so a size PR can show before/after numbers. | tests perf-tools |
| `slot-load-door.mjs` | The in-run Load door, driven in the real page (SPEC §3.12, §9 M2). | wf ci; tests slot-load-focus; tools plantsites-baseline.json; docs DEVELOPER.md, docs/FINISH.md; other src/main.js |
| `source-display-art.mjs` | Source-only measurement precondition. These are the same data owners used by bundle.mjs. | tests art-authoring, art-source, fetch-art; tools click-impact-probe |
| `sprites-blender.py` | tools/sprites-blender.py — procedural class sprites, rendered in Blender. | tools attic/class-material-leaks, concept-cutout, equipment-blender.py +1; docs CREDITS.md, asset-data/classes/LOOK-REFERENCE-ROGUE.md, asset-data/classes/SUCCESSOR-CONTRACT.md +1; other asset-data/classes/build_rogue.proposal.py, asset-data/classes/check-look-conformance.mjs, asset-data/sprites/class-sprites.manifest.json +1 |
| `startup-gate.mjs` | Issue #229 — the cold boot belongs to the startup gate until one complete | wf ci, dev-preview; tests doorplant-shard; tools plantsites-baseline.json, settingsreach; docs DEVELOPER.md, docs/EXTERNAL-ASSETS-PLAN.md, docs/preview/issue-229-startup-gate-build-1305/README.md |
| `statusreach.mjs` | statusreach — CAN A PLAYER EVER MEET THIS STATUS? | tests run-node, statusreach-expansion, statusreach-stance; tools contentreach |
| `studio-coverage.mjs` | Maps every game config source to its Score Studio surface from `docs/score-studio/coverage-rules.json`; writes `coverage.json` and the COVERAGE.md tables, `--check` fails on an unclassified source, a stale output or coverage below `coverage-floor.json`. | docs docs/score-studio/COVERAGE.md, docs/score-studio/COVERAGE-PLAN.md |
| `studio-deploy-routes.mjs` | HTTP routes for Score Studio's local deploy, promote and git helpers, plus the local overlay module. | tools serve; tests deploy-overlay |
| `studio-feature-deploy.mjs` | Score Studio's Deploy to a feature branch: commits the files Studio's Save wrote and pushes the current branch; never opens a pull request. | tests studio-feature-deploy; tools studio-deploy-routes |
| `studio-git.mjs` | Lists, switches and creates git branches and fetches, through execFile argument arrays. | tools studio-deploy-routes; tests deploy-overlay |
| `studio-partials-build.mjs` | Compiles the Score Studio `.html` partial views into `partials.generated.json`. | tests tools-literal-allowlist |
| `studio-publish.mjs` | Publishes saved Score Studio changes as a chore/StudioPublish-* pull request into dev. | tools serve; tests studio-publish |
| `studio-mockup-parity.mjs` | Compares the Studio workspace page with the design mockup: boxes and styles, then pixels. | tests studio-mockup-parity; tools workspace-dev/ws-check; docs docs/design/studio-mockup-port.md |
| `style-lint.mjs` | tools/style-lint.mjs — a ratchet on raw sizes, layers and colours in styles/*.css. | tests run-node, style-lint; docs DEVELOPER.md |
| `surfaces.mjs` | surfaces — is every navigable surface DECLARED IN DATA also HANDLED? | tests config-migration, run-node; tools gatelist, screen-census; other src/config/authored.js, src/main.js +1 |
| `sync-alternatives.mjs` | Merge a promoted test snapshot into existing alternative pairs. No force | wf sync-test-to-alternatives; tests alternative-branches |
| `systems-text-check.mjs` | Static guard: every `SystemsText` key resolves, and Systems Studio passes no literal Toast text. | tests systems-text-guard |
| `tapsize.mjs` | tapsize — does Minimum tap size actually move the floor, on glass? | tests engine.test.js; tools flaskbox, hud-quick-compact, mapreach +4; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/ui/screens/settings.js +1 |
| `test-matrix.mjs` | Prints one workflow job's matrix JSON from tests/registry.json. | wf ci, tests; tests run-node-lanes |
| `test-registry.mjs` | test-registry: keeps tests/registry.json listing every test, with its on/off switch. | tests run-node; package.json tests:registry |
| `testnumbers.mjs` | testnumbers — NO TWO TESTS WEAR THE SAME NUMBER. | tests run-node; tools plantsites-baseline.json |
| `tokens-css.mjs` | tools/tokens-css.mjs — publish the design tokens in content/config/ui/tokens.json as CSS custom properties. | tests run-node, serve-watch, tokens-css; tools launch, serve; docs DEVELOPER.md; other index.html, styles/tokens.generated.css |
| `textfit.mjs` | textfit — THE GATE FOR "NOTHING BLEEDS", MEASURED ON A REAL PAGE. | tests card-presentation-levels |
| `text-size-probe.mjs` | text-size-probe — how big is the text the player reads, and how big are the things they tap, in a real browser | (none) |
| `tutorial-reach.mjs` | tutorial-reach — can a real player finish (or skip) the first-run | wf ci, tutorial-reach; tests run-node, tutorial-reach-stability; tools actionreach, gatelist, mobilefit +4; docs DEVELOPER.md, docs/FINISH.md; other src/main.js |
| `ui-components.mjs` | Reusable UI component contract: stable semantic ids, one shared Map/Combat | tests run-node, ui-component-catalogs; docs DEVELOPER.md, docs/FINISH.md, docs/RELEASE-CHECKLIST.md +1 |
| `ui-layout-studio-save.mjs` | Local repo read/validate/write helpers for the UI Layout Studio. | tests ui-layout-studio; tools serve |
| `ui-validate.mjs` | Validates the JSON UI layer (engine/ui/components, games/<game>/ui/screens) and writes engine/ui/index.json. | tests ui-json; tools build-game; docs engine/ui/README.md; other package.json |
| `uistrings.mjs` | uistrings — THE COPY RATCHET. How many sentences does the | tests run-node; tools uistrings-baseline.json; docs DEVELOPER.md, docs/FINISH.md, docs/RELEASE-CHECKLIST.md; other docs/architecture-handoff/wireframe-gallery.html, src/ui/components/piles.js |
| `unarmed-animation-import.mjs` | (no header comment) | tests unarmed-animation, unarmed-magic; docs docs/EQUIPMENT-ANIMATION-REFERENCES.md |
| `update-architecture.mjs` | Refresh the current-dev architecture inventory without rewriting the core | wf sync-dev-to-alternative-dev, architecture-sync; tests alternative-branches; tools sync-alternatives; docs docs/ARCHITECTURE-CURRENT-DEV.md, docs/ARCHITECTURE-MAP.md, docs/ai/session-continuations/2026-10-08/combat-mechanics-and-formulas-status.md; other docs/architecture-handoff/source-map.json, src/ui/services/saveJsonFile.js |
| `uprightgate.mjs` | uprightgate — R-32's machine check. A SHAPE THE BOARD DOES NOT FIT | tools about-changelog, holdconfirm, plantsites-baseline.json +1; other docs/architecture-handoff/pre-existing-changes.txt, src/content/balance.js +2 |
| `urlpath-conversions.mjs` | Reject hand-rolled conversion between module URLs and filesystem paths. | tests run-node; tools sigil-medallion |
| `veil-owns-input.mjs` | veil-owns-input — WHILE A VEIL IS STANDING, THE SCREEN BENEATH IT | tools holdconfirm; other docs/architecture-handoff/wireframe-gallery.html, src/ui/components/resbars.js +2 |
| `verdict.mjs` | verdict — THE CI DOOR. A TOOL'S SILENCE IS NOT ITS SUCCESS. | wf ci, dev-preview +6; tests fixtures/verdict/silent_exit_zero, fixtures/verdict/vacuous_green, receipts-pr; tools about-changelog, card-drag-targeting, displayfirst +17; docs DEVELOPER.md, docs/RELEASE-CHECKLIST.md, docs/architecture-handoff/CURRENT-SOURCE-AUDIT.md +2; other src/ui/components/card.js |
| `verify-external.mjs` | verify-external — verify the DE-INLINED build: that the packs the | wf dev-preview; tools assetmime, bundle, external-play +2; docs DEVELOPER.md, dist/README.md, docs/ART-REPO-PLAN.md +2; other src/ui/assetPacks.js |
| `verify-shipped.mjs` | verify-shipped — verify the file a PLAYER is handed, not the file the | wf ci, dev-preview; tests fixtures/verdict/vacuous_green; tools bundle, dirorder, gatelist +10; docs CHANGELOG.md, DEVELOPER.md, SPEC.md +15; other docs/preview/display-appearance-0.7.1.1163/capture.mjs, editor/server.mjs +1 |
| `version-advance.mjs` | version-advance — the release triple's automatic bump (owner, 2026-11-01). | wf version-advance; tests build-stamp, version-advance; tools build-stamp, release-series; docs docs/versioning.md; other src/content/index.js |
| `watched-selftest.mjs` | watched-selftest — the known-bad corpus for watched. | tools watched |
| `watched.mjs` | watched — did anyone OPEN THE BUILD and SEE the control? | tests run-node; tools watched-probes.json, watched-selftest |
| `weapon-card-packages.mjs` | (no header comment) | tests closedsets, run-node; tools closedsets; other src/engine/combatSnapshot.js, src/engine/save.js |
| `webaudio-stub.mjs` | webaudio-stub — the ONE minimal WebAudio stub the headless audio | tests music-folder-race, music-region, music-tiles-index; tools music-bed-gain-probe, music-silence-probe, music-toggle-parity +2; other src/ui/components/card.js |
| `workflow-lint.mjs` | workflow-lint — THE DOOR CANNOT SEE THE WIRING ABOVE ITSELF. | wf ci; tests fetch-art; tools gatelist, verdict; docs DEVELOPER.md, docs/RELEASE-CHECKLIST.md |
| `zip.mjs` | zip — a deterministic zip writer and a small reader, no dependencies. | tests fetch-art, offline-zip; tools art-manifest, buildversion, fetch-art +1; docs DEVELOPER.md, docs/EXTERNAL-ASSETS-PLAN.md, docs/offline-play.md; other src/model/offlineDownload.js, src/model/zipStream.js |
| `zoomplace.mjs` | zoomplace — do the cursor-anchored overlays land ON the cursor, at | tests run-node; tools gatelist, mobilefit, plantsites-baseline.json +1; docs SPEC.md; other src/ui/fx.js |
| `zoomunits.mjs` | zoomunits — one coordinate space, one home. | tests fixtures/verdict/silent_exit_zero, run-node; tools zoomplace; other src/ui/fx.js |
| `working-tree-text.mjs` | Canonical LF comparisons for generated text checked out with platform line endings. | tests working-tree-text; tools asset-catalog, export-reviewed-card-art, mechanics-generate, readme-sync |

## Attic — unreferenced tools moved to tools/attic/ (owner, 2026-10-17) (155 files)

These 155 tools were moved to `tools/attic/`, not deleted: no tracked file outside the tool names it (no workflow, test, launch, doc or tool). A tool is brought back by `git mv tools/attic/<name> tools/<name>` plus a row in the table above. Nothing in CI runs from `tools/attic/`. Epic MG reviewed the attic (MG-F14.2): it replaced none of these tools, so none was deleted.

| Tool | First header-comment line | Who named it before the move |
| --- | --- | --- |
| `actends.mjs` | actends — when the act opens, can the player SEE both ends of it? | other src/ui/components/mapboard.js |
| `actionregistry-destinations.mjs` | Focused source contract for remediation #7. The ActionRegistry owns only |
| `alternative-art-qa.mjs` | Production combat, including actual input; output belongs outside tracked source. | docs DEVELOPER.md |
| `alternative-selected-stances-export.mjs` | (no header comment) | tests alternative-stances; tools alternative-stances-build.py; docs CREDITS.md, pose-studio/stances/README.md +1 |
| `alternative-selected-stances-qa.mjs` | (no header comment) | tests alternative-stances; tools alternative-stances-build.py; docs CREDITS.md, pose-studio/stances/README.md +1 |
| `alternative-stances-inventory.mjs` | (no header comment) | tests alternative-stances; tools alternative-stances-build.py; docs CREDITS.md, pose-studio/stances/README.md +1 |
| `arcane-exposure-ui.mjs` | Observed-red UI contract. Both combat surfaces consume host-owned snapshots; |
| `arcane-exposure-visual.mjs` | Arcane Exposure visual truth: source/dist x solo x 320/390. |
| `armament-equip-flow-qa.mjs` | Real Chromium pointer/touch checks of the production Armoury. |
| `armoury-inventory-disclosure.mjs` | Focused door for Constantine's 2026-08-23 Armoury disclosure correction. |
| `armoury-picked-up.mjs` | armoury-picked-up — the Armoury tells the truth about what you are | tools plantsites-baseline.json |
| `art-runtime-check.mjs` | Capture real event, speaker, and combat-card screens after their art loads. |
| `asks-ledger.mjs` | Keep the durable owner-ask mirror deterministic and make GitHub drift loud. | docs docs/framework-migration-checklist.md |
| `attribute-phase1-boundary.mjs` | Attribute integration boundary after the approved derived/equipment slices. |
| `bjclauses.mjs` | bjclauses — re-derive Constantine's eight D17 map clauses against |
| `book-art-browser.mjs` | (no header comment) | docs docs/BOOK-ART.md, docs/BOOK-LIBRARY.md |
| `book-art-export-preview.mjs` | Transparent composition exports from the same renderer used by the game. | docs docs/preview/book-library/layers/painted/README.md |
| `book-learning-browser.mjs` | (no header comment) | docs docs/BOOK-ART.md, docs/BOOK-LIBRARY.md |
| `book-library-built-browser.mjs` | (no header comment) |
| `bow-animation-config.mjs` | Rebuild the bow presentation bindings from the authored unarmed outfit sets. |
| `card-effect-art-build.mjs` | Normalize the authored six-frame refresh; preserve one scale and anchor per sheet. | tools combat-effects-ship; docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md; other src/content/combatEffectArt.js |
| `card-effect-layers-check.mjs` | (no header comment) |
| `card-feedback.mjs` | Real browser card feedback gate. Debug fixtures control only initial hand, | docs DEVELOPER.md, docs/COMPONENT-CATALOG.md |
| `card-flick-pointer-qa.mjs` | Native browser pointer streams: no supplied timestamps or DOM-dispatched events. |
| `card-hold-targeting-qa.mjs` | Rendered regression for issue #1171: hold a targeted card, then choose the |
| `card-layer-editor-qa.mjs` | Compatibility entry point. The save QA uses an isolated copy of the game JSON. | tools card-layers/README.md |
| `card-layout-save-qa.mjs` | (no header comment) | tests card-object-ids; tools buildversion, bundle, card-components.test +5; docs docs/ai/session-continuations/2026-10-08/card-layers-and-rank.md, docs/ai/session-continuations/2026-10-08/combat-mechanics-and-formulas-status.md; other src/content/cardComponents.generated.js, workbench/core/files.mjs +4 |
| `card-master-qa.mjs` | (no header comment) | tests card-object-ids; tools buildversion, bundle, card-components.test +5; docs docs/ai/session-continuations/2026-10-08/card-layers-and-rank.md, docs/ai/session-continuations/2026-10-08/combat-mechanics-and-formulas-status.md; other src/content/cardComponents.generated.js, workbench/core/files.mjs +4 |
| `card-rank-layers-qa.mjs` | (no header comment) | tests card-object-ids; tools buildversion, bundle, card-components.test +5; docs docs/ai/session-continuations/2026-10-08/card-layers-and-rank.md, docs/ai/session-continuations/2026-10-08/combat-mechanics-and-formulas-status.md; other src/content/cardComponents.generated.js, workbench/core/files.mjs +4 |
| `card-sigils-qa.mjs` | (no header comment) | tests card-object-ids; tools buildversion, bundle, card-components.test +5; docs docs/ai/session-continuations/2026-10-08/card-layers-and-rank.md, docs/ai/session-continuations/2026-10-08/combat-mechanics-and-formulas-status.md; other src/content/cardComponents.generated.js, workbench/core/files.mjs +4 |
| `card-use-qa.mjs` | Actual selected-card inspection and hold-to-use flows, desktop and touch. |
| `character-creation-components-qa.mjs` | Photograph actual production components from the existing shot catalog. | docs DEVELOPER.md, docs/ai/CHARACTER-CREATION-HANDOFF.md |
| `class-book-browser.mjs` | (no header comment) |
| `class-material-leaks.mjs` | class-material-leaks — catch cross-class material leaks statically. |
| `class-smash-gameplay-qa.mjs` | (no header comment) | docs pose-studio/stances/class-smash/qa/README.md |
| `combat-action-row.mjs` | combat-action-row — #21's single-owner combat action-row gate. | tools plantsites-baseline.json; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/ui/components/armamentRadial.js +1 |
| `combat-attached-details-qa.mjs`, `combat-card-stability-qa.mjs`, `combat-formation-qa.mjs`, `combat-ground-qa.mjs` | (no header comment) |
| `combat-default-weapons-qa.mjs` | Paid plays in a controlled registered-card encounter; no renderer/timeline patches. | docs pose-studio/stances/class-smash/qa/default-weapons/README.md |
| `combat-effects-ship.mjs` | (no header comment) | tests combat-expansion-bot, battlefield-stage-threads; tools card-effect-art-build, balance; docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md +8; other src/content/combatEffectArt.js |
| `combat-feel-probe.mjs` | Real-browser hit-stop check: production CSS and painted stages, desktop and phone. | docs DEVELOPER.md |
| `combat-header-qa.mjs` | Verify real rendered header geometry and health after an authored enemy turn. |
| `combat-hud-menus.mjs` | Trusted desktop/phone HUD menu checks. Source or --standalone; controlled | docs DEVELOPER.md |
| `combat-option-c-qa.mjs` | (no header comment) | tests combat-expansion-bot, battlefield-stage-threads; tools card-effect-art-build, balance; docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md +8; other src/content/combatEffectArt.js |
| `combat-save.mjs` | Focused acceptance for QA remediation #3: explicit combat saves preserve | tools plantsites-baseline.json; docs DEVELOPER.md, docs/COMPONENT-CATALOG.md; other docs/component-catalog.html, docs/tag-model/tables/presentation/components.csv |
| `combat-size-qa.mjs` | (no header comment) | tests combat-expansion-bot, battlefield-stage-threads; tools card-effect-art-build, balance; docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md +8; other src/content/combatEffectArt.js |
| `combat-sprite-scale-qa.mjs` | (no header comment) | tests combat-expansion-bot, battlefield-stage-threads; tools card-effect-art-build, balance; docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md +8; other src/content/combatEffectArt.js |
| `combat-sprite-selection-qa.mjs` | Real selection inputs exercise the visual emphasis without changing the |
| `combat-stances-gallery.mjs` | Real combat-UI held screenshots and registered-stage reference clips. | docs pose-studio/stances/combat-stances-gallery/README.md |
| `combat-target-clarity-qa.mjs` | Real combat targeting and stature regression; uses production renderer, art and input. |
| `combatant-overhead-qa.mjs` | (no header comment) | docs DEVELOPER.md |
| `combatant-stage.mjs` | Rendered contract for the combat battlefield's vertical safe corridor. |
| `component-refs.mjs` | component-refs — cut each costume component out of its painting and | tools lowpoly-components.json; other .gitignore |
| `configured-shot-qa.mjs` | Screenshot fixtures must mount the surface named by ?shot, even when the |
| `configured-ui-qa.mjs` | (no header comment) |
| `controlstrip.mjs` | controlstrip — DOES THE SCREEN TELL THE TRUTH ABOUT ITS CONTROLS? |
| `creation-flow-qa.mjs` | Focused runtime flow checks using production content/renderers, without gameplay mocks. |
| `current-build-ui-repair.mjs` | #045/#046 current-build acceptance: real rendered title/combat geometry and |
| `deck-editor-targets.mjs` | deck-editor-targets — the deck editor's browser probe (SPEC §14.1 | docs docs/FINISH.md |
| `defeated-targets.mjs` | Rendered regression: a retained defeated frame cannot consume targeting. |
| `derived-runtime-authority.mjs` | Runtime authority contract for Energy and Draw. The run's versioned derived | tools class-loadouts, cross-class-equipment, plantsites-baseline.json |
| `derivedstats.mjs` | derivedstats — executable contract for the inert derived-stat table. | other docs/architecture-handoff/pre-existing-changes.txt |
| `dialogue-context-fit.mjs` | dialogue-context-fit — the W4c context band holds its responses. | tools dialogue-hud-fit |
| `dialogue-hud-fit.mjs` | dialogue-hud-fit — THE W4c HUD IS READABLE, ON EVERY SCREEN. |
| `e11-reward-correction.mjs` | E11/#256 exact-head browser gate: the real reward renderer, shared hold | other docs/architecture-handoff/pre-existing-changes.txt |
| `environment-art-build.mjs` | Encode approved original boards and complete maps. Runtime SVG viewBoxes | docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md |
| `equipment-animation-browser.mjs` | (no header comment) | docs docs/EQUIPMENT-ANIMATION-REFERENCES.md |
| `equipment-surface-receipts.mjs` | Observed-red contract for the one presentation receipt shared by character | tools plantsites-baseline.json, swap-cost-relic-surface; other src/model/equipmentPresentation.js, src/ui/screens/customize.js |
| `export-layered-card-art.mjs` | Select already-approved cutouts; do not repaint, flatten, or recolor them | docs docs/card-art-composition.md; other src/content/layeredCardArt.generated.js |
| `flask-data-authority.mjs` | Data-authority contract for capacity, charge identity, and Grace labels. |
| `flaskgrowth.mjs` | flaskgrowth — the growth chain's corpus, and proof it refuses. | docs SPEC.md; other src/content/balance.js, src/model/flaskgrowth.js +2 |
| `foldsurvivors.mjs` | foldsurvivors — E5's class, and the reason no existing gate could | other src/ui/components/disclosure.js |
| `gear-convert.mjs` | Re-runnable conversion: games/ashenspire/content/weapons.csv + outfits.csv -> games/ashenspire/packs/core/gear.json | docs engine/modules/gear/guide.md |
| `hand-pager-threshold.mjs` | hand-pager-threshold — focused browser acceptance for #208. | tools plantsites-baseline.json |
| `handrenderers.mjs` | handrenderers — THE GREEN-DEBT SENTINEL. How many places in this | tools onefold; other src/ui/components/disclosure.js |
| `holdbeat.mjs` | holdbeat — DID THE BEAT ACTUALLY MAKE A SOUND? (Vega, 2026-08-08.) | tools sfx-loudness; other src/ui/components/holdbeat.js |
| `hud-potion-followup.mjs` | hud-potion-followup — the exact approved shared-HUD follow-up. | tools hudparity |
| `hud-quick-compact.mjs` | Focused rendered receipt for the HUD's two quick controls, Fullscreen and | other docs/design/battlefield-options-2026-10-16/visual-preview.html, styles/kit.css |
| `hudbars.mjs` | hudbars — does the HUD bar's LENGTH actually track the maximum? | tools hudparity, plantsites-baseline.json; docs docs/spec-audit/SPEC-AUDIT.md; other docs/architecture-handoff/wireframe-gallery.html, src/content/balance.js +4 |
| `hudparity.mjs` | hudparity — ONE HUD: the map and the combat screen draw the same | tools hudbars, plantsites-baseline.json; other docs/architecture-handoff/wireframe-gallery.html, src/main.js +1 |
| `hybridstats.mjs` | hybridstats — observed contract for the integrated Hybrid stats slice. | other src/ui/components/runHud.js |
| `inspect-one-click-browser.mjs` | Real-browser regression for one-press inspection (owner, 2026-10-13: a visible |
| `layoutmode.mjs` | layoutmode — #39's focused browser witness. |
| `level-semantics.mjs` | Focused pure-model gate for issue #237. |
| `location-presentation-report.mjs` | (no header comment) | docs docs/location-presentation/README.md |
| `map-detail-build.mjs` | Native-resolution pyramid, deliberately outside assets/ (which is inlined). | tools environment-art-build; docs CREDITS.md, docs/EXTERNAL-ASSETS-PLAN.md, docs/design/improve-map-battlefield-art/README.md +3; other src/content/mapArt.generated.js |
| `map-pan-ownership.mjs` | Issue #40: with two-axis map dragging disabled, the browser owns touch/pen |
| `map-route-probe.mjs` | Live map history layout and destination-inspection regression probe. |
| `mapfit.mjs` | mapfit — when the game frames the act map for the player, is the | tools actends; other src/content/mapconfig.js, src/model/map/mapview.js +2 |
| `mapreach.mjs` | mapreach — can a player REACH every map node, and what can they see | tools actends, mapfit; docs SPEC.md; other docs/architecture-handoff/wireframe-gallery.html, docs/design/battlefield-options-2026-10-16/visual-preview.html +3 |
| `mapspacing.mjs` | mapspacing — measure adjacent map-floor pitch on the rendered map. | tools actends; other src/model/map/mapview.js |
| `merchant-offers-browser.mjs` | Production merchant renderer and transactions, on a disposable preview visit. |
| `mobile-card-check.mjs` | Touch regression checks for selection, confirmation, cancellation and detail text. |
| `mobile-readability-qa.mjs` | (no header comment) |
| `modal-keyboard-check.mjs` | Real keyboard regression checks for shared modal tabs and nested focus. |
| `modal-no-reset.mjs` | Real-browser acceptance for FixModal W8: acting inside a modal never resets | tools plantsites-baseline.json |
| `music-bed-gain-probe.mjs` | music-bed-gain-probe — headless proof that 'bed.gain' reaches the | other src/ui/audio.js |
| `offline-play-qa.mjs` | offline-play-qa — the Download & saves screen and the game it saves, | docs docs/EXTERNAL-ASSETS-PLAN.md, docs/FINISH.md, docs/offline-play.md |
| `onefold.mjs` | onefold — HOW MANY PLACES IN THIS TREE BUILD A FOLD? | tools plantsites-baseline.json; other src/ui/components/disclosure.js, src/ui/components/trayComponents.js |
| `overlapreader.mjs` | overlapreader — the two-knob refusal, observed at the boot door: | other src/model/validate.js |
| `painted-book-browser.mjs` | (no header comment) | docs docs/preview/book-library/layers/painted/README.md |
| `painted-items-ship.mjs` | Rebuild inventory-size WebP assets from the preserved painted PNG masters. |
| `painted-outfits-check.mjs` | Browser integration check. Start serve on port 4277 first. |
| `painted-outfits-ship.mjs` | Ship the reviewed artwork without recoloring outfit identities. | docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md; other src/content/paintedOutfits.js |
| `painted-poses.mjs` | painted-poses — cut a painted pose sheet into single-pose frames. | docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md; other .gitignore |
| `pairsweep.mjs` | pairsweep — the settings door, walked: named high-risk pairs of |
| `perf-probe.mjs` | perf-probe — mobile performance, measured (docs/FINISH.md §7). | docs DEVELOPER.md, docs/PERF-MOBILE-BASELINE.md |
| `player-poise-threshold.mjs` | player-poise-threshold — observed-red contract for player Poise. | tools equipment-surface-receipts, hudbars, plantsites-baseline.json |
| `pointbuy-preview-check.mjs` | Run against a rebuilt preview server; Playwright must be available to Node. |
| `presentation-matrix.mjs` | Final phone presentation contract: source/dist x Grace/creation/Armoury x 320/390. |
| `profile-surface-drive.mjs` | profile-surface-drive — Rune, 2026-08-07 (#67). | tools plantsites-baseline.json |
| `quest-choice-contract.mjs` | Issue #257: previous event choices can unlock or exclude later quest steps. | docs SPEC.md, docs/framework-migration-checklist.md; other src/model/validate.js |
| `quicknav-reach.mjs` | quicknav-reach — the shipped quick menu, checked in a browser. | tools plantsites-baseline.json |
| `readiness-poses-ship.mjs` | Normalize authored sprite sheets to the existing 640px canvas / y=600 floor. | docs CREDITS.md, docs/design/player-components-2026-10-03/SOURCE-CREDITS.md, docs/design/player-polish-asset-kit-2026-10-02/CANONICAL-CREDITS.md; other src/content/readinessPoseArt.js |
| `redraw-audit.mjs` | redraw-audit — no-op DOM writes, identical rebuilds and paint scope per card play. | docs docs/MOBILE-PERFORMANCE.md |
| `rear-player-qa.mjs` | (no header comment) | docs docs/ai/session-continuations/2026-10-08/rear-sprites-and-layering.md |
| `reaver-attack-animation.mjs` | Standing validation for the owner-approved painted Reaver attack. The | docs docs/ART-REPO-PLAN.md |
| `reaver-attack-playtest.mjs` | Real-browser smoke for the painted Reaver sequence: play an actual Strike, |
| `rebind-capture.mjs` | Focused browser acceptance for QA remediation #5 and #18: capture ownership | tools plantsites-baseline.json |
| `refusal-audit.mjs` | refusal-audit — every control that refuses must say why. | other src/ui/components/refusal.js |
| `restore-settings-drive.mjs` | restore-settings-drive — Rune, 2026-08-07 (#68 D22). | tools plantsites-baseline.json |
| `reward-new-badge-qa.mjs` | Browser gate for the reward-card status stack: NEW sits above the card and |
| `reward-victory-qa.mjs` | Production reward renderers with a deterministic mixed offer and paid XP fixture. | docs docs/qa/reward-victory-2026-10-23/README.md |
| `scroll-cue-bleed.mjs` | scroll-cue-bleed — issue #29: painted bleed and visible scroll cues. | tools combat-action-row, plantsites-baseline.json |
| `settings-defaults.mjs` | settings-defaults — promote a settings profile to the build's defaults. | docs docs/SETTINGS-REVAMP.md; other src/content/settingsDefaults.js, src/main.js +1 |
| `sfx-authority-contract.mjs` | Issue #67: played ids and authored SFX rows are one two-way authority. |
| `sfx-loudness.mjs` | sfx-loudness — deterministic A-weighted loudness of every SFX | tools holdbeat; docs SPEC.md; other src/content/sfx.js |
| `sigil-medallion.mjs` | The chosen sigil is drawn on the figure, on every style that draws a figure. | other src/ui/assets.js |
| `skill-book-shop-browser.mjs` | Real renderer, real purchase plan/commit, disposable visit (no user saves). |
| `sound-opening.mjs` | Browser regression (review of #1472): a FRESH fight sounds its opening draw | docs DEVELOPER.md, docs/FINISH.md; other src/main.js |
| `starseer-spell-reactions-qa.mjs` | Real standalone HTML input. Fixtures use canonical engine enemies and cards; | docs docs/preview/starseer-spell-reactions/README.md |
| `starter-card-art-browser.mjs` | Run against serve after fetching the pinned art release. | docs docs/preview/starter-card-art/README.md |
| `starting-abilities-qa.mjs` | (no header comment) |
| `starting-equipment-qa.mjs` | (no header comment) | docs docs/COMPONENT-CATALOG.md, docs/preview/starting-equipment/README.md |
| `status-presentation-authority.mjs` | Status instance presentation authority. Names and mechanic fields never | tools plantsites-baseline.json |
| `swap-cost-relic-surface.mjs` | swap-cost-relic-surface — ARM 2 of MR-41 (as amended by MR-46): | tools equipment-surface-receipts, plantsites-baseline.json; other src/model/equipmentPresentation.js |
| `swap-row-reads.mjs` | swap-row-reads — Sunna, 2026-08-15. | tools equipment-surface-receipts, plantsites-baseline.json |
| `sword-shield-animation-browser.mjs` | (no header comment) |
| `text-geometry.mjs` | text-geometry — Law 4: Text size owns text, not component geometry. | tools plantsites-baseline.json |
| `textsize-baseline.mjs` | textsize-baseline — #53's browser witness. |
| `title-new-slot.mjs` | Focused acceptance for QA remediation #2: New Game keeps the selected empty | tools plantsites-baseline.json |
| `tooltip-review-qa.mjs` | (no header comment) | docs docs/preview/concise-card-tooltips/README.md |
| `tooltippersist.mjs` | tooltippersist — E8: the tooltip stays up until something replaces |
| `tray-components.mjs` | Focused browser gate for the shared four-edge Folding Tray component. | docs DEVELOPER.md, docs/TRAY-COMPONENTS.md |
| `twin-sword-animation-browser.mjs` | (no header comment) | docs docs/EQUIPMENT-ANIMATION-REFERENCES.md |
| `ui-sweep.mjs` | ui-sweep — THE CONTACT SHEET, AND THE FACTS IT WAS TAKEN FOR. | tools plantsites-baseline.json; docs DEVELOPER.md, ui-studio/README.md |
| `unarmed-animation-browser.mjs` | (no header comment) |
| `uniform-stat-foldouts.mjs` | Focused rendered-browser contract for the primary-stat foldouts. | docs CHANGELOG.md; other docs/design/battlefield-options-2026-10-16/visual-preview.html, src/content/changelog.generated.js +1 |
| `uprightsetting.mjs` | uprightsetting — BOTH EDGES OF HIS AMENDMENT TO THE UPRIGHT GATE. |
| `viewport-units.mjs` | viewport-units — Law 2's detector for viewport-constrained UI CSS. |
| `weightclass-census.mjs` | weightclass-census — the Weight Class A/B evidence instrument. | docs docs/framework-migration-checklist.md; other content/framework/mechanics.json, src/framework/data/mechanics.js |
| `modules/multiplayer/` | The `multiplayer` engine module, parked until it has a design (MG-F14.2); `git mv` it back to `engine/modules/` to restore it. | (none; no bundle selected it) |
| `stance-combat-qa.mjs` | Actual-screen screenshot QA for the stance/accuracy HUD. All UI is rendered | docs docs/STANCE-COMBAT-QA.md |
| `ward-to-block-card-text.mjs` | (no header comment) | (none; its workflow was deleted in #2712) |
| `ward-to-block-cards-qa.mjs` | Capture five production card surfaces before and after opening their real inspector. | (none; its workflow was deleted in #2712) |
