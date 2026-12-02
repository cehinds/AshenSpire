// The foldable Deck rules section and the warning chips: they show and edit deck.rules.
import rulesTable from './deckRules.json' with { type: 'json' };
import { EffectiveRules } from './deckRules.js';
import { StudioText } from './studioText.js';

const {
    classes,
    fields,
} = rulesTable;
const ElementTag = Object.freeze({
    details: 'details',
    summary: 'summary',
    div: 'div',
    label: 'label',
    input: 'input',
    span: 'span',
});
const NUMBER_TYPE = 'number';
const CHECKBOX_TYPE = 'checkbox';
const CHANGE_EVENT = 'change';
const MIN_LIMIT = 0;

function node(documentRef, tag, className = '', text = '')
{
    const created = documentRef.createElement(tag);
    created.className = className;
    created.textContent = text;
    return created;
}

/** The words for one rule break; classLabel turns a class id into its name. */
export function RuleBreakText(ruleBreak, classLabel)
{
    return StudioText(
        rulesTable.chipKeys[ruleBreak.code],
        {
            have: ruleBreak.have,
            limit: ruleBreak.limit,
            rarity: ruleBreak.rarity,
            class: classLabel(ruleBreak.classId),
        },
    );
}

/** The chips for a list of rule breaks, one small badge each. */
export function RenderRuleChips(documentRef, breaks, classLabel)
{
    const holder = node(documentRef, ElementTag.span, classes.chips);
    for (const ruleBreak of breaks)
    {
        holder.append(
            node(documentRef, ElementTag.span, classes.chip, RuleBreakText(ruleBreak, classLabel)),
        );
    }
    return holder;
}

function numberField(documentRef, id, labelKey, labelTokens)
{
    const label = node(
        documentRef,
        ElementTag.label,
        classes.field,
        StudioText(labelKey, labelTokens),
    );
    const input = documentRef.createElement(ElementTag.input);
    input.type = NUMBER_TYPE;
    input.min = String(MIN_LIMIT);
    input.id = id;
    input.placeholder = StudioText('gallery.deckRules.anyPlaceholder');
    label.append(input);
    return {
        label,
        input,
    };
}

/**
 * ctx: document, rarities, classOptions() ([{ id, name }]) and change(rules). paint() then
 * fills the fields from a deck and its breaks.
 */
export function CreateDeckRulesSection(ctx)
{
    const documentRef = ctx.document;
    const element = node(documentRef, ElementTag.details, classes.section);
    const summary = node(documentRef, ElementTag.summary, classes.summary);
    const grid = node(documentRef, ElementTag.div, classes.grid);
    const deckChips = node(documentRef, ElementTag.div, classes.chips);
    element.append(summary, deckChips, grid);
    const copies = numberField(documentRef, fields.maxCopies, 'gallery.deckRules.maxCopies');
    const minSize = numberField(documentRef, fields.minSize, 'gallery.deckRules.minSize');
    const maxSize = numberField(documentRef, fields.maxSize, 'gallery.deckRules.maxSize');
    const rarityFields = ctx.rarities.map(rarity => ({
        rarity,
        ...numberField(
            documentRef,
            `${fields.rarityPrefix}${rarity}`,
            'gallery.deckRules.rarityLimit',
            { rarity },
        ),
    }));
    const classBox = node(documentRef, ElementTag.div, classes.field);
    grid.append(
        copies.label,
        minSize.label,
        maxSize.label,
        ...rarityFields.map(row => row.label),
        classBox,
    );
    const readRules = () =>
    {
        const limits = {};
        for (const row of rarityFields.filter(field => field.input.value !== rulesTable.noLimit))
        {
            limits[row.rarity] = Number(row.input.value);
        }
        return {
            maxCopies: Number(copies.input.value) || undefined,
            minSize: Number(minSize.input.value) || MIN_LIMIT,
            maxSize: Number(maxSize.input.value) || undefined,
            rarityLimits: limits,
            allowedClasses: [...classBox.querySelectorAll(`input[type=${CHECKBOX_TYPE}]:checked`)]
                .map(box => box.dataset.classId),
        };
    };
    grid.addEventListener(CHANGE_EVENT, () => ctx.change(readRules()));
    const paintClasses = (allowed) =>
    {
        classBox.replaceChildren(
            node(documentRef, ElementTag.span, '', StudioText('gallery.deckRules.classes')),
        );
        for (const option of ctx.classOptions())
        {
            const label = node(documentRef, ElementTag.label, '', option.name);
            const box = documentRef.createElement(ElementTag.input);
            box.type = CHECKBOX_TYPE;
            box.id = `${fields.classPrefix}${option.id}`;
            box.dataset.classId = option.id;
            box.checked = allowed.includes(option.id);
            label.prepend(box);
            classBox.append(label);
        }
    };
    return {
        element,
        /** Shows the deck's rules and how many warnings it has. */
        paint(deck, breaks)
        {
            deckChips.replaceChildren(
                RenderRuleChips(
                    documentRef,
                    breaks.filter(ruleBreak => ruleBreak.cardId === undefined),
                    ctx.classLabel,
                ),
            );
            element.hidden = !deck || deck.readOnly;
            if (element.hidden)
            {
                return;
            }
            const rules = EffectiveRules(deck);
            summary.textContent = breaks.length
                ? StudioText('gallery.deckRules.summaryWarn', { count: breaks.length })
                : StudioText('gallery.deckRules.summaryOk');
            copies.input.value = rules.maxCopies;
            minSize.input.value = rules.minSize;
            maxSize.input.value = rules.maxSize;
            for (const row of rarityFields)
            {
                row.input.value = rules.rarityLimits[row.rarity] ?? rulesTable.noLimit;
            }
            paintClasses(rules.allowedClasses);
        },
    };
}
