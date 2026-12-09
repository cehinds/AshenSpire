# MG baseline

Starting numbers for EPIC MG (story MG-F0.4, AC1). Measured on `dev` at `9cdeb6ad63e`
(build 0.7.5.678), 2026-12-09, Windows 11, Node 24.16. Later stories compare against these.

## Summary

| Command | Result |
| --- | --- |
| `npm test` | PASS: 45 checks, 0 failed (3 min 26 s) |
| `npm run test:all` | FAIL: discovered lane 108 of 6777 tests failed in 45 files; selftests 2 of 63 failed (35 min 46 s) |
| `npm run test:studio:workflows` | FAIL: 9 of 14 workflows pass |
| `npm run test:studio:dock-workflow` | PASS: 7 of 7 workflows |
| `node tools/framework-gate.mjs` | FAIL: 7 PASS, 5 FAIL, 1 NOT_RUN (current runtime kept) |
| `node tools/score-studio-literal-baseline.mjs` | 4101 literals in 752 files |
| `node tools/studio-coverage.mjs --check` | FAIL: coverage 27 % sources, 27 % kinds (floor 27 / 26); 18 sources match no rule |
| `node tools/separation-guard.mjs --check` | FAIL: 255 files with hits; 52 rows over baseline in 43 files |
| `.github/workflows` | 25 workflows (table below) |
| `gh pr list --state open` | 3 open PRs; 1 touches `tools/score-studio`; no open SS-00N PR |

## `npm run test:all`

- Core lane: every numbered core test is switched off in `tests/registry.json` (1165 files and
  106 named tests off, each with its reason); the data-driven suites pass.
- Discovered lane: 626 files, 6777 tests, 108 failed, 4 skipped by `tests/disabled/*.json`.
- Selftests: 61 PASS, 2 FAIL:
  - 45. link check corpus: UNTESTABLE, the tree carries 342 broken imports of its own
  - 52. closed-set check corpus: known-bad recall 6 of 7

Files with failing tests (failures per file). MG-F0.4.2 fixes or quarantines each one.

- `tests/preview-restamp-recovery.test.mjs` (21)
- `tests/helpers/data-driven-lane.mjs` (14)
- `tests/startup-registry-flow.test.mjs` (13)
- `tests/advanced-config.test.mjs` (6)
- `tests/run-node-lanes.test.mjs` (5)
- `tests/wireframe-possession-variants.test.mjs` (2)
- `tests/setting-overrides.test.mjs` (2)
- `tests/score-studio-workspace-css.test.mjs` (2)
- `tests/score-studio-focused-rebalance.test.mjs` (2)
- `tests/score-studio-coverage.test.mjs` (2)
- `tests/layered-art-pack.test.mjs` (2)
- `tests/generated-writer-locks.test.mjs` (2)
- `tests/alternative-selected-stances.test.mjs` (2)
- `tests/alternative-art.test.mjs` (2)
- `tests/victory-one-screen.test.mjs` (1)
- `tests/ui-icons.test.mjs` (1)
- `tests/tree-equivalence.test.mjs` (1)
- `tests/tools-reachability.test.mjs` (1)
- `tests/separation-guard.test.mjs` (1)
- `tests/score-studio-source-contracts.test.mjs` (1)
- `tests/score-studio-no-literals.test.mjs` (1)
- `tests/score-studio-legacy-hooks.test.mjs` (1)
- `tests/score-studio-import-names.test.mjs` (1)
- `tests/score-studio-deck-catalog.test.mjs` (1)
- `tests/precision-stacks.test.mjs` (1)
- `tests/music-score.test.mjs` (1)
- `tests/local-light-art.test.mjs` (1)
- `tests/layering.test.mjs` (1)
- `tests/layered-card-art.test.mjs` (1)
- `tests/helpers/checker-case-lane.mjs` (1)
- `tests/game-profile.test.mjs` (1)
- `tests/fetch-art.test.mjs` (1)
- `tests/feature-modules.test.mjs` (1)
- `tests/content-validators.test.mjs` (1)
- `tests/content-templates.test.mjs` (1)
- `tests/content-template-readers.test.mjs` (1)
- `tests/configured-core-card-membership.test.mjs` (1)
- `tests/config-lifetimes.test.mjs` (1)
- `tests/build-game.test.mjs` (1)
- `tests/book-art.test.mjs` (1)
- `tests/asset-pack.test.mjs` (1)
- `tests/asset-catalog.test.mjs` (1)
- `tests/art-discovery-workflow.test.mjs` (1)
- `tests/alternative-card-animation.test.mjs` (1)
- `tests/advanced-settings-groups.test.mjs` (1)

## Studio browser workflows

`npm run test:studio:workflows` (9 PASS, 5 FAIL):

| Workflow | Result |
| --- | --- |
| 1. Boot & card face heuristics | FAIL |
| 2. Edit card basics & universal upgrade targets | PASS |
| 3. Undo & Redo via 1-click toolbar & Ctrl+Z | PASS |
| 4. Create & single-card delete via right-click context menu | PASS |
| 5. Create & bulk-delete multiple cards via the selection + Undo | PASS |
| 6. Create new deck, edit deck & save deck config | FAIL |
| 7. Update weights in the Weights panel (View > Weights) | PASS |
| 8. Save project & inspect project config | PASS |
| 9. Upload changes to game (Export to game) | PASS |
| 10. Test in Sandbox simulator | FAIL |
| 11. Test local game build in the Playtest panel | FAIL |
| 12. Heuristic: Right-click menu Core card protection & Tune weights | FAIL |
| 13. Heuristic: Delete keyboard shortcut + Ctrl+Z recovery | PASS |
| 14. Heuristic: Search filter & 0 uncaught JS errors | PASS |

The FAIL rows time out waiting for a menu item (Sandbox, Playtest, deck create) or read an
unexpected label; none threw a page error. `npm run test:studio:dock-workflow`: 7 of 7 PASS.

## Framework gate

| Gate | Status |
| --- | --- |
| generated framework data in sync | PASS |
| framework suite (tests/framework.test.mjs) | FAIL |
| legacy suite untouched (tests/run-node.mjs) | FAIL |
| schema and reference validation | PASS |
| property-conflict and cycle validation | PASS |
| complete entity counts | PASS |
| asset and terminology validation | FAIL |
| save compatibility | PASS |
| unchanged-gameplay equivalence | PASS |
| approved new-mechanics acceptance | NOT_RUN |
| responsive UI and accessibility | PASS |
| full regression suite | FAIL |
| proof that legacy runtime authority is unreachable | FAIL |

Asset validation fails because `assets/framework/missing.svg` does not exist (5 fallback assets
point at it). Legacy-authority and full-regression gates fail by design until cutover.

## Literal ratchet

Total: 4101 literals in 752 files. Top 20:

| File | Literals |
| --- | --- |
| `tools/score-studio/studio/rewardsStudio.js` | 318 |
| `tools/score-studio/studio/uiLayoutStudio.js` | 317 |
| `tools/score-studio/studio/attributesStudio.js` | 291 |
| `tools/score-studio/studio/progressionStudio.js` | 166 |
| `tools/score-studio/studio/artTab.js` | 110 |
| `tools/score-studio/studio/namingPoolsGroup.js` | 105 |
| `tools/score-studio/studio/inspector.js` | 85 |
| `tools/score-studio/studio/namingLimitGroup.js` | 65 |
| `tools/score-studio/studio/weightRowHtml.js` | 61 |
| `tools/score-studio/studio/scoreBreakdown.js` | 60 |
| `tools/score-studio/studio/workspace/inspector/itemViewModel.js` | 57 |
| `tools/score-studio/studio/itemInspector.js` | 47 |
| `tools/score-studio/studio/inspectorScore.js` | 46 |
| `tools/score-studio/studio/sandbox.js` | 45 |
| `tools/score-studio/studio/itemsGallery.js` | 43 |
| `tools/score-studio/studio/artLayers.js` | 42 |
| `tools/score-studio/studio/cardIconsParts.js` | 41 |
| `tools/score-studio/studio/contextFields.js` | 38 |
| `tools/score-studio/studio/cardText.js` | 36 |
| `tools/score-studio/studio/cardIconsGroups.js` | 35 |

## Studio coverage

`docs/score-studio/coverage.json` total: 512 sources, 93 kinds; Full 92, Partial 95, None 325;
27 % of sources and 27 % of kinds. Floor (`coverage-floor.json`): 27 % and 26 %, so the floor
holds. `--check` still fails: these 18 sources match no rule in `coverage-rules.json`:

- `content/source/attributeMigrationConfig.json`
- `content/source/attributeTriggersConfig.json`
- `content/source/backdropRules.json`
- `content/source/cardFaceTextConfig.json`
- `content/source/cardGeneratorConfig.json`
- `content/source/cardPoolTagTypeDefaults.json`
- `content/source/combatBackdropOverrides.json`
- `content/source/dynamicEntryHooks.json`
- `content/source/effectGrammarConfig.json`
- `content/source/effectLifecycleConfig.json`
- `content/source/formulaEngineConfig.json`
- `content/source/levelsConfig.json`
- `content/source/rewardSettlementConfig.json`
- `content/source/spriteRigOverrides.json`
- `content/source/spriteRigRules.json`
- `content/source/studioPathRegistry.json`
- `content/source/uiLayoutApiConfig.json`
- `content/config/ui/presentation/screenLayouts.json`

## Separation guard

255 files carry hits. 52 rows are over their baseline, in 43 files (all under
`tools/score-studio/studio/`):

- tools/score-studio/contentEditor/contentApi.json: 5 word hits (baseline 4)
- tools/score-studio/contentEditor/enemiesModel.js: 5 import hits (baseline 0)
- tools/score-studio/contentEditor/enemiesPanels.js: 6 kind hits (baseline 0)
- tools/score-studio/contentEditor/enemiesPanels.js: 2 import hits (baseline 0)
- tools/score-studio/contentEditor/enemiesSection.js: 4 kind hits (baseline 0)
- tools/score-studio/contentEditor/enemiesSection.js: 2 import hits (baseline 0)
- tools/score-studio/contentEditor/enemiesSection.json: 3 word hits (baseline 0)
- tools/score-studio/contentEditor/enemiesSection.json: 5 kind hits (baseline 0)
- tools/score-studio/contentEditor/enemyOwnChanges.js: 1 import hit (baseline 0)
- tools/score-studio/contentEditor/formKit/pairGrid.js: 1 import hit (baseline 0)
- tools/score-studio/contentEditor/formKit/pairGridAdapters.js: 2 import hits (baseline 0)
- tools/score-studio/studio/activeTags.js: 3 import hits (baseline 0)
- tools/score-studio/studio/attributesStudio.js: 4 import hits (baseline 0)
- tools/score-studio/studio/cardArtRows.js: 8 import hits (baseline 6)
- tools/score-studio/studio/kit/systemsStudio.json: 1 word hit (baseline 0)
- tools/score-studio/studio/kit/systemsStudio.json: 6 id hits (baseline 0)
- tools/score-studio/studio/playDebug/playSandboxScenario.json: 4 word hits (baseline 0)
- tools/score-studio/studio/playDebug/playSandboxScenarioModel.js: 2 import hits (baseline 0)
- tools/score-studio/studio/progressionStudio.js: 3 import hits (baseline 0)
- tools/score-studio/studio/rewardsStudio.js: 1 import hit (baseline 0)
- tools/score-studio/studio/studioCore.js: 5 import hits (baseline 3)
- tools/score-studio/studio/tagStanceBoard.js: 4 import hits (baseline 0)
- tools/score-studio/studio/tagStanceBoardModel.js: 2 import hits (baseline 0)
- tools/score-studio/studio/uiLayoutStudio.js: 1 import hit (baseline 0)
- tools/score-studio/studio/workspace/backdrops/backdropCatalogModel.js: 3 import hits (baseline 0)
- tools/score-studio/studio/workspace/backdrops/backdropStudioAnalysis.js: 1 import hit (baseline 0)
- tools/score-studio/studio/workspace/backdrops/backdropStudioStore.js: 2 import hits (baseline 0)
- tools/score-studio/studio/workspace/character/characterConfig.json: 3 word hits (baseline 0)
- tools/score-studio/studio/workspace/character/characterConfig.json: 4 kind hits (baseline 0)
- tools/score-studio/studio/workspace/character/characterDerivedStats.js: 3 import hits (baseline 0)
- tools/score-studio/studio/workspace/character/characterEnemySection.js: 1 import hit (baseline 0)
- tools/score-studio/studio/workspace/character/characterFactory.js: 1 import hit (baseline 0)
- tools/score-studio/studio/workspace/character/characterHeader.js: 1 kind hit (baseline 0)
- tools/score-studio/studio/workspace/character/characterInspector.js: 2 kind hits (baseline 0)
- tools/score-studio/studio/workspace/character/characterInspector.js: 1 import hit (baseline 0)
- tools/score-studio/studio/workspace/character/characterLoadoutSection.js: 5 kind hits (baseline 0)
- tools/score-studio/studio/workspace/character/characterLoadoutSection.js: 4 import hits (baseline 0)
- tools/score-studio/studio/workspace/character/characterModel.js: 1 word hit (baseline 0)
- tools/score-studio/studio/workspace/character/characterModel.js: 2 import hits (baseline 0)
- tools/score-studio/studio/workspace/character/characterPersistence.js: 1 word hit (baseline 0)
- tools/score-studio/studio/workspace/character/characterSprites.js: 7 import hits (baseline 0)
- tools/score-studio/studio/workspace/character/characterSpritesSection.js: 1 kind hit (baseline 0)
- tools/score-studio/studio/workspace/character/characterStatsSection.js: 1 kind hit (baseline 0)
- tools/score-studio/studio/workspace/character/characterStatsSection.js: 2 import hits (baseline 0)
- tools/score-studio/studio/workspace/inspector/artCanvas.js: 1 import hit (baseline 0)
- tools/score-studio/studio/workspace/inspector/designIconRailController.js: 1 import hit (baseline 0)
- tools/score-studio/studio/workspace/inspector/designIconRailPanel.js: 2 import hits (baseline 0)
- tools/score-studio/studio/workspace/inspector/designOverlayModel.js: 2 import hits (baseline 0)
- tools/score-studio/studio/workspace/sprites/spriteCatalogModel.js: 5 import hits (baseline 0)
- tools/score-studio/studio/workspace/sprites/spriteStudioConfig.json: 1 id hit (baseline 0)
- tools/score-studio/studio/workspace/sprites/spriteStudioStage.js: 2 import hits (baseline 0)
- tools/score-studio/studio/workspace/sprites/spriteStudioStore.js: 2 import hits (baseline 0)

## CI workflows

| Workflow | Triggers | Jobs | Job names |
| --- | --- | --- | --- |
| architecture-sync.yml | push [dev, alternative/dev, alternative/**/dev]; workflow_dispatch | 1 | refresh |
| art-migrate.yml | pull_request_target [dev]; schedule; workflow_dispatch; repository_dispatch | 3 | intake, close-intake, pin-bump |
| build-stamp.yml | push [dev, alternative/dev, alternative/**/dev]; workflow_dispatch | 1 | stamp |
| ci.yml | push [test, release, alternative/**/test]; workflow_dispatch | 26 | stage, test, plan, test-discovered, test-discovered-slow-windows, test-selftests, parse-gate, reproducible, reproducible-agree, display-first, browser-guard, browser-slot-load-plants, browser-full-run, browser-guard-stamp, browser-flask-menu, browser-flask-menu-plants, browser-guard-changelog, browser-layout-guard, browser-layout-plants, browser-layout-all, browser-layout-hintstrip, browser-hintstrip-plants, browser-startup-plants, browser-motion, browser-release-contrast, boundary |
| dev-preview.yml | push [dev, test, release, main, alternative/**/dev, alternative/**/test]; pull_request [dev, alternative/**/dev]; workflow_dispatch | 3 | preview, release-differs, browser-gates |
| feature-preview.yml | push [[Ff][Ee][Aa][Tt][Uu][Rr][Ee]/**, [Ff][Ii][Xx]/**, [Cc][Hh][Oo][Rr][Ee]/**]; workflow_dispatch | 1 | preview |
| map-camera.yml | push [test, release, alternative/**/test]; workflow_dispatch | 2 | stage, refit |
| pages-builds.yml | push [test, release, main]; workflow_run [dev, alternative/**/dev, alternative/**/test, [Ff][Ee][Aa][Tt][Uu][Rr][Ee]/**, [Ff][Ii][Xx]/**, [Cc][Hh][Oo][Rr][Ee]/**]; pull_request_target [dev]; workflow_dispatch | 3 | assemble, deploy, comment |
| player-hud-clearance.yml | pull_request [dev] | 1 | capture |
| pr-restamp.yml | workflow_run [dev]; workflow_dispatch | 1 | restamp |
| quick-start.yml | pull_request [dev, alternative/**/dev]; push [dev, test, release, alternative/**/dev, alternative/**/test]; workflow_dispatch | 2 | stage, count |
| readme-sync.yml | push [dev]; workflow_dispatch | 1 | refresh |
| receipts.yml | push [dev, alternative/dev, alternative/**/dev]; pull_request [dev, alternative/dev, alternative/**/dev]; workflow_dispatch | 1 | receipts |
| restore-test-branch.yml | delete | 1 | restore |
| score-studio-desktop.yml | push [dev, test, release]; pull_request; workflow_dispatch | 3 | build, smoke, publish |
| score-studio-json-rollback.yml | pull_request [dev, alternative/**/dev]; workflow_dispatch | 1 | browser |
| sync-dev-to-alternative-dev.yml | push [dev]; pull_request [dev]; workflow_dispatch; schedule | 2 | policy-tests, sync |
| sync-test-to-alternatives.yml | push [test]; workflow_dispatch | 2 | sync, checks |
| tests.yml | pull_request [dev, alternative/**/dev]; push [dev, review, alternative/**/dev]; workflow_dispatch | 3 | core, plan, discovered |
| tutorial-reach.yml | push [test, release, alternative/**/test]; workflow_dispatch | 2 | stage, reach |
| version-advance.yml | push [release, main, test]; workflow_dispatch | 1 | advance |
| windows-art-options.yml | pull_request [dev] | 1 | offline-tests |
| windows-installer.yml | push [release, main]; workflow_dispatch | 1 | installer |
| worker-branch-cleanup.yml | push [test]; workflow_dispatch | 2 | cleanup, cleanup-dev |
| worker-check.yml | push [worker/**] | 1 | sanity |

`ci.yml` (26 jobs) runs only on `test` and `release`. Runtime of successful runs among the
last 300 runs (count, mean, max); workflows absent here had no successful run in that window:

| Workflow | Runs | Mean | Max |
| --- | --- | --- | --- |
| Score Studio JSON rollback | 10 | 58s | 77s |
| alternative dev sync | 4 | 18s | 21s |
| architecture-sync | 3 | 22s | 28s |
| build-stamp | 4 | 104s | 129s |
| dev preview | 17 | 176s | 419s |
| feature preview | 25 | 105s | 121s |
| pr-restamp | 4 | 231s | 297s |
| quick start | 16 | 96s | 122s |
| readme-sync | 3 | 16s | 20s |
| receipts | 17 | 38s | 225s |
| score studio desktop | 3 | 231s | 270s |
| tests | 10 | 289s | 349s |
| worker check | 1 | 15s | 15s |

## Open pull requests

- #3421 `feature/mg-f0-6-2-doc-checks`: MG-F0.6.2 doc checks
- #3420 `feature/InlineGameRulesEditing`: Studio inline rule editing (touches `tools/score-studio`)
- #3419 `feature/mg-f1-3-counts`: MG-F1.3 README counts

SS-001 to SS-004 are merged (SS-004 in #3078); none is open.
