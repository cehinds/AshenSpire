# MG-F0.1 Separation guard covers the real engine

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `node tools/separation-guard.mjs --check` passes on `dev`.
- AC2 Scopes include `src/engine` and `src/model`, each with a recorded shrink-only baseline.
- AC3 `forbiddenIds` includes the class ids `reaver`, `starseer`, `rogue`, `warden`, `herald`; the baseline records current hits.
- AC4 Studio and `engine/` scopes report the lowered totals after the sprite fix.

Model: Sonnet for the seam (task .1); Haiku for moving files (task .1b, one folder per session). Sessions: 4–6.
Switch: none.

### Goal

`node tools/separation-guard.mjs --check` passes. The guard also scans `src/engine` and `src/model`.

### Facts (measured 2026-12-08)

- 52 Studio files fail (re-measured on `d53d11b`): 17 in `workspace/character`, 11 in `contentEditor`,
  9 in `studio/`, 4 in `sprites`, 4 in `inspector`, 3 in `backdrops`, 2 in `playDebug`, 2 in `kit`.
- `forbiddenIds.sources` already reads class ids from `content/source/classes.json` (AC3 source exists).
- `forbiddenImports.allowedAdapters` names `games/ashenspire/studio/adapter.js`, which does not exist.
  Either create the seam there or remove that entry.
- `tools/serve.mjs` already serves the `/__content/` API (`tools/score-studio/contentEditor/contentApi.json`).
- Most hits are **imports** of `content/`, `src/` or `games/` paths, for example in
  `tools/score-studio/studio/workspace/sprites/spriteCatalogModel.js`:
  `import classesData from '../../../../../content/source/classes.json'`.

### Design (decided): the game-content seam

Studio never imports game files. It asks the local server for content by **kind**.

```
tools/serve.mjs                         adds GET /__content/game and /__content/kind/<kind>
games/ashenspire/studio/contentMap.json kind → file path (outside the Studio guard scope)
tools/score-studio/studio/gameSource.js LoadGameContent(kind) → Promise<object>
```

`contentMap.json`:

```json
{
    "classes": "content/source/classes.json",
    "equipmentAnimations": "content/config/ui/presentation/equipmentAnimations.json",
    "enemyExpansion": "src/content/enemyExpansion.js#enemyExpansion"
}
```

(`file#export` means: import the JS module and take that named export.)

`gameSource.js`:

```js
const contentCache = new Map();

/**
 * Loads one kind of game content through the local server.
 * @param {string} kind Content kind named in the game's contentMap.json.
 * @returns {Promise<object>} The content.
 */
export async function LoadGameContent(kind)
{
    if (contentCache.has(kind))
    {
        return contentCache.get(kind);
    }

    const response = await fetch(`${GAME_CONTENT_ROUTE}${encodeURIComponent(kind)}`);

    if (!response.ok)
    {
        throw new Error(`Game content "${kind}" failed: ${response.status}`);
    }

    const content = await response.json();
    contentCache.set(
        kind,
        content,
    );

    return content;
}
```

`GAME_CONTENT_ROUTE` comes from Studio `appsettings.json` → `gameContentRoute`.
Pure helpers (like `FillTemplate` from `src/model/textTemplate.js`) that are not game content
move to `engine/core/text/` and are imported from there.

### Steps

1. Add the two routes to the existing `/__content/` API (route names in `contentApi.json` → `routes`).
   The game id comes from the server's config, not from Studio.
   Only kinds listed in `contentMap.json` are served; any other kind returns 404.
2. Write `gameSource.js` + a test with a fake `fetch`.
3. Move one folder per commit, smallest first: `kit`, `playDebug`, `backdrops`, `inspector`,
   `sprites`, `studio/`, `contentEditor`, `workspace/character`. For each file:
   - Replace each static game import with `await LoadGameContent('<kind>')` in the function that
     needs it (an init or load function). Add the kind to `contentMap.json`.
   - If the code ran at module top level, move it into an `async` init the panel already calls.
   - Run that panel's existing browser test, or open it in Studio and check it loads.
4. When the guard check passes: add two scopes to `tools/separation-guard.json`:

   ```json
   { "id": "src-engine", "roots": ["src/engine"], "extensions": [".js"], "skip": [] },
   { "id": "src-model", "roots": ["src/model"], "extensions": [".js"], "skip": [] }
   ```

   The class-ids source already exists in `forbiddenIds.sources`; check that it applies to the new scopes.
5. Run `npm run separation:register` to record the new baselines (this only lowers or adds scopes).
6. Add a CI step running `node tools/separation-guard.mjs --check`.

### Acceptance commands

```
node tools/separation-guard.mjs --check
node --test tests/separation-guard.test.mjs
npm run test:studio:workflows
```

### Traps

- Top-level `await` in a Studio module can stall boot. Load inside the panel's existing init.
- Don't add the game id to any file under `tools/score-studio`. That is itself a guard hit.
