# Game rules collection handoff

Game rules opens these sections in its section list:

- Progression unlocks edits `content/source/progressionUnlockRows.json`.
- Weald, Marches and Reach encounters edit their matching `content/source/*Encounters.json`.
- Reward odds edits `content/source/balanceRewards.json`; Rewards edits the core pack `rewards.json`.
- Merchant stock edits `content/source/balanceShop.json`; Shops edits the core pack `shops.json`.
- Rarity rules and Enemy levels use their existing sections.

Configured list and object fields offer copy, up, down and drag ordering. Encounter copies receive a new ID; repeated enemy references remain valid. Source selectors use the shared searchable-choice enhancer. Save and Game rules export report explicit success or failure in the top toast.

Implementation: `contentEditor/listRenderers.js`, `collectionRows.js`, `sections/collectionRules.json`, `contentEditor.json`, `contentEditorUi.json`, `contentEditor.css`, `contentEditor.js`, `studio/toast.js`, `studio/toast.json`, `studio/gameContentExport.js`, and `studio.css`. Test: `tests/content-editor-collection-rows.test.mjs`.

Verification: configuration and collection tests pass, including temporary-file save and reload with an unchanged row preserved. Browser interaction and screenshots remain for the integrating session. The pre-existing checkbox test expects an input but the renderer returns a wrapping label; it fails on the unchanged parent implementation.

Isolated runtime verification: a temporary Git snapshot ran the real rebuild after edits to a Weald encounter, progression unlock, reward odds, merchant stock and core shop offer count. Runtime imports and the core profile matched all five edited values. An actual Studio card save persisted trim, layout and transform metadata and completed all five real build steps. No shared-checkout gameplay data was changed.

Integrated verification: `node tests/run-node.mjs --no-selftests --no-discovered` passed 164 checks with 0 failures; 441 registry switches were off. Config, UI and game-profile checks passed; UI validation reported the existing unresolved `ui.press` handler warning. Shared-layer, lock and literal guards passed. These checks ran in a shared worktree with other Studio work in progress.

Shared-rule artwork uses namespaced rule IDs in each card's local stack. A card's layer visibility, transforms, order and locks are persisted on that card; edits do not change the shared rule. Missing rule IDs are ignored by the stack projection, and locks outside the remaining stack cannot reserve a nonexistent position. Undo snapshots include card data and shared rules. Browser acceptance of the integrated drag and shared-layer behavior remains necessary.

Browser acceptance observed by the integrating session: dragging Health onto Arcane Ward added its three-part layer; numeric rotation and the rotation handle updated the preview. Locking it at position 0 kept it above an Object reorder and rejected a drop onto that locked slot. Save and reload retained rotation, order and lock. Reset default layers followed by Save restored the prior card, with no remaining canonical or generated diff. The session recorded screenshots 16 (art drop) and 17 (locked stack).
