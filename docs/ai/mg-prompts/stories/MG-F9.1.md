# MG-F9.1 Brick Break as pure data

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `games/brickbreak/` contains only JSON (game.json, content, ui, assets), no JS.
- AC2 Modules: `transform`, `physics-lite`, `grid` (bricks), `score`, `lives`.
- AC3 Playable in the web host; a headless replay test is green in CI.
- AC4 Separation guard: zero `brickbreak` hits in `engine/`.

Model: Sonnet (first game; finds gaps). Sessions: 3–5. Switch: none (new game).

### Goal

`games/brickbreak/` has no JS. It plays in the browser and has a passing replay in CI.
Also adds the game template and `npm run new-game`.

### Design

```
games/_template/
    game.json            empty modules/scenes/input; engine range
    switches.json        {}
    content/             empty
    ui/screens/          title.json, gameOver.json
    README.md            how to fill each file
tools/new-game.mjs       copies _template to games/<id>, sets ids, registers the build
engine/modules/score/    globals.score; ops score.add; query score.get
engine/modules/lives/    globals.lives; ops lives.lose; event lives.empty
```

Brick Break `game.json` (sketch, values go in settings):

```json
{
    "engine": ">=2 <3",
    "modules": ["transform", "physics-lite", "grid", "score", "lives"],
    "entry": "title",
    "scenes": {
        "title": { "view": "title", "transitions": { "start": "play" } },
        "play": {
            "view": "canvas",
            "onEnter": [
                { "command": "brickbreak.spawnLevel", "params": { "level": 1 } }
            ],
            "transitions": { "lost": "gameOver", "cleared": "play" }
        },
        "gameOver": { "view": "gameOver", "transitions": { "restart": "title" } }
    },
    "input": {
        "actions": {
            "left": { "keys": ["ArrowLeft"], "command": "paddle.push", "params": { "direction": -1 } },
            "right": { "keys": ["ArrowRight"], "command": "paddle.push", "params": { "direction": 1 } },
            "start": { "keys": ["Space"], "command": "scene.go", "params": { "transition": "start" } }
        }
    }
}
```

Game rules as mechanics data (`games/brickbreak/rules/*.json`), using core ops only:
- Ball hits a brick (`physics.overlaps`) → `grid.clearCell`, `score.add { amount: $settings.brickScore }`.
- Ball below the paddle → `lives.lose`; `lives.empty` → `scene.go { transition: "lost" }`.
- No bricks left (`grid.count` = 0) → `scene.go { transition: "cleared" }`.

### Steps

1. Template + `new-game.mjs` + test (creates a game in a temp folder; the build passes).
2. `score` and `lives` modules with cases.
3. `npm run new-game brickbreak`. Author Brick Break **by headless commands**: write the commands you run as
   `tests/replays/brickbreak/build-script.json`.
4. Any missing generic capability: stop, write it as a new story in `NOW.md` → Questions, and don't add Brick Break-specific engine code.
5. Add `brickbreak` to `tools/build-game.mjs` and to CI; record a play replay `tests/replays/brickbreak/play-1.json`.

### Acceptance

```
npm run game -- replay tests/replays/brickbreak/play-1.json
node tools/separation-guard.mjs --check
git ls-files games/brickbreak | grep -v "\.json$\|\.md$\|\.png$"   (must print nothing)
```
