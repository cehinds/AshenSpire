// The Weights tab's Naming group: the card name length limit and the keep order.
// Its edits are staged like other weight edits.
import { scoring as shippedScoring } from '../../../src/content/generated/scoring.js';
import { NAME_LIMIT_PARTS } from '../../../src/model/activeScoring.js';
import { state } from './studioState.js';
import { Clone, EscapeHtml } from './studioCore.js';
import { ApplyWeightEdit, ShownScoring } from './weightStaging.js';
import { RememberSection } from './sections.js';
import { StudioText } from '../studioText.js';

const LimitText = Object.freeze({
    searchTerms: 'cardsTab.namingLimit.searchTerms',
    heading: 'cardsTab.namingLimit.heading',
    nameLength: 'cardsTab.namingLimit.nameLength',
    maxCharsPlaceholder: 'cardsTab.namingLimit.maxCharsPlaceholder',
    maxCharsLabel: 'cardsTab.namingLimit.maxCharsLabel',
    charactersMax: 'cardsTab.namingLimit.charactersMax',
    example: 'cardsTab.namingLimit.example',
    moveUp: 'cardsTab.namingLimit.moveUp',
    moveDown: 'cardsTab.namingLimit.moveDown',
    upIcon: 'cardsTab.namingLimit.upIcon',
    downIcon: 'cardsTab.namingLimit.downIcon',
});
const NAME_PART_TEXT_PREFIX = 'cardsTab.nameParts.';
const LimitClass = Object.freeze({
    group: 'weight-group-card studio-section naming-limit-group',
    maxChars: 'naming-max-chars',
    keepMove: 'naming-keep-move',
    keepItem: 'naming-keep-item',
    pending: 'is-pending',
    sectionHead: 'section-head',
    row: 'weight-row naming-limit-row',
    sentence: 'weight-sentence',
    input: 'weight-input',
    words: 'weight-words',
    example: 'weight-example',
    keepList: 'naming-keep-list',
});
const DISABLED_ATTRIBUTE = 'disabled';
const NAMING_SECTION_ID = 'weights-naming-limit';
const GROUP_TAG = 'details';
const MOVE_UP = '-1';
const MOVE_DOWN = '1';
const CHANGE_EVENT = 'change';
const CLICK_EVENT = 'click';
// Line breaks the Naming group's markup has always carried between its parts.
const NAMING_HTML_BREAK = '\n      ';

// The keep order a limit uses; an empty or missing list shows (and edits) the default order.
// So the owner can always reorder.
function keepOrderOf(limit)
{
    return limit?.keep?.length
        ? [...limit.keep]
        : [...NAME_LIMIT_PARTS];
}

function disabledAttribute(disabled)
{
    return disabled
        ? DISABLED_ATTRIBUTE
        : '';
}

// A part's keep-order label, or the part's own key when the text files have none.
function namePartLabel(part)
{
    const key = `${NAME_PART_TEXT_PREFIX}${part}`;
    const label = StudioText(key);
    return label === key
        ? part
        : label;
}

function keepMoveHtml(
    part,
    direction,
    disabled,
    arrowKey,
    labelKey,
)
{
    const label = EscapeHtml(StudioText(labelKey, { part }));
    const arrow = StudioText(arrowKey);
    return `<button type="button" class="${LimitClass.keepMove}" data-dir="${direction}" `
        + `${disabledAttribute(disabled)} aria-label="${label}">${arrow}</button>`;
}

function keepItemHtml(
    part,
    index,
    count,
)
{
    const label = EscapeHtml(namePartLabel(part));
    const item = `<li class="${LimitClass.keepItem}" data-part="${EscapeHtml(part)}">`;
    return `${item}<span>${label}</span>`
        + keepMoveHtml(
            part,
            MOVE_UP,
            index === 0,
            LimitText.upIcon,
            LimitText.moveUp,
        )
        + keepMoveHtml(
            part,
            MOVE_DOWN,
            index === count - 1,
            LimitText.downIcon,
            LimitText.moveDown,
        )
        + '</li>';
}

function maxCharsInputHtml(maxChars)
{
    const placeholder = EscapeHtml(StudioText(LimitText.maxCharsPlaceholder));
    const label = EscapeHtml(StudioText(LimitText.maxCharsLabel));
    return `<input type="number" class="${LimitClass.input} ${LimitClass.maxChars}" `
        + `min="1" step="1" value="${maxChars}" placeholder="${placeholder}" `
        + `aria-label="${label}" />`;
}

function namingLimitHtml(
    limit,
    keep,
    pending,
)
{
    const pendingClass = pending
        ? ` ${LimitClass.pending}`
        : '';
    const maxChars = Number.isFinite(limit?.maxChars)
        ? EscapeHtml(limit.maxChars)
        : '';
    const items = keep.map((part, index) =>
        keepItemHtml(
            part,
            index,
            keep.length,
        )
    ).join('');
    const heading = StudioText(LimitText.heading);
    const nameLength = StudioText(LimitText.nameLength);
    const charactersMax = StudioText(LimitText.charactersMax);
    return `<summary class="${LimitClass.sectionHead}"><h3>${heading}</h3></summary>`
        + NAMING_HTML_BREAK
        + `<div class="${LimitClass.row}${pendingClass}"><span>${nameLength}</span>`
        + `<span class="${LimitClass.sentence}">`
        + maxCharsInputHtml(maxChars)
        + `<span class="${LimitClass.words}">${charactersMax}</span></span>`
        + NAMING_HTML_BREAK
        + `<div class="${LimitClass.example}">${StudioText(LimitText.example)}</div></div>`
        + NAMING_HTML_BREAK
        + `<ol class="${LimitClass.keepList}">${items}</ol>`;
}

function stageMaxChars(stage, raw)
{
    const chars = Math.round(Number(raw));
    // Empty: no limit. A keep order already set stays, with no maxChars.
    if (raw === '')
    {
        stage((card) =>
        {
            if (card.limit?.keep)
            {
                card.limit = { keep: [...card.limit.keep] };
            }
            else
            {
                delete card.limit;
            }
        });
    }
    else if (Number.isFinite(chars) && chars >= 1)
    {
        stage((card) =>
        {
            card.limit = {
                maxChars: chars,
                keep: keepOrderOf(card.limit),
            };
        });
    }
}

function moveKeepPart(
    card,
    part,
    direction,
)
{
    // Reordering never sets a length: with the box empty the limit stays off.
    const maxChars = Number.isFinite(card.limit?.maxChars)
        ? { maxChars: card.limit.maxChars }
        : {};
    const next = {
        ...maxChars,
        keep: keepOrderOf(card.limit),
    };
    const from = next.keep.indexOf(part);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= next.keep.length)
    {
        return;
    }
    [next.keep[from], next.keep[to]] = [next.keep[to], next.keep[from]];
    card.limit = next;
}

function wireNamingLimit(group, stage)
{
    const maxChars = group.querySelector(`.${LimitClass.maxChars}`);
    maxChars.addEventListener(CHANGE_EVENT, (event) =>
    {
        stageMaxChars(stage, event.target.value.trim());
    });
    for (const button of group.querySelectorAll(`.${LimitClass.keepMove}`))
    {
        button.addEventListener(CLICK_EVENT, () =>
        {
            const part = button.closest(`.${LimitClass.keepItem}`).dataset.part;
            const direction = Number(button.dataset.dir);
            stage((card) =>
                moveKeepPart(
                    card,
                    part,
                    direction,
                )
            );
            const moveSelector = `.${LimitClass.keepItem}[data-part="${part}"] `
                + `.${LimitClass.keepMove}[data-dir="${direction}"]`;
            group.querySelector(moveSelector)?.focus();
        });
    }
}

// The card name length limit (scoring.naming.card.limit): a characters box and the keep order.
// The keep order runs most important first; Apply renames, and an empty box means no limit.
export function RenderNamingLimitGroup(container, query)
{
    if (query && !StudioText(LimitText.searchTerms).includes(query))
    {
        return;
    }
    const shown = () => ShownScoring().naming?.card?.limit || null;
    const appliedLimit = () => state.scoring.naming?.card?.limit || null;
    const group = document.createElement(GROUP_TAG);
    group.className = LimitClass.group;
    group.dataset.section = NAMING_SECTION_ID;
    group.open = true;
    RememberSection(group);
    const draw = () =>
    {
        const limit = shown();
        const keep = keepOrderOf(limit);
        const pending = JSON.stringify(limit) !== JSON.stringify(appliedLimit());
        group.classList.toggle(LimitClass.pending, pending);
        group.innerHTML = namingLimitHtml(
            limit,
            keep,
            pending,
        );
        wireNamingLimit(group, stage);
    };
    const stage = (edit) =>
    {
        ApplyWeightEdit(() =>
        {
            const naming = state.scoring.naming ||= Clone(shippedScoring.naming);
            edit(naming.card ||= {});
        });
        draw();
    };
    draw();
    container.appendChild(group);
}
