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
