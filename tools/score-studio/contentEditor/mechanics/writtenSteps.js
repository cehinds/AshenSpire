// The save steps Write step wrote in this edit session and the ops it generated for each, so a
// step follows the edit until the owner changes it by hand. Kept in memory, never in the JSON.
import {
    DropStep,
    FeatureSteps,
    StepForChange,
    WriteStep,
} from './modelChange.js';

const KEY_JOINER = '#';
const PATH_PARAMS = [
    'path',
    'from',
    'to',
];

function sameOps(first, second)
{
    return JSON.stringify(first) === JSON.stringify(second);
}

function opPaths(op)
{
    return PATH_PARAMS.map((name) => op[name]).filter((path) => typeof path === 'string');
}

// The new ops that touch no path a hand op already sets, so a hand change is never run twice.
function freeOps(newOps, handOps)
{
    const taken = new Set(handOps.flatMap(opPaths));
    return newOps.filter((op) => !opPaths(op).some((path) => taken.has(path)));
}

// `ops` without the old generated ops, the new ones placed where the first old one stood.
function replaceGenerated(ops, oldOps, newOps)
{
    const left = oldOps.map((op) => JSON.stringify(op));
    let insertAt = -1;
    const kept = [];
    for (const op of ops)
    {
        const index = left.indexOf(JSON.stringify(op));
        if (index < 0)
        {
            kept.push(op);
            continue;
        }
        left.splice(index, 1);
        insertAt = insertAt < 0
            ? kept.length
            : insertAt;
    }
    const at = Math.max(insertAt, 0);
    return [
        ...kept.slice(0, at),
        ...freeOps(newOps, kept),
        ...kept.slice(at),
    ];
}

export class WrittenSteps
{
    constructor()
    {
        this.generated = new Map();
    }

    Key(file, change)
    {
        return `${file}${KEY_JOINER}${change.fromVersion}`;
    }

    Has(file, change)
    {
        return this.generated.has(this.Key(file, change));
    }

    Generated(file, change)
    {
        return this.generated.get(this.Key(file, change));
    }

    Record(file, change)
    {
        this.generated.set(this.Key(file, change), structuredClone(change.ops));
    }

    CurrentStep(feature, step, templates)
    {
        return FeatureSteps(feature, templates)
            .find((found) => found.from === step.from && found.to === step.to);
    }

    CurrentOps(feature, step, templates)
    {
        return this.CurrentStep(feature, step, templates)?.ops ?? [];
    }

    // Forgets a written step that is gone from the file (Revert, a reload, or a hand delete), so
    // the same edit offers Write step again.
    Prune({ file, feature, change, templates, scope })
    {
        const step = StepForChange(change, scope);
        if (this.Has(file, change) && !this.CurrentStep(feature, step, templates))
        {
            this.generated.delete(this.Key(file, change));
        }
    }

    // True when the owner changed a written step's ops since Write step last generated them.
    HandEdited({ file, feature, change, templates, scope })
    {
        if (!this.Has(file, change))
        {
            return false;
        }
        const step = StepForChange(change, scope);
        return !sameOps(this.CurrentOps(feature, step, templates), this.Generated(file, change));
    }

    // True when the edit now asks for other ops than the written step was generated with.
    Stale(file, change)
    {
        return this.Has(file, change) && !sameOps(change.ops, this.Generated(file, change));
    }

    // Rewrites an untouched written step to the current diff, or drops it once the edit is
    // undone. Returns true when the feature changed.
    Sync(context)
    {
        const { file, feature, change, saved, templates, scope } = context;
        this.Prune(context);
        if (!this.Has(file, change) || this.HandEdited(context))
        {
            return false;
        }
        const step = StepForChange(change, scope);
        if (!change.changed)
        {
            DropStep(feature, step, saved, templates);
            this.generated.delete(this.Key(file, change));
            return true;
        }
        if (!this.Stale(file, change))
        {
            return false;
        }
        WriteStep(feature, step, templates);
        this.Record(file, change);
        return true;
    }

    // Puts the current diff's ops in place of the ones last generated; hand ops keep their order.
    Rewrite({ file, feature, change, templates, scope })
    {
        const proposed = StepForChange(change, scope);
        const ops = replaceGenerated(
            this.CurrentOps(feature, proposed, templates),
            this.Generated(file, change),
            change.ops,
        );
        const step = {
            ...proposed,
            ops,
        };
        WriteStep(feature, step, templates);
        this.Record(file, change);
        return step;
    }
}
