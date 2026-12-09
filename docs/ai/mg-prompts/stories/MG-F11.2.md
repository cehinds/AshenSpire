# MG-F11.2 Card editor becomes a module plugin

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Studio plugin contract: `{ module, panels, commands, previews }`.
- AC2 Card, deck, art-layer, rewards and attributes panels load only when the game declares their module.
- AC3 Studio separation scope at 0 hits (from 431).

Model: Sonnet (contract), Haiku (moves). Sessions: 6–10. Switch: `panels.cards` (`builtin` | `plugin`).

### Design

Plugin contract (implements the module interface):

```js
export const CardsStudioModule = {
    Id: 'cards',
    Requires: ['zones'],
    Install: installCardsPanels,
    Commands: CARD_STUDIO_COMMANDS,
    Queries: {},
    Studio: {
        panels: ['cardGallery', 'cardEditor', 'deckWorkspace'],
        previews: ['cardFace'],
    },
};
```

Folder: `tools/score-studio/plugins/cards/` (and `decks`, `art-layers`, `rewards`, `attributes`).
The Studio core loads a plugin only when the active game's `game.json` lists its module.

### Steps

1. Write the plugin loader + contract test.
2. Move in this order (one panel per PR, Studio workflow tests green after each):
   decks → cards → art layers → rewards → attributes.
3. After each move, run `npm run separation:register` (lower only). Target: Studio scope 0.

### Acceptance

```
npm run test:studio:workflows
npm run test:studio:dock-workflow
node tools/separation-guard.mjs --check
```
