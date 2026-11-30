// The Weights tab's Name words group: each naming table as rows of a tag or object and its word
// pool, shown as chips. Edits are staged like other weight edits; Apply renames auto-named cards.
import { scoring as shippedScoring } from '../../../src/content/generated/scoring.js';
import {
    AddPoolRow,
    AddPoolWord,
    CardsNamedWith,
    EditPoolWord,
    PoolTable,
    PoolWords,
    RemovePoolRow,
    RemovePoolWord,
} from '../namingPoolEdits.js';
import { state } from './studioState.js';
import { Clone, EscapeHtml } from './studioCore.js';
import { ApplyWeightEdit, ShownScoring } from './weightStaging.js';
import { NamingScoring } from './naming.js';
import { RememberSection } from './sections.js';
import { StudioText } from '../studioText.js';
import {
    Delegate,
    DomEvent,
    KeyName,
} from './kit/dom.js';
import poolsConfig from './namingPools.json' with { type: 'json' };

const TEXT_PREFIX = 'cardsTab.namingPools.';
const TABLE_TEXT_PREFIX = `${TEXT_PREFIX}tables.`;
const PoolClass = Object.freeze(poolsConfig.classes);
const POOL_TABLES = Object.freeze(poolsConfig.tables);
const KEY_SOURCE_FIELDS = Object.freeze(poolsConfig.keySources.cardFields);
const GROUP_TAG = 'details';
const NOTE_KEY_PREFIX = '$';
const NAMES_IN_HOVER = 5;
const READONLY_ATTRIBUTE = 'readonly';
const OPEN_ATTRIBUTE = 'open';
const MIN_CHIP_SIZE = 2;
const INPUT_SELECTOR = 'input';
// Which table sections stay open across a redraw, by table index.
const openTables = new Set();

function poolText(key, tokens)
{
    return StudioText(`${TEXT_PREFIX}${key}`, tokens);
}

function isRowKey(key)
{
    return !key.startsWith(NOTE_KEY_PREFIX);
}

function tableAt(naming, path)
{
    return path.reduce((node, step) => node?.[step], naming) || {};
}

function shownTable(path)
{
    return tableAt(NamingScoring(ShownScoring()).naming, path);
}

function appliedTable(path)
{
    return tableAt(NamingScoring(state.scoring).naming, path);
}

function shippedKeys(path)
{
    return Object.keys(tableAt(shippedScoring.naming, path));
}

function rowKeys(table)
{
    return Object.keys(table).filter(isRowKey);
}

function matchesQuery(key, words, query)
{
    if (!query)
    {
        return true;
    }
    return [key, ...words].some(text => text.toLowerCase().includes(query));
}

function chipHover(word)
{
    const cards = CardsNamedWith(state.cards, word);
    if (!cards.length)
    {
        return poolText('usedInNone', { word });
    }
    const shownNames = cards.slice(0, NAMES_IN_HOVER).map(card => card.name);
    const more = cards.length > NAMES_IN_HOVER
        ? poolText('usedInMore')
        : '';
    const names = shownNames.join(poolText('usedInSeparator')) + more;
    return poolText('usedIn', {
        word,
        count: cards.length,
        names,
    });
}

function chipHtml(word, index)
{
    const value = EscapeHtml(word);
    const size = Math.max(MIN_CHIP_SIZE, word.length);
    const removeLabel = EscapeHtml(poolText('removeWordLabel', { word }));
    return `<span class="${PoolClass.chip}" data-index="${index}" `
        + `title="${EscapeHtml(chipHover(word))}">`
        + `<input class="${PoolClass.chipInput}" value="${value}" size="${size}" `
        + `${READONLY_ATTRIBUTE} aria-label="${value}" />`
        + `<button type="button" class="${PoolClass.chipRemove}" aria-label="${removeLabel}">`
        + `${poolText('removeWordIcon')}</button></span>`;
}

function removeRowHtml(key, removable)
{
    if (!removable)
    {
        return '';
    }
    const label = EscapeHtml(poolText('removeRowLabel', { key }));
    return `<button type="button" class="${PoolClass.removeRow}" aria-label="${label}" `
        + `title="${label}">${poolText('removeRowIcon')}</button>`;
}

function rowHtml(row)
{
    const pendingClass = row.pending
        ? ` ${PoolClass.pending}`
        : '';
    const emptyClass = row.words.length
        ? ''
        : ` ${PoolClass.empty}`;
    const key = EscapeHtml(row.key);
    const chips = row.words.map(chipHtml).join('');
    const addLabel = EscapeHtml(poolText('addWordLabel', { key: row.key }));
    const placeholder = EscapeHtml(poolText('addWordPlaceholder'));
    return `<div class="${PoolClass.rowLayout} ${PoolClass.row}${pendingClass}${emptyClass}" `
        + `data-key="${key}">`
        + `<span class="${PoolClass.key}" title="${key}">${key}</span>`
        + `<span class="${PoolClass.chips}">${chips}`
        + `<input class="${PoolClass.addWord}" placeholder="${placeholder}" `
        + `aria-label="${addLabel}" /></span>`
        + removeRowHtml(row.key, row.removable)
        + '</div>';
}

function tableRows(spec, query)
{
    const shown = shownTable(spec.path);
    const applied = appliedTable(spec.path);
    const shipped = new Set(shippedKeys(spec.path));
    return rowKeys(shown).map(key => ({
        key,
        words: PoolWords(shown, key),
        pending: JSON.stringify(shown[key]) !== JSON.stringify(applied[key]),
        removable: !shipped.has(key),
    })).filter(row => matchesQuery(row.key, row.words, query));
}

function addRowHtml(label)
{
    const placeholder = EscapeHtml(poolText('addRowPlaceholder'));
    const aria = EscapeHtml(poolText('addRowLabel', { table: label }));
    return `<div class="${PoolClass.addRow}">`
        + `<input class="${PoolClass.addRowInput}" list="${poolsConfig.keyListId}" `
        + `placeholder="${placeholder}" aria-label="${aria}" /></div>`;
}

function tableHtml(spec, index, query)
{
    const rows = tableRows(spec, query);
    if (query && !rows.length)
    {
        return '';
    }
    const label = StudioText(`${TABLE_TEXT_PREFIX}${spec.textKey}`);
    const open = query || openTables.has(index)
        ? OPEN_ATTRIBUTE
        : '';
    const count = poolText('tableCount', { count: rows.length });
    return `<details class="${PoolClass.table}" data-table="${index}" ${open}>`
        + `<summary class="${PoolClass.tableHead}">${EscapeHtml(label)}`
        + ` <span>${EscapeHtml(count)}</span></summary>`
        + rows.map(rowHtml).join('')
        + addRowHtml(label)
        + '</details>';
}

function keyOptionsHtml()
{
    const keys = new Set();
    for (const card of state.cards)
    {
        for (const field of KEY_SOURCE_FIELDS)
        {
            [card[field]].flat().filter(Boolean).forEach(value => keys.add(String(value)));
        }
    }
    for (const spec of POOL_TABLES)
    {
        rowKeys(shownTable(spec.path)).forEach(key => keys.add(key));
    }
    const options = [...keys].sort().map(key => `<option value="${EscapeHtml(key)}"></option>`);
    return `<datalist id="${poolsConfig.keyListId}">${options.join('')}</datalist>`;
}

function groupHtml(query)
{
    const tables = POOL_TABLES.map((spec, index) =>
        tableHtml(
            spec,
            index,
            query,
        )
    ).join('');
    return `<summary class="${PoolClass.sectionHead}"><h3>${poolText('heading')}</h3></summary>`
        + `<div class="${PoolClass.intro}">${poolText('intro')}</div>`
        + tables
        + keyOptionsHtml();
}

// Edits the staged naming table; a key only the shipped table has is copied in first.
function stageTableEdit(
    spec,
    key,
    edit,
)
{
    const shown = shownTable(spec.path);
    ApplyWeightEdit(() =>
    {
        const naming = state.scoring.naming ||= Clone(shippedScoring.naming);
        const table = PoolTable(naming, spec.path);
        if (key !== undefined && !Object.hasOwn(table, key) && Object.hasOwn(shown, key))
        {
            table[key] = Clone(shown[key]);
        }
        edit(table);
    });
}

function rowContext(element)
{
    const tableElement = element.closest(`.${PoolClass.table}`);
    const row = element.closest(`.${PoolClass.row}`);
    return {
        spec: POOL_TABLES[Number(tableElement.dataset.table)],
        tableIndex: tableElement.dataset.table,
        key: row?.dataset.key,
        index: Number(element.closest(`.${PoolClass.chip}`)?.dataset.index),
    };
}

function focusAfterRedraw(group, context, selector)
{
    const tableSelector = `.${PoolClass.table}[data-table="${context.tableIndex}"]`;
    const rowSelector = context.key === undefined
        ? ''
        : ` .${PoolClass.row}[data-key="${CSS.escape(context.key)}"]`;
    group.querySelector(`${tableSelector}${rowSelector} ${selector}`)?.focus();
}

function commitChip(input, redraw)
{
    const context = rowContext(input);
    input.setAttribute(READONLY_ATTRIBUTE, '');
    stageTableEdit(
        context.spec,
        context.key,
        table =>
            EditPoolWord(
                table,
                context.key,
                context.index,
                input.value,
            ),
    );
    redraw();
}

function startChipEdit(input)
{
    input.dataset.original = input.value;
    input.removeAttribute(READONLY_ATTRIBUTE);
    input.select();
}

function chipKeyDown(event, input, redraw)
{
    if (input.hasAttribute(READONLY_ATTRIBUTE))
    {
        if (event.key === KeyName.Enter)
        {
            startChipEdit(input);
        }
        return;
    }
    if (event.key === KeyName.Escape)
    {
        input.value = input.dataset.original;
        input.setAttribute(READONLY_ATTRIBUTE, '');
        return;
    }
    if (event.key === KeyName.Enter)
    {
        event.preventDefault();
        input.blur();
    }
}

function addWord(input, group, redraw)
{
    const context = rowContext(input);
    stageTableEdit(
        context.spec,
        context.key,
        table =>
            AddPoolWord(
                table,
                context.key,
                input.value,
            ),
    );
    redraw();
    focusAfterRedraw(
        group,
        context,
        `.${PoolClass.addWord}`,
    );
}

function addRow(input, group, redraw)
{
    const context = rowContext(input);
    const key = input.value.trim();
    stageTableEdit(
        context.spec,
        undefined,
        table => AddPoolRow(table, key),
    );
    redraw();
    focusAfterRedraw(
        group,
        {
            ...context,
            key,
        },
        `.${PoolClass.addWord}`,
    );
}

function removeClicked(button, redraw)
{
    const context = rowContext(button);
    const isRow = button.classList.contains(PoolClass.removeRow);
    stageTableEdit(
        context.spec,
        context.key,
        table =>
            isRow
                ? RemovePoolRow(table, context.key)
                : RemovePoolWord(
                    table,
                    context.key,
                    context.index,
                ),
    );
    redraw();
}

function inputKeyDown(event, input, group, redraw)
{
    if (input.classList.contains(PoolClass.chipInput))
    {
        chipKeyDown(event, input, redraw);
        return;
    }
    if (event.key !== KeyName.Enter)
    {
        return;
    }
    event.preventDefault();
    const handler = input.classList.contains(PoolClass.addRowInput)
        ? addRow
        : addWord;
    handler(
        input,
        group,
        redraw,
    );
}

function wireTableToggles(group)
{
    for (const table of group.querySelectorAll(`.${PoolClass.table}`))
    {
        table.addEventListener(DomEvent.Toggle, () =>
        {
            const index = Number(table.dataset.table);
            if (table.open)
            {
                openTables.add(index);
                return;
            }
            openTables.delete(index);
        });
    }
}

function wireGroup(group, redraw)
{
    Delegate(
        group,
        DomEvent.DoubleClick,
        `.${PoolClass.chipInput}`,
        (event, input) => startChipEdit(input),
    );
    Delegate(
        group,
        DomEvent.KeyDown,
        INPUT_SELECTOR,
        (event, input) =>
            inputKeyDown(
                event,
                input,
                group,
                redraw,
            ),
    );
    group.addEventListener(DomEvent.Blur, event =>
    {
        const input = event.target;
        const editing = input.classList?.contains(PoolClass.chipInput)
            && !input.hasAttribute(READONLY_ATTRIBUTE);
        if (editing)
        {
            commitChip(input, redraw);
        }
    }, true);
    Delegate(
        group,
        DomEvent.Click,
        `.${PoolClass.chipRemove}, .${PoolClass.removeRow}`,
        (event, button) => removeClicked(button, redraw),
    );
}

// The naming word pools (scoring.naming tables named in namingPools.json), one section per table.
export function RenderNamingPoolsGroup(container, query)
{
    const search = (query || '').toLowerCase();
    const group = document.createElement(GROUP_TAG);
    group.className = PoolClass.group;
    group.dataset.section = poolsConfig.sectionId;
    group.open = true;
    RememberSection(group);
    const matchesTerms = !search || poolText('searchTerms').includes(search);
    const draw = () =>
    {
        group.innerHTML = groupHtml(matchesTerms
            ? ''
            : search);
        wireTableToggles(group);
    };
    draw();
    if (!matchesTerms && !group.querySelector(`.${PoolClass.table}`))
    {
        return;
    }
    wireGroup(group, draw);
    container.appendChild(group);
}
