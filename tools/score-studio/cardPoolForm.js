// tools/score-studio/cardPoolForm.js — the Generate cards modal's form.
//
// Settings <-> form only: RenderPoolForm returns the form's HTML, ReadPoolForm reads it back and
// UpdatePoolSums refreshes the live totals. The plan is src/model/cardPoolPlan.js.
import {
    SCHOOLS,
    CAMPS,
    CARD_TYPES,
    RANGES,
    KEYWORDS,
    RIDER_EFFECTS,
} from '../../src/model/cardGenerator.js';
import { RARITIES, COSTS, EFFECT_COUNTS, NormalisePercent } from '../../src/model/cardPoolPlan.js';
import { StudioText } from './studioText.js';

export const POOL_MODES = Object.freeze([
    {
        id: 'replaceGenerated',
        label: StudioText('toolsDialogs.cardPoolForm.modes.replaceGenerated'),
        tip: StudioText('toolsDialogs.cardPoolForm.modes.replaceGeneratedTip'),
    },
    {
        id: 'replaceAll',
        label: StudioText('toolsDialogs.cardPoolForm.modes.replaceAll'),
        tip: StudioText('toolsDialogs.cardPoolForm.modes.replaceAllTip'),
    },
    {
        id: 'add',
        label: StudioText('toolsDialogs.cardPoolForm.modes.add'),
        tip: StudioText('toolsDialogs.cardPoolForm.modes.addTip'),
    },
]);

const DEFAULT_MODE = 'replaceGenerated';
const DEFAULT_CLASS = 'colorless';
const DEFAULT_SEED = '1';
const NO_SCHOOL = 'none';
const UNRANKED_KEY = '0';
const SINGLE_EFFECT_KEY = '1';
const FULL_PERCENT = 100;
const COUNT_MAX = 999;
const MODE_INPUT_NAME = 'gen-mode';
const OFF_CLASS = 'is-off';
const ElementId = Object.freeze(
    {
        total: 'gen-total',
        classSelect: 'gen-class',
        seed: 'gen-pool-seed',
        dice: 'btn-gen-dice',
        countNote: 'gen-count-note',
    },
);
const DataAttribute = Object.freeze(
    {
        id: 'id',
        countSchool: 'data-count-school',
        countCamp: 'data-count-camp',
        percentPrefix: 'data-pct-',
        odds: 'data-odds',
    },
);
const SumKey = Object.freeze(
    {
        perSchool: 'perSchool',
        perCamp: 'perCamp',
    },
);
const ListName = Object.freeze(
    {
        effects: 'allowedEffects',
        statuses: 'allowedStatuses',
        keywords: 'allowedKeywords',
    },
);
const OddsKey = Object.freeze(
    {
        keyword: 'keywordOdds',
        drawback: 'drawbackOdds',
        area: 'areaOdds',
    },
);

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const words = (id) => cap(id.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());
const SCHOOL_LABEL = { none: StudioText('toolsDialogs.cardPoolForm.noSchool') };
const TYPE_TIP = {
    attack: StudioText('toolsDialogs.cardPoolForm.typeTip.attack'),
    skill: StudioText('toolsDialogs.cardPoolForm.typeTip.skill'),
    smash: StudioText('toolsDialogs.cardPoolForm.typeTip.smash'),
    sweep: StudioText('toolsDialogs.cardPoolForm.typeTip.sweep'),
    counter: StudioText('toolsDialogs.cardPoolForm.typeTip.counter'),
    defend: StudioText('toolsDialogs.cardPoolForm.typeTip.defend'),
};
const EFFECT_LABEL = {
    poise: StudioText('toolsDialogs.cardPoolForm.effectLabel.poise'),
    block: StudioText('toolsDialogs.cardPoolForm.effectLabel.block'),
    damage: StudioText('toolsDialogs.cardPoolForm.effectLabel.damage'),
    draw: StudioText('toolsDialogs.cardPoolForm.effectLabel.draw'),
    heal: StudioText('toolsDialogs.cardPoolForm.effectLabel.heal'),
    cleanse: StudioText('toolsDialogs.cardPoolForm.effectLabel.cleanse'),
    restoreSp: StudioText('toolsDialogs.cardPoolForm.effectLabel.restoreSp'),
    restoreMp: StudioText('toolsDialogs.cardPoolForm.effectLabel.restoreMp'),
    move: StudioText('toolsDialogs.cardPoolForm.effectLabel.move'),
};
const EFFECT_TIP = {
    poise: StudioText('toolsDialogs.cardPoolForm.effectTip.poise'),
    block: StudioText('toolsDialogs.cardPoolForm.effectTip.block'),
    damage: StudioText('toolsDialogs.cardPoolForm.effectTip.damage'),
    draw: StudioText('toolsDialogs.cardPoolForm.effectTip.draw'),
    heal: StudioText('toolsDialogs.cardPoolForm.effectTip.heal'),
    cleanse: StudioText('toolsDialogs.cardPoolForm.effectTip.cleanse'),
    restoreSp: StudioText('toolsDialogs.cardPoolForm.effectTip.restoreSp'),
    restoreMp: StudioText('toolsDialogs.cardPoolForm.effectTip.restoreMp'),
    move: StudioText('toolsDialogs.cardPoolForm.effectTip.move'),
};
const CAMP_TIP = {
    martial: StudioText('toolsDialogs.cardPoolForm.campTip.martial'),
    magic: StudioText('toolsDialogs.cardPoolForm.campTip.magic'),
    hybrid: StudioText('toolsDialogs.cardPoolForm.campTip.hybrid'),
};

function rankName(rank)
{
    return rank === UNRANKED_KEY
        ? StudioText('toolsDialogs.cardPoolForm.unranked')
        : StudioText(
            'toolsDialogs.cardPoolForm.rankName',
            { rank },
        );
}

function effectsName(count)
{
    return count === SINGLE_EFFECT_KEY
        ? StudioText('toolsDialogs.cardPoolForm.effectsNameOne')
        : StudioText(
            'toolsDialogs.cardPoolForm.effectsNameMany',
            { count },
        );
}

function effectsTip(count)
{
    return count === SINGLE_EFFECT_KEY
        ? StudioText(
            'toolsDialogs.cardPoolForm.effectsTipOne',
            { count },
        )
        : StudioText(
            'toolsDialogs.cardPoolForm.effectsTipMany',
            { count },
        );
}

// The percent groups, in form order. `keys` is filled per call for rank (0..maxRank).
export function PercentGroups(maxRank)
{
    return [
        {
            key: 'rarity',
            label: StudioText('toolsDialogs.cardPoolForm.rarityLabel'),
            keys: [...RARITIES],
            name: cap,
            tip: (k) => StudioText('toolsDialogs.cardPoolForm.rarityTip', { rarity: k }),
        },
        {
            key: 'rank',
            label: StudioText('toolsDialogs.cardPoolForm.rankLabel'),
            keys: Array.from({ length: maxRank + 1 }, (_, k) => String(k)),
            name: rankName,
            tip: (k) => StudioText('toolsDialogs.cardPoolForm.rankTip', { rank: rankName(k) }),
        },
        {
            key: 'sp',
            label: StudioText('toolsDialogs.cardPoolForm.spLabel'),
            keys: [...COSTS],
            name: (k) => StudioText('toolsDialogs.cardPoolForm.spName', { cost: k }),
            tip: (k) => StudioText('toolsDialogs.cardPoolForm.spTip', { cost: k }),
        },
        {
            key: 'mp',
            label: StudioText('toolsDialogs.cardPoolForm.mpLabel'),
            keys: [...COSTS],
            name: (k) => StudioText('toolsDialogs.cardPoolForm.mpName', { cost: k }),
            tip: (k) => StudioText('toolsDialogs.cardPoolForm.mpTip', { cost: k }),
        },
        {
            key: 'type',
            label: StudioText('toolsDialogs.cardPoolForm.typeLabel'),
            keys: [...CARD_TYPES],
            name: cap,
            tip: (k) =>
                StudioText('toolsDialogs.cardPoolForm.typeShareTip', { typeTip: TYPE_TIP[k] }),
        },
        {
            key: 'range',
            label: StudioText('toolsDialogs.cardPoolForm.rangeLabel'),
            keys: [...RANGES],
            name: cap,
            tip: (k) => StudioText('toolsDialogs.cardPoolForm.rangeTip', { range: k }),
        },
        {
            key: 'effects',
            label: StudioText('toolsDialogs.cardPoolForm.effectsLabel'),
            keys: [...EFFECT_COUNTS],
            name: effectsName,
            tip: effectsTip,
        },
    ];
}

const esc = (s) =>
    String(s ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]),
    );
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function numberBox(attr, key, label, value, tip, { min = 0, max = COUNT_MAX } = {})
{
    return `<label class="gen-field" title="${esc(tip)}"><span>${
        esc(label)
    }</span><input type="number" min="${min}" max="${max}" step="1" ${attr}="${esc(key)}" value="${
        esc(value ?? '')
    }" aria-label="${esc(label)}" /></label>`;
}
function checkBox(list, key, label, checked, tip)
{
    return `<label class="gen-check" title="${esc(tip)}"><input type="checkbox" data-list="${
        esc(list)
    }" data-key="${esc(key)}" ${checked ? 'checked' : ''} /> <span>${esc(label)}</span></label>`;
}

// A fieldset with a titled legend; `legendExtra` is raw HTML after the legend text.
function fieldset(title, legend, body, legendExtra = '')
{
    return `<fieldset class="gen-group"><legend title="${esc(title)}">${
        esc(legend)
    }${legendExtra}</legend>${body}</fieldset>`;
}

function sumSpan(key)
{
    return ` <span class="gen-sum" data-sum="${key}"></span>`;
}

function renderModes(s)
{
    return POOL_MODES.map((m) =>
        `<label class="gen-check" title="${
            esc(m.tip)
        }"><input type="radio" name="${MODE_INPUT_NAME}" value="${m.id}" ${
            s.mode === m.id ? 'checked' : ''
        } /> <span>${esc(m.label)}</span></label>`
    ).join('');
}

function schoolTip(school)
{
    return school === NO_SCHOOL
        ? StudioText('toolsDialogs.cardPoolForm.noSchoolTip')
        : StudioText(
            'toolsDialogs.cardPoolForm.schoolTip',
            { school: cap(school) },
        );
}

function renderSchools(s)
{
    return SCHOOLS.map((k) =>
        numberBox(
            DataAttribute.countSchool,
            k,
            SCHOOL_LABEL[k] || cap(k),
            s.perSchool?.[k] || '',
            schoolTip(k),
        )
    ).join('');
}

function renderCamps(s)
{
    return CAMPS.map((k) =>
        numberBox(
            DataAttribute.countCamp,
            k,
            cap(k),
            s.perCamp?.[k] || '',
            CAMP_TIP[k],
        )
    ).join('');
}

function renderPercentGroups(s, maxRank)
{
    const sharesTitle = StudioText('toolsDialogs.cardPoolForm.sharesTitle');
    return PercentGroups(maxRank).map((g) => `
    <fieldset class="gen-group" data-group="${g.key}">
      <legend title="${esc(sharesTitle)}">${
          esc(g.label)
      } % <span class="gen-sum" data-sum="${g.key}"></span></legend>
      <div class="gen-grid">${
          g.keys.map((k) =>
              numberBox(
                  DataAttribute.percentPrefix + g.key,
                  k,
                  g.name(k),
                  s[g.key]?.[k] ?? 0,
                  g.tip(k),
                  {
                      max: FULL_PERCENT,
                  },
              )
          ).join('')
      }</div>
    </fieldset>`).join('');
}

function renderClassField(s, ctx)
{
    const classes = ctx.classes.map((c) =>
        `<option value="${esc(c)}" ${s.cls === c ? 'selected' : ''}>${esc(cap(c))}</option>`
    ).join('');
    const classLabel = esc(StudioText('toolsDialogs.cardPoolForm.classLabel'));
    const select =
        `<select id="${ElementId.classSelect}" aria-label="${classLabel}">${classes}</select>`;
    return `<label class="gen-field" title="${
        esc(StudioText('toolsDialogs.cardPoolForm.classTip'))
    }"><span>${classLabel}</span>${select}</label>`;
}

function renderDiceButton()
{
    const tip = esc(StudioText('toolsDialogs.cardPoolForm.diceTip'));
    const label = esc(StudioText('toolsDialogs.cardPoolForm.diceLabel'));
    const icon = esc(StudioText('toolsDialogs.cardPoolForm.diceIcon'));
    const attributes = `id="${ElementId.dice}" type="button" class="s-btn" title="${tip}"`;
    return `<button ${attributes} aria-label="${label}">${icon}</button>`;
}

function renderSeedField(s)
{
    const seedLabel = esc(StudioText('toolsDialogs.cardPoolForm.seedLabel'));
    const input = `<input id="${ElementId.seed}" type="text" maxlength="24" value="${
        esc(s.seed)
    }" aria-label="${seedLabel}" />`;
    const seedRow = `<span class="gen-seed-row">${input}${renderDiceButton()}</span>`;
    return `<label class="gen-field gen-seed" title="${
        esc(StudioText('toolsDialogs.cardPoolForm.seedTip'))
    }"><span>${seedLabel}</span>${seedRow}</label>`;
}

function renderCardsFieldset(s, ctx)
{
    const totalBox = numberBox(
        DataAttribute.id,
        ElementId.total,
        StudioText('toolsDialogs.cardPoolForm.totalLabel'),
        s.total,
        StudioText('toolsDialogs.cardPoolForm.totalTip'),
        { min: 0, max: COUNT_MAX },
    );
    return `<fieldset class="gen-group"><legend title="${
        esc(StudioText('toolsDialogs.cardPoolForm.cardsTitle'))
    }">${esc(StudioText('toolsDialogs.cardPoolForm.cardsLegend'))}</legend>
      <div class="gen-grid">
        ${totalBox}
        ${renderClassField(s, ctx)}
        ${renderSeedField(s)}
      </div>
      <p class="studio-muted gen-note" id="${ElementId.countNote}"></p>
    </fieldset>`;
}

function renderAllowedEffects(s)
{
    const allowedEffects = new Set(s.allowedEffects || []);
    const boxes = RIDER_EFFECTS.map((k) =>
        checkBox(ListName.effects, k, EFFECT_LABEL[k], allowedEffects.has(k), EFFECT_TIP[k])
    ).join('');
    return fieldset(
        StudioText('toolsDialogs.cardPoolForm.effectsAllowedTitle'),
        StudioText('toolsDialogs.cardPoolForm.effectsAllowedLegend'),
        `<div class="gen-checks">${boxes}</div>`,
    );
}

function renderAllowedStatuses(s, ctx)
{
    const allowedStatuses = new Set(s.allowedStatuses || []);
    const boxes = ctx.statuses.map((k) =>
        checkBox(
            ListName.statuses,
            k,
            words(k),
            allowedStatuses.has(k),
            StudioText('toolsDialogs.cardPoolForm.statusTip', { status: words(k) }),
        )
    ).join('');
    return fieldset(
        StudioText('toolsDialogs.cardPoolForm.statusesTitle'),
        StudioText('toolsDialogs.cardPoolForm.statusesLegend'),
        `<div class="gen-checks">${boxes}</div>`,
    );
}

function renderOddsBoxes(s)
{
    return [
        numberBox(
            DataAttribute.odds,
            OddsKey.keyword,
            StudioText('toolsDialogs.cardPoolForm.keywordOddsLabel'),
            s.keywordOdds,
            StudioText('toolsDialogs.cardPoolForm.keywordOddsTip'),
            { max: FULL_PERCENT },
        ),
        numberBox(
            DataAttribute.odds,
            OddsKey.drawback,
            StudioText('toolsDialogs.cardPoolForm.drawbackOddsLabel'),
            s.drawbackOdds,
            StudioText('toolsDialogs.cardPoolForm.drawbackOddsTip'),
            { max: FULL_PERCENT },
        ),
        numberBox(
            DataAttribute.odds,
            OddsKey.area,
            StudioText('toolsDialogs.cardPoolForm.areaOddsLabel'),
            s.areaOdds,
            StudioText('toolsDialogs.cardPoolForm.areaOddsTip'),
            { max: FULL_PERCENT },
        ),
    ].join('\n        ');
}

function renderKeywordsFieldset(s)
{
    const allowedKeywords = new Set(s.allowedKeywords || []);
    const boxes = KEYWORDS.map((k) =>
        checkBox(
            ListName.keywords,
            k,
            cap(k),
            allowedKeywords.has(k),
            StudioText('toolsDialogs.cardPoolForm.keywordTip', { keyword: cap(k) }),
        )
    ).join('');
    return `<fieldset class="gen-group"><legend title="${
        esc(StudioText('toolsDialogs.cardPoolForm.keywordsTitle'))
    }">${esc(StudioText('toolsDialogs.cardPoolForm.keywordsLegend'))}</legend>
      <div class="gen-checks">${boxes}</div>
      <div class="gen-grid">
        ${renderOddsBoxes(s)}
      </div>
    </fieldset>`;
}

// The form's HTML. ctx = {maxRank, statuses: [id], classes: [id]}. Every control has a tooltip.
export function RenderPoolForm(s, ctx)
{
    const modes = fieldset(
        StudioText('toolsDialogs.cardPoolForm.modeTitle'),
        StudioText('toolsDialogs.cardPoolForm.modeLegend'),
        `<div class="gen-row">${renderModes(s)}</div>`,
    );
    const schools = fieldset(
        StudioText('toolsDialogs.cardPoolForm.perSchoolTitle'),
        StudioText('toolsDialogs.cardPoolForm.perSchoolLegend'),
        `<div class="gen-grid">${renderSchools(s)}</div>`,
        sumSpan(SumKey.perSchool),
    );
    const camps = fieldset(
        StudioText('toolsDialogs.cardPoolForm.perCampTitle'),
        StudioText('toolsDialogs.cardPoolForm.perCampLegend'),
        `<div class="gen-grid">${renderCamps(s)}</div>`,
        sumSpan(SumKey.perCamp),
    );
    return `
    ${modes}
    ${renderCardsFieldset(s, ctx)}
    ${schools}
    ${camps}
    ${renderPercentGroups(s, ctx.maxRank)}
    ${renderAllowedEffects(s)}
    ${renderAllowedStatuses(s, ctx)}
    ${renderKeywordsFieldset(s)}`;
}

// Reads the form back into settings (percent groups as typed; NormaliseSettings scales them).
export function ReadPoolForm(root, maxRank)
{
    const read = (attr) =>
        Object.fromEntries(
            [...root.querySelectorAll(`[${attr}]`)].map((
                el,
            ) => [el.getAttribute(attr), num(el.value)]),
        );
    const listOf = (list) =>
        [...root.querySelectorAll(`[data-list="${list}"]`)].filter((el) => el.checked).map((el) =>
            el.dataset.key
        );
    const s = {
        mode: root.querySelector(`input[name="${MODE_INPUT_NAME}"]:checked`)?.value || DEFAULT_MODE,
        total: num(root.querySelector(`#${ElementId.total}`)?.value),
        cls: root.querySelector(`#${ElementId.classSelect}`)?.value || DEFAULT_CLASS,
        seed: root.querySelector(`#${ElementId.seed}`)?.value.trim() || DEFAULT_SEED,
        perSchool: read(DataAttribute.countSchool),
        perCamp: read(DataAttribute.countCamp),
        allowedEffects: listOf(ListName.effects),
        allowedStatuses: listOf(ListName.statuses),
        allowedKeywords: listOf(ListName.keywords),
        ...read(DataAttribute.odds),
    };
    for (const g of PercentGroups(maxRank))
    {
        s[g.key] = read(`${DataAttribute.percentPrefix}${g.key}`);
    }
    return s;
}

// Settings with every percent group scaled to whole numbers adding up to 100.
export function NormaliseSettings(s, maxRank)
{
    const out = structuredClone(s);
    for (const g of PercentGroups(maxRank))
    {
        out[g.key] = NormalisePercent(s[g.key] || {}, g.keys);
    }
    return out;
}

const sumOf = (obj) => Object.values(obj || {}).reduce((t, v) => t + Math.max(0, num(v)), 0);

function countSumText(sum)
{
    return sum
        ? StudioText(
            'toolsDialogs.cardPoolForm.countSum',
            { sum },
        )
        : StudioText('toolsDialogs.cardPoolForm.countBlank');
}

function updatePercentSums(root, settings, maxRank)
{
    for (const g of PercentGroups(maxRank))
    {
        const el = root.querySelector(`[data-sum="${g.key}"]`);
        const total = sumOf(settings[g.key]);
        el.textContent = StudioText('toolsDialogs.cardPoolForm.percentTotal', { total });
        el.classList.toggle(OFF_CLASS, total !== FULL_PERCENT);
        el.title = total === FULL_PERCENT
            ? StudioText('toolsDialogs.cardPoolForm.percentFull')
            : StudioText('toolsDialogs.cardPoolForm.percentOff');
    }
}

// Refreshes the live totals: a percent group not at 100 shows its sum in red; the count note
// says what sets the card count.
export function UpdatePoolSums(root, maxRank)
{
    const s = ReadPoolForm(root, maxRank);
    updatePercentSums(root, s, maxRank);
    const schools = sumOf(s.perSchool), camps = sumOf(s.perCamp);
    root.querySelector(`[data-sum="${SumKey.perSchool}"]`).textContent = countSumText(schools);
    root.querySelector(`[data-sum="${SumKey.perCamp}"]`).textContent = countSumText(camps);
    const total = root.querySelector(`#${ElementId.total}`);
    total.disabled = schools > 0;
    root.querySelector(`#${ElementId.countNote}`).textContent = schools > 0
        ? StudioText(
            'toolsDialogs.cardPoolForm.countNoteSchools',
            { count: schools },
        )
        : StudioText(
            'toolsDialogs.cardPoolForm.countNoteTotal',
            { count: s.total },
        );
    return s;
}
