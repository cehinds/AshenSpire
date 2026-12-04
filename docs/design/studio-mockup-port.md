# Score Studio becomes the workspace mockup

## Status

Waves 0-4 are done. Wave 5 (switch-over) is in progress: `index.html` becomes the workspace page,
and `studio/dock/*`, `studio/theme/*` and the old menus are removed.

The mockup is the app. Its CSS, markup and layout code are ported **as they are**; Studio's data
and working features are wired in through small adapters. The one intended visual change: card
tiles in the gallery are card-shaped.

- **Source:** `docs/design/mockup/studio-workspace-mockup.html` (v64; CSS 4-1159, body 1160-1226,
  script 1227-15949).
- **Superseded:** restyling Studio's own markup toward the mockup (`studio/theme/*`, the
  `dockws-*` DOM). This plan does not keep it.
- **Not ported (annotation layer):** `.controls` intro bar, `.compare`, `.lbl` badges,
  `data-region`/`data-lbl`, `.notes`, option variants X/B/C/D/E/G/H (only option `a` survives),
  `renderCompare`, `placeLabels`, `renderNotes`, the JSON-files viewer.

## 1. Mockup script inventory

### State and sample data

| Lines | What | Port as |
|---|---|---|
| 1230-1258 | `KIND_LABELS`, `CLASSES`, `entries` (17 sample rows), `deployLists`, `SORTS` | Adapters (sec. 2); labels and sorts to `gallery.json` |
| 1259-1276 | `makeFilter`, `galleryFilter`, `paneFilter` | `gallery/galleryFilterState.js` |
| 1277 | `ui` (open, deployed, selected, paneQuery, folded, toolbarOrder…) | Layout UI to `panelsStore`; data to Studio `state` |
| 1289-1347 | `GLOBALS`, `PARTS`, `ARRANGEMENTS`, `variant`, `v()` | Dropped; branch `a` kept; `ARRANGEMENTS.a` order to `rowB.json` |
| 4655-4716 | `MOCK`, `ui.current`, sample branches, `ui.runTarget`, `ui.flags`, `ui.merge`, `ui.listModes` | Adapters to Studio |
| 4717-4842 | `FIELD_OPTIONS`, `FIELD_DEFAULTS`, `BASIC_FIELDS`, `DEFAULT_BASICS`/`TAGS`, `TIPS` | Studio field facts; tips to studioText |
| 4844-4872, 5127-5160 | `STATUS_CATALOG`, effect enums, `TAG_CATALOG` | Studio registries |
| 6556-6643 | `PROJECT_PATHS`, `GAME_*`, `PUBLISH_TARGETS`, `CODE_FILES` | Publish targets from `publish.json`; rest dropped |
| 6128-6206 | `defaultPanels`, `PRESETS`, `LAYOUTS` | `panels/layouts.json` as they are |
| 6057-6072, 3422, 4156-4190, 1358-1366 | `ZONE_FIT`, `SECTION_SIZE`, `PARTITIONS`, `VIEW_FIT` | `zoneFit.json`, `sections.json`, `view.json` |
| 14013-14144, 14191-14200 | `ICONS`, `COMPONENTS` (runtime CSS), `LAYERS` | `components.json`, `layers.json` + the ported generator |

### Render functions by area

| Area | Lines | Functions |
|---|---|---|
| A topbar | 5935-6018, 4546-4558, 6656-6720 | `syncTopbar`, `TOPBAR_FIT`, `fitTopbar`, `topbarFoldMenu`, `syncStatus`, `publishMenu`, `syncPlayBar` |
| A2 menubar | 5863-5934, 5767-5862, 15137-15278 | `MENUBAR`, `togglePanel`, `panelToggleItems`, `windowMenu`, `chromeMenuItems`, `toggleMenuShown` |
| B row | 2113-2200, 15119-15228, 1718-1931 | `groupToggle`, `groupAndDisplayButton`, `renderToolbarExtras`, `renderToolbar`, `toolbarPin`, `filterPopover`, `bindFilter`, `applyFilter` |
| C gallery well | 1932-2375, 13026-13338 | `renderTile`, `iconPicker`, `newTile`, `createEntry`, `sectionHead`, `sectionTiles`, `sectionNode`, `renderCenterItem`, `renderGrid`; `wellState`, `renderWell`, `renderWellGroup`, `splitWell`, `wellSplitter` |
| P/D inspector | 2376-2796, 9958-9981 | `cardMenu`, `D_VIEWS`, `setView`, `designView`/`weightsView`/`iconsView`/`rulesView`/`playView`, `renderDHeader`, `fitDHead`, `lockButton` |
| E sections | 2797-3545, 4398-4544, 4873-5240 | `basicsSection`, `effectsSection`, `tagsSection`, `textSection`, `triggersSection`, section memory, `renderCardSection`, section resize, `SECTION_CONFIG`, `valuePicker`, `effectRow`, `tagPicker` |
| F/G/H deploy | 4559-4653, 6461-6554, 5657-5704 | `renderRow`, `renderList`, `renderGTools`, `renderGBody`, `renderHTools`, `renderFBody`, `renderHBody`, `deployAndPlay`, `resetDeploy`, `promote`, `deployMenu` |
| J playtest | 6702-6940, 10139-10214 | `startGame`, `stopGame`, `pause`, `step`, `advanceTurn`, `paintGame`, `renderJTools` |
| K code, U explorer | 6941-9630, 10972-11083 | code links, schema checks, diff, tests, Monaco (CDN), explorer, build, find |
| L terminal | 9631-9869 | `newTerminal`, `renderLTools`, `renderTerminalBody`, `TERMINAL_COMMANDS` (fake) |
| M, O, R, S | 9982-10138, 10825-10971, 11084-11728, 11729-12507 | hierarchy, profiler, extensions, structure, assets (all mock) |
| N git, Y history | 10215-10824, 13804-13863, 7830-7978 | git views, PRs, publish dialog; timeline |
| Z status bar | 1424-1602 | `zoomBox`, `issueCounts`, `issuesButton`, `branchItem`, `paintStatusBar`, `buildTextScaleCss`, `viewMenuItems` |
| Dock zones, nodes, tabs | 12581-12740, 12741-13025, 13379-14010, 14237-14725 | `CONTENT`, `dockMenu`, `bindPaneTitle`, `renderNodeHead`, `renderNode`, `makeTab`, auto hide, pins, dock stacks, splits, `joinTabs`, `docTabs`, edge tabs, flyout, `renderZone`, `zoneSplitter`, `renderPanels` |
| Dock drag, floats | 14726-15026, 13339-13378, 9870-9957 | `startPanelDrag` (guides, compass, snap), `floatControls`, stack splitters |
| Sections everywhere | 3546-4153, 4154-4396 | `makeReorderable`, `bindFold`, section tear-off (`SEC`), partitions |
| Menus, popovers, modals | 1633-1747, 4889-4973, 5241-5346, 10682-10756 | `placeMenu`, `showMenu`, `bindMenu`, `checkRow`, `valuePicker`, `toast`, `modal`, `formModal` |
| Persistence, undo | 5347-5479, 15333-15562 | `snapshot`/`restore`/`undo`/`redo`, `SAVE_KEY`, `layoutJson`/`applyLayout` |
| Boot | 15823-15949 | `fitFrame`, `renderAll`, key, wheel and peek bindings |

### Action handlers today

- **Real UI state:** fold, drag, dock, float, auto hide, pins, splitters, layouts, section reorder
  and tear-off, gallery search/filter/sort/group/display, select, zoom, text size, toolbar pin,
  topbar fold, inspector lock, view switch.
- **Real on sample data:** create, duplicate, remove, rename, add to list, deploy toggle, list
  modes, merge strategy, field edits, effects, tags, triggers, section undo, Undo/Redo.
- **Mock ("(mock)" toast, 43 sites):** Save, Copy JSON, Deploy & Play, Promote, branch
  create/switch/fetch, git ops, publish, extensions, file moves, build and terminal output. Any
  menu item without `run` toasts "label (mock)" (1679).
- **Fake simulations:** playtest loop, hierarchy, profiler, tests, Monaco, PowerShell.
- **Mockup bugs to fix while porting:** `switchBranch` recurses forever (4682); `setParent` is
  declared twice (11335, 11810).

## 2. What feeds each area

Keys: **W** wire to Studio · **K** keep the mockup's UI behaviour · **H** hide (config
`enabled:false`) · **S** disabled control with tip `workspace.notWired` ("Not available in Studio
yet"), never a mock toast.

| Area | Studio source | Plan |
|---|---|---|
| A2 menus | `menuBuilder` commands, `RunMenuCommand(id)`, `RefreshCommandStates`, `menuCommands.json` | **W** via `menus/menuMap.json`; Deck and Cards items move under File ▸ New and Tools ▸ Cards; unmapped items **S** |
| A6 Run | `runTargetMenu`, `deployRunTarget`, `playView` | **W** targets, Run in, Configure lists; flags and playtest changes **H** |
| A9/A10 Pause, Step | none | **S** (disabled in the mockup too) |
| A8 Publish | `publishButton`, `publishUi.js`, `publish.json` | **W**; missing PR options **H** |
| A5 Branch | `gitBranchMenu`, `git/branchSwitch*.js`, `deployClient` | **W** switch, fetch, manage; new branch **S** |
| A4 pill, A7 fold | `statusPill`, `deployStatus`, `deployManifestStore` | **W** pill; **K** fold |
| B1, B6, B2 | `gallerySelection`, `history.UndoLast`/`StepHistory`, gallery search | **W** |
| B3 filter | `galleryFilterMenu`, `cardGalleryFilters`, `filterPanel`, `galleryClasses` | **W**; Studio-only filters in a "More" group of the same popover |
| B9, B11 display | `galleryViewMode`, `gallerySections`, `galleryToolbarModel` | **W**; large/grid/small use card shape |
| Code tools | none | **H** |
| C sections, tiles, + New | `cardGalleryTiles` (face), `itemsGallery`, `listsGallery`, `addCardTile`, `kit/tileActions`, `tileDragDrop`, `deckTileReorder`, `state.galleryOrder` | **W**; tile menus map to Studio tile actions; "Edit code" **H** |
| C well tabs | Studio document panes | **K** well; Studio panes only |
| D header | `selectedCardId`, `cardEdit`, `contextFields`, CP scoring, `cardCommands.json`/`CardMenuActions` | **W**; lock **K** |
| D views | `features.json` views (design, weights, icons, rules, play, decks) | **W**: mount the Studio element in `.d-page` |
| E2 basics | `contextFields`, `cardInspectorEdits`, `cardFieldFacts`, `fieldMenuData.json`, `chargedCosts` | **W** through mockup rows |
| E3 effects | `cardFeatureEdits`, `addFeatureSearch`, `quickChips`, `featureText`, `fieldWeightPopover` | **W** through `effectRow`/`valuePicker` |
| E4 tags | `stanceTags`, `tagWeightEdit`, `tagWeightRows` | **W** as chips and `tagPicker` |
| E5 text | `cardTextView`, `cardText`, `faceRulesText` | **W** |
| E6 triggers | none | **H** |
| Studio-only sections | upgrades, appearances, art layers, override, score parts | **W** in mockup section chrome, after E5 |
| Equipment selected | `itemInspector`, `itemEdits` | **W** (wave 4) |
| F lists, footer | `deployPane` model, `deployListsSource`, `deployManifestStore`, `deployPromoteFlow`, merge strategy | **W** |
| Z status | `status/*` items | **W** into `zoomBox`, `issuesButton`, `branchItem`; text size **K** |
| J playtest | `playView`, `#play-game-host` | **W** the real game |
| L terminal | toasts/notify log, problems | **W** Console and Errors tabs; shell tabs **H** |
| N git, Y history | `git/gitPane`, `history/historyPane` | **W** branches and history; other git views **H** |
| Effects, Sandbox, Weights… | `#tab-*` sections | **W** as extra panes, closed by default |
| K, U, O, R, S, M | none | **H** (no fake behaviour ships; Monaco not loaded) |
| Settings, toasts, modals | `advancedSettings`, `features.json`, `toast`, `dialogKit` | **W** in mockup markup |

## 3. The dock: keep the mockup's

Port the mockup's panels code as the dock; retire `studio/dock/*` and `studio/theme/*` at
switch-over.

1. Positioning comes from mockup CSS acting on mockup DOM (`.body` grid with `--zl/--zr/--zb`,
   `#zone-*`, `.gallery > .well`, `.flyout`). Studio's `dockws-*` tree cannot be placed by those
   rules; re-authoring them was the rejected approach.
2. Studio's engine lacks: gallery sections as panes, the document well, per-pane hide with home,
   whole-dock stacks, section tear-off and partitions, folded bottom dock, snap sizes, edge-tab
   reorder.
3. One behaviour source: a port is identical by construction.
4. Mitigations: `panels/panelsStore.js` owns the global state behind named getters/setters; the
   intent of `tests/score-studio-dock-*` is ported to the pure panel functions; `features.json`
   stays the registry with `panels/panes.json` mapping mockup ids to feature ids; old saved layouts
   are dropped with one toast.

## 4. Cards: the one visual change

- `gallery/galleryTile.js` (port of `renderTile`, 1933-1980): for cards, `.art` becomes
  `.art.face` holding Studio's face (`CardFaceStage(def)`, exported from `cardGalleryTiles.js`);
  the tile gets `card-shape`. Items use `RenderItemCardPreview`. Badge, check, ⋮, name and meta stay.
- `css/cardShape.css`, after the mockup files: card columns
  `repeat(auto-fill, minmax(var(--card-tile-width,185px),1fr))`; `.tile.card-shape` `height:auto`;
  `.art.face` `position:relative; inset:auto; aspect-ratio:2/3; background:none`.
- Table, list and compact modes unchanged. Deck and loadout tiles keep the mockup preview.
- Status-bar zoom keeps driving `--card-tile-width`.
- Game CSS styles `.card .art .badge .val` inside faces: rewrite the mockup's descendant tile rules
  to child rules (`.tile > .art` …); same look, since they are direct children.

## 5. Architecture

All under `tools/score-studio/studio/workspace/` (one concern per file, ≤ ~400 lines):

| Folder | Files |
|---|---|
| `css/` | contiguous ranges of mockup lines 4-1159 in order, `order.json`, `game-layer.css`, `cardShape.css` |
| `kit/` | `el.js`, `menu.js`, `valuePicker.js`, `filterPopover.js`, `toast.js`, `modal.js`, `reorder.js`, `fold.js`, `components.js` |
| `panels/` | `panelsStore`, `panelsModel` (pure), `panelsZones`, `panelsNode`, `panelsTabs`, `panelsWell`, `panelsEdge`, `panelsDrag`, `panelsFloat`, `panelsSplitters`, `panelsSections`, `panelsPartitions`, `panelsLayouts`, `panelsContent`, `panelsWindowMenu` |
| `topbar/` | `topbar`, `topbarFit`, `runMenu`, `publishMenu`, `branchMenu`, `deployPill` |
| `menus/` | `menubar.js`, `menuMap.json` |
| `gallery/` | `galleryEntries` (adapter), `galleryFilterState`, `rowB`, `rowBDisplay`, `galleryGrid`, `galleryTile`, `galleryNew`, `galleryTileMenu` |
| `inspector/` | `cardViewModel` (adapter), `dHeader`, `dViews`, `cardMenu`, `sectionChrome`, `basicsSection`, `effectsSection`, `tagsSection`, `textSection`, `studioSections`, `itemViewModel` |
| `deploy/` | `deployRowsModel` (adapter), `deployRows`, `deployTools`, `deployFooter` |
| `status/` | `statusBar`, `viewScale` |
| `hosted/` | `hostElement`, `playPane`, `terminalPane`, `historyPane`, `gitPane`, `toolPanes` |
| `config/` | `panes`, `layouts`, `zoneFit`, `sections`, `partitions`, `view`, `components`, `layers`, `gallery`, `rowB`, `inspector`, `deploy`, `topbar`, `status`, `workspace` (.json) |
| root | `workspaceBoot.js` |

- Words in `studioText/workspace*.json`; numbers and glyphs in `config/`; ids and classes as named
  constants. CODE-STYLE applies while splitting.
- Adapters are one-way view-models (Studio state → the shapes the mockup views draw); actions go
  through one table per area (action id → Studio function).
- `workspaceBoot` subscribes to Studio events and renders through `kit/coalescedRender`; the
  gallery keeps a tile cache keyed by id + history revision.
- Only layout and UI preferences persist under `workspace.json.storageKey`; the mockup's whole-state
  `SAVE_KEY` is not ported.

**Boot:** existing Studio boot (modules, features, content, save UI, menubar command ids) → if the
page has `#frame`, `InitWorkspace()` (CSS layers, panels, hosted elements, topbar, B row, status)
→ tool UIs, saved work → `RenderAll()` and `data-workspace-ready` on `#frame`.

**Old markup:** waves 1-4 use a new page, `tools/score-studio/workspace.html`: the mockup frame
plus a hidden `#studio-legacy` holding the old hidden tab buttons, `#tab-*` sections and dialogs.
Hosted panes move those sections out and start them via their hidden `.studio-tab`. An
`IsWorkspaceOn()` guard stops the old grids and inspector rendering. `index.html` stays the old
Studio until switch-over, so existing tests keep passing.

## 6. Build waves

`studioModules.json` and the literal allowlist belong to each wave's integrator task, which lands
last.

**Wave 0 — ground truth and the visual check (parallel)**

| Task | Files | Acceptance |
|---|---|---|
| 0.1 Mockup in repo | `docs/design/mockup/studio-workspace-mockup.html` | Byte-equal to the snapshot; loads with no console errors |
| 0.2 Parity tool | `tools/studio-mockup-parity.mjs`, `.json`, test | `--self` (mockup vs mockup) reports 0 everywhere |
| 0.3 CSS port | `studio/workspace/css/*`, `order.json`, test | Joined files equal mockup 4-1159 minus the annotation ranges, with only the listed rewrites |

Parity tool: Playwright at 1280x800, DPR 1, empty storage; the mockup normalised (annotation layer
hidden, `.frame` full viewport). Layer 1 compares ~60 selectors' boxes (±1 px; `w` skipped where
text length varies) and computed styles (exact). Layer 2 diffs pixels per area (topbar, B row,
status bar, zone heads, D head, section label, C section head, bottom strip) with text and faces
masked; budget 0.5 % per area. Writes `report.md/json` and diff PNGs; exit 1 on a breach;
`--areas` limits the run.

**Wave 1 — shell:** 1.1 `workspace.html` + `game-layer.css` (game and old Studio CSS in
`@layer game`) · 1.2 kit · 1.3 `workspaceBoot.js` + boot hook · 1.4 integrator. Acceptance: boots
with no console errors; empty-frame parity for `.topbar`, `.b-row`, `.body`, `.status-bar`.

**Wave 2 — panels:** 2.1 model (pure, tests) · 2.2 zones, nodes, tabs, edge · 2.3 well · 2.4 drag,
floats, splitters · 2.5 sections, partitions · 2.6 layouts · 2.7 content and Window menu · 2.8
integrator.

**Wave 3 — areas (parallel, one owner per file):** 3.1 topbar · 3.2 menubar · 3.3 Row B · 3.4
gallery (with card shape) · 3.5 inspector header and views · 3.6a basics and text · 3.6b effects
and tags · 3.6c Studio-only sections · 3.7 deploy · 3.8 status · 3.9 hosted panes · 3.10
integrator (parity tool passes every area).

**Wave 4 — gaps:** equipment inspector · deck/loadout open · dialog frame · phone layout · keys.

**Wave 5 — switch-over (one PR, after the owner approves wave 4 side by side):** `index.html`
becomes the workspace page; delete `studio/dock/*`, `studio/theme/*`, old menus and their tests;
rewrite the QA specs and browser tests that pin old selectors; update the desktop menu map, the
pages publish set and the docs.

## 7. Risks

- **Old ids:** Studio modules wire against `#cards-grid`, `#customization-view`, `#studio-menubar`…
  Keep the parking div until a grep test proves an id unused; never render faces inside hidden
  grids (`lazyRender` sees zero size).
- **Double rendering:** without `IsWorkspaceOn()` ~119 faces render twice; the mockup re-renders
  the grid on every layout change, so the tile cache is required.
- **Tests pinned to `index.html`** and 52 QA specs: kept green by the separate page until wave 5,
  then rewritten (requests kept).
- **Literal ratchet and `studioModules.json`:** moving mockup literals to config is the work.
  `UnlistedStudioModules` only checks top-level files, so add a test that every
  `studio/workspace/**/*.js` is listed.
- **CSS cascade:** split only into contiguous ranges; port the runtime CSS generators; limit
  `buildTextScaleCss` to workspace sheets; class clashes with game CSS handled by `@layer game` and
  child selectors.
- **Hidden tab hooks:** Sandbox, Play and Effects start from their `.studio-tab`; keep the hidden
  nav to the end. One host per feature (Play view vs J pane).
- **Phone:** Studio narrows at 900 px, the mockup at 600 px with topbar fit stages; 601-900 px
  becomes the desktop frame (owner check).
- **Persistence:** never port `SAVE_KEY`; drop old dock layouts with one toast.
- **Desktop app and pages site:** command ids stay; the new `css/` folder and page join the
  publish set.
- **Network:** nothing may call `loadMonaco`.

## 8. Developer loop (every coder)

- **While working:** `npm run ws:test` runs the focused workspace tests (about 5 s). Add your own
  test files as arguments.
- **Before reporting:** `npm run ws:check -- --areas <areas>` refreshes the literal counts, runs the
  focused tests, starts its own server on a free port, runs the mockup comparison (data-driven parts
  such as the status pill and branch name are masked) and writes a 1280x800 screenshot to
  `qa-sandbox-out/ws-check/`. About 30 s. It must print `ws:check OK`.
- **No registration by hand:** workspace modules need no `studioModules.json` row; they load through
  `workspaceBoot.js` imports, and a test fails if a file is unreachable. `ws:check` (or
  `npm run ws:register`) refreshes the literal allowlist.
- **Merging (integrator):** `npm run ws:merge -- --push <target> <worker branch>…` merges each
  branch, settles registry conflicts, refreshes the counts, runs the full Studio tests and pushes.
- Settings (tests, Chrome and Playwright locations, server, pages) live in
  `tools/workspace-dev/workspaceDev.json`.
