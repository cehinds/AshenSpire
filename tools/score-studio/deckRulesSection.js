// The foldable Deck rules section: it shows and edits a deck's own rules over the defaults, or
// the defaults themselves when the host paints them as the rules and gives them as the baseline.
import rulesTable from './deckRules.json' with { type: 'json' };
import { StudioText } from './studioText.js';
import {
    CreateNumberRow,
    FieldData,
    MarkInvalid,
    PaintClassBox,
    PaintNumberRow,
    RuleNode,
    TickedClassIds,
} from './deckRulesFields.js';
import {
    FirstProblem,
    IsOverridden,
    IsRarityOverridden,
    ResetRuleField,
    RuleField,
    RulesOver,
    RulesProblems,
    SetAllowedClasses,
    SetRarityLimit,
    SetRuleField,
} from './deckRulesModel.js';
import { ProblemText, RenderRuleChips } from './deckRulesUi.js';

const DATASET_UPPER = /[A-Z]/g;
const DATA_PREFIX = 'data-';

// The attribute name a dataset key maps to: resetField becomes data-reset-field.
function DataAttribute(datasetKey)
{
    const kebab = datasetKey.replace(DATASET_UPPER, (letter) => `-${letter.toLowerCase()}`);
    return `${DATA_PREFIX}${kebab}`;
}
const {
    classes,
    fields,
} = rulesTable;
const ElementTag = Object.freeze({
    details: 'details',
    summary: 'summary',
    div: 'div',
    paragraph: 'p',
});
const CHANGE_EVENT = 'change';
const CLICK_EVENT = 'click';
const BLANK = '';
const SUMMARY_WARN = 'gallery.deckRules.summaryWarn';
const SUMMARY_OK = 'gallery.deckRules.summaryOk';

function numberValue(input)
{
    return input.value === BLANK
        ? undefined
        : Number(input.value);
}

function rarityRows(documentRef, rarities)
{
    return rarities.map(rarity => CreateNumberRow(
        documentRef,
        {
            id: `${fields.rarityPrefix}${rarity}`,
            field: RuleField.rarityLimits,
            rarity,
            labelKey: 'gallery.deckRules.rarityLimit',
            labelTokens: { rarity },
        },
    ));
}

function sizeRows(documentRef)
{
    const specs = [
        [RuleField.maxCopies, fields.maxCopies],
        [RuleField.minSize, fields.minSize],
        [RuleField.maxSize, fields.maxSize],
    ];
    return specs.map(([field, id]) => CreateNumberRow(
        documentRef,
        {
            id,
            field,
            labelKey: `gallery.deckRules.${field}`,
        },
    ));
}

class DeckRulesSection
{
    #ctx;
    #documentRef;
    #rows;
    #own = {};
    #summary;
    #deckChips;
    #problemLine;
    #classBox;

    constructor(ctx)
    {
        this.#ctx = ctx;
        this.#documentRef = ctx.document;
        this.#rows = [
            ...sizeRows(this.#documentRef),
            ...rarityRows(this.#documentRef, ctx.rarities),
        ];
        this.#build();
    }

    #build()
    {
        const node = (tag, className) => RuleNode(this.#documentRef, tag, className);
        this.element = node(ElementTag.details, classes.section);
        this.#summary = node(ElementTag.summary, classes.summary);
        this.#deckChips = node(ElementTag.div, classes.chips);
        this.#problemLine = node(ElementTag.paragraph, classes.problem);
        this.#classBox = node(ElementTag.div, classes.field);
        const grid = node(ElementTag.div, classes.grid);
        grid.append(...this.#rows.map(row => row.label), this.#classBox);
        this.element.append(this.#summary, this.#deckChips, grid, this.#problemLine);
        this.#problemLine.hidden = true;
        grid.addEventListener(CHANGE_EVENT, event => this.#attempt(this.#edited(event.target)));
        grid.addEventListener(CLICK_EVENT, event => this.#onClick(event));
    }

    #rowOf(field, rarity)
    {
        return this.#rows.find(row => row.field === field && row.rarity === rarity);
    }

    #showProblems(problems)
    {
        const first = FirstProblem(problems);
        this.#problemLine.hidden = !first;
        this.#problemLine.textContent = first
            ? ProblemText(first)
            : BLANK;
        this.#rows.forEach(row => MarkInvalid(row, false));
        problems.forEach(problem => MarkInvalid(this.#rowOf(problem.field, problem.rarity), true));
    }

    // A change reaches the host only when the rules it makes are valid; else the problem shows.
    #attempt(candidate)
    {
        const problems = RulesProblems(RulesOver(this.#ctx.baseline(), candidate));
        this.#showProblems(problems);
        if (!problems.length)
        {
            this.#ctx.change(candidate);
        }
    }

    #edited(target)
    {
        const baseline = this.#ctx.baseline();
        const { ruleField, rarity } = target.dataset;
        if (rarity)
        {
            return SetRarityLimit(this.#own, baseline, rarity, numberValue(target));
        }
        return ruleField
            ? SetRuleField(this.#own, ruleField, numberValue(target))
            : SetAllowedClasses(this.#own, baseline, TickedClassIds(this.#classBox));
    }

    #onClick(event)
    {
        const button = event.target.closest?.(`[${DataAttribute(FieldData.resetField)}]`);
        if (!button)
        {
            return;
        }
        const baseline = this.#ctx.baseline();
        const { resetField, rarity } = button.dataset;
        this.#attempt(rarity
            ? SetRarityLimit(this.#own, baseline, rarity, baseline.rarityLimits[rarity])
            : ResetRuleField(this.#own, resetField));
    }

    #paintFields()
    {
        const baseline = this.#ctx.baseline();
        const own = this.#own;
        const resetTip = StudioText(this.#ctx.resetTipKey);
        for (const row of this.#rows)
        {
            const isRarity = Boolean(row.rarity);
            const ownLimits = own.rarityLimits;
            PaintNumberRow(row, {
                value: isRarity
                    ? ownLimits?.[row.rarity]
                    : own[row.field],
                placeholder: isRarity
                    ? (ownLimits ?? baseline.rarityLimits)[row.rarity]?.toString()
                    : String(baseline[row.field]),
                overridden: isRarity
                    ? IsRarityOverridden(own, baseline, row.rarity)
                    : IsOverridden(own, row.field),
                resetTip,
            });
        }
        PaintClassBox(this.#documentRef, this.#classBox, {
            options: this.#ctx.classOptions(),
            allowed: own.allowedClasses ?? baseline.allowedClasses,
            overridden: IsOverridden(own, RuleField.allowedClasses),
            resetTip,
        });
    }

    #summaryText(breaks)
    {
        return this.#ctx.summaryText
            ? this.#ctx.summaryText()
            : StudioText(
                breaks.length
                    ? SUMMARY_WARN
                    : SUMMARY_OK,
                { count: breaks.length },
            );
    }

    /** Shows the deck's own rules over the defaults and how many warnings it has. */
    paint(deck, breaks)
    {
        const deckBreaks = breaks.filter(ruleBreak => ruleBreak.cardId === undefined);
        this.#deckChips.replaceChildren(
            RenderRuleChips(this.#documentRef, deckBreaks, this.#ctx.classLabel),
        );
        this.element.hidden = !deck || deck.readOnly;
        if (this.element.hidden)
        {
            return;
        }
        this.#own = deck.rules ?? {};
        this.#summary.textContent = this.#summaryText(breaks);
        this.#showProblems([]);
        this.#paintFields();
    }

    /** Moves the focus to the input with this id, opening the block first. */
    focusField(fieldId)
    {
        this.element.open = true;
        const input = this.element.querySelector(`[id="${fieldId}"]`);
        input?.scrollIntoView?.({ block: 'nearest' });
        input?.focus();
        return Boolean(input) && this.#documentRef.activeElement === input;
    }
}

/**
 * ctx: document, rarities, classOptions() ([{ id, name }]), classLabel, baseline() (the rules a
 * blank field falls back to), resetTipKey, summaryText() (optional) and change(ownRules). paint()
 * then fills the fields from a deck and its breaks; change() gets only what the deck sets.
 */
export function CreateDeckRulesSection(ctx)
{
    return new DeckRulesSection(ctx);
}
