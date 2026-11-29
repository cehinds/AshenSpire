// The Saves panel under a Mechanics form: the model version, the steps old saves take, and a
// notice when an unsaved edit changed the saved model without a step.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { Button, El, Option } from '../dom.js';
import {
    DropStep,
    FeatureSteps,
    ModelChange,
    NeedsStep,
    PAIR_CHOICES,
    PairKey,
    ResolvedModel,
    StepForChange,
    WriteStep,
} from './modelChange.js';

const OP_KEY = 'op';
const WRITTEN_KEY_JOINER = '#';

// The ops of `ops` that are not in `generatedOps`, one match each: the ones the owner added.
function handOps(ops, generatedOps)
{
    const left = generatedOps.map((op) => JSON.stringify(op));
    return ops.filter((op) =>
    {
        const index = left.indexOf(JSON.stringify(op));
        if (index < 0)
        {
            return true;
        }
        left.splice(index, 1);
        return false;
    });
}

export class SavesPanel
{
    // `panels` is the FeaturePanels that draws this panel among the others.
    constructor(panels)
    {
        this.panels = panels;
        this.store = panels.store;
        this.config = panels.config;
        this.words = panels.ui.mechanics.saves;
        this.choices = {};
        // The ops Write step last generated per written step; never saved in the feature JSON.
        this.generated = new Map();
    }

    Words(key, words = {})
    {
        return FillTemplate(this.words.text[key], words);
    }

    Parent()
    {
        return this.store.Root(this.config.featureFiles.parent);
    }

    Templates()
    {
        return this.store.Root(this.config.featureFiles.templates) || {};
    }

    Scope()
    {
        return this.Parent()?.migrations?.defaultScope;
    }

    ChoicesFor(feature)
    {
        this.choices[feature.id] ??= {};
        return this.choices[feature.id];
    }

    Saved(entry)
    {
        return this.store.File(entry.file).SavedValue();
    }

    // The as-saved file of a new, never saved entry is null; it needs no step.
    Change(entry, feature)
    {
        return ModelChange({
            saved: this.Saved(entry),
            edited: feature,
            templates: this.Templates(),
            shapeKeys: this.Parent()?.runtimeHistory?.savedShapeKeys ?? [],
            choices: this.ChoicesFor(feature),
        });
    }

    NeedsStep(change, feature)
    {
        return NeedsStep(change, feature, {
            templates: this.Templates(),
            scope: this.Scope(),
        });
    }

    OpsText(ops)
    {
        if (ops.length === 0)
        {
            return this.Words('noOps');
        }
        const lines = ops.map((op) => FillTemplate(this.words.ops[op[OP_KEY]] ?? op[OP_KEY], op));
        return lines.join(this.words.text.opJoiner);
    }

    StepLine(step)
    {
        const words = {
            ...step,
            scope: step.scope ?? this.Scope(),
            count: (step.ops ?? []).length,
        };
        return this.panels.ValueLine(
            this.Words('stepLabel', words),
            this.Words('stepValue', words),
            this.OpsText(step.ops ?? []),
        );
    }

    PairSelect(feature, pair)
    {
        const options = Object.values(PAIR_CHOICES).map((choice) =>
        {
            return Option(this.words.choices[choice], choice);
        });
        const select = El('select', {
            className: this.panels.ui.classes.control,
            title: this.Words('pairTitle'),
        }, options);
        select.value = pair.choice;
        select.addEventListener('change', () =>
        {
            this.ChoicesFor(feature)[PairKey(pair.from, pair.to)] = select.value;
            this.panels.Update();
        });
        return select;
    }

    PairLine(feature, pair)
    {
        const children = [
            El('span', { text: this.Words('pairLabel', pair) }),
            this.PairSelect(feature, pair),
        ];
        return El('div', { className: this.panels.classes.panelLine }, children);
    }

    // The notice with its Write step button, label left and button right.
    NoticeRow(entry, step)
    {
        const children = [
            El('span', {
                className: this.panels.classes.warning,
                text: this.Words('needsStep'),
                title: this.OpsText(step.ops),
            }),
            Button(
                this.Words('writeButton'),
                this.panels.ui.classes.button,
                () => this.Write(entry),
                this.Words('writeButtonTitle'),
            ),
        ];
        const classNames = [
            this.panels.classes.panelLine,
            this.panels.classes.savesRow,
        ];
        return El('div', { className: classNames.join(' ') }, children);
    }

    NoticeLines(entry, feature, change)
    {
        return [
            this.NoticeRow(entry, StepForChange(change, this.Scope())),
            ...change.pairs.map((pair) => this.PairLine(feature, pair)),
        ];
    }

    // What a step cannot do by itself; shown until the edit is saved or undone, Write or not.
    HandWorkLines(change)
    {
        return change.handWork.map((item) =>
        {
            return this.panels.Line(
                FillTemplate(this.words.handWork[item.reason], item),
                this.panels.classes.warning,
            );
        });
    }

    WrittenKey(entry, change)
    {
        return `${entry.file}${WRITTEN_KEY_JOINER}${change.fromVersion}`;
    }

    // The written step's generated ops, then the ops the owner added to it by hand.
    SyncedStep(feature, change, key)
    {
        const proposed = StepForChange(change, this.Scope());
        const current = FeatureSteps(feature, this.Templates())
            .find((found) => found.from === proposed.from && found.to === proposed.to);
        return {
            ...proposed,
            ops: [
                ...change.ops,
                ...handOps(current?.ops ?? [], this.generated.get(key)),
            ],
            current,
        };
    }

    // The step Write step wrote in this edit follows the current diff: its generated ops are
    // rewritten when the edit changes, and the step goes when the edit is undone and none is left.
    SyncWritten(entry, feature, change)
    {
        const key = this.WrittenKey(entry, change);
        if (!this.generated.has(key))
        {
            return;
        }
        const { current, ...step } = this.SyncedStep(feature, change, key);
        if (step.ops.length === 0 && !change.changed)
        {
            DropStep(feature, step, this.Saved(entry), this.Templates());
            this.generated.delete(key);
            this.store.MarkChanged(entry.file);
            return;
        }
        this.generated.set(key, change.ops);
        if (JSON.stringify(current) === JSON.stringify(step))
        {
            return;
        }
        WriteStep(feature, step, this.Templates());
        this.store.MarkChanged(entry.file);
    }

    Lines(entry, feature)
    {
        this.SyncWritten(entry, feature, this.Change(entry, feature));
        const templates = this.Templates();
        const version = ResolvedModel(feature, templates).version;
        const steps = FeatureSteps(feature, templates);
        const stepLines = steps.length > 0
            ? steps.map((step) => this.StepLine(step))
            : [this.panels.Line(this.Words('noSteps'))];
        const change = this.Change(entry, feature);
        const written = this.generated.has(this.WrittenKey(entry, change));
        const notice = !written && this.NeedsStep(change, feature)
            ? this.NoticeLines(entry, feature, change)
            : [];
        return [
            this.panels.ValueLine(this.Words('version'), version),
            ...stepLines,
            ...notice,
            ...this.HandWorkLines(change),
        ];
    }

    // Writes the step the edit needs into the entry, as an unsaved edit Save writes later.
    Write(entry)
    {
        const feature = entry.Read();
        const change = this.Change(entry, feature);
        if (!this.NeedsStep(change, feature))
        {
            return;
        }
        const step = StepForChange(change, this.Scope());
        WriteStep(feature, step, this.Templates());
        this.generated.set(this.WrittenKey(entry, change), change.ops);
        this.store.MarkChanged(entry.file);
        this.panels.message = this.Words('written', step);
        this.panels.section.AfterChange();
    }

    Render(entry, feature)
    {
        return this.panels.PanelWith(
            this.Words('title'),
            this.Lines(entry, feature),
            this.Words('titleHint'),
        );
    }
}
