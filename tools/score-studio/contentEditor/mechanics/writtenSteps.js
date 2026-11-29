// The save steps Write step wrote in this edit session, each as generated.
// The panel tells an untouched step from an edited one; this stays in memory, never in JSON.
import {
    DropStep,
    FeatureSteps,
    SameEnds,
    StepForChange,
    WriteStep,
} from './modelChange.js';

const KEY_JOINER = '#';

function sameJson(first, second)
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

    Record(context, step)
    {
        this.generated.set(this.Key(context), structuredClone(step));
    }

    CurrentStep({
        feature,
        change,
        templates,
        scope,
    })
    {
        const step = StepForChange(change, scope);
        return FeatureSteps(feature, templates)
            .find((found) => SameEnds(found, step));
    }

    // Forgets a written step that is gone from the file, so the same edit offers Write step again.
    // Revert, a reload or a hand delete removes it.
    Prune(context)
    {
        if (this.Has(context) && !this.CurrentStep(context))
        {
            this.generated.delete(this.Key(context));
        }
    }

    // True while the written step is exactly as Write step generated it, every key included.
    Untouched(context)
    {
        const current = this.CurrentStep(context);
        return this.Has(context)
            && Boolean(current)
            && sameJson(current, this.generated.get(this.Key(context)));
    }

    HandEdited(context)
    {
        return this.Has(context) && !this.Untouched(context);
    }

    // True when the edit now asks for other ops than the written step was generated with.
    Stale(context)
    {
        return this.Has(context)
            && !sameJson(context.change.ops, this.generated.get(this.Key(context)).ops);
    }

    // Writes the current edit's step, whole.
    // It replaces only a step this session wrote, never one already in the file.
    Write(context)
    {
        const {
            feature,
            change,
            templates,
            scope,
        } = context;
        const step = StepForChange(change, scope);
        if (!this.Has(context) && this.CurrentStep(context))
        {
            return null;
        }
        WriteStep(
            feature,
            step,
            templates,
        );
        this.Record(context, step);
        return step;
    }

    // Takes an untouched written step back out and puts the saved modelVersion back.
    Remove(context)
    {
        const {
            feature,
            change,
            saved,
            templates,
            scope,
        } = context;
        const step = StepForChange(change, scope);
        DropStep(
            feature,
            step,
            saved,
            templates,
        );
        this.generated.delete(this.Key(context));
        return step;
    }
}
