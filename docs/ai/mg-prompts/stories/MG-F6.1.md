# MG-F6.1 Scenes as data

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `game.json` → `scenes: { id: { modules, view, onEnter, onExit, transitions } }`, plus `entry`.
- AC2 The runtime ops `setScene`, `pushScene` and `popScene` drive it; a transition is a command.
- AC3 AshenSpire's title → map → combat → reward → rest loop is expressed as data and matches today's flow (parity test).

Model: Sonnet. Sessions: 3. Switch: `runtime.flow` (`main` | `scenes`).

### Design

`game.json` → `scenes` + `entry`:

```json
{
    "entry": "title",
    "scenes": {
        "title": {
            "view": "title",
            "transitions": { "newGame": "map", "continue": "map" }
        },
        "map": {
            "view": "map",
            "modules": ["routes", "map"],
            "transitions": { "fight": "combat", "rest": "rest", "shop": "shop" }
        },
        "combat": {
            "view": "combat",
            "modules": ["cards", "combat-stats", "zones", "statuses"],
            "transitions": { "won": "reward", "lost": "gameOver" }
        }
    }
}
```

- A transition is the command `scene.go { transition }`. It looks up the next scene in the current scene's
  `transitions`. An unknown transition is an error.
- `onEnter` / `onExit` are lists of commands run in order.

### Steps

1. Write `engine/contracts/game.schema.json` (modules, scenes, entry, input, settings, assets, saves, engine range).
2. In `engine/core/scenes/` (with its tests), implement `scene.go`, `scene.push`, `scene.pop` as commands over the core ops `setScene` / `pushScene` / `popScene`.
3. Read `src/main.js` and list every screen change (grep `show`, `mount`, `open`, `navigate`). Write the
   AshenSpire scene graph from that list into `games/ashenspire/game.json`.
4. Parity test: a scripted run visits each transition. With `runtime.flow = scenes`, the sequence of scene ids
   matches the legacy sequence recorded from `main`.

### Acceptance

```
node --test tests/mg-scenes.test.mjs tests/mg-scene-parity.test.mjs
```
