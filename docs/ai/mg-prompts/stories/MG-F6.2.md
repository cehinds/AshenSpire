# MG-F6.2 Thin web boot

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `src/main.js` ≤ 150 lines: load the game build, create the host, enter the entry scene.
- AC2 The 184 imports move behind scene views and module hooks.

Model: Sonnet (grouping), Haiku (moves). Sessions: 6–10. Switch: `boot.<group>` (`main` | `scene`).

### Goal

`src/main.js` goes from 3,386 lines and 184 imports to ≤ 150 lines of host boot.

### Steps

1. Read `src/main.js` imports and top-level functions. Group them by scene and write the table into the PR:
   `| Group | Scene | Functions | Imports |`. Expected groups: boot art, title/profile, map, combat, reward,
   rest/revisit, level-up/progression, settings/display, receipts/run completion.
2. For each group (smallest first), one PR:
   - Create `games/ashenspire/views/<scene>View.js` exporting `{ Mount, Update, Unmount }`.
   - Move the group's functions there unchanged. `main.js` calls the view when `boot.<group>` = `scene`, and the
     old code when `main`.
   - Run the scene parity test and the browser tests touching that scene.
3. When all groups are `scene` in `release` for one release, a cleanup slice deletes the old code from `main.js`.

### Pseudocode for the final `main.js`

```js
import { CreateWebHost } from '../engine/host/web/host.mjs';
import { ReadEnvironment } from '../engine/host/web/environment.mjs';

const environment = ReadEnvironment();
const host = await CreateWebHost(
    'ashenspire',
    environment,
);

await host.Start();
```

### Traps

- Order of side effects matters (art loading, settings, music). Keep the order exactly; write it down per group.
