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
    WriteStep,
} from './modelChange.js';
import { WrittenSteps } from './writtenSteps.js';

const OP_KEY = 'op';
const WRITE_ACTION = 'write';
const REWRITE_ACTION = 'rewrite';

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
        this.redrawJson = false;
        this.writtenSteps = new WrittenSteps();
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
                text: this.Words('needsStep'),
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

    // Write step for an edit with no step yet; Rewrite step once a written step was edited by
    // hand and the edit moved on, as such a step is never rewritten by itself.
    NoticeFor(entry, feature, change)
    {
        const context = this.WrittenContext(entry, feature, change);
        if (this.writtenSteps.Has(entry.file, change))
        {
            const stale = this.writtenSteps.HandEdited(context)
                && this.writtenSteps.Stale(entry.file, change);
            return stale
                ? this.NoticeLines(feature, change, this.Action(REWRITE_ACTION, entry))
                : [];
        }
        return this.NeedsStep(change, feature)
            ? this.NoticeLines(feature, change, this.Action(WRITE_ACTION, entry))
            : [];
    }

    Action(name, entry)
    {
        const runs = {
            [WRITE_ACTION]: () => this.Write(entry),
            [REWRITE_ACTION]: () => this.Rewrite(entry),
        };
        return {
            name,
            run: runs[name],
        };
    }

    HandEditedLines(entry, feature, change)
    {
        const context = this.WrittenContext(entry, feature, change);
        return this.writtenSteps.HandEdited(context)
            ? [this.panels.Line(this.Words('handEdited'))]
            : [];
    }

    Lines(entry, feature)
    {
        const change = this.Change(entry, feature);
        if (this.writtenSteps.Sync(this.WrittenContext(entry, feature, change)))
        {
            this.store.MarkChanged(entry.file);
            this.redrawJson = true;
        }
        const templates = this.Templates();
        const version = ResolvedModel(feature, templates).version;
        const steps = FeatureSteps(feature, templates);
        const stepLines = steps.length > 0
            ? steps.map((step) => this.StepLine(step))
            : [this.panels.Line(this.Words('noSteps'))];
        return [
            this.panels.ValueLine(this.Words('version'), version),
            ...stepLines,
            ...this.HandEditedLines(entry, feature, change),
            ...this.NoticeFor(entry, feature, change),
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
        this.writtenSteps.Record(entry.file, change);
        this.Applied(entry, this.Words('written', step));
    }

    // Puts the current edit's ops into a written step the owner edited by hand.
    Rewrite(entry)
    {
        const feature = entry.Read();
        const change = this.Change(entry, feature);
        const step = this.writtenSteps.Rewrite(this.WrittenContext(entry, feature, change));
        this.Applied(entry, this.Words('rewritten', step));
    }

    Applied(entry, message)
    {
        this.store.MarkChanged(entry.file);
        this.panels.message = message;
        // The form redraws so an open JSON view holds the step before its next whole-entry edit.
        this.panels.section.RenderForm();
    }

    // True once after a step synced by itself, so an open JSON view is redrawn with it.
    TakeJsonRedraw()
    {
        const redraw = this.redrawJson && this.panels.section.showJson;
        this.redrawJson = false;
        return Boolean(redraw);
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
            const line = this.Words('failed', { message: error.message });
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
