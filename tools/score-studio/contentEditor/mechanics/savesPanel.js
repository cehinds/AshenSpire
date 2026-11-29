// The Saves panel under a Mechanics form: the model version, the steps old saves take, and a
// notice when an unsaved edit changed the saved model without a step.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { El, Option } from '../dom.js';
import {
    FeatureSteps,
    ModelChange,
    NeedsStep,
    PAIR_CHOICES,
    PairKey,
    ResolvedModel,
    StepForChange,
} from './modelChange.js';

const OP_KEY = 'op';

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

    // The as-saved file of a new, never saved entry is null; it needs no step.
    Change(entry, feature)
    {
        return ModelChange({
            saved: this.store.File(entry.file).SavedValue(),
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

    NoticeLines(feature, change)
    {
        const step = StepForChange(change, this.Scope());
        const notice = this.panels.Line(
            this.Words('needsStep'),
            this.panels.classes.warning,
            this.OpsText(step.ops),
        );
        const handWork = change.handWork.map((item) =>
        {
            return this.panels.Line(
                FillTemplate(this.words.handWork[item.reason], item),
                this.panels.classes.warning,
            );
        });
        return [
            notice,
            ...change.pairs.map((pair) => this.PairLine(feature, pair)),
            ...handWork,
        ];
    }

    Lines(entry, feature)
    {
        const templates = this.Templates();
        const version = ResolvedModel(feature, templates).version;
        const steps = FeatureSteps(feature, templates);
        const stepLines = steps.length > 0
            ? steps.map((step) => this.StepLine(step))
            : [this.panels.Line(this.Words('noSteps'))];
        const change = this.Change(entry, feature);
        const notice = this.NeedsStep(change, feature)
            ? this.NoticeLines(feature, change)
            : [];
        return [
            this.panels.ValueLine(this.Words('version'), version),
            ...stepLines,
            ...notice,
        ];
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
