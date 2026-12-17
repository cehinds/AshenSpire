# MG-F7.2 Web host adapters

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Adapter contracts: `render(viewModel)`, `storage.get/set/list/remove`, `audio.play(cueId)`.
- AC2 The storage ratchet counts direct `localStorage` use in `src/`; it only goes down (27 files today).
- AC3 Two renderers exist: DOM (JSON screens per ADR-002) and canvas (grid/sprite).

Model: Sonnet. Sessions: 4–6. Switches: `host.render.<screen>`, `host.storage`.

### Design

```
engine/host/web/
    host.mjs            CreateWebHost(gameBuild, environment) → { Start, Stop }
    clock.mjs           fixed-step loop: accumulates frame time, calls runtime.tick(n)
    render-dom.mjs      RenderDom(viewModel, root): JSON screens → DOM (per ADR-002)
    render-canvas.mjs   RenderCanvas(viewModel, canvas): grid + sprites
    storage.mjs         CreateStorage(gameId): get/set/list/remove, namespaced "<gameId>:<key>"
    audio.mjs           PlayCue(cueId) from the game's audio catalog
```

Fixed-step loop:

```js
/**
 * Runs the game at a fixed step regardless of frame rate.
 * @param {Runtime} runtime The game runtime.
 * @param {{ stepMs: number, maxCatchUpTicks: number }} timing Tick length and catch-up cap from settings.
 * @param {(state: object) => void} onFrame Render callback.
 * @returns {{ Stop: () => void }} Loop handle.
 */
export function StartFixedLoop(runtime, timing, onFrame)
{
    let leftoverMs = 0;
    let lastFrameAt = performance.now();
    let isRunning = true;

    const frame = frameAt =>
    {
        if (!isRunning)
        {
            return;
        }

        leftoverMs += frameAt - lastFrameAt;
        lastFrameAt = frameAt;

        const dueSteps = Math.floor(leftoverMs / timing.stepMs);
        const steps = Math.min(
            dueSteps,
            timing.maxCatchUpTicks,
        );
        const isBehind = dueSteps > steps;

        leftoverMs = isBehind
            ? 0
            : leftoverMs - steps * timing.stepMs;

        runtime.Advance(steps);
        onFrame(runtime.State());

        requestAnimationFrame(frame);
    };

    requestAnimationFrame(frame);

    return { Stop: () => { isRunning = false; } };
}
```

(`performance.now` is allowed here: this file is on the `rules-purity` adapter list.)

Suspension: a gap longer than `maxCatchUpTicks` (host settings) is dropped, not replayed, so a tab
that wakes after an hour runs at most that many ticks. The host also pauses the loop on
`visibilitychange` to hidden, and restarts it with a fresh `lastFrameAt` when visible.
Real-time games enter a pause scene when hidden, so nothing plays on unattended.

### Steps

1. `clock.mjs` + test with a fake rAF, including a one-hour gap: it advances at most
   `maxCatchUpTicks` ticks and keeps no leftover.
2. `storage.mjs`: wrap `localStorage`; keys namespaced by game. List AshenSpire's current keys
   (`git grep -n "localStorage" src`) and map them in `games/ashenspire/storageKeys.json` so old saves are found.
3. `render-canvas.mjs`: draws a grid view model `{ cells, palette, cellSize }` and sprite list. Enough for Brick Break and Block Drop.
4. `render-dom.mjs`: renders `games/<id>/ui/screens/<id>.json` using `engine/ui/components`. Start with `title` and `gameOver`.
5. `host.mjs`: load build → switches → runtime → input adapter → clock → renderer by scene `view`.
6. Storage ratchet: direct `localStorage` files in `src/` (27 today) only go down.

### Acceptance

```
node --test engine/host/web
npm run play
```
