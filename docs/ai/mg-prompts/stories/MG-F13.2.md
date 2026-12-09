# MG-F13.2 Break layer cycles and monoliths

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 A dependency test enforces `ui → model → engine` and `content` as data only; the counts of reverse imports (model→engine 22, content→model 11, framework→ui 2) only go down, and reach 0.
- AC2 No file in `src/` over 1,500 lines (today: `combat.js` 5,793, `screens/combat.js` 4,654, `main.js` 3,386, `screens/settings.js` 3,291, `actions.js` 3,016).

Model: Sonnet for splits; Haiku for the guard. Sessions: 6–10. Switch: none (structure only).

### Steps

1. `tools/layer-guard.mjs` (same pattern as the separation guard):
   - Layers: `ui → model → engine`; `content` imports nothing but config.
   - Counts reverse imports (today: model→engine 22, content→model 11, framework→ui 2) and files > 1,500 lines (21 today).
   - Shrink-only baseline.
2. Fix the reverse imports: move the shared piece down a layer, or pass it in as a parameter.
3. Split `src/engine/combat.js` (5,793 lines) behind its `dispatch` contract:

   ```
   src/engine/combat/
       combat.js            re-exports the same public API (createCombat, dispatch, …)
       combatSetup.js       createCombat and its helpers
       combatTurn.js        turn start/end, draw, energy
       combatResolution.js  intent handling, damage, block, reactions
       combatEnd.js         victory, defeat, rewards hand-off
   ```

   Move functions unchanged, one file per commit. The parity test must pass after each commit.
4. Then `src/engine/actions.js` (3,016 lines): split by op module, matching MG-F2.2 owners.
5. Screen monoliths split when they move to views (MG-F6.2 / MG-F14.1); don't split them twice.

### Traps

- Circular imports appear while splitting. Use the layer guard after each commit.
