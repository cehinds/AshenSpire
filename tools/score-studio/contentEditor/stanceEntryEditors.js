// Searchable pickers and structured editors for one stance or tag entry inside the
// Stance rules modal: bonus row picker, related tag chips, combat effects, and triggers.
import names from './domNames.json' with { type: 'json' };
import { RankFeatureChoices } from '../studio/addFeatureSearch.js';
import { NewEffect, NewStatusEffect } from '../studio/featureDefaults.js';
import { state } from '../studio/studioState.js';
import {
    OffFeatureKinds,
    SkippedWithOffFeature,
} from '../studio/features/offFeatureFilter.js';
import { ExpandingAddButton } from '../studio/workspace/kit/expandAddButton.js';
import { ValuePicker } from '../studio/workspace/kit/valuePicker.js';
import {
    EffectName,
    StatusChoices,
    StatusName,
    TargetChoices,
    TargetName,
} from '../studio/workspace/inspector/effectsViewModel.js';
import { CardEffectChoices } from '../studio/workspace/inspector/triggerEffectChoices.js';
import {
    TriggerRowNodes,
    TriggersAddLink,
} from '../studio/workspace/inspector/triggersEditor.js';
import { TagChoices } from '../studio/workspace/inspector/triggerTagChoices.js';
import { Button, El } from './dom.js';
import {
    DomTag,
    DomEvent,
    InputType,
} from '../studio/kit/dom.js';

const ENTER_KEY = names.enterKey;
const NO_CARD = Object.freeze({});

function effectFromChoice(featureValue, editor)
{
    if (featureValue.startsWith(editor.statusPrefix))
    {
        return NewStatusEffect(featureValue.slice(editor.statusPrefix.length), state.scoring);
    }
    const op = featureValue.startsWith(editor.effectPrefix)
        ? featureValue.slice(editor.effectPrefix.length)
        : featureValue;
    return NewEffect(NO_CARD, op);
}

function choiceValueOf(effect, editor)
{
    if (effect.op === editor.applyStatusOp && effect.status)
    {
        return `${editor.statusPrefix}${effect.status}`;
    }
    return `${editor.effectPrefix}${effect.op}`;
}

function effectLabelOf(effect, editor)
{
    if (effect.op === editor.applyStatusOp && effect.status)
    {
        return StatusName(effect.status);
    }
    return EffectName(effect.op);
}

function countFieldOf(effect, editor)
{
    if (effect.op === editor.applyStatusOp)
    {
        return editor.statusCountField;
    }
    return (editor.countFields || []).find(field => effect[field] !== undefined) || null;
}

function bonusRowHint(row, skipKeys)
{
    const skip = new Set(skipKeys || []);
    return Object.entries(row || {})
        .filter(([key]) => !skip.has(key))
        .map(([key, value]) => `${key}: ${value}`)
        .join(', ');
}

/** Searchable ValuePicker button for choosing `draft.bonusKey` from stanceBenefits rows. */
export function BonusRowPicker({
    draft,
    model,
    fields,
    text,
    classes,
    onBonusChange,
})
{
    const skipKeys = SkippedWithOffFeature(
        OffFeatureKinds.stanceBonusKeys,
        fields.bonusesSkipKeys,
    );
    const button = Button('', classes.pickerButton, null, text.bonusRowTip);
    const syncLabel = () =>
    {
        button.textContent = draft.bonusKey || text.bonusNone;
    };
    syncLabel();
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        const rows = model.BonusRows();
        const choices = [
            {
                value: '',
                label: text.bonusNone,
            },
            ...model.BonusRowKeys(skipKeys).map(key => ({
                value: key,
                label: key,
                hint: bonusRowHint(rows[key], skipKeys),
            })),
        ];
        ValuePicker(
            button,
            choices,
            draft.bonusKey || '',
            (picked) =>
            {
                draft.bonusKey = picked || undefined;
                syncLabel();
                onBonusChange();
            },
            { placeholder: text.searchBonusRow },
        );
    });
    return button;
}

function renderTagChips(chipsHost, draft, text, classes, editor)
{
    const tags = draft.relatedTags || [];
    if (!tags.length && !text.relatedTagsEmpty)
    {
        chipsHost.replaceChildren();
        return;
    }
    if (!tags.length)
    {
        chipsHost.replaceChildren(El(DomTag.Span, {
            className: classes.empty,
            text: text.relatedTagsEmpty,
        }));
        return;
    }
    chipsHost.replaceChildren(...tags.map(tagId => El(
        DomTag.Span,
        { className: classes.chip },
        [
            El(DomTag.Span, { text: tagId }),
            Button(editor.removeMark, classes.chipRemove, () =>
            {
                draft.relatedTags = draft.relatedTags.filter(id => id !== tagId);
                renderTagChips(chipsHost, draft, text, classes, editor);
            }),
        ],
    )));
}

let suggestionCounter = 0;

// The known tag ids offered as the box's suggestions, so one box both types and picks.
function tagSuggestions(input)
{
    suggestionCounter += 1;
    const list = El(DomTag.DataList, { attributes: { id: `ct-tag-suggestions-${suggestionCounter}` } });
    list.append(...TagChoices().map((choice) => El(DomTag.Option, {
        attributes: { value: choice.value },
        text: choice.label,
    })));
    input.setAttribute('list', list.id);
    return list;
}

/** Removable chips + searchable card-constructor TagChoices picker + custom tag input. */
export function RelatedTagsEditor({
    draft,
    label,
    text,
    classes,
    editor,
    bare = false,
})
{
    draft.relatedTags = Array.isArray(draft.relatedTags)
        ? draft.relatedTags
        : [];
    const chipsHost = El(DomTag.Div, { className: classes.chips });
    const addTag = (tagId) =>
    {
        const clean = String(tagId || '').trim();
        if (!clean || draft.relatedTags.includes(clean))
        {
            return;
        }
        draft.relatedTags.push(clean);
        renderTagChips(chipsHost, draft, text, classes, editor);
    };
    const pickLabel = bare
        ? text.addShort
        : text.addTagLabel;
    const pickButton = Button(pickLabel, classes.button, null, text.addTagTip);
    pickButton.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ValuePicker(
            pickButton,
            TagChoices(),
            null,
            addTag,
            { placeholder: text.searchTag },
        );
    });
    const customInput = El(DomTag.Input, {
        className: classes.control,
        attributes: {
            type: InputType.text,
            placeholder: text.customTagPlaceholder,
        },
    });
    customInput.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key !== ENTER_KEY)
        {
            return;
        }
        event.preventDefault();
        addTag(customInput.value);
        customInput.value = '';
    });
    renderTagChips(chipsHost, draft, text, classes, editor);
    if (bare)
    {
        // One add control, in the header: it opens the block and focuses the box; Enter adds.
        const suggestions = tagSuggestions(customInput);
        const focusAdd = ExpandingAddButton({
            glyph: text.addGlyph,
            word: text.addWord,
            tip: text.addMemberTip,
            onClick: () => queueMicrotask(() => customInput.focus()),
        });
        return {
            refresh: () => renderTagChips(chipsHost, draft, text, classes, editor),
            actions: [focusAdd],
            body: [
                chipsHost,
                El(DomTag.Div, { className: classes.addRow }, [
                    customInput,
                    suggestions,
                ]),
            ],
        };
    }
    return El(DomTag.Div, {}, [
        El(DomTag.Heading4, { className: classes.sectionTitle, text: label }),
        chipsHost,
        El(DomTag.Div, { className: classes.addRow }, [
            pickButton,
            customInput,
        ]),
    ]);
}

function legacyNoteRow(draft, index, text, classes, editor, redraw)
{
    const input = El(DomTag.Input, {
        className: classes.control,
        attributes: { type: InputType.text },
    });
    input.value = draft.effects[index];
    input.addEventListener(DomEvent.Input, () =>
    {
        draft.effects[index] = input.value;
    });
    const remove = Button(editor.removeMark, classes.remove, () =>
    {
        draft.effects.splice(index, 1);
        redraw();
    });
    return El(DomTag.Div, { className: classes.effectRow }, [
        El(DomTag.Span, { className: classes.meta, text: text.legacyNoteLabel }),
        input,
        remove,
    ]);
}

function statusParamButton(effect, text, classes, redraw)
{
    const current = effect.status || '';
    const button = Button(
        current ? StatusName(current) : text.effectStatusTip,
        classes.button,
        null,
        text.effectStatusTip,
    );
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ValuePicker(
            button,
            StatusChoices(),
            current,
            (status) =>
            {
                effect.status = status;
                redraw();
            },
            { placeholder: text.searchStatus },
        );
    });
    return button;
}

function targetPickerButton(effect, text, classes, redraw)
{
    const button = Button(
        TargetName(effect.target),
        classes.button,
        null,
        text.effectTargetTip,
    );
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ValuePicker(
            button,
            TargetChoices(),
            effect.target,
            (target) =>
            {
                effect.target = target;
                redraw();
            },
            { placeholder: text.searchTarget },
        );
    });
    return button;
}

function structuredEffectRow(draft, effect, index, text, classes, editor, redraw)
{
    const swapButton = Button(
        effectLabelOf(effect, editor),
        classes.button,
        null,
        text.addEffectTip,
    );
    swapButton.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ValuePicker(
            swapButton,
            CardEffectChoices(),
            choiceValueOf(effect, editor),
            (picked) =>
            {
                draft.effects[index] = effectFromChoice(picked, editor);
                redraw();
            },
            {
                grouped: true,
                placeholder: text.searchEffect,
                rank: RankFeatureChoices,
            },
        );
    });
    const parts = [swapButton];
    if (effect.op === editor.removeStatusOp)
    {
        parts.push(statusParamButton(effect, text, classes, redraw));
    }
    const countKey = countFieldOf(effect, editor);
    if (countKey)
    {
        const input = El(DomTag.Input, {
            className: classes.effectAmount,
            title: text.effectAmountTip,
            attributes: {
                type: InputType.number,
                step: editor.numberStep,
            },
        });
        input.value = String(effect[countKey] ?? editor.defaultCount);
        input.addEventListener(DomEvent.Change, () =>
        {
            const parsed = Number(input.value);
            if (Number.isFinite(parsed))
            {
                effect[countKey] = parsed;
            }
        });
        parts.push(input);
    }
    if (effect.target !== undefined)
    {
        parts.push(targetPickerButton(effect, text, classes, redraw));
    }
    parts.push(Button(editor.removeMark, classes.remove, () =>
    {
        draft.effects.splice(index, 1);
        redraw();
    }));
    return El(DomTag.Div, { className: classes.effectRow }, parts);
}

function renderEffectsList(listHost, draft, text, classes, editor)
{
    const effects = draft.effects || [];
    if (!effects.length && !text.effectsEmpty)
    {
        listHost.replaceChildren();
        return;
    }
    if (!effects.length)
    {
        listHost.replaceChildren(El(DomTag.Span, {
            className: classes.empty,
            text: text.effectsEmpty,
        }));
        return;
    }
    const redraw = () => renderEffectsList(listHost, draft, text, classes, editor);
    listHost.replaceChildren(...effects.map((effect, index) => String(effect) === effect
        ? legacyNoteRow(draft, index, text, classes, editor, redraw)
        : structuredEffectRow(draft, effect, index, text, classes, editor, redraw)));
}

/** Searchable grouped combat effects editor using CardEffectChoices from the card constructor. */
export function CombatEffectsEditor({
    draft,
    label,
    text,
    classes,
    editor,
    bare = false,
})
{
    draft.effects = Array.isArray(draft.effects)
        ? draft.effects
        : [];
    const listHost = El(DomTag.Div, { className: classes.effectsList });
    const addLabel = bare
        ? text.addShort
        : text.addEffectLabel;
    const addButton = Button(addLabel, classes.button, null, text.addEffectTip);
    const openPicker = (anchor) =>
    {
        ValuePicker(
            anchor,
            CardEffectChoices(),
            null,
            (picked) =>
            {
                draft.effects.push(effectFromChoice(picked, editor));
                renderEffectsList(listHost, draft, text, classes, editor);
            },
            {
                grouped: true,
                placeholder: text.searchEffect,
                rank: RankFeatureChoices,
            },
        );
    };
    addButton.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        openPicker(addButton);
    });
    renderEffectsList(listHost, draft, text, classes, editor);
    if (bare)
    {
        const expanding = ExpandingAddButton({
            glyph: text.addGlyph,
            word: text.addWord,
            tip: text.addEffectTip,
            onClick: openPicker,
        });
        return {
            refresh: () => renderEffectsList(listHost, draft, text, classes, editor),
            actions: [expanding],
            body: [listHost],
        };
    }
    return El(DomTag.Div, {}, [
        El(DomTag.Heading4, { className: classes.sectionTitle, text: label }),
        listHost,
        El(DomTag.Div, { className: classes.addRow }, [addButton]),
    ]);
}

/** Embeds the card constructor's structured Triggers editor bound to `draft.triggers`. */
export function StanceTriggersEditor({
    draft,
    text,
    classes,
})
{
    draft.triggers = Array.isArray(draft.triggers)
        ? draft.triggers
        : [];
    const host = El(DomTag.Div, { className: classes.triggersList });
    const render = () =>
    {
        const binding = {
            record: draft,
            edit: (change) =>
            {
                change(draft);
                render();
            },
            announce: () => undefined,
            tagChoices: TagChoices,
        };
        host.replaceChildren(TriggersAddLink(binding), ...TriggerRowNodes(binding));
    };
    render();
    return El(DomTag.Div, {}, [
        El(DomTag.Heading4, { className: classes.sectionTitle, text: text.triggersTitle }),
        host,
    ]);
}
