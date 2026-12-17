// The Saves panel under a Mechanics form: the model version and the steps old saves take.
// It says when an unsaved edit changed the saved model without a step.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import {
    Button,
    El,
    Option,
} from '../dom.js';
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
import { DomTag, DomEvent } from '../../studio/kit/dom.js';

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
        return NeedsStep(
            change,
            feature,
            {
                templates: this.Templates(),
                scope: this.Scope(),
            },
        );
    }

    OpsText(ops)
    {
        if (ops.length === 0)
        {
            return this.Words('noOps');
        }
        const opKey = this.words.opKey;
        const lines = ops.map((op) => FillTemplate(this.words.ops[op[opKey]] ?? op[opKey], op));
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
        const select = El(
            DomTag.Select,
            {
                className: this.panels.ui.classes.control,
                title: this.Words('pairTitle'),
            },
            options,
        );
        select.value = pair.choice;
        select.addEventListener(DomEvent.Change, () =>
        {
            this.ChoicesFor(feature)[PairKey(pair.from, pair.to)] = select.value;
            // The choice changes the proposed ops, so the Save check reruns with the panels.
            this.panels.section.AfterChange();
        });
        return select;
    }

    PairLine(feature, pair)
    {
        const children = [
            El(DomTag.Span, { text: this.Words('pairLabel', pair) }),
            this.PairSelect(feature, pair),
        ];
        return El(
            DomTag.Div,
            { className: this.panels.classes.panelLine },
            children,
        );
    }

    // The notice with its action button, label left and button right.
    NoticeRow(step, action)
    {
        const children = [
            El(DomTag.Span, {
                className: this.panels.classes.warning,
                text: this.Words(action.message),
                title: this.OpsText(step.ops),
            }),
            Button(
                this.Words(action.button),
                this.panels.ui.classes.button,
                action.run,
                this.Words(action.title),
            ),
        ];
        const classNames = [
            this.panels.classes.panelLine,
            this.panels.classes.savesRow,
        ];
        return El(
            DomTag.Div,
            { className: classNames.join(' ') },
            children,
        );
    }

    NoticeLines(
        feature,
        change,
        action,
    )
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

    WrittenContext(
        entry,
        feature,
        change,
    )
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

    // Write step for an edit with no step; an untouched written step offers Rewrite or Remove.
    // Each runs on click only.
    NoticeFor(
        entry,
        feature,
        change,
    )
    {
        const context = this.WrittenContext(
            entry,
            feature,
            change,
        );
        const handEdited = this.writtenSteps.Has(context)
            ? !this.writtenSteps.Untouched(context)
            : Boolean(this.writtenSteps.CurrentStep(context));
        if (handEdited)
        {
            return [this.panels.Line(this.Words('handEdited'))];
        }
        const notice = this.NoticeName(context, feature);
        return notice
            ? this.NoticeLines(
                feature,
                change,
                this.Action(notice, entry),
            )
            : [];
    }

    // Which mechanics.saves.notices action the edit offers, or null for none.
    NoticeName(context, feature)
    {
        const notices = this.words.notices;
        const change = context.change;
        if (!this.writtenSteps.Has(context))
        {
            return this.NeedsStep(change, feature)
                ? notices.needed
                : null;
        }
        if (!change.changed)
        {
            return notices.undone;
        }
        return this.writtenSteps.Stale(context)
            ? notices.stale
            : null;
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
        const context = this.WrittenContext(
            entry,
            feature,
            change,
        );
        const stale = this.writtenSteps.Untouched(context)
            && (!change.changed || this.writtenSteps.Stale(context));
        return stale
            ? [
                {
                    path: this.words.problemPath,
                    message: this.Words('staleStep'),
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
                path: this.words.problemPath,
                message: this.Words('failed', { message: error.message }),
            };
            return [problem];
        }
    }

    // An action from mechanics.saves.actions: its words, and the WrittenSteps method it runs.
    Action(name, entry)
    {
        const action = this.words.actions[name];
        return {
            ...action,
            run: () => this.Apply(entry, action),
        };
    }

    Lines(entry, feature)
    {
        const change = this.Change(entry, feature);
        this.writtenSteps.Prune(this.WrittenContext(
            entry,
            feature,
            change,
        ));
        const templates = this.Templates();
        const version = ResolvedModel(feature, templates).version;
        const steps = FeatureSteps(feature, templates);
        const stepLines = steps.length > 0
            ? steps.filter(isPlainStep).map((step) => this.StepLine(step))
            : [this.panels.Line(this.Words('noSteps'))];
        return [
            this.panels.ValueLine(this.Words('version'), version),
            ...stepLines,
            ...this.NoticeFor(
                entry,
                feature,
                change,
            ),
            ...this.HandWorkLines(change),
        ];
    }

    // Runs one button's change on the entry's current edit, as an unsaved edit Save writes later.
    Apply(entry, action)
    {
        const feature = entry.Read();
        const change = this.Change(entry, feature);
        const step = this.writtenSteps[action.step](this.WrittenContext(
            entry,
            feature,
            change,
        ));
        if (!step)
        {
            return;
        }
        this.store.MarkChanged(entry.file);
        this.panels.message = this.Words(action.done, step);
        // Only a click redraws the form, so an open JSON view holds the step before its next edit.
        this.panels.section.RenderForm();
    }

    Write(entry)
    {
        this.Action(this.words.notices.needed, entry).run();
    }

    Rewrite(entry)
    {
        this.Action(this.words.notices.stale, entry).run();
    }

    RemoveStep(entry)
    {
        this.Action(this.words.notices.undone, entry).run();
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
