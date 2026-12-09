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
 * Turns device events into press and release edges; the host makes repeats on ticks.
 * @param {object} inputMap The game's input section.
 * @param {EventTarget} target Element to listen on.
 * @returns {{ Drain: () => object[], Held: () => Set<string>, Dispose: () => void }} Input edges.
 */
export function CreateInputAdapter(inputMap, target)
{
    const keyToAction = buildKeyIndex(inputMap.actions);
    const edges = [];
    const held = new Set();

    const onKeyDown = keyEvent =>
    {
        const actionName = keyToAction.get(keyEvent.code);

        if (!actionName || keyEvent.repeat)
        {
            return;
        }

        keyEvent.preventDefault();
        held.add(actionName);
        edges.push({ action: actionName, edge: EDGE_PRESS });
    };

    const onKeyUp = keyEvent =>
    {
        const actionName = keyToAction.get(keyEvent.code);

        if (!actionName)
        {
            return;
        }

        held.delete(actionName);
        edges.push({ action: actionName, edge: EDGE_RELEASE });
    };

    target.addEventListener(
        'keydown',
        onKeyDown,
    );
    target.addEventListener(
        'keyup',
        onKeyUp,
    );

    return {
        Drain: () => edges.splice(0),
        Held: () => new Set(held),
        Dispose: () => removeListeners(
            target,
            onKeyDown,
            onKeyUp,
        ),
    };
}
```

The host drains the edges once per tick (or per frame for turn games) and dispatches the command on
each press. OS key-repeat events are ignored (`keyEvent.repeat`). For an action with `repeat`, the host
counts ticks while it is in `Held()` and fires again after `delayMs`, then every `everyMs`, converted
to ticks with `dtMs`. A release clears the count, and `blur` releases every held action.
Headless scripts send the same press and release edges, so a held key behaves the same on every machine.

### Steps

1. `engine/contracts/input.schema.json`; validate `game.json` input on load.
2. Write the adapter (keyboard, pointer, touch, gamepad polling) + tests with fake events: a held key
   with OS repeats fires exactly as the tick-based `repeat` settings say, and a release stops it.
3. Rebinding: command `settings.rebind { action, key }` writes through the storage adapter.
4. Move AshenSpire bindings from `src/ui/screens/controls.js` into `games/ashenspire/game.json`, one screen
   at a time behind `host.input`.
5. Ratchet: count files in `src/` with `addEventListener('keydown'` or `'pointerdown'` (49 today); it only goes down.

### Acceptance

```
node --test engine/host/web
```
