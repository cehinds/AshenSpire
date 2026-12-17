// Live edits, the game's half: one message changes a running fight. A record change swaps a
// definition in the fight's registries (built the game's own way from what Studio authored); a
// live change sets a fighter's value. Both wait for a safe point. Nothing here names a card.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import { SetDebugRecord } from '../model/debugOverlay.js';
import { applyHeal, applyLoseHp } from '../engine/actions.js';
import { SettleQueue } from '../engine/combat.js';
import { getCap } from '../engine/statuses.js';
import { deepFreeze, ReplaceRegistryRecord } from '../model/registries.js';
import { SetLiveSpriteRigOverrides } from '../model/spriteRigOverrides.js';
import { SetLiveBackdropOverrides } from '../model/combatBackdropOverrides.js';
import { SetStudioPaintedEquipmentOverride } from '../model/combatWeaponPresentation.js';
import { ValueAt } from './studioDebugPath.js';
import '../ui/liveOverlayBrowserHost.js';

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

function capOf(combat, fighter, field)
{
    const capField = patch.live.caps[field];
    if (capField)
    {
        return fighter[capField];
    }
    return field === patch.live.blockField
        ? getCap(combat, fighter, patch.live.blockCapKey)
        : null;
}

function clamped(combat, fighter, field, value)
{
    const cap = capOf(combat, fighter, field);
    return Math.max(
        NO_ITEMS,
        cap === null || cap === undefined
            ? value
            : Math.min(value, cap),
    );
}

// A fighter's HP changes through the engine's own loss and heal, so death and events are normal.
function setHp(combat, fighter, target)
{
    if (target === NO_ITEMS)
    {
        return { reason: patch.reasons.zeroHp };
    }
    if (target < fighter.hp)
    {
        applyLoseHp(combat, fighter, fighter.hp - target, patch.live.cause);
        return null;
    }
    applyHeal(combat, fighter, target - fighter.hp);
    return null;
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
    if (!Number.isInteger(change.value))
    {
        return { reason: patch.reasons.notInteger };
    }
    if (!fighter.alive)
    {
        return { reason: patch.reasons.fighterDown };
    }
    const value = clamped(combat, fighter, field, change.value);
    if (field === patch.live.hpField)
    {
        return setHp(combat, fighter, value);
    }
    fighter[field] = value;
    return null;
}

function pathMatches(pattern, path)
{
    const left = pattern.split(patch.live.separator);
    const right = path.split(patch.live.separator);
    return left.length === right.length
        && left.every((part, at) => part === '*' || part === right[at]);
}

function valueProblem(rule, value, definition)
{
    if (rule.type === 'number')
    {
        const ok = Number.isInteger(value) && value >= rule.min && value <= rule.max;
        return ok
            ? null
            : patch.reasons.badValue;
    }
    const moves = definition?.[rule.movesPath] ?? {};
    const known = Array.isArray(value)
        && value.every((move) => typeof move === 'string' && Object.hasOwn(moves, move));
    return known
        ? null
        : patch.reasons.badValue;
}

// A reserve move must be unlocked by a phase, and a phase may unlock only reserve moves: the rule
// the character sheets enforce, so a live edit cannot describe a boss that Keep could not save.
function reserveProblem(definition, rule)
{
    const moves = definition?.[rule.movesPath] ?? {};
    const locked = new Set(
        Object.keys(moves).filter((id) => moves[id]?.[rule.lockedFlag] === true),
    );
    const unlocked = new Set((definition?.[rule.phasesPath] ?? [])
        .flatMap((phase) => phase?.[rule.unlockField] ?? []));
    const allUnlocked = [...locked].every((id) => unlocked.has(id));
    const onlyLocked = [...unlocked].every((id) => locked.has(id));
    return allUnlocked && onlyLocked
        ? null
        : patch.reasons.reserveRule;
}

// The definition with one field set (the field must exist): a clone, so the registry's own stays
// whole.
function withField(definition, path, value)
{
    const next = structuredClone(definition);
    const parts = path.split(patch.live.separator);
    const last = parts.pop();
    const holder = parts.reduce((node, part) => node?.[part], next);
    if (holder === undefined || holder === null || !Object.hasOwn(holder, last))
    {
        return null;
    }
    holder[last] = value;
    return next;
}

function applyDef(combat, change)
{
    const spec = Object.hasOwn(patch.defs, change.registry)
        ? patch.defs[change.registry]
        : null;
    if (!spec || !spec.paths.some((pattern) => pathMatches(pattern, String(change.path))))
    {
        return { reason: patch.reasons.unknownField };
    }
    const registry = combat.registries[spec.registry];
    if (!registry.has(change.id))
    {
        return { reason: patch.reasons.notBuilt };
    }
    const definition = registry.get(change.id);
    const field = String(change.path).split(patch.live.separator).at(-1);
    const problem = valueProblem(spec.fields[field], change.value, definition);
    if (problem)
    {
        return { reason: problem };
    }
    const next = withField(definition, String(change.path), change.value);
    if (!next)
    {
        return { reason: patch.reasons.unknownField };
    }
    const reserve = spec.reserve ? reserveProblem(next, spec.reserve) : null;
    if (reserve)
    {
        return { reason: reserve };
    }
    ReplaceRegistryRecord(combat.registries, spec.registry, next);
    return null;
}

function recordChanges(changes, kind)
{
    return changes.filter((change) =>
        change.kind === patch.kinds.record
        && change.record === kind
    );
}

// A fight under a game profile reads its cards from the profile's content. The profile is hashed
// and
// saved, so the authored record is laid over it in a debug-only overlay instead
// (model/debugOverlay.js).
export function ReplaceProfileRecord(combat, section, record)
{
    if (!Array.isArray(combat.gameProfile?.content?.[section]))
    {
        return false;
    }
    SetDebugRecord(combat.registries, section, deepFreeze(structuredClone(record)));
    return true;
}

function kindSpecs()
{
    return Object.entries(patch.records).filter(([kind]) => kind[FIRST] !== '$');
}

function applyRecords(combat, builders, changes)
{
    const failures = [];
    kindSpecs().forEach(([kind, spec]) =>
    {
        const wanted = recordChanges(changes, kind);
        const built = wanted.length > NO_ITEMS && builders?.[spec.builder]
            ? builders[spec.builder](wanted.map((change) => change.value))
            : null;
        wanted.forEach((change) =>
        {
            const inProfile = ReplaceProfileRecord(combat, spec.profileSection, change.value);
            const definition = built?.[spec.registry]?.get(change.id);
            if (definition)
            {
                ReplaceRegistryRecord(combat.registries, spec.registry, definition);
            }
            if (!definition && !inProfile)
            {
                failures.push({
                    change,
                    reason: built
                        ? patch.reasons.notBuilt
                        : patch.reasons.noBuilder,
                });
            }
        });
    });
    return failures;
}

// What a value change replaces, read just before it applies: the value Revert all must put back,
// whatever happened to the field since Studio sent the edit.
function valueBefore(combat, change)
{
    if (change.kind === patch.kinds.live)
    {
        const { fighterId, field } = splitPath(change.path);
        return fighters(combat).find((candidate) => candidate.id === fighterId)?.[field];
    }
    const spec = Object.hasOwn(patch.defs, change.registry)
        ? patch.defs[change.registry]
        : null;
    const definition = spec
        ? combat.registries[spec.registry]?.get(change.id)
        : null;
    return String(change.path).split(patch.live.separator)
        .reduce((node, part) => node?.[part], definition);
}

// Installs the record and definition changes on `context` (a combat, or just the registries and
// game profile a fight is about to be built from): the one path a replay's baselines and a live
// edit both take.
function installDefinitions(context, builders, changes, remember = () => null)
{
    const failures = applyRecords(context, builders, changes);
    changes.filter((change) => change.kind === patch.kinds.def).forEach((change) =>
    {
        remember(change);
        const failure = applyDef(context, change);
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

/** Installs a replay's baselines before the fight is built; returns the changes that failed. */
export function InstallBaselines({ registries, gameProfile }, builders, changes)
{
    return installDefinitions(
        {
            registries,
            gameProfile,
        },
        builders,
        changes,
    );
}

function applyVisualOverrides(changes)
{
    changes.filter((change) => change.kind === patch.kinds.spriteRig).forEach((change) =>
    {
        if (change.value && typeof change.value === 'object')
        {
            SetLiveSpriteRigOverrides(change.value);
        }
        if (change.usePaintedEquipment !== undefined)
        {
            SetStudioPaintedEquipmentOverride(Boolean(change.usePaintedEquipment));
        }
    });
    changes.filter((change) => change.kind === patch.kinds.backdrop).forEach((change) =>
    {
        if (change.value && typeof change.value === 'object')
        {
            SetLiveBackdropOverrides(change.value);
        }
    });
}

function applyAll(combat, builders, changes, notes = [], befores = new Map())
{
    const queuedBefore = combat.queue.length;
    const remember = (change) => befores.set(change, valueBefore(combat, change));
    const failures = installDefinitions(combat, builders, changes, remember);
    changes.filter((change) => change.kind === patch.kinds.live).forEach((change) =>
    {
        remember(change);
        const failure = applyLive(combat, change);
        if (failure)
        {
            failures.push({
                change,
                ...failure,
            });
        }
    });
    applyVisualOverrides(changes);
    const deferred = !SettleQueue(combat, queuedBefore) && combat.queue.length > queuedBefore;
    if (deferred)
    {
        notes.push(patch.reasons.waitingOnChoice);
    }
    return failures;
}

/** Sets live edits up. `combat()` is the fight now, `screenOf(combat)` the screen showing it. */
export function CreatePatcher({
    win,
    post,
    combat,
    screenOf,
    builders,
    applied,
    commandCount = () => FIRST,
})
{
    let sequenceFight = null;
    let sequence = NO_ITEMS;
    // Requests Studio took back (Revert all): one still waiting for a safe point is refused.
    const cancelledIds = new Set();

    // The order edits really applied in, counted per fight: Studio journals them in this order.
    function nextSequence()
    {
        const fight = combat();
        if (fight !== sequenceFight)
        {
            sequenceFight = fight;
            sequence = NO_ITEMS;
        }
        sequence += ONE;
        return sequence;
    }

    function finish(request, failures, notes = [], befores = new Map())
    {
        const screen = screenOf(combat());
        screen?.Refresh?.();
        applied?.();
        const appliedCount = request.changes.length - failures.length;
        post(toStudio.result, {
            requestId: request.requestId,
            // Where in the fight the edit really applied: a deferred one lands after later plays.
            at: commandCount(),
            // Only an edit that changed something takes a number, so a replay numbers alike.
            sequence: appliedCount > NO_ITEMS
                ? nextSequence()
                : null,
            deferred: notes[FIRST] ?? null,
            applied: appliedCount,
            // Per change, the value the game held just before it applied (null for a record).
            befores: request.changes.map((change) => befores.get(change) ?? null),
            failed: failures.map((failure) => (
                {
                    id: failure.change.id ?? failure.change.path,
                    index: request.changes.indexOf(failure.change),
                    reason: failure.reason,
                }
            )),
        });
    }

    function attempt(request, tries)
    {
        const fight = combat();
        // A retry belongs to the fight the edit was made in; a rewound or restarted one is not it.
        const cancelled = cancelledIds.delete(request.requestId);
        if (cancelled || (fight && request.fight && fight !== request.fight))
        {
            finish(
                request,
                request.changes.map((change) => (
                    {
                        change,
                        reason: patch.reasons.replaced,
                    }
                )),
            );
            return;
        }
        if (!fight)
        {
            const visualOnly = request.changes.length > NO_ITEMS && request.changes.every((change) =>
                change.kind === patch.kinds.spriteRig || change.kind === patch.kinds.backdrop);
            if (visualOnly)
            {
                applyVisualOverrides(request.changes);
                finish(request, []);
                return;
            }
            finish(
                request,
                request.changes.map((change) => (
                    {
                        change,
                        reason: patch.reasons.noFight,
                    }
                )),
            );
            return;
        }
        const screen = screenOf(fight);
        if (screen && !screen.Ready() && !request.now)
        {
            if (tries >= patch.safePoint.maxTries)
            {
                finish(
                    request,
                    request.changes.map((change) => (
                        {
                            change,
                            reason: patch.reasons.timeout,
                        }
                    )),
                );
                return;
            }
            win.setTimeout(() => attempt(request, tries + ONE), patch.safePoint.retryMs);
            return;
        }
        const notes = [];
        const befores = new Map();
        const failures = applyAll(fight, builders, request.changes, notes, befores);
        finish(request, failures, notes, befores);
    }

    return {
        // The next number in the fight's apply order, taken by a debug action that worked too.
        TakeSequence: nextSequence,
        // Applies changes at once, for a replay that is already at a safe point; returns the
        // failures. It takes an apply number like any other edit, so a later send sorts after.
        Apply(changes)
        {
            const fight = combat();
            const failures = fight
                ? applyAll(fight, builders, changes)
                : [];
            if (fight && failures.length < changes.length)
            {
                nextSequence();
            }
            screenOf(fight)?.Refresh?.();
            applied?.();
            return failures;
        },
        handlers: {
            [toGame.cancel]: (payload) =>
                (payload?.requestIds ?? []).forEach((id) => cancelledIds.add(id)),
            [toGame.apply]: (payload) =>
                attempt({
                    requestId: payload?.requestId,
                    fight: combat(),
                    changes: Array.isArray(payload?.changes)
                        ? payload.changes
                        : [],
                    now: Boolean(payload?.now),
                }, NO_ITEMS),
        },
    };
}
