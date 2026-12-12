// What a combining effect (if/else, for each, repeat, chance, choose one) adds to its row: the
// buttons for its condition and its source, and under it a block per list of effects it holds,
// drawn with the same effect rows, so a nested effect moves, copies and goes like any other.
import WORD_KEYS from './triggerComposeWordKeys.json' with { type: 'json' };
import { RankFeatureChoices } from '../../addFeatureSearch.js';
import { COMPOSE_SOURCES } from '../../../engineAdapter.js';
import { DomTag } from '../../kit/dom.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { OpenConditionPicker, pick } from './triggerConditionPicker.js';
import { TriggerEffectChoices } from './triggerEffectChoices.js';
import { MutedLine, ValueButton } from './inspectorUi.js';
import {
    AddTriggerEffect,
    SetEffectCondition,
    SetTriggerEffectField,
} from './triggersEdits.js';
import { ComposeWord } from './triggersModel.js';

const { triggersSection, glyphs } = inspector;
const { compose, classes: triggerClasses } = triggersSection;
const composeClasses = compose.classes;
const SEARCH_EFFECT = triggersSection.wordIds.searchEffect;
const SEARCH_SOURCE = triggersSection.wordIds.searchTarget;
const SOURCE_WORDS = compose.sourceWords;
const SPACE = inspector.effects.stepper.space;

function conditionButton(binding, row, part, condition)
{
    const button = ValueButton(
        [condition.label, condition.text].join(SPACE),
        ComposeWord(WORD_KEYS.conditionTip),
        (anchor) => OpenConditionPicker(
            anchor,
            (predicate) => binding.edit((def) => SetEffectCondition(
                def,
                row.index,
                part.doIndex,
                condition.field,
                predicate,
            )),
        ),
    );
    button.classList.add(triggerClasses.ctl);
    return button;
}

function clearButton(binding, row, part, condition)
{
    const button = ValueButton(
        glyphs.remove,
        ComposeWord(WORD_KEYS.conditionTip),
        () => binding.edit((def) => SetEffectCondition(
            def,
            row.index,
            part.doIndex,
            condition.field,
            null,
        )),
    );
    button.classList.add(triggerClasses.ctl);
    return button;
}

function sourceButton(binding, row, part)
{
    const choices = COMPOSE_SOURCES.map((id) => (
        {
            value: id,
            label: ComposeWord([SOURCE_WORDS, id].join(triggersSection.pathSeparator)),
        }
    ));
    const button = ValueButton(
        part.overText,
        ComposeWord(WORD_KEYS.overTip),
        (anchor) => pick(
            anchor,
            choices,
            part.over,
            (source) => binding.edit((def) => SetTriggerEffectField(
                def,
                row.index,
                part.doIndex,
                compose.overField,
                source,
            )),
            SEARCH_SOURCE,
        ),
    );
    button.classList.add(triggerClasses.ctl);
    return button;
}

/** The extra buttons a combining effect shows in its own row. */
export function ComposeControls(binding, row, part)
{
    const nodes = [];
    for (const condition of part.conditions)
    {
        nodes.push(conditionButton(binding, row, part, condition));
        if (condition.predicate && !condition.required)
        {
            nodes.push(clearButton(binding, row, part, condition));
        }
    }
    if (part.over !== null)
    {
        nodes.push(sourceButton(binding, row, part));
    }
    return nodes;
}

function addEffectIn(binding, row, child)
{
    const button = ValueButton(
        ComposeWord(WORD_KEYS.addEffect),
        ComposeWord(WORD_KEYS.addEffectTip),
        (anchor) =>
        {
            const choices = TriggerEffectChoices();
            pick(
                anchor,
                choices,
                null,
                (featureValue) => binding.edit(
                    (def) => AddTriggerEffect(def, row.index, featureValue, child.listPath),
                ),
                SEARCH_EFFECT,
                {
                    grouped: true,
                    rank: RankFeatureChoices,
                },
            );
        },
    );
    button.classList.add(triggerClasses.ctl, triggerClasses.addEffect);
    return button;
}

function childBlock(binding, row, child, renderRow)
{
    const block = El(DomTag.Div, composeClasses.child);
    const head = El(DomTag.Div, composeClasses.childHead);
    head.append(
        El(DomTag.Span, composeClasses.childLabel, child.label),
        addEffectIn(binding, row, child),
    );
    const list = El(DomTag.Div, triggerClasses.effectsList);
    if (child.parts.length)
    {
        list.append(...child.parts.map((part) => renderRow(binding, row, part, part.siblings)));
    }
    else
    {
        list.append(MutedLine(ComposeWord(WORD_KEYS.empty)));
    }
    block.append(head, list);
    return block;
}

/** The blocks of nested effects under a combining effect's row, or null when it holds none. */
export function ComposeChildren(binding, row, part, renderRow)
{
    if (!part.children.length)
    {
        return null;
    }
    const wrap = El(DomTag.Div, composeClasses.children);
    wrap.append(...part.children.map((child) => childBlock(binding, row, child, renderRow)));
    return wrap;
}
