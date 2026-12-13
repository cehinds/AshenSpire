import surfaces from '../documents/documents.json' with { type: 'json' };
// The same cost writers and score engine as Card basics. A preview is a copy,
// and committing pins the pair in exactly one existing Studio history entry.
import { DomEvent, DomTag } from '../../kit/dom.js';
import { state, StudioUi } from '../../studioState.js';
import { ScoreCardEntry } from '../../cardModel.js';
import { MutateSelectedCard } from '../../cardEdit.js';
import { IsPriceFixed, PinStudioMana, PinStudioStamina } from '../../chargedCosts.js';
import { WithCardSelected } from '../inspector/cardFieldEdits.js';
import { ShownCosts } from '../inspector/cardViewModel.js';
import { InspectedCard, InspectedKind } from '../inspector/inspectorState.js';
import { GalleryKind } from '../../../workingContext.js';
import { El } from '../kit/el.js';
import { CustomModal, Modal } from '../kit/modal.js';
import { Button, Feedback, Field, Group, Report, Select } from '../authorControls.js';
import author from '../authoring.json' with { type: 'json' };
import { Comparison, NumericField } from './controls.js';
import { FieldOptions, ProfileOf, ProfileIssues } from './preferences.js';
import { TuneCard } from './tuning.js';
import config from './systems.json' with { type: 'json' };

const { classes, words } = config;
const writers = { stamina: PinStudioStamina, mana: PinStudioMana };
const adapter = {
    score: card => ScoreCardEntry(card),
    costs: ShownCosts,
    write: (card, key, value, costs) => writers[key](card, value, costs),
};

function current()
{
    return InspectedKind() === GalleryKind.Cards ? InspectedCard() : null;
}

function calculate(view)
{
    return TuneCard({
        profile: view.profile,
        card: view.card,
        method: view.method.value,
        key: view.key.value,
        operand: view.amount.valueAsNumber,
    }, adapter);
}

function preview(view)
{
    view.apply.disabled = true;
    view.results.replaceChildren();
    try
    {
        const result = calculate(view);
        const resource = config.resources.find(item => item.value === view.key.value);
        view.results.append(
            Comparison('', words.base, words.proposal),
            Comparison(resource.label, result.initial, result.next),
            Comparison(words.raw, result.before.raw, result.after.raw),
            Comparison(words.score, result.before.cp, result.after.cp),
        );
        const notes = [];
        if (result.initial === result.next)
        {
            notes.push(words.noChange);
        }
        if (result.clamped)
        {
            notes.push(words.adjusted);
        }
        if (result.change < 0)
        {
            notes.push(words.negative);
        }
        notes.unshift([words.delta, result.change].join(author.separator));
        const blocked = !result.allowed && result.next !== result.initial;
        if (blocked)
        {
            notes.push(words.blocked);
        }
        Report(view.status, notes.join(config.line), blocked);
        view.preview = result;
        view.apply.disabled = !result.allowed;
    }
    catch (error)
    {
        Report(view.status, error.message, true);
    }
}

function apply(view)
{
    try
    {
        const active = state.cards.find(card => card.id === view.card.id);
        if (!active || view.project !== StudioUi.projectSession?.Id
            || JSON.stringify(active) !== JSON.stringify(view.card))
        {
            throw new Error(words.staleCard);
        }
        const check = calculate(view);
        if (!check.allowed || JSON.stringify(check) !== JSON.stringify(view.preview))
        {
            preview(view);
            throw new Error(words.changedScoring);
        }
        const write = writers[view.key.value];
        const commit = card => write(card, check.next, check.shown);
        WithCardSelected(active.id, () => MutateSelectedCard(commit));
        view.controls.inert = true;
        view.apply.disabled = true;
        Report(view.status, words.tuneSaved);
        view.close.focus();
    }
    catch (error)
    {
        Report(view.status, error.message, true);
    }
}

function fill(box, card, profile)
{
    box.classList.add(author.classes.shell, classes.tune);
    const field = config.groups.flatMap(group => group.fields)
        .find(spec => spec.id === config.slots.expression);
    const view = {
        project: StudioUi.projectSession?.Id,
        card: structuredClone(card),
        profile,
        key: Select(config.resources, profile.resource),
        method: Select(FieldOptions(field), profile.expression),
        controls: El(DomTag.Div, author.classes.body),
        results: El(DomTag.Div, classes.summary),
        apply: Button(words.apply, () => apply(view), author.classes.primary),
        status: Feedback(),
    };
    const amount = NumericField({
        field: { label: words.operand, step: config.operand.step },
        value: profile.adjustment,
        control: profile.properties,
        update: () => preview(view),
    });
    view.amount = amount.input;
    view.key.addEventListener(DomEvent.Change, () => preview(view));
    view.method.addEventListener(DomEvent.Change, () => preview(view));
    view.controls.append(
        El(DomTag.Strong, classes.title, card.name),
        Group(Field(words.tuneTarget, view.key), Field(words.method, view.method), amount.row),
        view.results,
        El(DomTag.Div, classes.text, words.help),
    );
    box.append(view.controls);
    preview(view);
    return {
        read: () => null,
        actions: view.apply,
        feedback: view.status,
        focus(button)
        {
            view.close = button;
            view.amount.focus();
            view.amount.select();
        },
    };
}

export function OpenTuning()
{
    const card = current();
    const profile = ProfileOf();
    const issues = ProfileIssues(profile);
    if (!card || IsPriceFixed(card) || issues.length)
    {
        const text = !card ? words.noCard : issues.join(config.line) || words.xCost;
        return Modal({ title: words.tune, text });
    }
    return CustomModal({
        documentKey: [surfaces.ids.tuning, card.id].join(surfaces.symbols.key),
        title: [words.tune, card.name].join(author.separator),
        text: words.quick,
        confirm: words.close,
        cancelLabel: '',
        fill: box => fill(box, card, profile),
    });
}
