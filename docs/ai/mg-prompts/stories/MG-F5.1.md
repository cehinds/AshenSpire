# MG-F5.1 Input map as data

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `game.json` → `input: { actions: { moveLeft: { keys: [...], touch: ..., command: "..." } } }` validated by `engine/contracts/input.schema.json`.
- AC2 The web host adapter converts device events to actions; the headless host takes them from scripts.
- AC3 Rebinding is a settings command and persists through the storage adapter.
- AC4 The input ratchet counts direct `keydown`/`pointerdown` listeners in `src/`; it only goes down (49 files today).

Model: Sonnet (host part); Haiku (moving bindings). Sessions: 3. Switch: `host.input` (`listeners` | `actionMap`).

### Design

`game.json` → `input`:

```json
{
    "actions": {
        "moveLeft": {
            "keys": ["ArrowLeft", "KeyA"],
            "gamepad": ["dpadLeft"],
            "repeat": { "delayMs": 170, "everyMs": 50 },
            "command": "piece.move",
            "params": { "dx": -1 }
        },
        "confirm": {
            "keys": ["Enter", "Space"],
            "pointer": "primaryTap",
            "command": "ui.confirm"
        }
    }
}
```

Web adapter `engine/host/web/input.mjs`:

```js
/**
 * Turns device events into queued game actions.
 * @param {object} inputMap The game's input section.
 * @param {EventTarget} target Element to listen on.
 * @returns {{ Drain: () => string[], Dispose: () => void }} Action queue.
 */
export function CreateInputAdapter(inputMap, target)
{
    const keyToAction = buildKeyIndex(inputMap.actions);
    const queue = [];

    const onKeyDown = keyEvent =>
    {
        const actionName = keyToAction.get(keyEvent.code);

        if (!actionName)
        {
            return;
        }

        keyEvent.preventDefault();
        queue.push(actionName);
    };

    target.addEventListener(
        'keydown',
        onKeyDown,
    );

    return {
        Drain: () => queue.splice(0),
        Dispose: () => target.removeEventListener(
            'keydown',
            onKeyDown,
        ),
    };
}
```

The host drains the queue once per tick (or per frame for turn games) and dispatches each action's command.
Key repeat runs on ticks, not on the OS key-repeat rate.

### Steps

1. `engine/contracts/input.schema.json`; validate `game.json` input on load.
2. Write the adapter (keyboard, pointer, touch, gamepad polling) + tests with fake events.
3. Rebinding: command `settings.rebind { action, key }` writes through the storage adapter.
4. Move AshenSpire bindings from `src/ui/screens/controls.js` into `games/ashenspire/game.json`, one screen
   at a time behind `host.input`.
5. Ratchet: count files in `src/` with `addEventListener('keydown'` or `'pointerdown'` (49 today); it only goes down.

### Acceptance

```
node --test engine/host/web
```
