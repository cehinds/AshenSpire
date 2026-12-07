// tools/score-studio/studio/attributesStudio.js — Visual Attribute Designer, Derived Stat Formula
// Editor, Triggered Attribute Rules (`WHEN -> IF -> LIMIT / ODDS -> DO`), Live Stat Calculator,
// and Retroactive 5->4 Migration Wizard with Itemized Diff Preview & Undo/Backup.
import { statRowValue, resolvedRuleRow } from '../../../src/model/derivedStats.js';
import {
    attributeMigrationConfig,
} from '../../../src/content/generated/attributeMigrationConfig.js';
import {
    BuildIdentityMigrationPlan,
    DEFAULT_5_TO_4_MIGRATION,
    MERGE_POLICIES,
    NormalizeMigrationPlan,
} from '../../../src/model/attributeMigration.js';
import {
    ATTRIBUTE_TRIGGER_EVENTS,
    ATTRIBUTE_TRIGGER_OPS,
} from '../../../src/engine/attributeTriggers.js';
import {
    ApplyStudioAttributeOverrides,
    Clone,
    EscapeHtml,
    registries,
} from './studioCore.js';
import { Toast } from './toast.js';
import { RenderRuleBuilder } from './kit/ruleBuilder.js';
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import { SystemsText } from './kit/systemsText.js';
import {
    SystemsHistoryButtonsHtml,
    SystemsSyncBadgeHtml,
} from './kit/systemsChrome.js';
import { CreateSystemsStore } from './kit/systemsStore.js';
import {
    SystemsFocusButtonHtml,
    ToggleSystemsFocus,
} from './kit/systemsFocus.js';

const ATTR_PANEL = Object.freeze(systemsConfig.panels.attributes);
const {
    numbers: SYS_NUMS,
    flags: SYS_FLAGS,
    tokens: SYS_TOKENS,
    chrome: SYS_CHROME,
    toastLevels: TOAST_LEVELS,
    emptyCount: ZERO_COUNT,
    endpoints: SYS_ENDPOINTS,
    http: SYS_HTTP,
    classIds: CLASS_IDS,
    attributeDefaults: ATTR_DEFAULTS,
} = systemsConfig;
const {
    inputBounds: ATTR_BOUNDS,
    derivedFieldKeys: DERIVED_KEYS,
} = ATTR_DEFAULTS;
const JSON_HEADERS = Object.freeze({
    [SYS_HTTP.contentTypeHeader]: SYS_HTTP.jsonMime,
});
const MIG_ID_SANITIZE_REGEX = new RegExp(
    attributeMigrationConfig.idSanitizePattern,
    attributeMigrationConfig.patterns.globalFlag,
);
const SOURCE_SPLIT_REGEX = new RegExp(attributeMigrationConfig.sourceSplitPattern);

const DERIVED_ROW_LABELS = Object.freeze(
    ATTR_DEFAULTS.derivedRowIds.map(id => ({
        id,
        label: SystemsText(`attributes.formulas.rowLabels.${id}`),
    })),
);

const TRIGGER_EVENT_OPTIONS = ATTRIBUTE_TRIGGER_EVENTS.map(id => ({
    id,
    label: SystemsText(`attributes.triggerEvents.${id}`),
}));

const TRIGGER_OP_OPTIONS = ATTRIBUTE_TRIGGER_OPS.map(id => ({
    id,
    label: SystemsText(`attributes.triggerOps.${id}`),
}));

const attrState = {
    loaded: SYS_FLAGS.no,
    writable: SYS_FLAGS.yes,
    dirty: SYS_FLAGS.no,
    attributes: [],
    derivedStatRules: null,
    attributeRules: null,
    creationModes: [],
    coreStats: null,
    charactersDefaults: null,
    baseline: null,
    selectedId: null,
    undoStack: [],
    redoStack: [],
    lastBackupId: null,
    calcClass: ATTR_DEFAULTS.defaultCalcClass,
    calcLevel: ATTR_DEFAULTS.defaultCalcLevel,
    calcAttrs: {},
    migrationDraft: null,
    migrationPreview: null,
};

function snapshotAttrData()
{
    return Clone({
        attributes: attrState.attributes,
        derivedStatRules: attrState.derivedStatRules,
        attributeRules: attrState.attributeRules,
        coreStats: attrState.coreStats,
        charactersDefaults: attrState.charactersDefaults,
    });
}

const attrStore = CreateSystemsStore({
    draftKey: ATTR_PANEL.draftKey,
    panelId: ATTR_PANEL.panelId,
    state: attrState,
    snapshot: snapshotAttrData,
    isValidDraft: payload => (
        Array.isArray(payload?.attributes)
        && payload.attributes.length > SYS_NUMS.zero
    ),
    onSync: syncLiveOverrides,
    onAfterHistory: () =>
    {
        RenderAttributesStudio();
    },
    onDraftRestored: () =>
    {
        Toast(SystemsText(ATTR_PANEL.restoredToastKey));
    },
});

function pushUndo()
{
    attrStore.pushUndo();
}

function syncLiveOverrides()
{
    ApplyStudioAttributeOverrides({
        attributes: attrState.attributes,
        derivedStatRules: attrState.derivedStatRules,
        attributeRules: attrState.attributeRules,
    });
}

function ensureCalcAttrs()
{
    for (const attr of attrState.attributes)
    {
        if (!Number.isFinite(attrState.calcAttrs[attr.id]))
        {
            attrState.calcAttrs[attr.id] = attr.startingValue ?? SYS_NUMS.one;
        }
    }
}

async function loadFromServer()
{
    try
    {
        const response = await fetch(SYS_ENDPOINTS.attributesConfig);
        if (!response.ok)
        {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        attrState.writable = data.writable !== SYS_FLAGS.no;
        attrState.attributes = Clone(data.attributes || []);
        attrState.derivedStatRules = Clone(
            data.derivedStatRules || {
                rulesetVersion: ATTR_DEFAULTS.derivedRulesetVersion,
                defaults: { perLevel: SYS_NUMS.zero },
                rules: {},
            },
        );
        attrState.attributeRules = Clone(
            data.attributeRules || {
                defaultMode: ATTR_DEFAULTS.defaultRuleMode,
                presets: {},
            },
        );
        attrState.creationModes = Clone(data.creationModes || []);
        attrState.coreStats = Clone(data.coreStats || null);
        attrState.charactersDefaults = Clone(data.charactersDefaults || null);
    }
    catch
    {
        attrState.writable = SYS_FLAGS.no;
        attrState.attributes = Clone(registries.attributes.all());
        attrState.derivedStatRules = Clone(registries.derivedStatRules);
        attrState.attributeRules = Clone(registries.attributeRules);
        attrState.creationModes = Clone(registries.creationModes.all());
    }
    attrStore.markBaseline();
    attrStore.restoreSavedDraft();
    attrState.loaded = SYS_FLAGS.yes;
    if (!attrState.selectedId || !attrState.attributes.some(a => a.id === attrState.selectedId))
    {
        attrState.selectedId = attrState.attributes[SYS_NUMS.zero]?.id || null;
    }
    ensureCalcAttrs();
    syncLiveOverrides();
}

function syncCoreStatsAndDefaults()
{
    const rules = attrState.derivedStatRules?.rules || {};
    const ids = attrState.attributes.map(a => a.id);
    if (attrState.coreStats)
    {
        const gains = {};
        for (const id of ids)
        {
            gains[id] = {};
            if (rules.hp?.[id] > SYS_NUMS.zero)
            {
                gains[id].hp = rules.hp[id];
            }
            if (rules.mana?.[id] > SYS_NUMS.zero)
            {
                gains[id].mp = rules.mana[id];
            }
            if (rules.stamina?.[id] > SYS_NUMS.zero)
            {
                gains[id].sp = rules.stamina[id];
            }
            if (rules.poise?.[id] > SYS_NUMS.zero)
            {
                gains[id].poise = rules.poise[id];
            }
        }
        attrState.coreStats.levelGains = gains;
        if (Number.isFinite(rules.hp?.base))
        {
            attrState.coreStats.poolBases = {
                ...(attrState.coreStats.poolBases || {}),
                hp: rules.hp.base,
            };
        }
        if (Number.isFinite(rules.mana?.base))
        {
            attrState.coreStats.poolBases = {
                ...(attrState.coreStats.poolBases || {}),
                mana: rules.mana.base,
            };
        }
        if (Number.isFinite(rules.stamina?.base))
        {
            attrState.coreStats.poolBases = {
                ...(attrState.coreStats.poolBases || {}),
                stamina: rules.stamina.base,
            };
        }
    }
    if (attrState.charactersDefaults?.statRules)
    {
        for (const [poolKey, ruleKey] of ATTR_DEFAULTS.poolRulePairs)
        {
            const row = rules[ruleKey];
            if (!row)
            {
                continue;
            }
            const nextRow = {};
            for (const id of ids)
            {
                if (Number.isFinite(row[id]) && row[id] > SYS_NUMS.zero)
                {
                    nextRow[id] = row[id];
                }
            }
            const existingPerLevel = attrState.charactersDefaults.statRules[poolKey]?.perLevel;
            nextRow.perLevel = row.perLevel ?? existingPerLevel ?? SYS_NUMS.zero;
            attrState.charactersDefaults.statRules[poolKey] = nextRow;
        }
    }
}

async function saveToRepo()
{
    syncCoreStatsAndDefaults();
    try
    {
        const response = await fetch(SYS_ENDPOINTS.attributesConfig, {
            method: SYS_HTTP.methodPost,
            headers: JSON_HEADERS,
            body: JSON.stringify({
                attributes: attrState.attributes,
                derivedStatRules: {
                    ...attrState.derivedStatRules,
                    rulesetVersion: ATTR_DEFAULTS.derivedRulesetVersion,
                },
                attributeRules: attrState.attributeRules,
                coreStats: attrState.coreStats,
                charactersDefaults: attrState.charactersDefaults,
            }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok)
        {
            throw new Error(data.error || `Save failed (${response.status})`);
        }
        attrState.baseline = snapshotAttrData();
        attrState.dirty = SYS_FLAGS.no;
        syncLiveOverrides();
        Toast(
            SystemsText(
                'attributes.toasts.saved',
                { count: data.written?.length || ZERO_COUNT },
            ),
        );
        RenderAttributesStudio();
    }
    catch (error)
    {
        Toast(
            SystemsText('attributes.toasts.saveFailed', { message: error.message }),
            TOAST_LEVELS.error,
        );
    }
}

function renderListPane(host)
{
    const heading = EscapeHtml(
        SystemsText('attributes.list.heading', { count: attrState.attributes.length }),
    );
    const newLabel = EscapeHtml(SystemsText('attributes.list.newButton'));
    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${heading}</h3>
            <button id="attr-btn-add" class="s-btn s-btn-sm s-btn-primary" type="button">
                ${newLabel}
            </button>
        </div>
        <div id="attr-list-items" class="sys-card-list"></div>
    `;
    const listNode = host.querySelector('#attr-list-items');
    attrState.attributes.forEach((attr, index) =>
    {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sys-list-item${attr.id === attrState.selectedId ? ' is-selected' : ''}`;
        const triggerCount = Array.isArray(attr.triggeredRules)
            ? attr.triggeredRules.length
            : ZERO_COUNT;
        const swatchColor = EscapeHtml(attr.color || ATTR_DEFAULTS.defaultSwatchColor);
        const ruleKey = triggerCount > attributeMigrationConfig.orderStep
            ? 'attributes.list.rulePlural'
            : 'attributes.list.ruleSingular';
        const ruleBadgeText = EscapeHtml(SystemsText(ruleKey, { count: triggerCount }));
        const triggerBadge = triggerCount
            ? `<span class="sys-badge ${SYS_CHROME.badgeOkClass}">${ruleBadgeText}</span>`
            : '';
        btn.innerHTML = `
            <span style="display:flex;align-items:center;gap:8px;min-width:0">
                <span class="sys-swatch" style="background:${swatchColor}"></span>
                <span>
                    <strong>${EscapeHtml(attr.label)}</strong>
                    <span class="studio-muted">(${EscapeHtml(attr.shortLabel)})</span>
                </span>
            </span>
            <span style="display:flex;align-items:center;gap:4px">
                ${triggerBadge}
                <span class="studio-muted">#${attr.order}</span>
            </span>
        `;
        btn.addEventListener('click', () =>
        {
            attrState.selectedId = attr.id;
            RenderAttributesStudio();
        });
        listNode.append(btn);
    });

    host.querySelector('#attr-btn-add').addEventListener('click', () =>
    {
        pushUndo();
        const nextNum = attrState.attributes.length + attributeMigrationConfig.orderStep;
        const id = `${attributeMigrationConfig.newRowIdPrefix}${nextNum}`;
        attrState.attributes.push({
            id,
            label: `${attributeMigrationConfig.newRowLabelPrefix}${nextNum}`,
            shortLabel: `${attributeMigrationConfig.newRowShortPrefix}${nextNum}`,
            order: nextNum,
            disclosure: attributeMigrationConfig.disclosure,
            sense: SystemsText('attributes.editor.defaultCustomSense'),
            icon: attributeMigrationConfig.icon,
            color: ATTR_DEFAULTS.defaultSwatchColor,
            startingValue: attributeMigrationConfig.startingValue,
            triggeredRules: [],
        });
        attrState.selectedId = id;
        ensureCalcAttrs();
        RenderAttributesStudio();
    });
}

function renderEditorPane(host)
{
    const selected = attrState.attributes.find(attr => attr.id === attrState.selectedId);
    if (!selected)
    {
        const emptyMsg = EscapeHtml(SystemsText('attributes.editor.emptyState'));
        host.innerHTML = `<p class="studio-muted">${emptyMsg}</p>`;
        return;
    }
    const idx = attrState.attributes.indexOf(selected);
    const upDisabled = idx <= ZERO_COUNT
        ? SYS_CHROME.attrDisabled
        : '';
    const downDisabled = idx >= attrState.attributes.length - attributeMigrationConfig.orderStep
        ? SYS_CHROME.attrDisabled
        : '';
    const delDisabled = attrState.attributes.length <= attributeMigrationConfig.minMappingRows
        ? SYS_CHROME.attrDisabled
        : '';
    const upLabel = EscapeHtml(SystemsText('common.up'));
    const downLabel = EscapeHtml(SystemsText('common.down'));
    const removeLabel = EscapeHtml(SystemsText('common.remove'));
    const idLabel = EscapeHtml(SystemsText('attributes.editor.attributeId'));
    const nameLabel = EscapeHtml(SystemsText('attributes.editor.displayName'));
    const shortLabel = EscapeHtml(SystemsText('attributes.editor.shortLabel'));
    const startLabel = EscapeHtml(SystemsText('attributes.editor.startingValue'));
    const iconLabel = EscapeHtml(SystemsText('attributes.editor.iconKey'));
    const iconPh = EscapeHtml(SystemsText('attributes.editor.iconPlaceholder'));
    const colorLabel = EscapeHtml(SystemsText('attributes.editor.color'));
    const senseLabel = EscapeHtml(SystemsText('attributes.editor.tooltipSense'));
    const formulasHead = EscapeHtml(SystemsText('attributes.editor.formulasHeading'));
    const triggersHead = EscapeHtml(SystemsText('attributes.editor.triggersHeading'));
    const startVal = EscapeHtml(selected.startingValue ?? attributeMigrationConfig.startingValue);
    const defaultColor = attributeMigrationConfig.palette[attributeMigrationConfig.firstSliceIndex];
    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${EscapeHtml(selected.label)} (${EscapeHtml(selected.shortLabel)})</h3>
            <div class="sys-toolbar-group">
                <button id="attr-move-up" class="s-btn s-btn-sm" type="button"${upDisabled}>
                    ${upLabel}
                </button>
                <button id="attr-move-down" class="s-btn s-btn-sm" type="button"${downDisabled}>
                    ${downLabel}
                </button>
                <button id="attr-delete" class="s-btn s-btn-sm" type="button"${delDisabled}>
                    ${removeLabel}
                </button>
            </div>
        </div>
        <div class="sys-form-grid">
            <div class="sys-field">
                <label>${idLabel}</label>
                <input id="attr-edit-id" type="text" value="${EscapeHtml(selected.id)}" />
            </div>
            <div class="sys-field">
                <label>${nameLabel}</label>
                <input id="attr-edit-label" type="text" value="${EscapeHtml(selected.label)}" />
            </div>
            <div class="sys-field">
                <label>${shortLabel}</label>
                <input
                    id="attr-edit-short"
                    type="text"
                    value="${EscapeHtml(selected.shortLabel)}"
                />
            </div>
            <div class="sys-field">
                <label>${startLabel}</label>
                <input
                    id="attr-edit-start"
                    type="number"
                    min="${ATTR_BOUNDS.startingMin}"
                    max="${ATTR_BOUNDS.startingMax}"
                    value="${startVal}"
                />
            </div>
            <div class="sys-field">
                <label>${iconLabel}</label>
                <input
                    id="attr-edit-icon"
                    type="text"
                    value="${EscapeHtml(selected.icon || SYS_TOKENS.empty)}"
                    placeholder="${iconPh}"
                />
            </div>
            <div class="sys-field">
                <label>${colorLabel}</label>
                <input
                    id="attr-edit-color"
                    type="color"
                    value="${EscapeHtml(selected.color || defaultColor)}"
                />
            </div>
            <div class="sys-field is-wide">
                <label>${senseLabel}</label>
                <input
                    id="attr-edit-sense"
                    type="text"
                    value="${EscapeHtml(selected.sense || SYS_TOKENS.empty)}"
                />
            </div>
        </div>

        <div class="sys-pane-head" style="margin-top:8px">
            <h3>${formulasHead}</h3>
        </div>
        <div id="attr-formulas-wrap"></div>

        <div class="sys-pane-head" style="margin-top:8px">
            <h3>${triggersHead}</h3>
        </div>
        <div id="attr-triggers-wrap"></div>
    `;

    host.querySelector('#attr-move-up')?.addEventListener('click', () =>
    {
        if (idx <= SYS_NUMS.zero)
        {
            return;
        }
        pushUndo();
        const [item] = attrState.attributes.splice(idx, SYS_NUMS.one);
        attrState.attributes.splice(idx - SYS_NUMS.one, SYS_NUMS.zero, item);
        attrState.attributes.forEach((a, i) => { a.order = i + SYS_NUMS.one; });
        RenderAttributesStudio();
    });
    host.querySelector('#attr-move-down')?.addEventListener('click', () =>
    {
        if (idx >= attrState.attributes.length - SYS_NUMS.one)
        {
            return;
        }
        pushUndo();
        const [item] = attrState.attributes.splice(idx, SYS_NUMS.one);
        attrState.attributes.splice(idx + SYS_NUMS.one, SYS_NUMS.zero, item);
        attrState.attributes.forEach((a, i) => { a.order = i + SYS_NUMS.one; });
        RenderAttributesStudio();
    });
    host.querySelector('#attr-delete')?.addEventListener('click', () =>
    {
        if (attrState.attributes.length <= SYS_NUMS.one)
        {
            return;
        }
        pushUndo();
        attrState.attributes.splice(idx, SYS_NUMS.one);
        attrState.attributes.forEach((a, i) => { a.order = i + SYS_NUMS.one; });
        attrState.selectedId = attrState.attributes[SYS_NUMS.zero]?.id || null;
        RenderAttributesStudio();
    });

    const bindField = (selector, setter) =>
    {
        host.querySelector(selector)?.addEventListener('change', event =>
        {
            pushUndo();
            setter(event.target.value);
            RenderAttributesStudio();
        });
    };
    bindField('#attr-edit-id', val =>
    {
        const clean = val.trim().replace(/[^A-Za-z0-9_]/g, '');
        if (!clean || clean === selected.id || attrState.attributes.some(a => a.id === clean))
        {
            return;
        }
        const oldId = selected.id;
        selected.id = clean;
        attrState.selectedId = clean;
        for (const row of Object.values(attrState.derivedStatRules?.rules || {}))
        {
            if (Object.hasOwn(row, oldId))
            {
                row[clean] = row[oldId];
                delete row[oldId];
            }
        }
        attrState.calcAttrs[clean] = attrState.calcAttrs[oldId]
            ?? selected.startingValue
            ?? SYS_NUMS.one;
        delete attrState.calcAttrs[oldId];
    });
    bindField('#attr-edit-label', val => { selected.label = val.trim() || selected.id; });
    bindField('#attr-edit-short', val =>
    {
        const fallback = selected.id.slice(
            SYS_NUMS.zero,
            attributeMigrationConfig.shortLabelLength,
        );
        selected.shortLabel = (val.trim() || fallback).toUpperCase();
    });
    bindField('#attr-edit-start', val =>
    {
        selected.startingValue = Number(val) || SYS_NUMS.zero;
    });
    bindField('#attr-edit-icon', val => { selected.icon = val.trim(); });
    bindField('#attr-edit-color', val => { selected.color = val; });
    bindField('#attr-edit-sense', val => { selected.sense = val.trim(); });

    renderFormulaTable(host.querySelector('#attr-formulas-wrap'));
    RenderRuleBuilder({
        doc: document,
        container: host.querySelector('#attr-triggers-wrap'),
        rules: selected.triggeredRules || [],
        schema: {
            whenOptions: TRIGGER_EVENT_OPTIONS,
            doOptions: TRIGGER_OP_OPTIONS,
            doLabel: SystemsText('attributes.ruleBuilder.doLabel'),
            addLabel: SystemsText('attributes.ruleBuilder.addLabel'),
            ifFields: [
                {
                    key: 'cardType',
                    label: SystemsText('attributes.ruleBuilder.cardType'),
                    type: 'select',
                    options: [
                        { id: 'spell', label: SystemsText('attributes.ruleBuilder.cardTypeSpell') },
                        {
                            id: 'attack',
                            label: SystemsText('attributes.ruleBuilder.cardTypeAttack'),
                        },
                        { id: 'skill', label: SystemsText('attributes.ruleBuilder.cardTypeSkill') },
                        { id: 'power', label: SystemsText('attributes.ruleBuilder.cardTypePower') },
                    ],
                },
                {
                    key: 'minAttribute',
                    label: SystemsText(
                        'attributes.ruleBuilder.minStat',
                        { short: selected.shortLabel },
                    ),
                    type: 'number',
                    min: SYS_NUMS.zero,
                    max: ATTR_DEFAULTS.ruleMaxCount,
                },
                {
                    key: 'cardTag',
                    label: SystemsText('attributes.ruleBuilder.cardTag'),
                    type: 'text',
                    placeholder: SystemsText('attributes.ruleBuilder.cardTagPlaceholder'),
                },
            ],
            limitFields: [
                {
                    key: 'perTurn',
                    label: SystemsText('attributes.ruleBuilder.perTurn'),
                    min: SYS_NUMS.one,
                    max: ATTR_DEFAULTS.ruleMaxCount,
                },
                {
                    key: 'perCombat',
                    label: SystemsText('attributes.ruleBuilder.perCombat'),
                    min: SYS_NUMS.one,
                    max: ATTR_DEFAULTS.ruleMaxCount,
                },
            ],
            doFields: [
                {
                    key: 'target',
                    label: SystemsText('attributes.ruleBuilder.target'),
                    type: 'select',
                    defaultValue: 'self',
                    options: [
                        { id: 'self', label: SystemsText('attributes.ruleBuilder.targetSelf') },
                        { id: 'enemy', label: SystemsText('attributes.ruleBuilder.targetEnemy') },
                        {
                            id: 'allEnemies',
                            label: SystemsText('attributes.ruleBuilder.targetAllEnemies'),
                        },
                        {
                            id: 'randomEnemy',
                            label: SystemsText('attributes.ruleBuilder.targetRandomEnemy'),
                        },
                    ],
                },
                {
                    key: 'scaleByAttribute',
                    label: SystemsText(
                        'attributes.ruleBuilder.scaleByStat',
                        { short: selected.shortLabel },
                    ),
                    type: 'boolean',
                    defaultValue: SYS_FLAGS.yes,
                },
                {
                    key: 'scale',
                    label: SystemsText('attributes.ruleBuilder.scale'),
                    type: 'number',
                    min: SYS_NUMS.zero,
                    max: ATTR_DEFAULTS.ruleMaxScale,
                    step: ATTR_DEFAULTS.ruleScaleStep,
                    defaultValue: SYS_NUMS.one,
                },
                {
                    key: 'flat',
                    label: SystemsText('attributes.ruleBuilder.flat'),
                    type: 'number',
                    min: ATTR_DEFAULTS.ruleMinFlat,
                    max: ATTR_DEFAULTS.ruleMaxCount,
                    step: SYS_NUMS.one,
                    defaultValue: SYS_NUMS.zero,
                },
            ],
            defaultRule: () => ({
                id: `${selected.id}_rule_${Date.now()}`,
                name: SystemsText(
                    'attributes.ruleBuilder.defaultRuleName',
                    { label: selected.label },
                ),
                enabled: SYS_FLAGS.yes,
                when: 'cardPlayed',
                if: { cardType: 'spell' },
                limit: {},
                odds: { chancePct: SYS_NUMS.percentScale },
                do: [{ ...ATTR_DEFAULTS.defaultTriggerAction }],
            }),
            presets: [
                {
                    label: SystemsText('attributes.ruleBuilder.presetSpellBlockLabel'),
                    rule: () => ({
                        id: `${selected.id}_spell_block`,
                        name: SystemsText(
                            'attributes.ruleBuilder.presetSpellBlockName',
                            { label: selected.label },
                        ),
                        enabled: SYS_FLAGS.yes,
                        when: 'cardPlayed',
                        if: { cardType: 'spell' },
                        limit: {},
                        odds: { chancePct: SYS_NUMS.percentScale },
                        do: [
                            {
                                op: 'block',
                                target: 'self',
                                scaleByAttribute: SYS_FLAGS.yes,
                                scale: SYS_NUMS.one,
                                flat: SYS_NUMS.zero,
                            },
                        ],
                    }),
                },
            ],
        },
        onChange: nextRules =>
        {
            pushUndo();
            selected.triggeredRules = nextRules;
            RenderAttributesStudio();
        },
    });
}

function renderFormulaTable(host)
{
    const rules = attrState.derivedStatRules?.rules || {};
    const table = document.createElement('table');
    table.className = 'sys-table';
    const headerAttrs = attrState.attributes
        .map(attr => `<th>${EscapeHtml(attr.shortLabel)}</th>`)
        .join('');
    const colStat = EscapeHtml(SystemsText('attributes.formulas.colDerivedStat'));
    const colBase = EscapeHtml(SystemsText('attributes.formulas.colBase'));
    const colLvl = EscapeHtml(SystemsText('attributes.formulas.colPerLevel'));
    const colRound = EscapeHtml(SystemsText('attributes.formulas.colRound'));
    const colMin = EscapeHtml(SystemsText('attributes.formulas.colMin'));
    const colMax = EscapeHtml(SystemsText('attributes.formulas.colMax'));
    table.innerHTML = `
        <thead>
            <tr>
                <th>${colStat}</th>
                <th>${colBase}</th>
                ${headerAttrs}
                <th>${colLvl}</th>
                <th>${colRound}</th>
                <th>${colMin}</th>
                <th>${colMax}</th>
            </tr>
        </thead>
        <tbody></tbody>
    `;
    const tbody = table.querySelector('tbody');
    for (const meta of DERIVED_ROW_LABELS)
    {
        const row = rules[meta.id] || { base: SYS_NUMS.zero, perLevel: SYS_NUMS.zero };
        const tr = document.createElement('tr');
        const attrCells = attrState.attributes
            .map(attr =>
            {
                const val = row[attr.id] ?? SYS_NUMS.zero;
                return (
                    `<td><input type="number" step="${ATTR_BOUNDS.formulaWeightStep}"`
                    + ` min="${ATTR_BOUNDS.formulaWeightMin}"`
                    + ` data-stat="${meta.id}" data-key="${attr.id}" value="${val}" /></td>`
                );
            })
            .join(SYS_TOKENS.empty);
        const rounding = row.rounding || ATTR_DEFAULTS.defaultRounding;
        const roundOpt = mode =>
        {
            const selAttr = rounding === mode ? SYS_CHROME.attrSelected : SYS_TOKENS.empty;
            return `<option value="${mode}"${selAttr}>${mode}</option>`;
        };
        tr.innerHTML = `
            <td><strong>${EscapeHtml(meta.label)}</strong></td>
            <td>
                <input type="number" step="${ATTR_BOUNDS.formulaIntStep}"
                    min="${ATTR_BOUNDS.formulaIntMin}"
                    data-stat="${meta.id}" data-key="${DERIVED_KEYS.base}"
                    value="${row.base ?? SYS_NUMS.zero}" />
            </td>
            ${attrCells}
            <td>
                <input type="number" step="${ATTR_BOUNDS.formulaWeightStep}"
                    min="${ATTR_BOUNDS.formulaWeightMin}"
                    data-stat="${meta.id}" data-key="${DERIVED_KEYS.perLevel}"
                    value="${row.perLevel ?? SYS_NUMS.zero}" />
            </td>
            <td>
                <select data-stat="${meta.id}" data-key="${DERIVED_KEYS.rounding}">
                    ${ATTR_DEFAULTS.roundingModes.map(roundOpt).join(SYS_TOKENS.empty)}
                </select>
            </td>
            <td>
                <input type="number" step="${ATTR_BOUNDS.formulaIntStep}"
                    min="${ATTR_BOUNDS.formulaIntMin}" placeholder="-"
                    data-stat="${meta.id}" data-key="${DERIVED_KEYS.min}"
                    value="${row.min ?? SYS_TOKENS.empty}" />
            </td>
            <td>
                <input type="number" step="${ATTR_BOUNDS.formulaIntStep}"
                    min="${ATTR_BOUNDS.formulaIntMin}" placeholder="-"
                    data-stat="${meta.id}" data-key="${DERIVED_KEYS.max}"
                    value="${row.max ?? SYS_TOKENS.empty}" />
            </td>
        `;
        tr.querySelectorAll('input, select').forEach(control =>
        {
            control.addEventListener('change', () =>
            {
                pushUndo();
                attrState.derivedStatRules.rulesetVersion = ATTR_DEFAULTS.derivedRulesetVersion;
                attrState.derivedStatRules.rules ||= {};
                attrState.derivedStatRules.rules[meta.id] ||= {
                    base: SYS_NUMS.zero,
                    perLevel: SYS_NUMS.zero,
                };
                const targetRow = attrState.derivedStatRules.rules[meta.id];
                const key = control.dataset.key;
                if (key === DERIVED_KEYS.rounding)
                {
                    targetRow.rounding = control.value;
                }
                else if (key === DERIVED_KEYS.min || key === DERIVED_KEYS.max)
                {
                    if (control.value === SYS_TOKENS.empty)
                    {
                        delete targetRow[key];
                    }
                    else
                    {
                        targetRow[key] = Number(control.value);
                    }
                }
                else
                {
                    const val = Number(control.value) || SYS_NUMS.zero;
                    if (key === DERIVED_KEYS.base || key === DERIVED_KEYS.perLevel)
                    {
                        targetRow[key] = val;
                    }
                    else if (val === SYS_NUMS.zero)
                    {
                        delete targetRow[key];
                    }
                    else
                    {
                        targetRow[key] = val;
                    }
                }
                RenderAttributesStudio();
            });
        });
        tbody.append(tr);
    }
    host.replaceChildren(table);
}

function renderCalculatorPane(host)
{
    ensureCalcAttrs();
    const attrSliders = attrState.attributes.map(attr =>
    {
        const val = attrState.calcAttrs[attr.id] ?? SYS_NUMS.one;
        const safeLabel = EscapeHtml(attr.label);
        const safeShort = EscapeHtml(attr.shortLabel);
        const safeId = EscapeHtml(attr.id);
        return `
            <div class="sys-field">
                <label>${safeLabel} (${safeShort}): <strong>${val}</strong></label>
                <input
                    type="range"
                    min="${ATTR_BOUNDS.calcAttrMin}"
                    max="${ATTR_BOUNDS.calcAttrMax}"
                    step="${ATTR_BOUNDS.calcAttrStep}"
                    data-calc-attr="${safeId}"
                    value="${val}"
                />
            </div>
        `;
    }).join('');

    const cardsHtml = DERIVED_ROW_LABELS.map(meta =>
    {
        const row = resolvedRuleRow(attrState.derivedStatRules, meta.id, attrState.calcClass);
        const receipt = row
            ? statRowValue(row, {
                attributes: attrState.calcAttrs,
                level: attrState.calcLevel,
                statId: meta.id,
                lenientAttributes: SYS_FLAGS.yes,
            })
            : {
                value: SYS_NUMS.zero,
                base: SYS_NUMS.zero,
                terms: {},
                levelBonus: SYS_NUMS.zero,
            };
        const termParts = Object.entries(receipt.terms || {})
            .filter(([, value]) => value !== SYS_NUMS.zero)
            .map(([id, value]) => `+${value} ${id}`);
        if (receipt.levelBonus)
        {
            termParts.push(`+${receipt.levelBonus} lvl`);
        }
        const formulaText = `${receipt.base}${termParts.length ? ` ${termParts.join(' ')}` : ''}`;
        return `
            <div class="sys-stat-card">
                <span class="stat-label">${EscapeHtml(meta.label)}</span>
                <span class="stat-value">${receipt.value}</span>
                <span class="stat-formula">${EscapeHtml(formulaText)}</span>
            </div>
        `;
    }).join('');

    const triggerLines = attrState.attributes.flatMap(attr =>
        (attr.triggeredRules || [])
            .filter(rule => rule && rule.enabled !== SYS_FLAGS.no)
            .map(rule =>
            {
                const action = Array.isArray(rule.do)
                    ? (rule.do[SYS_NUMS.zero] || {})
                    : (rule.do || {});
                const statVal = attrState.calcAttrs[attr.id] ?? SYS_NUMS.zero;
                const statTerm = action.scaleByAttribute !== SYS_FLAGS.no
                    ? statVal * (action.scale ?? SYS_NUMS.one)
                    : SYS_NUMS.zero;
                const scaled = Math.floor(statTerm + (action.flat ?? SYS_NUMS.zero));
                const cardTypeHint = rule.if?.cardType
                    ? ` (${EscapeHtml(rule.if.cardType)})`
                    : '';
                return (
                    `<li><strong>${EscapeHtml(attr.label)}</strong>: `
                    + `When <code>${EscapeHtml(rule.when)}</code>${cardTypeHint} `
                    + `-> <code>${EscapeHtml(action.op)}</code> <strong>${scaled}</strong></li>`
                );
            }),
    );

    const calcHeading = EscapeHtml(SystemsText('attributes.calculator.heading'));
    const classLabel = EscapeHtml(SystemsText('attributes.calculator.classLabel'));
    const levelLabel = EscapeHtml(SystemsText('attributes.calculator.levelLabel'));
    const activeRulesHead = EscapeHtml(SystemsText('attributes.calculator.activeRulesHeading'));
    const noRulesMsg = EscapeHtml(SystemsText('attributes.calculator.noTriggeredRules'));
    const classOptionsHtml = CLASS_IDS
        .map(cls =>
        {
            const selAttr = cls === attrState.calcClass
                ? SYS_CHROME.attrSelected
                : '';
            return `<option value="${cls}"${selAttr}>${cls}</option>`;
        })
        .join('');
    const rulesListHtml = triggerLines.length
        ? `<ul style="margin:0;padding-left:18px;font-size:0.8rem">${triggerLines.join('')}</ul>`
        : `<p class="studio-muted" style="margin:0;font-size:0.8rem">${noRulesMsg}</p>`;

    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${calcHeading}</h3>
        </div>
        <div class="sys-form-grid">
            <div class="sys-field">
                <label>${classLabel}</label>
                <select id="attr-calc-class">
                    ${classOptionsHtml}
                </select>
            </div>
            <div class="sys-field">
                <label>${levelLabel} <strong>${attrState.calcLevel}</strong></label>
                <input
                    id="attr-calc-level"
                    type="range"
                    min="${ATTR_BOUNDS.calcLevelMin}"
                    max="${ATTR_BOUNDS.calcLevelMax}"
                    value="${attrState.calcLevel}"
                />
            </div>
            ${attrSliders}
        </div>
        <div class="sys-stat-cards">${cardsHtml}</div>
        <div class="sys-pane-head" style="margin-top:6px">
            <h3>${activeRulesHead}</h3>
        </div>
        ${rulesListHtml}
    `;

    host.querySelector('#attr-calc-class')?.addEventListener('change', event =>
    {
        attrState.calcClass = event.target.value;
        RenderAttributesStudio();
    });
    host.querySelector('#attr-calc-level')?.addEventListener('input', event =>
    {
        attrState.calcLevel = Number(event.target.value) || SYS_NUMS.one;
        RenderAttributesStudio();
    });
    host.querySelectorAll('[data-calc-attr]').forEach(slider =>
    {
        slider.addEventListener('input', () =>
        {
            attrState.calcAttrs[slider.dataset.calcAttr] = Number(slider.value) || SYS_NUMS.zero;
            RenderAttributesStudio();
        });
    });
}

function buildCustomMigrationFromCurrent()
{
    return BuildIdentityMigrationPlan(attrState.attributes, systemsConfig.attributeDefaults);
}

function syncDraftNewAttributes(draft)
{
    return NormalizeMigrationPlan(draft, attrState.attributes, systemsConfig.attributeDefaults);
}

function openMigrationWizard()
{
    const modal = document.getElementById('attr-migration-modal');
    if (!modal)
    {
        return;
    }
    attrState.migrationDraft = Clone(DEFAULT_5_TO_4_MIGRATION);
    attrState.migrationPreview = null;
    renderMigrationModal(modal);
    if (!modal.open)
    {
        modal.showModal();
    }
}

function migrationPolicyOptionsHtml(selectedPolicy)
{
    const recSuffix = SystemsText('migrationWizard.recommendedSuffix');
    return MERGE_POLICIES
        .map(policy =>
        {
            const selectedAttr = selectedPolicy === policy
                ? ' selected'
                : '';
            const suffix = policy === attributeMigrationConfig.defaultPolicy
                ? recSuffix
                : '';
            return `<option value="${policy}"${selectedAttr}>${policy}${suffix}</option>`;
        })
        .join('');
}

function migrationRowHtml(
    row,
    index,
    attrById,
    disableDelete,
)
{
    const targetMeta = attrById.get(row.to) || {};
    const label = row.label || targetMeta.label || row.to;
    const shortLen = attributeMigrationConfig.shortLabelLength;
    const fallbackShort = String(row.to || SYS_TOKENS.empty)
        .slice(SYS_NUMS.zero, shortLen)
        .toUpperCase();
    const shortLabel = row.shortLabel || targetMeta.shortLabel || fallbackShort;
    const fromText = EscapeHtml((row.from || []).join(attributeMigrationConfig.sourceJoinSeparator));
    const toText = EscapeHtml(row.to || SYS_TOKENS.empty);
    const srcPh = EscapeHtml(SystemsText('migrationWizard.placeholders.sources'));
    const toPh = EscapeHtml(SystemsText('migrationWizard.placeholders.targetId'));
    const namePh = EscapeHtml(SystemsText('migrationWizard.placeholders.name'));
    const shortPh = EscapeHtml(SystemsText('migrationWizard.placeholders.short'));
    const delAttr = disableDelete
        ? ' disabled'
        : '';
    const delGlyph = EscapeHtml(SystemsText('migrationWizard.removeGlyph'));
    return `
        <tr>
            <td>
                <input
                    data-mig-from="${index}"
                    type="text"
                    value="${fromText}"
                    placeholder="${srcPh}"
                    style="width:150px"
                />
            </td>
            <td>-></td>
            <td>
                <input
                    data-mig-to="${index}"
                    type="text"
                    value="${toText}"
                    placeholder="${toPh}"
                    style="width:96px"
                />
            </td>
            <td>
                <input
                    data-mig-label="${index}"
                    type="text"
                    value="${EscapeHtml(label)}"
                    placeholder="${namePh}"
                    style="width:104px"
                />
            </td>
            <td>
                <input
                    data-mig-short="${index}"
                    type="text"
                    value="${EscapeHtml(shortLabel)}"
                    placeholder="${shortPh}"
                    style="width:54px"
                />
            </td>
            <td>
                <select data-mig-policy="${index}">
                    ${migrationPolicyOptionsHtml(row.policy)}
                </select>
            </td>
            <td>
                <button
                    data-mig-del="${index}"
                    class="s-btn s-btn-sm"
                    type="button"${delAttr}
                >${delGlyph}</button>
            </td>
        </tr>
    `;
}

function renderMigrationModal(modal)
{
    const draft = attrState.migrationDraft;
    const preview = attrState.migrationPreview;
    const attrById = new Map((draft.newAttributes || []).map(attr => [attr.id, attr]));
    const disableDelete = draft.mappings.length <= SYS_NUMS.one;
    const mappingRows = draft.mappings
        .map((row, index) => migrationRowHtml(
            row,
            index,
            attrById,
            disableDelete,
        ))
        .join('');
    const emptyPreviewText = SystemsText('migrationWizard.emptyPreview');
    const emptyPreviewHtml = `<p class="studio-muted">${emptyPreviewText}</p>`;
    const renderChangeHtml = change =>
    {
        const plural = change.changeCount > SYS_NUMS.one ? 's' : '';
        const diffEntries = change.entries
            .slice(SYS_NUMS.zero, ATTR_DEFAULTS.diffEntryPreviewLimit)
            .map(entry =>
                `<div class="sys-diff-entry">${EscapeHtml(entry.label)}: `
                + `${EscapeHtml(entry.before)} -> ${EscapeHtml(entry.after)}</div>`,
            )
            .join('');
        return `
            <div class="sys-diff-file">
                <strong>${EscapeHtml(change.path)}</strong>
                <span class="studio-muted">(${change.changeCount} change${plural})</span>
                ${diffEntries}
            </div>
        `;
    };
    const danglingCls = preview?.summary?.danglingCount === SYS_NUMS.zero
        ? SYS_CHROME.badgeOkClass
        : SYS_CHROME.badgeErrClass;
    const previewHtml = preview
        ? `
            <div class="sys-toolbar-group" style="margin:8px 0">
                <span class="sys-badge is-ok">
                    ${preview.summary.totalFilesChanged} files changed
                </span>
                <span class="sys-badge is-ok">
                    ${preview.summary.totalEntriesChanged} entries updated
                </span>
                <span class="sys-badge ${danglingCls}">
                    ${preview.summary.danglingCount} dangling legacy keys
                </span>
            </div>
            <div class="sys-diff-list">
                ${preview.changes.map(renderChangeHtml).join('')}
            </div>
        `
        : emptyPreviewHtml;
    const title = EscapeHtml(SystemsText('migrationWizard.title'));
    const intro = EscapeHtml(SystemsText('migrationWizard.intro'));
    const presetFiveToFour = EscapeHtml(SystemsText('migrationWizard.presetFiveToFour'));
    const presetCurrent = EscapeHtml(SystemsText('migrationWizard.presetFromCurrent'));
    const addMapping = EscapeHtml(SystemsText('migrationWizard.addMapping'));
    const closeLabel = EscapeHtml(SystemsText('migrationWizard.close'));
    const colSources = EscapeHtml(SystemsText('migrationWizard.columns.sources'));
    const colTargetId = EscapeHtml(SystemsText('migrationWizard.columns.targetId'));
    const colName = EscapeHtml(SystemsText('migrationWizard.columns.name'));
    const colShort = EscapeHtml(SystemsText('migrationWizard.columns.short'));
    const colPolicy = EscapeHtml(SystemsText('migrationWizard.columns.policy'));
    const undoMigrationLabel = EscapeHtml(SystemsText('migrationWizard.undoLastMigration'));
    const restoreBtn = attrState.lastBackupId
        ? `<button id="mig-restore" class="s-btn" type="button">${undoMigrationLabel}</button>`
        : '';
    const applyDisabled = preview
        ? ''
        : ' disabled';

    modal.innerHTML = `
        <div class="sys-pane-head">
            <h3>${title}</h3>
            <div class="sys-toolbar-group">
                <button id="mig-preset-5to4" class="s-btn s-btn-sm" type="button">
                    ${presetFiveToFour}
                </button>
                <button id="mig-preset-current" class="s-btn s-btn-sm" type="button">
                    ${presetCurrent}
                </button>
                <button id="mig-add-row" class="s-btn s-btn-sm" type="button">
                    ${addMapping}
                </button>
                <button id="mig-close" class="s-btn s-btn-sm" type="button">
                    ${closeLabel}
                </button>
            </div>
        </div>
        <p class="studio-muted" style="font-size:0.84rem;margin:6px 0">
            ${intro}
        </p>
        <table class="sys-table">
            <thead>
                <tr>
                    <th>${colSources}</th>
                    <th></th>
                    <th>${colTargetId}</th>
                    <th>${colName}</th>
                    <th>${colShort}</th>
                    <th>${colPolicy}</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>${mappingRows}</tbody>
        </table>
        <div style="margin-top:10px">${previewHtml}</div>
        <div class="sys-toolbar-group" style="margin-top:12px;justify-content:flex-end">
            ${restoreBtn}
            <button id="mig-preview" class="s-btn" type="button">
                ${EscapeHtml(SystemsText('migrationWizard.previewDiff'))}
            </button>
            <button id="mig-apply" class="s-btn s-btn-primary" type="button"${applyDisabled}>
                ${EscapeHtml(SystemsText('migrationWizard.applyMigration'))}
            </button>
        </div>
    `;

    modal.querySelector('#mig-close').addEventListener('click', () => modal.close());
    modal.querySelector('#mig-preset-5to4').addEventListener('click', () =>
    {
        attrState.migrationDraft = Clone(DEFAULT_5_TO_4_MIGRATION);
        attrState.migrationPreview = null;
        renderMigrationModal(modal);
    });
    modal.querySelector('#mig-preset-current').addEventListener('click', () =>
    {
        attrState.migrationDraft = buildCustomMigrationFromCurrent();
        attrState.migrationPreview = null;
        renderMigrationModal(modal);
    });
    modal.querySelector('#mig-add-row').addEventListener('click', () =>
    {
    const nextIdx = draft.mappings.length + attributeMigrationConfig.orderStep;
    const firstSource = attrState.attributes[attributeMigrationConfig.firstSliceIndex]?.id
        || SYS_TOKENS.empty;
    draft.mappings.push({
        from: firstSource
            ? [firstSource]
            : [],
        to: `${attributeMigrationConfig.newRowIdPrefix}${nextIdx}`,
        label: `${attributeMigrationConfig.newRowLabelPrefix}${nextIdx}`,
        shortLabel: `${attributeMigrationConfig.newRowShortPrefix}${nextIdx}`,
        policy: attributeMigrationConfig.defaultPolicy,
    });
        syncDraftNewAttributes(draft);
        attrState.migrationPreview = null;
        renderMigrationModal(modal);
    });
    modal.querySelectorAll('[data-mig-from]').forEach(input =>
    {
        input.addEventListener('change', () =>
        {
            const idx = Number(input.dataset.migFrom);
            draft.mappings[idx].from = input.value
                .split(SOURCE_SPLIT_REGEX)
                .map(entry => entry.trim())
                .filter(Boolean);
            attrState.migrationPreview = null;
            renderMigrationModal(modal);
        });
    });
    modal.querySelectorAll('[data-mig-to]').forEach(input =>
    {
        input.addEventListener('change', () =>
        {
            const idx = Number(input.dataset.migTo);
            const sanitized = input.value
                .trim()
                .replace(MIG_ID_SANITIZE_REGEX, '');
            draft.mappings[idx].to = sanitized || draft.mappings[idx].to;
            syncDraftNewAttributes(draft);
            attrState.migrationPreview = null;
            renderMigrationModal(modal);
        });
    });
    modal.querySelectorAll('[data-mig-label]').forEach(input =>
    {
        input.addEventListener('change', () =>
        {
            const idx = Number(input.dataset.migLabel);
            draft.mappings[idx].label = input.value.trim();
            syncDraftNewAttributes(draft);
            attrState.migrationPreview = null;
        });
    });
    modal.querySelectorAll('[data-mig-short]').forEach(input =>
    {
        input.addEventListener('change', () =>
        {
            const idx = Number(input.dataset.migShort);
            draft.mappings[idx].shortLabel = input.value.trim().toUpperCase();
            syncDraftNewAttributes(draft);
            attrState.migrationPreview = null;
        });
    });
    modal.querySelectorAll('[data-mig-del]').forEach(btn =>
    {
        btn.addEventListener('click', () =>
        {
            if (draft.mappings.length <= attributeMigrationConfig.minMappingRows)
            {
                return;
            }
            draft.mappings.splice(
                Number(btn.dataset.migDel),
                attributeMigrationConfig.spliceDeleteCount,
            );
            syncDraftNewAttributes(draft);
            attrState.migrationPreview = null;
            renderMigrationModal(modal);
        });
    });
    modal.querySelectorAll('[data-mig-policy]').forEach(sel =>
    {
        sel.addEventListener('change', () =>
        {
            const idx = Number(sel.dataset.migPolicy);
            draft.mappings[idx].policy = sel.value;
            attrState.migrationPreview = null;
            renderMigrationModal(modal);
        });
    });
    modal.querySelector('#mig-preview').addEventListener('click', async () =>
    {
        syncDraftNewAttributes(draft);
        try
        {
            const response = await fetch(SYS_ENDPOINTS.attributesMigratePreview, {
                method: SYS_HTTP.methodPost,
                headers: JSON_HEADERS,
                body: JSON.stringify({ plan: draft }),
            });
            const data = await response.json();
            if (!response.ok || !data.ok)
            {
                throw new Error(data.error || `Preview failed (${response.status})`);
            }
            attrState.migrationPreview = data;
            renderMigrationModal(modal);
        }
        catch (error)
        {
            Toast(
                SystemsText('migrationWizard.toasts.previewFailed', { message: error.message }),
                TOAST_LEVELS.error,
            );
        }
    });
    modal.querySelector('#mig-apply').addEventListener('click', async () =>
    {
        syncDraftNewAttributes(draft);
        try
        {
            const response = await fetch(SYS_ENDPOINTS.attributesMigrateApply, {
                method: SYS_HTTP.methodPost,
                headers: JSON_HEADERS,
                body: JSON.stringify({ plan: draft }),
            });
            const data = await response.json();
            if (!response.ok || !data.ok)
            {
                throw new Error(data.error || `Apply failed (${response.status})`);
            }
            attrState.lastBackupId = data.backupId;
            attrStore.clearDraft();
            Toast(
                SystemsText(
                    'migrationWizard.toasts.applied',
                    {
                        files: data.summary.totalFilesChanged,
                        backupId: data.backupId,
                    },
                ),
            );
            await loadFromServer();
            renderMigrationModal(modal);
            RenderAttributesStudio();
        }
        catch (error)
        {
            Toast(
                SystemsText('migrationWizard.toasts.applyFailed', { message: error.message }),
                TOAST_LEVELS.error,
            );
        }
    });
    modal.querySelector('#mig-restore')?.addEventListener('click', async () =>
    {
        try
        {
            const response = await fetch(SYS_ENDPOINTS.attributesMigrateRestore, {
                method: SYS_HTTP.methodPost,
                headers: JSON_HEADERS,
                body: JSON.stringify({ backupId: attrState.lastBackupId }),
            });
            const data = await response.json();
            if (!response.ok || !data.ok)
            {
                throw new Error(data.error || `Restore failed (${response.status})`);
            }
            Toast(
                SystemsText(
                    'migrationWizard.toasts.restored',
                    {
                        count: data.restoredCount,
                        backupId: data.backupId,
                    },
                ),
            );
            await loadFromServer();
            renderMigrationModal(modal);
            RenderAttributesStudio();
        }
        catch (error)
        {
            Toast(
                SystemsText('migrationWizard.toasts.restoreFailed', { message: error.message }),
                TOAST_LEVELS.error,
            );
        }
    });
}

/** Render or refresh the Visual Attribute & Rule Designer tab. */
export async function RenderAttributesStudio()
{
    const root = document.getElementById(ATTR_PANEL.panelId);
    if (!root)
    {
        return;
    }
    if (!attrState.loaded)
    {
        await loadFromServer();
    }
    const historyHtml = SystemsHistoryButtonsHtml({
        prefix: 'attr',
        canUndo: attrState.undoStack.length > ZERO_COUNT,
        canRedo: attrState.redoStack.length > ZERO_COUNT,
    });
    const revertDisabled = attrState.dirty
        ? ''
        : SYS_CHROME.attrDisabled;
    const saveDisabled = attrState.writable
        ? ''
        : SYS_CHROME.attrDisabled;
    const revertLabel = EscapeHtml(SystemsText('common.revert'));
    const migrateLabel = EscapeHtml(SystemsText('attributes.migrateButton'));
    const migrateTip = EscapeHtml(SystemsText('attributes.migrateTip'));
    const saveLabel = EscapeHtml(SystemsText('common.saveRebuild'));

    root.innerHTML = `
        <div class="sys-studio">
            <div class="sys-toolbar">
                <div class="sys-toolbar-group">
                    ${SystemsSyncBadgeHtml(attrState.dirty)}
                    ${SystemsFocusButtonHtml('attr-focus')}
                </div>
                <div class="sys-toolbar-group">
                    ${historyHtml}
                    <button id="attr-revert" class="s-btn s-btn-sm" type="button"${revertDisabled}>
                        ${revertLabel}
                    </button>
                    <button
                        id="attr-open-wizard"
                        class="s-btn s-btn-sm"
                        type="button"
                        title="${migrateTip}"
                    >${migrateLabel}</button>
                    <button
                        id="attr-save"
                        class="s-btn s-btn-sm s-btn-primary"
                        type="button"${saveDisabled}
                    >${saveLabel}</button>
                </div>
            </div>
            <div class="sys-grid-3">
                <div id="attr-pane-list" class="sys-pane"></div>
                <div id="attr-pane-editor" class="sys-pane"></div>
                <div id="attr-pane-calc" class="sys-pane"></div>
            </div>
        </div>
    `;

    root.querySelector('#attr-focus').addEventListener('click', () =>
    {
        ToggleSystemsFocus();
        RenderAttributesStudio();
    });
    root.querySelector('#attr-undo').addEventListener('click', () => attrStore.undo());
    root.querySelector('#attr-redo').addEventListener('click', () => attrStore.redo());
    root.querySelector('#attr-revert').addEventListener('click', () => attrStore.revert());
    root.querySelector('#attr-open-wizard').addEventListener('click', openMigrationWizard);
    root.querySelector('#attr-save').addEventListener('click', async () =>
    {
        await saveToRepo();
        if (!attrState.dirty)
        {
            attrStore.clearDraft();
        }
    });

    renderListPane(root.querySelector('#attr-pane-list'));
    renderEditorPane(root.querySelector('#attr-pane-editor'));
    renderCalculatorPane(root.querySelector('#attr-pane-calc'));
}

export function Wire()
{
    attrStore.bindShortcuts();
    document.getElementById(ATTR_PANEL.quickButtonId)?.addEventListener(
        'click',
        () =>
        {
            document.querySelector(ATTR_PANEL.tabSelector)?.click();
        },
    );
}
