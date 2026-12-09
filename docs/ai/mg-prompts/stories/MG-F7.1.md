# MG-F7.1 Headless host

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 `node engine/host/headless.mjs run <game> <script.json> [--seed N] [--out state.json]`.
- AC2 The script is a list of `{ command | action | tick }` steps; output is the final state, the event log and the state hash.
- AC3 Exit code is non-zero when any step fails validation.

Model: Sonnet. Sessions: 2–3. Switch: none (new tool).

### Design

`node engine/host/headless.mjs run <gameId> <script.json> [--seed N] [--out file] [--confirm id]`

Script (`engine/contracts/script.schema.json`):

```json
{
    "game": "brickbreak",
    "seed": 7,
    "steps": [
        { "command": "game.start", "params": {} },
        { "action": "moveLeft" },
        { "tick": 60 },
        { "expect": { "path": "globals.score", "equals": 0 } }
    ]
}
```

```js
/**
 * Runs a script against a game with no browser.
 * @param {string} gameId Folder under games/.
 * @param {object} script Parsed script.
 * @returns {{ state: object, events: object[], hash: string, failures: string[] }} Run result.
 */
export function RunScript(gameId, script)
{
    const game = LoadGameBuild(gameId);
    const bus = CreateGameBus(
        game,
        script.seed,
    );
    const failures = [];

    for (const [stepIndex, step] of script.steps.entries())
    {
        const outcome = runStep(
            bus,
            step,
        );

        if (!outcome.ok)
        {
            failures.push(`step ${stepIndex}: ${outcome.error}`);
            break;
        }
    }

    return {
        state: bus.state,
        events: bus.eventLog,
        hash: HashState(bus.state),
        failures,
    };
}
```

- `action` steps go through the input map (MG-F5.1). Until that lands, reject them with "needs MG-F5.1".
- `expect` steps compare with `ReadPath` and fail the run on mismatch.
- Exit code 1 when `failures` is not empty.

### Steps

1. Schema, `RunScript`, CLI wrapper, `npm run game -- <args>` in `package.json`.
2. Write `tests/replays/ashenspire/one-card.json` and test with it: start a fight and play 1 card by command; the hash matches a stored one.

### Acceptance

```
node --test engine/host
npm run game -- run ashenspire tests/replays/ashenspire/one-card.json
```
