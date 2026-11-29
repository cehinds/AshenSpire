// The save steps Write step wrote in this edit session and the ops it generated for each, so the
// panel can tell an untouched step from one the owner edited. Kept in memory, never in the JSON.
import {
    DropStep,
    FeatureSteps,
    StepForChange,
    WriteStep,
} from './modelChange.js';

const KEY_JOINER = '#';

function sameOps(first, second)
{
    return JSON.stringify(first) === JSON.stringify(second);
}

export class WrittenSteps
{
    constructor()
    {
        this.generated = new Map();
    }

    Key({ file, change })
    {
        return `${file}${KEY_JOINER}${change.fromVersion}`;
    }

    Has(context)
    {
        return this.generated.has(this.Key(context));
    }

    Record(context)
    {
        this.generated.set(this.Key(context), structuredClone(context.change.ops));
    }

    CurrentStep({ feature, change, templates, scope })
    {
        const step = StepForChange(change, scope);
        return FeatureSteps(feature, templates)
            .find((found) => found.from === step.from && found.to === step.to);
    }

    // Forgets a written step that is gone from the file (Revert, a reload, or a hand delete), so
    // the same edit offers Write step again.
    Prune(context)
    {
        if (this.Has(context) && !this.CurrentStep(context))
        {
            this.generated.delete(this.Key(context));
        }
    }

    // True while the written step still holds exactly the ops Write step generated.
    Untouched(context)
    {
        const current = this.CurrentStep(context);
        return this.Has(context)
            && Boolean(current)
            && sameOps(current.ops, this.generated.get(this.Key(context)));
    }

    HandEdited(context)
    {
        return this.Has(context) && !this.Untouched(context);
    }

    // True when the edit now asks for other ops than the written step was generated with.
    Stale(context)
    {
        return this.Has(context)
            && !sameOps(context.change.ops, this.generated.get(this.Key(context)));
    }

    // Writes the current edit's step, whole, in place of any step with the same from and to.
    Write(context)
    {
        const { feature, change, templates, scope } = context;
        const step = StepForChange(change, scope);
        WriteStep(feature, step, templates);
        this.Record(context);
        return step;
    }

    // Takes an untouched written step back out and puts the saved modelVersion back.
    Remove(context)
    {
        const { feature, change, saved, templates, scope } = context;
        const step = StepForChange(change, scope);
        DropStep(feature, step, saved, templates);
        this.generated.delete(this.Key(context));
        return step;
    }
}
