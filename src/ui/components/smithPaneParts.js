// Pane parts shared by the Smith item dialog (smithUpgradeModal.js) and the Core card-upgrade
// dialog (cardUpgradeModal.js), so both read the same. The b/i/strong delta tags stay.
import { el, glyph } from '../kit/index.js';
import { t } from '../strings.js';

const PAIR_CLASS = 'as-statpair';
const PAIR_KEY_CLASS = 'sp-k';
const PAIR_VALUE_CLASS = 'sp-v';
const DELTA_CLASS = 'sp-v as-delta';
const DELTA_FROM_CLASS = 'd-from';
const DELTA_ARROW_CLASS = 'd-arrow';
const DELTA_TO_CLASS = 'd-to';
const FOLD_VALUES_CLASS = 'smith-fold-values';
const COST_PAIR_CLASS = 'as-statpair smith-cost-pair';
const COST_REQUIRED_CLASS = 'smith-cost-required';
const COST_AVAILABLE_CLASS = 'smith-cost-available';
const ECONOMY_CLASS = 'smith-economy-values';
const STONE_ICON_CLASS = 'smith-stone-icon';
const STONE_GLYPH = 'weight';
const ARROW_TEXT = '→';
const SLASH_TEXT = '/';
const SPACE_TEXT = ' ';
const DIRECTION_UP = 'up';
const DIRECTION_DOWN = 'down';
const DIRECTION_FLAT = 'flat';
const HIDDEN_ATTRIBUTE = 'aria-hidden';
const HIDDEN_VALUE = 'true';

const CHANGE_LABELS = {
    damage: 'DAMAGE',
    block: 'BLOCK',
    draw: 'DRAW',
    discard: 'DISCARD',
    'cost:action': 'STAMINA',
    'cost:mana': 'MANA',
    'cost:stamina': 'STAMINA',
};
const CHANGE_FALLBACK_OP = 'change';
const COST_REQUIRED_LABEL_ID = 'smith.cost.required';
const COST_AVAILABLE_LABEL_ID = 'smith.cost.available';
const COST_LABEL_ID = 'smith.cost.label';

function deltaDirection(from, to)
{
    if (Number(to) > Number(from))
    {
        return DIRECTION_UP;
    }
    if (Number(to) < Number(from))
    {
        return DIRECTION_DOWN;
    }
    return DIRECTION_FLAT;
}

function hiddenSlash()
{
    return el(
        'i',
        {
            [HIDDEN_ATTRIBUTE]: HIDDEN_VALUE,
            text: SLASH_TEXT,
        },
    );
}

function deltaParts(
    from,
    to,
    spaced,
)
{
    const fromNode = el('b', { class: DELTA_FROM_CLASS, text: from });
    const arrowNode = el(
        'i',
        {
            class: DELTA_ARROW_CLASS,
            [HIDDEN_ATTRIBUTE]: HIDDEN_VALUE,
            text: ARROW_TEXT,
        },
    );
    const toNode = el('strong', { class: DELTA_TO_CLASS, text: to });
    if (!spaced)
    {
        return [
            fromNode,
            arrowNode,
            toNode,
        ];
    }
    return [
        fromNode,
        SPACE_TEXT,
        arrowNode,
        SPACE_TEXT,
        toNode,
    ];
}

function changeLabel(change)
{
    if (change.label)
    {
        return change.label;
    }
    return CHANGE_LABELS[change.op] || String(change.op || CHANGE_FALLBACK_OP);
}

/** A StatPair whose key and value are separated by a space, so the text reads "AR 5". */
export function PairSpaced(
    key,
    valueNode,
    className = '',
)
{
    const pairClass = className
        ? `${PAIR_CLASS} ${className}`
        : PAIR_CLASS;
    return el(
        'span',
        { class: pairClass },
        [
            el('em', { class: PAIR_KEY_CLASS, text: key }),
            SPACE_TEXT,
            valueNode,
        ],
    );
}

/** A delta as the kit draws it, with the tags the Smith tool reads (b, i arrow, strong). */
export function DeltaNode(
    from,
    to,
    { spaced = true } = {},
)
{
    return el(
        'span',
        {
            class: DELTA_CLASS,
            dataset: {
                dir: deltaDirection(from, to),
            },
        },
        deltaParts(
            from,
            to,
            spaced,
        ),
    );
}

/** A row's changes as StatPairs with deltas: "AR 7 → 10". `row.values` is [{ op?, label?, … }]. */
export function ChangeSummary(row)
{
    return el(
        'span',
        { class: FOLD_VALUES_CLASS },
        row.values.map((change) =>
        {
            const before = String(change.before);
            const after = String(change.after);
            return PairSpaced(changeLabel(change), DeltaNode(before, after));
        }),
    );
}

/** The stone cost as a StatPair: "REQ/AVAIL 1/0", the available count coloured by affordability. */
export function CostPairNode(selected)
{
    const keyNode = el(
        'span',
        { class: PAIR_KEY_CLASS },
        [
            el('em', { text: t(COST_REQUIRED_LABEL_ID) }),
            hiddenSlash(),
            el('em', { text: t(COST_AVAILABLE_LABEL_ID) }),
        ],
    );
    const valueNode = el(
        'span',
        { class: PAIR_VALUE_CLASS },
        [
            el('strong', { class: COST_REQUIRED_CLASS, text: String(selected.cost) }),
            hiddenSlash(),
            el('strong', { class: COST_AVAILABLE_CLASS, text: String(selected.stones) }),
        ],
    );
    return el(
        'span',
        { class: COST_PAIR_CLASS },
        [
            keyNode,
            SPACE_TEXT,
            valueNode,
        ],
    );
}

export function EconomyNode(selected)
{
    const stoneIcon = glyph(
        STONE_GLYPH,
        {
            class: STONE_ICON_CLASS,
            [HIDDEN_ATTRIBUTE]: HIDDEN_VALUE,
        },
    );
    return el(
        'span',
        { class: ECONOMY_CLASS },
        [
            stoneIcon,
            el('b', { text: t(COST_LABEL_ID) }),
            SPACE_TEXT,
            CostPairNode(selected),
        ],
    );
}
