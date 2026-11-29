// The Saves panel under a Mechanics form: the model version, the steps old saves take, and a
// notice when an unsaved edit changed the saved model without a step.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { Button, El, Option } from '../dom.js';
import {
    FeatureSteps,
    ModelChange,
    NeedsStep,
    PAIR_CHOICES,
    PairKey,
    ResolvedModel,
    StepForChange,
} from './modelChange.js';
import { RegisterSaveStepChecker } from './saveStepCheck.js';
import { WrittenSteps } from './writtenSteps.js';

const OP_KEY = 'op';
const WRITE_ACTION = 'write';
const REWRITE_ACTION = 'rewrite';
const REMOVE_ACTION = 'removeStep';
const NEEDS_STEP_KEY = 'needsStep';
const STEP_UNDONE_KEY = 'stepUndone';
const WRITTEN_KEY = 'written';
const REWRITTEN_KEY = 'rewritten';
const REMOVED_KEY = 'removed';
const STALE_STEP_KEY = 'staleStep';
const MIGRATIONS_PATH = 'migrations';
const FAILED_KEY = 'failed';

// A list entry the panel can draw as a step; the Mistakes panel names any other.
function isPlainStep(step)
{
    return step !== null && typeof step === 'object' && !Array.isArray(step);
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
        this.writtenSteps = new WrittenSteps();
        RegisterSaveStepChecker(this.config.id, (entryKey) => this.SafeStepProblems(entryKey));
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

    // The notice with its button (Write step or Rewrite step), label left and button right.
    NoticeRow(step, action)
    {
        const children = [
            El('span', {
                className: this.panels.classes.warning,
                text: this.Words(action.messageKey),
                title: this.OpsText(step.ops),
            }),
            Button(
                this.Words(`${action.name}Button`),
                this.panels.ui.classes.button,
                action.run,
                this.Words(`${action.name}ButtonTitle`),
            ),
        ];
        const classNames = [
            this.panels.classes.panelLine,
            this.panels.classes.savesRow,
        ];
        return El('div', { className: classNames.join(' ') }, children);
    }

    NoticeLines(feature, change, action)
    {
        return [
            this.NoticeRow(StepForChange(change, this.Scope()), action),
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

    WrittenContext(entry, feature, change)
    {
        return {
            file: entry.file,
            feature,
            change,
            saved: this.Saved(entry),
            templates: this.Templates(),
            scope: this.Scope(),
        };
    }

    // Write step for an edit with no step yet. A step Write step wrote and nobody touched offers
    // Rewrite step when the edit moved on, or Remove step when it was undone; all on click only.
    NoticeFor(entry, feature, change)
    {
        const context = this.WrittenContext(entry, feature, change);
        if (!this.writtenSteps.Has(context))
        {
            if (this.writtenSteps.CurrentStep(context))
            {
                return [this.panels.Line(this.Words('handEdited'))];
            }
            return this.NeedsStep(change, feature)
                ? this.NoticeLines(feature, change, this.Action(WRITE_ACTION, entry))
                : [];
        }
        if (!this.writtenSteps.Untouched(context))
        {
            return [this.panels.Line(this.Words('handEdited'))];
        }
        if (!change.changed)
        {
            const step = StepForChange(change, this.Scope());
            return [this.NoticeRow(step, this.Action(REMOVE_ACTION, entry))];
        }
        return this.writtenSteps.Stale(context)
            ? this.NoticeLines(feature, change, this.Action(REWRITE_ACTION, entry))
            : [];
    }

    // A written, untouched step the edit has moved past or undone; Save holds until it is fixed.
    StepProblems(entryKey)
    {
        const entry = this.panels.section.entries.find((found) => found.key === entryKey);
        if (!entry?.file)
        {
            return [];
        }
        const feature = entry.Read();
        const change = this.Change(entry, feature);
        const context = this.WrittenContext(entry, feature, change);
        const stale = this.writtenSteps.Untouched(context)
            && (!change.changed || this.writtenSteps.Stale(context));
        return stale
            ? [
                {
                    path: MIGRATIONS_PATH,
                    message: this.Words(STALE_STEP_KEY),
                },
            ]
            : [];
    }

    // A check that throws would stop the form drawing, so an error becomes one problem instead.
    SafeStepProblems(entryKey)
    {
        try
        {
            return this.StepProblems(entryKey);
        }
        catch (error)
        {
            const problem = {
                path: MIGRATIONS_PATH,
                message: this.Words(FAILED_KEY, { message: error.message }),
            };
            return [problem];
        }
    }

    Action(name, entry)
    {
        const runs = {
            [WRITE_ACTION]: () => this.Write(entry),
            [REWRITE_ACTION]: () => this.Rewrite(entry),
            [REMOVE_ACTION]: () => this.RemoveStep(entry),
        };
        return {
            name,
            run: runs[name],
            messageKey: name === REMOVE_ACTION
                ? STEP_UNDONE_KEY
                : NEEDS_STEP_KEY,
        };
    }

    Lines(entry, feature)
    {
        const change = this.Change(entry, feature);
        this.writtenSteps.Prune(this.WrittenContext(entry, feature, change));
        const templates = this.Templates();
        const version = ResolvedModel(feature, templates).version;
        const steps = FeatureSteps(feature, templates);
        const stepLines = steps.length > 0
            ? steps.filter(isPlainStep).map((step) => this.StepLine(step))
            : [this.panels.Line(this.Words('noSteps'))];
        return [
            this.panels.ValueLine(this.Words('version'), version),
            ...stepLines,
            ...this.NoticeFor(entry, feature, change),
            ...this.HandWorkLines(change),
        ];
    }

    // Runs one button's change on the entry's current edit, as an unsaved edit Save writes later.
    Apply(entry, apply, messageKey)
    {
        const feature = entry.Read();
        const change = this.Change(entry, feature);
        const step = apply(this.WrittenContext(entry, feature, change));
        if (!step)
        {
            return;
        }
        this.store.MarkChanged(entry.file);
        this.panels.message = this.Words(messageKey, step);
        // Only a click redraws the form, so an open JSON view holds the step before its next edit.
        this.panels.section.RenderForm();
    }

    Write(entry)
    {
        this.Apply(entry, (context) => this.writtenSteps.Write(context), WRITTEN_KEY);
    }

    Rewrite(entry)
    {
        this.Apply(entry, (context) => this.writtenSteps.Write(context), REWRITTEN_KEY);
    }

    RemoveStep(entry)
    {
        this.Apply(entry, (context) => this.writtenSteps.Remove(context), REMOVED_KEY);
    }

    // A broken feature file shows one line here and never takes the other panels down with it.
    SafeLines(entry, feature)
    {
        try
        {
            return this.Lines(entry, feature);
        }
        catch (error)
        {
            const line = this.Words(FAILED_KEY, { message: error.message });
            return [this.panels.Line(line, this.panels.classes.mistake)];
        }
    }

    Render(entry, feature)
    {
        return this.panels.PanelWith(
            this.Words('title'),
            this.SafeLines(entry, feature),
            this.Words('titleHint'),
        );
    }
}
