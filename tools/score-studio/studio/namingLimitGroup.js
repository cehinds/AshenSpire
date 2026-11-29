// The Weights tab's Naming group: the card name length limit and the keep order, staged like
// other weight edits.
import { scoring as shippedScoring } from '../../../src/content/generated/scoring.js';
import { NAME_LIMIT_PARTS } from '../../../src/model/activeScoring.js';
import { state } from './studioState.js';
import { Clone, EscapeHtml } from './studioCore.js';
import { ApplyWeightEdit, ShownScoring } from './weightStaging.js';
import { RememberSection } from './sections.js';

const NAMING_SEARCH_TEXT = 'naming name length limit characters keep order';
// Line breaks the Naming group's markup has always carried between its parts.
const NAMING_HTML_BREAK = '\n      ';
// What each part of a convention name is, for the keep-order list.
const NAME_PART_LABELS = Object.freeze({
    base: 'Base word (Strike)',
    rank: 'Rank numeral (II)',
    upgrade: 'Upgrade mark (+)',
    element: 'Element word (Frost)',
    effect: 'Second-effect word (Searing)',
    rarity: 'Rarity word (Greater)',
});
const NAMING_EXAMPLE = 'Too long: drop parts from the bottom of this list until the name fits. '
    + 'Base, rank and upgrade always stay. Empty: no limit.';

// The keep order a limit uses; an empty or missing list shows (and edits) the default order, so
// the owner can always reorder.
function keepOrderOf(limit)
{
    return limit?.keep?.length
        ? [...limit.keep]
        : [...NAME_LIMIT_PARTS];
}

function disabledAttribute(disabled)
{
    return disabled
        ? 'disabled'
        : '';
}

function keepMoveHtml(part, direction, disabled, arrow, word)
{
    const label = EscapeHtml(`Move ${part} ${word}`);
    return `<button type="button" class="naming-keep-move" data-dir="${direction}" `
        + `${disabledAttribute(disabled)} aria-label="${label}">${arrow}</button>`;
}

function keepItemHtml(part, index, count)
{
    const label = EscapeHtml(NAME_PART_LABELS[part] || part);
    return `<li class="naming-keep-item" data-part="${EscapeHtml(part)}"><span>${label}</span>`
        + keepMoveHtml(part, '-1', index === 0, '↑', 'up')
        + keepMoveHtml(part, '1', index === count - 1, '↓', 'down')
        + '</li>';
}

function namingLimitHtml(limit, keep, pending)
{
    const pendingClass = pending
        ? ' is-pending'
        : '';
    const maxChars = Number.isFinite(limit?.maxChars)
        ? EscapeHtml(limit.maxChars)
        : '';
    const items = keep.map((part, index) => keepItemHtml(part, index, keep.length)).join('');
    return '<summary class="section-head"><h3>Naming</h3></summary>'
        + NAMING_HTML_BREAK
        + `<div class="weight-row naming-limit-row${pendingClass}"><span>Name length</span>`
        + '<span class="weight-sentence">'
        + '<input type="number" class="weight-input naming-max-chars" '
        + `min="1" step="1" value="${maxChars}" placeholder="none" `
        + 'aria-label="Most characters in a card name" />'
        + '<span class="weight-words">characters max</span></span>'
        + NAMING_HTML_BREAK
        + `<div class="weight-example">${NAMING_EXAMPLE}</div></div>`
        + NAMING_HTML_BREAK
        + `<ol class="naming-keep-list">${items}</ol>`;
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

function moveKeepPart(card, part, direction)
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
    group.querySelector('.naming-max-chars').addEventListener('change', (event) =>
    {
        stageMaxChars(stage, event.target.value.trim());
    });
    for (const button of group.querySelectorAll('.naming-keep-move'))
    {
        button.addEventListener('click', () =>
        {
            const part = button.closest('.naming-keep-item').dataset.part;
            const direction = Number(button.dataset.dir);
            stage((card) => moveKeepPart(card, part, direction));
            const moveSelector = `.naming-keep-item[data-part="${part}"] `
                + `.naming-keep-move[data-dir="${direction}"]`;
            group.querySelector(moveSelector)?.focus();
        });
    }
}

// The card name length limit (scoring.naming.card.limit): a characters box and the keep order,
// most important first. Edits are staged like other weight edits; Apply renames. Empty: no limit.
export function RenderNamingLimitGroup(container, query)
{
    if (query && !NAMING_SEARCH_TEXT.includes(query))
    {
        return;
    }
    const shown = () => ShownScoring().naming?.card?.limit || null;
    const appliedLimit = () => state.scoring.naming?.card?.limit || null;
    const group = document.createElement('details');
    group.className = 'weight-group-card studio-section naming-limit-group';
    group.dataset.section = 'weights-naming-limit';
    group.open = true;
    RememberSection(group);
    const draw = () =>
    {
        const limit = shown();
        const keep = keepOrderOf(limit);
        const pending = JSON.stringify(limit) !== JSON.stringify(appliedLimit());
        group.classList.toggle('is-pending', pending);
        group.innerHTML = namingLimitHtml(limit, keep, pending);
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
