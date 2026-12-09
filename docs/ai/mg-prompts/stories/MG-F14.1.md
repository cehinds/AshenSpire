# MG-F14.1 One UI authority (per ADR-002)

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 The DOM renderer draws `games/<id>/ui/screens/*.json` with components from `engine/ui/components`.
- AC2 Each hand-coded `src/ui/screens/*.js` retires once its JSON screen reaches visual parity (shot tooling).
- AC1-alt (only if ADR-002 drops JSON screens) `engine/ui/components`, the screen JSON and the UI schemas are removed; the export docs are updated.

Model: Sonnet for the first screen; Haiku per screen after. Sessions: 1–3 per screen. Switch: `host.render.<screen>`.

### Steps (JSON screens chosen)

1. Order: title, gameOver, rest, shop, reward, map, combat.
2. For each screen:
   - Compare `src/ui/screens/<screen>.js` with `games/ashenspire/ui/screens/<screen>.json`. List what the JSON lacks.
   - Add missing components to `engine/ui/components/` (data + one DOM builder each).
   - Render with `render-dom.mjs` when `host.render.<screen> = json`.
   - Visual parity: screenshots at 1280×800 and 390×844 using the existing shot tools; accessibility walk.
3. Cleanup slice per screen after a release: delete the `.js` screen.

### Steps (if JSON screens are dropped instead)

1. Delete `engine/ui/components`, `games/*/ui/screens`, `ui-component.schema.json`, `ui-screen.schema.json`.
2. Update `engine/export/README.md` and `tools/build-game.mjs`.
