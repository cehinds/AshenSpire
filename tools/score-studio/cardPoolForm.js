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
const DEFAULT_MAX_SAME_NAME = 1;
const DEFAULT_AVOID_COST_DUPLICATES = true;
const DEFAULT_NAMING_CONVENTION = 'standard';
const CUSTOM_NAMING_CONVENTION = 'custom';
const NAMING_CONVENTIONS = Object.freeze([
    {
        id: 'standard',
        label: StudioText('toolsDialogs.cardPoolForm.namingConventions.standard'),
    },
    {
        id: 'elementFirst',
        label: StudioText('toolsDialogs.cardPoolForm.namingConventions.elementFirst'),
    },
    {
        id: 'descriptive',
        label: StudioText('toolsDialogs.cardPoolForm.namingConventions.descriptive'),
    },
    {
        id: 'costTier',
        label: StudioText('toolsDialogs.cardPoolForm.namingConventions.costTier'),
    },
    {
        id: 'custom',
        label: StudioText('toolsDialogs.cardPoolForm.namingConventions.custom'),
    },
]);
const NO_SCHOOL = 'none';
const UNRANKED_KEY = '0';
const SINGLE_EFFECT_KEY = '1';
const FULL_PERCENT = 100;
const COUNT_MAX = 999;
const MAX_SAME_NAME_LIMIT = 99;
const MODE_INPUT_NAME = 'gen-mode';
const OFF_CLASS = 'is-off';
const ElementId = Object.freeze(
    {
        total: 'gen-total',
        classSelect: 'gen-class',
        seed: 'gen-pool-seed',
        dice: 'btn-gen-dice',
        countNote: 'gen-count-note',
        maxSameName: 'gen-max-same-name',
        avoidCostDuplicates: 'gen-avoid-cost-duplicates',
        namingConvention: 'gen-naming-convention',
        namingTemplate: 'gen-naming-template',
        namingTemplateWrap: 'gen-naming-template-wrap',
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

function choiceEntries(items, fallbackIds, defaultLabel)
{
    const source = Array.isArray(items)
        ? items
        : fallbackIds;
    return source.map(entry =>
    {
        if (entry && typeof entry === 'object' && entry.id)
        {
            return {
                id: entry.id,
                label: entry.label || defaultLabel(entry.id),
            };
        }
        const id = String(entry);
        return {
            id,
            label: defaultLabel(id),
        };
    });
}

function percentGroupOptions(typeChoicesOrCtx)
{
    if (Array.isArray(typeChoicesOrCtx))
    {
        return {
            types: typeChoicesOrCtx,
            ranges: null,
        };
    }
    if (typeChoicesOrCtx && typeof typeChoicesOrCtx === 'object')
    {
        return {
            types: typeChoicesOrCtx.types ?? null,
            ranges: typeChoicesOrCtx.ranges ?? null,
        };
    }
    return {
        types: null,
        ranges: null,
    };
}

// The percent groups, in form order. `keys` is filled per call for rank (0..maxRank), types & ranges.
export function PercentGroups(maxRank, typeChoicesOrCtx = null)
{
    const { types: typeChoices, ranges: rangeChoices } = percentGroupOptions(typeChoicesOrCtx);
    const typeEntries = choiceEntries(
        Array.isArray(typeChoices) && typeChoices.length ? typeChoices : CARD_TYPES,
        CARD_TYPES,
        cap,
    );
    const typeKeys = typeEntries.map(entry => entry.id);
    const typeLabels = new Map(typeEntries.map(entry => [entry.id, entry.label]));
    const rangeEntries = choiceEntries(
        Array.isArray(rangeChoices) ? rangeChoices : RANGES,
        RANGES,
        cap,
    );
    const rangeKeys = rangeEntries.map(entry => entry.id);
    const rangeLabels = new Map(rangeEntries.map(entry => [entry.id, entry.label]));
    const groups = [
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
            keys: typeKeys,
            name: (k) => typeLabels.get(k) || cap(k),
            tip: (k) =>
                StudioText('toolsDialogs.cardPoolForm.typeShareTip', {
                    typeTip: TYPE_TIP[k] || typeLabels.get(k) || cap(k),
                }),
        },
    ];
    if (rangeKeys.length)
    {
        groups.push({
            key: 'range',
            label: StudioText('toolsDialogs.cardPoolForm.rangeLabel'),
            keys: rangeKeys,
            name: (k) => rangeLabels.get(k) || cap(k),
            tip: (k) => StudioText('toolsDialogs.cardPoolForm.rangeTip', {
                range: rangeLabels.get(k) || k,
            }),
        });
    }
    groups.push({
        key: 'effects',
        label: StudioText('toolsDialogs.cardPoolForm.effectsLabel'),
        keys: [...EFFECT_COUNTS],
        name: effectsName,
        tip: effectsTip,
    });
    return groups;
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

function renderSchools(s, ctx)
{
    const schools = choiceEntries(
        ctx.schools,
        SCHOOLS,
        (id) => SCHOOL_LABEL[id] || cap(id),
    );
    return schools.map(({ id, label }) =>
        numberBox(
            DataAttribute.countSchool,
            id,
            label,
            s.perSchool?.[id] || '',
            schoolTip(id),
        )
    ).join('');
}

function renderCamps(s, ctx)
{
    const camps = choiceEntries(ctx.camps, CAMPS, cap);
    return camps.map(({ id, label }) =>
        numberBox(
            DataAttribute.countCamp,
            id,
            label,
            s.perCamp?.[id] || '',
            CAMP_TIP[id] || label,
        )
    ).join('');
}

function renderPercentGroups(s, maxRank, ctx)
{
    const sharesTitle = StudioText('toolsDialogs.cardPoolForm.sharesTitle');
    return PercentGroups(maxRank, ctx).map((g) => `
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

function renderAllowedEffects(s, ctx)
{
    const allowedEffects = new Set(s.allowedEffects || []);
    const effects = choiceEntries(
        ctx.effects,
        RIDER_EFFECTS,
        (id) => EFFECT_LABEL[id] || cap(id),
    );
    const boxes = effects.map(({ id, label }) =>
        checkBox(ListName.effects, id, label, allowedEffects.has(id), EFFECT_TIP[id] || label)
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
    const statuses = choiceEntries(ctx.statuses || [], [], words);
    const boxes = statuses.map(({ id, label }) =>
        checkBox(
            ListName.statuses,
            id,
            label,
            allowedStatuses.has(id),
            StudioText('toolsDialogs.cardPoolForm.statusTip', { status: label }),
        )
    ).join('');
    return fieldset(
        StudioText('toolsDialogs.cardPoolForm.statusesTitle'),
        StudioText('toolsDialogs.cardPoolForm.statusesLegend'),
        `<div class="gen-checks">${boxes}</div>`,
    );
}

function renderOddsBoxes(s, ctx)
{
    const boxes = [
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
    ];
    if (ctx.areaEnabled !== false)
    {
        boxes.push(
            numberBox(
                DataAttribute.odds,
                OddsKey.area,
                StudioText('toolsDialogs.cardPoolForm.areaOddsLabel'),
                s.areaOdds,
                StudioText('toolsDialogs.cardPoolForm.areaOddsTip'),
                { max: FULL_PERCENT },
            ),
        );
    }
    return boxes.join('\n        ');
}

function renderKeywordsFieldset(s, ctx)
{
    const allowedKeywords = new Set(s.allowedKeywords || []);
    const keywords = choiceEntries(ctx.keywords, KEYWORDS, cap);
    const boxes = keywords.map(({ id, label }) =>
        checkBox(
            ListName.keywords,
            id,
            label,
            allowedKeywords.has(id),
            StudioText('toolsDialogs.cardPoolForm.keywordTip', { keyword: label }),
        )
    ).join('');
    return `<fieldset class="gen-group"><legend title="${
        esc(StudioText('toolsDialogs.cardPoolForm.keywordsTitle'))
    }">${esc(StudioText('toolsDialogs.cardPoolForm.keywordsLegend'))}</legend>
      <div class="gen-checks">${boxes}</div>
      <div class="gen-grid">
        ${renderOddsBoxes(s, ctx)}
      </div>
    </fieldset>`;
}

function renderUniquenessFieldset(s)
{
    const maxSameNameValue = s.maxSameName !== undefined && s.maxSameName !== null
        ? s.maxSameName
        : DEFAULT_MAX_SAME_NAME;
    const avoidCostDuplicates = s.avoidCostDuplicates !== undefined
        ? Boolean(s.avoidCostDuplicates)
        : DEFAULT_AVOID_COST_DUPLICATES;
    const convention = s.namingConvention || DEFAULT_NAMING_CONVENTION;
    const templateValue = typeof s.namingTemplate === 'string'
        ? s.namingTemplate
        : '';
    const maxSameBox = numberBox(
        DataAttribute.id,
        ElementId.maxSameName,
        StudioText('toolsDialogs.cardPoolForm.maxSameNameLabel'),
        maxSameNameValue,
        StudioText('toolsDialogs.cardPoolForm.maxSameNameTip'),
        { min: 0, max: MAX_SAME_NAME_LIMIT },
    );
    const conventionLabel = esc(StudioText('toolsDialogs.cardPoolForm.namingConventionLabel'));
    const conventionOptions = NAMING_CONVENTIONS.map(entry =>
        `<option value="${esc(entry.id)}" ${convention === entry.id ? 'selected' : ''}>${
            esc(entry.label)
        }</option>`
    ).join('');
    const conventionField = `<label class="gen-field" title="${
        esc(StudioText('toolsDialogs.cardPoolForm.namingConventionTip'))
    }"><span>${conventionLabel}</span><select id="${
        ElementId.namingConvention
    }" aria-label="${conventionLabel}">${conventionOptions}</select></label>`;
    const templateLabel = esc(StudioText('toolsDialogs.cardPoolForm.namingTemplateLabel'));
    const templatePlaceholder = esc(
        StudioText('toolsDialogs.cardPoolForm.namingTemplatePlaceholder'),
    );
    const templateHidden = convention === CUSTOM_NAMING_CONVENTION
        ? ''
        : ' hidden';
    const templateField = `<label class="gen-field" id="${
        ElementId.namingTemplateWrap
    }" title="${esc(StudioText('toolsDialogs.cardPoolForm.namingTemplateTip'))}"${templateHidden}>`
        + `<span>${templateLabel}</span><input id="${
            ElementId.namingTemplate
        }" type="text" maxlength="80" value="${esc(templateValue)}" placeholder="${
            templatePlaceholder
        }" aria-label="${templateLabel}" /></label>`;
    const avoidCheck = `<label class="gen-check" title="${
        esc(StudioText('toolsDialogs.cardPoolForm.avoidCostDuplicatesTip'))
    }"><input id="${ElementId.avoidCostDuplicates}" type="checkbox" ${
        avoidCostDuplicates ? 'checked' : ''
    } /> <span>${esc(StudioText('toolsDialogs.cardPoolForm.avoidCostDuplicatesLabel'))}</span></label>`;
    return fieldset(
        StudioText('toolsDialogs.cardPoolForm.uniquenessTitle'),
        StudioText('toolsDialogs.cardPoolForm.uniquenessLegend'),
        `<div class="gen-grid">${maxSameBox}${conventionField}${templateField}</div>`
            + `<div class="gen-checks">${avoidCheck}</div>`,
    );
}

// The form's HTML. ctx = {maxRank, statuses, classes, schools?, camps?, types?, ranges?, effects?, keywords?, areaEnabled?}.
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
        `<div class="gen-grid">${renderSchools(s, ctx)}</div>`,
        sumSpan(SumKey.perSchool),
    );
    const camps = fieldset(
        StudioText('toolsDialogs.cardPoolForm.perCampTitle'),
        StudioText('toolsDialogs.cardPoolForm.perCampLegend'),
        `<div class="gen-grid">${renderCamps(s, ctx)}</div>`,
        sumSpan(SumKey.perCamp),
    );
    return `
    ${modes}
    ${renderCardsFieldset(s, ctx)}
    ${renderUniquenessFieldset(s)}
    ${schools}
    ${camps}
    ${renderPercentGroups(s, ctx.maxRank, ctx)}
    ${renderAllowedEffects(s, ctx)}
    ${renderAllowedStatuses(s, ctx)}
    ${renderKeywordsFieldset(s, ctx)}`;
}

// Reads the form back into settings (percent groups as typed; NormaliseSettings scales them).
export function ReadPoolForm(root, maxRank, typeChoices = null)
{
    const readValue = (el) => el?.value ?? el?.getAttribute?.('value') ?? '';
    const readChecked = (el) => Boolean(el?.checked ?? el?.hasAttribute?.('checked'));
    const read = (attr) =>
        Object.fromEntries(
            [...root.querySelectorAll(`[${attr}]`)].map((
                el,
            ) => [el.getAttribute(attr), num(readValue(el))]),
        );
    const listOf = (list) =>
        [...root.querySelectorAll(`[data-list="${list}"]`)].filter((el) => readChecked(el)).map((el) =>
            el.dataset.key
        );
    const maxSameEl = root.querySelector(`#${ElementId.maxSameName}`);
    const avoidCostEl = root.querySelector(`#${ElementId.avoidCostDuplicates}`);
    const conventionEl = root.querySelector(`#${ElementId.namingConvention}`);
    const templateEl = root.querySelector(`#${ElementId.namingTemplate}`);
    const seedVal = String(readValue(root.querySelector(`#${ElementId.seed}`))).trim();
    const s = {
        mode: readValue(root.querySelector(`input[name="${MODE_INPUT_NAME}"]:checked`)) || DEFAULT_MODE,
        total: num(readValue(root.querySelector(`#${ElementId.total}`))),
        cls: readValue(root.querySelector(`#${ElementId.classSelect}`)) || DEFAULT_CLASS,
        seed: seedVal || DEFAULT_SEED,
        maxSameName: maxSameEl ? Math.max(0, Math.floor(num(readValue(maxSameEl)))) : DEFAULT_MAX_SAME_NAME,
        avoidCostDuplicates: avoidCostEl ? readChecked(avoidCostEl) : DEFAULT_AVOID_COST_DUPLICATES,
        namingConvention: readValue(conventionEl) || DEFAULT_NAMING_CONVENTION,
        namingTemplate: templateEl ? String(readValue(templateEl)).trim() : '',
        perSchool: read(DataAttribute.countSchool),
        perCamp: read(DataAttribute.countCamp),
        allowedEffects: listOf(ListName.effects),
        allowedStatuses: listOf(ListName.statuses),
        allowedKeywords: listOf(ListName.keywords),
        ...read(DataAttribute.odds),
    };
    for (const g of PercentGroups(maxRank, typeChoices))
    {
        s[g.key] = read(`${DataAttribute.percentPrefix}${g.key}`);
    }
    return s;
}

// Settings with every percent group scaled to whole numbers adding up to 100.
export function NormaliseSettings(s, maxRank, typeChoices = null)
{
    const out = structuredClone(s);
    for (const g of PercentGroups(maxRank, typeChoices))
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

function updatePercentSums(root, settings, maxRank, typeChoices = null)
{
    for (const g of PercentGroups(maxRank, typeChoices))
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
export function UpdatePoolSums(root, maxRank, typeChoices = null)
{
    const s = ReadPoolForm(root, maxRank, typeChoices);
    updatePercentSums(root, s, maxRank, typeChoices);
    const schools = sumOf(s.perSchool), camps = sumOf(s.perCamp);
    root.querySelector(`[data-sum="${SumKey.perSchool}"]`).textContent = countSumText(schools);
    root.querySelector(`[data-sum="${SumKey.perCamp}"]`).textContent = countSumText(camps);
    const total = root.querySelector(`#${ElementId.total}`);
    total.disabled = schools > 0;
    const templateWrap = root.querySelector(`#${ElementId.namingTemplateWrap}`);
    if (templateWrap)
    {
        templateWrap.hidden = s.namingConvention !== CUSTOM_NAMING_CONVENTION;
    }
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
