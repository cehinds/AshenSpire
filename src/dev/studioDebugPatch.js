// Live edits, the game's half: one message changes a running fight. A record change swaps a
// definition in the fight's registries (built the game's own way from what Studio authored); a
// live change sets a fighter's value. Both wait for a safe point. Nothing here names a card.
import protocol from './studioDebugProtocol.json' with { type: 'json' };
import { ReplaceRegistryRecord } from '../model/registries.js';
import { ValueAt } from './studioDebugPath.js';

const { patch, watch } = protocol;
const { toGame, toStudio } = patch;
const FIRST = 0;
const NO_ITEMS = 0;
const ONE = 1;

function fighters(combat)
{
    const player = ValueAt(combat, watch.snapshot.player.path);
    const enemies = ValueAt(combat, watch.snapshot.enemies.path) ?? [];
    return [...(player ? [player] : []), ...enemies];
}

function splitPath(path)
{
    const at = String(path).lastIndexOf(patch.live.separator);
    return {
        fighterId: String(path).slice(FIRST, at),
        field: String(path).slice(at + ONE),
    };
}

function applyLive(combat, change)
{
    const { fighterId, field } = splitPath(change.path);
    if (!patch.live.fields.includes(field))
    {
        return { reason: patch.reasons.unknownField };
    }
    const fighter = fighters(combat).find((candidate) => candidate.id === fighterId);
    if (!fighter)
    {
        return { reason: patch.reasons.unknownFighter };
    }
    fighter[field] = change.value;
    return null;
}

function recordChanges(changes, kind)
{
    return changes.filter((change) => change.kind === patch.kinds.record
        && change.record === kind);
}

function applyRecords(combat, builders, changes)
{
    const failures = [];
    Object.entries(patch.records).filter(([kind]) => kind[FIRST] !== '$').forEach(([kind, spec]) =>
    {
        const wanted = recordChanges(changes, kind);
        if (wanted.length === NO_ITEMS)
        {
            return;
        }
        const build = builders?.[spec.builder];
        if (!build)
        {
            wanted.forEach((change) => failures.push({
                change,
                reason: patch.reasons.noBuilder,
            }));
            return;
        }
        const built = build(wanted.map((change) => change.value));
        wanted.forEach((change) =>
        {
            const definition = built[spec.registry]?.get(change.id);
            if (!definition)
            {
                failures.push({
                    change,
                    reason: patch.reasons.notBuilt,
                });
                return;
            }
            ReplaceRegistryRecord(combat.registries, spec.registry, definition);
        });
    });
    return failures;
}

function applyAll(combat, builders, changes)
{
    const failures = applyRecords(combat, builders, changes);
    changes.filter((change) => change.kind === patch.kinds.live).forEach((change) =>
    {
        const failure = applyLive(combat, change);
        if (failure)
        {
            failures.push({
                change,
                ...failure,
            });
        }
    });
    return failures;
}

/** Sets live edits up. `combat()` is the fight now, `screenOf(combat)` the screen showing it. */
export function CreatePatcher({
    win,
    post,
    combat,
    screenOf,
    builders,
})
{
    function finish(request, failures)
    {
        const screen = screenOf(combat());
        screen?.Refresh?.();
        post(toStudio.result, {
            requestId: request.requestId,
            applied: request.changes.length - failures.length,
            failed: failures.map((failure) => (
                {
                    id: failure.change.id ?? failure.change.path,
                    reason: failure.reason,
                }
            )),
        });
    }

    function attempt(request, tries)
    {
        const fight = combat();
        if (!fight)
        {
            finish(request, request.changes.map((change) => (
                {
                    change,
                    reason: patch.reasons.noFight,
                }
            )));
            return;
        }
        const screen = screenOf(fight);
        if (screen && !screen.Ready() && !request.now)
        {
            if (tries >= patch.safePoint.maxTries)
            {
                finish(request, request.changes.map((change) => (
                    {
                        change,
                        reason: patch.reasons.timeout,
                    }
                )));
                return;
            }
            win.setTimeout(() => attempt(request, tries + ONE), patch.safePoint.retryMs);
            return;
        }
        finish(request, applyAll(fight, builders, request.changes));
    }

    return {
        handlers: {
            [toGame.apply]: (payload) => attempt({
                requestId: payload?.requestId,
                changes: Array.isArray(payload?.changes)
                    ? payload.changes
                    : [],
                now: Boolean(payload?.now),
            }, NO_ITEMS),
        },
    };
}
