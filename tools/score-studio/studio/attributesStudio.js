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
import { attributeRules } from '../../../src/content/generated/attributeRules.js';
import {
    MigrationSourceItems,
    MigrationTargetItems,
} from './attributeMigrationSources.js';
import {
    TargetsValue,
    ToTargetIds,
} from '../../../src/model/attributeMigrationTargets.js';
import {
    GovernedStats,
    GovernsChipContent,
    SetGovernedStats,
} from './attributeGovernedStats.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import { DomEvent } from './kit/dom.js';
import { RenderRuleBuilder } from './kit/ruleBuilder.js';
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    SystemsText,
    SystemsTextGroup,
} from './kit/systemsText.js';
import {
    SystemsHistoryButtonsHtml,
    SystemsSyncBadgeHtml,
} from './kit/systemsChrome.js';
import { CreateSystemsStore } from './kit/systemsStore.js';
import {
    SystemsFocusButtonHtml,
    ToggleSystemsFocus,
} from './kit/systemsFocus.js';
import compConfig from './kit/components/components.json' with { type: 'json' };
import {
    BadgeHtml,
    ButtonHtml,
    CodeInlineHtml,
    DetailsHtml,
    DivHtml,
    FieldHtml,
    FormGridHtml,
    InputHtml,
    JoinHtml,
    ListHtml,
    ListRowHtml,
    MutedTextHtml,
    OptionHtml,
    PaneHeadHtml,
    PaneHtml,
    SelectHtml,
    SpanHtml,
    SplitLayoutHtml,
    StatCardHtml,
    StatCardsGridHtml,
    StrongHtml,
    StudioShellHtml,
    TableCellHtml,
    TableHtml,
    TableRowHtml,
    ToolbarGroupHtml,
} from './kit/components/index.js';

const {
    classes: COMP_CLS,
    inputTypes: INPUT_TYPES,
    buttonVariants: BTN_VARIANTS,
} = compConfig;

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
const MIGRATION_UI = systemsConfig.migrationWizard;
const GOVERNS_UI = ATTR_DEFAULTS.governs;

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
    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: SystemsText(
                'attributes.list.heading',
                { count: attrState.attributes.length },
            ),
            actions: ButtonHtml({
                id: 'attr-btn-add',
                label: SystemsText('attributes.list.newButton'),
                variant: BTN_VARIANTS.primary,
            }),
        }),
        DivHtml({
            id: 'attr-list-items',
            className: COMP_CLS.cardList,
        }),
    ]);
    const listNode = host.querySelector('#attr-list-items');
    attrState.attributes.forEach((attr) =>
    {
        const btn = document.createElement('button');
        btn.type = INPUT_TYPES.button;
        btn.className = attr.id === attrState.selectedId
            ? `${COMP_CLS.listItem} ${COMP_CLS.listItemSelected}`
            : COMP_CLS.listItem;
        const triggerCount = Array.isArray(attr.triggeredRules)
            ? attr.triggeredRules.length
            : ZERO_COUNT;
        const swatchColor = EscapeHtml(attr.color || ATTR_DEFAULTS.defaultSwatchColor);
        const ruleKey = triggerCount > attributeMigrationConfig.orderStep
            ? 'attributes.list.rulePlural'
            : 'attributes.list.ruleSingular';
        const triggerBadge = triggerCount
            ? BadgeHtml({
                label: SystemsText(ruleKey, { count: triggerCount }),
                tone: SYS_CHROME.badgeOkClass,
            })
            : SYS_TOKENS.empty;
        btn.innerHTML = JoinHtml([
            SpanHtml({
                style: 'display:flex;align-items:center;gap:8px;min-width:0',
                content: [
                    SpanHtml({
                        className: COMP_CLS.swatch,
                        style: `background:${swatchColor}`,
                    }),
                    SpanHtml({
                        content: [
                            StrongHtml({ text: attr.label }),
                            ' ',
                            MutedTextHtml({
                                text: `(${attr.shortLabel})`,
                                inline: SYS_FLAGS.yes,
                            }),
                        ],
                    }),
                ],
            }),
            SpanHtml({
                style: 'display:flex;align-items:center;gap:4px',
                content: [
                    triggerBadge,
                    MutedTextHtml({
                        text: `#${attr.order}`,
                        inline: SYS_FLAGS.yes,
                    }),
                ],
            }),
        ]);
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

let governsPicker = null;

function closeGovernsPickerOutside(event)
{
    governsPicker?.closeIfOutside(event.target);
}

function governsStatItems()
{
    const statIds = Object.keys(attrState.derivedStatRules?.rules || {});
    const labels = SystemsTextGroup(GOVERNS_UI.statLabelKey);
    return statIds.map(statId => (
        {
            id: statId,
            label: labels[statId] || statId,
        }
    ));
}

function governsChipContent(attributeId)
{
    const shortLabels = SystemsTextGroup(GOVERNS_UI.shortLabelKey);
    return item => GovernsChipContent({
        item,
        rules: attrState.derivedStatRules?.rules,
        attributeId,
        shortLabels,
        formatTip: (label, weight) => SystemsText(
            GOVERNS_UI.weightTipKey,
            {
                label,
                weight,
            },
        ),
    });
}

// The toolbar's sync badge and history buttons follow the undo stacks without a rebuild.
function refreshAttrChrome(root)
{
    root.querySelector(`#${ATTR_PANEL.syncBadgeId}`).outerHTML = SystemsSyncBadgeHtml(
        attrState.dirty,
        ATTR_PANEL.syncBadgeId,
    );
    root.querySelector('#attr-undo').disabled = !attrState.undoStack.length;
    root.querySelector('#attr-redo').disabled = !attrState.redoStack.length;
    root.querySelector('#attr-revert').disabled = !attrState.dirty;
}

// A pick redraws only what shows weights, so the open list keeps its scroll and focus.
function refreshGovernedViews()
{
    const root = document.getElementById(ATTR_PANEL.panelId);
    renderFormulaTable(root.querySelector('#attr-formulas-wrap'));
    renderCalculatorPane(root.querySelector('#attr-pane-calc'));
    governsPicker.refreshChips();
    refreshAttrChrome(root);
}

function applyGovernedStats(attributeId, statIds)
{
    pushUndo();
    attrState.derivedStatRules.rulesetVersion = ATTR_DEFAULTS.derivedRulesetVersion;
    attrState.derivedStatRules.rules = SetGovernedStats(
        attrState.derivedStatRules.rules,
        attributeId,
        statIds,
        attributeMigrationConfig.defaultWeight,
    );
    refreshGovernedViews();
}

function mountGovernsPicker(host, attribute)
{
    const mount = host.querySelector(GOVERNS_UI.hostSelector);
    governsPicker = CreateSearchableDropdown({
        doc: document,
        items: governsStatItems(),
        texts: SystemsTextGroup(GOVERNS_UI.textKey),
        config: systemsConfig.multiSelectDropdown,
        initialIds: GovernedStats(attrState.derivedStatRules?.rules, attribute.id),
        onSelectionChange: statIds => applyGovernedStats(attribute.id, statIds),
        chipContent: governsChipContent(attribute.id),
    });
    mount.append(governsPicker.node, governsPicker.chips);
    host.addEventListener(DomEvent.PointerDown, closeGovernsPickerOutside);
}

function renderEditorPane(host)
{
    const selected = attrState.attributes.find(attr => attr.id === attrState.selectedId);
    if (!selected)
    {
        host.innerHTML = MutedTextHtml({ text: SystemsText('attributes.editor.emptyState') });
        return;
    }
    const idx = attrState.attributes.indexOf(selected);
    const upDisabled = idx <= ZERO_COUNT;
    const downDisabled = idx >= attrState.attributes.length - attributeMigrationConfig.orderStep;
    const delDisabled = attrState.attributes.length <= attributeMigrationConfig.minMappingRows;
    const startVal = selected.startingValue ?? attributeMigrationConfig.startingValue;
    const defaultColor = attributeMigrationConfig.palette[attributeMigrationConfig.firstSliceIndex];
    const editorFields = [
        FieldHtml({
            label: SystemsText('attributes.editor.attributeId'),
            control: InputHtml({
                id: 'attr-edit-id',
                type: INPUT_TYPES.text,
                value: selected.id,
            }),
        }),
        FieldHtml({
            label: SystemsText('attributes.editor.displayName'),
            control: InputHtml({
                id: 'attr-edit-label',
                type: INPUT_TYPES.text,
                value: selected.label,
            }),
        }),
        FieldHtml({
            label: SystemsText('attributes.editor.shortLabel'),
            control: InputHtml({
                id: 'attr-edit-short',
                type: INPUT_TYPES.text,
                value: selected.shortLabel,
            }),
        }),
        FieldHtml({
            label: SystemsText('attributes.editor.startingValue'),
            control: InputHtml({
                id: 'attr-edit-start',
                type: INPUT_TYPES.number,
                min: ATTR_BOUNDS.startingMin,
                max: ATTR_BOUNDS.startingMax,
                value: startVal,
            }),
        }),
        FieldHtml({
            label: SystemsText('attributes.editor.iconKey'),
            control: InputHtml({
                id: 'attr-edit-icon',
                type: INPUT_TYPES.text,
                value: selected.icon || SYS_TOKENS.empty,
                placeholder: SystemsText('attributes.editor.iconPlaceholder'),
            }),
        }),
        FieldHtml({
            label: SystemsText('attributes.editor.color'),
            control: InputHtml({
                id: 'attr-edit-color',
                type: INPUT_TYPES.color,
                value: selected.color || defaultColor,
            }),
        }),
        FieldHtml({
            label: SystemsText('attributes.editor.tooltipSense'),
            wide: SYS_FLAGS.yes,
            control: InputHtml({
                id: 'attr-edit-sense',
                type: INPUT_TYPES.text,
                value: selected.sense || SYS_TOKENS.empty,
            }),
        }),
        FieldHtml({
            label: SystemsText('attributes.editor.governs'),
            wide: SYS_FLAGS.yes,
            control: DivHtml({ id: GOVERNS_UI.hostId }),
        }),
    ];
    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: `${selected.label} (${selected.shortLabel})`,
            actions: ToolbarGroupHtml({
                items: [
                    ButtonHtml({
                        id: 'attr-move-up',
                        label: SystemsText('common.up'),
                        disabled: upDisabled,
                    }),
                    ButtonHtml({
                        id: 'attr-move-down',
                        label: SystemsText('common.down'),
                        disabled: downDisabled,
                    }),
                    ButtonHtml({
                        id: 'attr-delete',
                        label: SystemsText('common.remove'),
                        disabled: delDisabled,
                    }),
                ],
            }),
        }),
        FormGridHtml({ fields: editorFields }),
        PaneHeadHtml({
            heading: SystemsText('attributes.editor.formulasHeading'),
            style: 'margin-top:8px',
        }),
        DivHtml({ id: 'attr-formulas-wrap' }),
        PaneHeadHtml({
            heading: SystemsText('attributes.editor.triggersHeading'),
            style: 'margin-top:8px',
        }),
        DivHtml({ id: 'attr-triggers-wrap' }),
    ]);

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

    mountGovernsPicker(host, selected);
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
    const headers = [
        SystemsText('attributes.formulas.colDerivedStat'),
        SystemsText('attributes.formulas.colBase'),
        ...attrState.attributes.map(attr => attr.shortLabel),
        SystemsText('attributes.formulas.colPerLevel'),
        SystemsText('attributes.formulas.colRound'),
        SystemsText('attributes.formulas.colMin'),
        SystemsText('attributes.formulas.colMax'),
    ];
    const rowsHtml = DERIVED_ROW_LABELS.map(meta =>
    {
        const row = rules[meta.id] || { base: SYS_NUMS.zero, perLevel: SYS_NUMS.zero };
        const rounding = row.rounding || ATTR_DEFAULTS.defaultRounding;
        const cells = [
            TableCellHtml({ html: StrongHtml({ text: meta.label }) }),
            TableCellHtml({
                html: InputHtml({
                    type: INPUT_TYPES.number,
                    step: ATTR_BOUNDS.formulaIntStep,
                    min: ATTR_BOUNDS.formulaIntMin,
                    value: row.base ?? SYS_NUMS.zero,
                    data: { stat: meta.id, key: DERIVED_KEYS.base },
                }),
            }),
            ...attrState.attributes.map(attr => TableCellHtml({
                html: InputHtml({
                    type: INPUT_TYPES.number,
                    step: ATTR_BOUNDS.formulaWeightStep,
                    min: ATTR_BOUNDS.formulaWeightMin,
                    value: row[attr.id] ?? SYS_NUMS.zero,
                    data: { stat: meta.id, key: attr.id },
                }),
            })),
            TableCellHtml({
                html: InputHtml({
                    type: INPUT_TYPES.number,
                    step: ATTR_BOUNDS.formulaWeightStep,
                    min: ATTR_BOUNDS.formulaWeightMin,
                    value: row.perLevel ?? SYS_NUMS.zero,
                    data: { stat: meta.id, key: DERIVED_KEYS.perLevel },
                }),
            }),
            TableCellHtml({
                html: SelectHtml({
                    data: { stat: meta.id, key: DERIVED_KEYS.rounding },
                    options: ATTR_DEFAULTS.roundingModes.map(mode => ({
                        value: mode,
                        label: mode,
                        selected: rounding === mode,
                    })),
                }),
            }),
            TableCellHtml({
                html: InputHtml({
                    type: INPUT_TYPES.number,
                    step: ATTR_BOUNDS.formulaIntStep,
                    min: ATTR_BOUNDS.formulaIntMin,
                    placeholder: '-',
                    value: row.min ?? SYS_TOKENS.empty,
                    data: { stat: meta.id, key: DERIVED_KEYS.min },
                }),
            }),
            TableCellHtml({
                html: InputHtml({
                    type: INPUT_TYPES.number,
                    step: ATTR_BOUNDS.formulaIntStep,
                    min: ATTR_BOUNDS.formulaIntMin,
                    placeholder: '-',
                    value: row.max ?? SYS_TOKENS.empty,
                    data: { stat: meta.id, key: DERIVED_KEYS.max },
                }),
            }),
        ];
        return TableRowHtml({ cells });
    });
    host.innerHTML = TableHtml({ headers, rows: rowsHtml });
    host.querySelectorAll('input, select').forEach(control =>
    {
        control.addEventListener('change', () =>
        {
            pushUndo();
            const statId = control.dataset.stat;
            attrState.derivedStatRules.rulesetVersion = ATTR_DEFAULTS.derivedRulesetVersion;
            attrState.derivedStatRules.rules ||= {};
            attrState.derivedStatRules.rules[statId] ||= {
                base: SYS_NUMS.zero,
                perLevel: SYS_NUMS.zero,
            };
            const targetRow = attrState.derivedStatRules.rules[statId];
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
}

function renderCalculatorPane(host)
{
    ensureCalcAttrs();
    const attrSliders = attrState.attributes.map(attr =>
    {
        const val = attrState.calcAttrs[attr.id] ?? SYS_NUMS.one;
        return FieldHtml({
            labelHtml: JoinHtml([
                EscapeHtml(`${attr.label} (${attr.shortLabel}): `),
                StrongHtml({ text: String(val) }),
            ]),
            control: InputHtml({
                type: INPUT_TYPES.range,
                min: ATTR_BOUNDS.calcAttrMin,
                max: ATTR_BOUNDS.calcAttrMax,
                step: ATTR_BOUNDS.calcAttrStep,
                value: val,
                data: { 'calc-attr': attr.id },
            }),
        });
    });

    const cards = DERIVED_ROW_LABELS.map(meta =>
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
        return StatCardHtml({
            label: meta.label,
            value: receipt.value,
            formula: formulaText,
        });
    });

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
                    : SYS_TOKENS.empty;
                return ListRowHtml({
                    content: [
                        StrongHtml({ text: attr.label }),
                        ': When ',
                        CodeInlineHtml(rule.when),
                        cardTypeHint,
                        ' -> ',
                        CodeInlineHtml(action.op),
                        ' ',
                        StrongHtml({ text: String(scaled) }),
                    ],
                });
            }),
    );

    const rulesListHtml = triggerLines.length
        ? ListHtml({
            items: triggerLines,
            style: 'margin:0;padding-left:18px;font-size:0.8rem',
        })
        : MutedTextHtml({
            text: SystemsText('attributes.calculator.noTriggeredRules'),
            style: 'margin:0;font-size:0.8rem',
        });

    const calcFields = [
        FieldHtml({
            label: SystemsText('attributes.calculator.classLabel'),
            control: SelectHtml({
                id: 'attr-calc-class',
                options: CLASS_IDS.map(cls => ({
                    value: cls,
                    label: cls,
                    selected: cls === attrState.calcClass,
                })),
            }),
        }),
        FieldHtml({
            labelHtml: JoinHtml([
                EscapeHtml(SystemsText('attributes.calculator.levelLabel')),
                ' ',
                StrongHtml({ text: String(attrState.calcLevel) }),
            ]),
            control: InputHtml({
                id: 'attr-calc-level',
                type: INPUT_TYPES.range,
                min: ATTR_BOUNDS.calcLevelMin,
                max: ATTR_BOUNDS.calcLevelMax,
                value: attrState.calcLevel,
            }),
        }),
        ...attrSliders,
    ];

    host.innerHTML = JoinHtml([
        PaneHeadHtml({ heading: SystemsText('attributes.calculator.heading') }),
        FormGridHtml({ fields: calcFields }),
        StatCardsGridHtml({ cards }),
        PaneHeadHtml({
            heading: SystemsText('attributes.calculator.activeRulesHeading'),
            style: 'margin-top:6px',
        }),
        rulesListHtml,
    ]);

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
    return JoinHtml(
        MERGE_POLICIES.map(policy =>
        {
            const suffix = policy === attributeMigrationConfig.defaultPolicy
                ? recSuffix
                : SYS_TOKENS.empty;
            return OptionHtml({
                value: policy,
                label: `${policy}${suffix}`,
                selected: selectedPolicy === policy,
            });
        }),
    );
}

function pickerHostHtml(spec, index)
{
    return DivHtml({ data: { [spec.hostAttr]: index } });
}

// The target picker plus a small input that adds an id not yet in its list.
function targetCellHtml(index)
{
    return JoinHtml([
        pickerHostHtml(MIGRATION_UI.pickers.targets, index),
        InputHtml({
            type: INPUT_TYPES.text,
            value: SYS_TOKENS.empty,
            placeholder: SystemsText('migrationWizard.placeholders.newTarget'),
            data: { [MIGRATION_UI.newTargetAttr]: index },
        }),
    ]);
}

function migrationRowHtml(
    row,
    index,
    attrById,
    disableDelete,
)
{
    const firstTarget = ToTargetIds(row.to)[SYS_NUMS.zero] || SYS_TOKENS.empty;
    const targetMeta = attrById.get(firstTarget) || {};
    const label = row.label || targetMeta.label || firstTarget;
    const shortLen = attributeMigrationConfig.shortLabelLength;
    const fallbackShort = firstTarget
        .slice(SYS_NUMS.zero, shortLen)
        .toUpperCase();
    const shortLabel = row.shortLabel || targetMeta.shortLabel || fallbackShort;
    return TableRowHtml({
        cells: [
            TableCellHtml({ html: pickerHostHtml(MIGRATION_UI.pickers.sources, index) }),
            TableCellHtml({ text: '->' }),
            TableCellHtml({ html: targetCellHtml(index) }),
            TableCellHtml({
                html: InputHtml({
                    type: INPUT_TYPES.text,
                    value: label,
                    placeholder: SystemsText('migrationWizard.placeholders.name'),
                    data: { 'mig-label': index },
                }),
            }),
            TableCellHtml({
                html: InputHtml({
                    type: INPUT_TYPES.text,
                    value: shortLabel,
                    placeholder: SystemsText('migrationWizard.placeholders.short'),
                    data: { 'mig-short': index },
                }),
            }),
            TableCellHtml({
                html: SelectHtml({
                    optionsHtml: migrationPolicyOptionsHtml(row.policy),
                    data: { 'mig-policy': index },
                }),
            }),
            TableCellHtml({
                html: ButtonHtml({
                    label: SystemsText('migrationWizard.removeGlyph'),
                    disabled: disableDelete,
                    data: { 'mig-del': index },
                }),
            }),
        ],
    });
}

// Pickers of the open wizard; the one modal listener closes whichever the pointer left.
let migrationPickers = [];

function closeMigrationPickersOutside(event)
{
    migrationPickers.forEach(picker => picker.closeIfOutside(event.target));
}

function releaseMigrationPickers(modal)
{
    modal.removeEventListener(DomEvent.PointerDown, closeMigrationPickersOutside);
    modal.removeEventListener(DomEvent.Close, handleMigrationModalClose);
    migrationPickers = [];
}

function handleMigrationModalClose(event)
{
    releaseMigrationPickers(event.target);
}

// A picked source changes the mapping, so any earlier preview no longer matches it.
function resetMigrationPreview(modal)
{
    attrState.migrationPreview = null;
    const previewArea = modal.querySelector(`#${MIGRATION_UI.previewAreaId}`);
    previewArea.innerHTML = MutedTextHtml({ text: SystemsText('migrationWizard.emptyPreview') });
    modal.querySelector(MIGRATION_UI.applyButtonSelector).disabled = SYS_FLAGS.yes;
}

// What each picker lists and how a pick is stored on its mapping row. A new first target
// drops the row's typed Name and Short, which described the old one.
const MIGRATION_PICKERS = Object.freeze({
    sources: {
        items: draft => MigrationSourceItems(
            attrState.attributes,
            attributeRules.migrations,
            draft.mappings,
        ),
        store: (row, selectedIds) =>
        {
            row.from = selectedIds;
        },
    },
    targets: {
        items: draft => MigrationTargetItems(attrState.attributes, draft.mappings),
        store: (row, selectedIds) =>
        {
            const previousFirst = ToTargetIds(row.to)[SYS_NUMS.zero];
            row.to = TargetsValue(selectedIds);
            if (selectedIds[SYS_NUMS.zero] !== previousFirst)
            {
                delete row.label;
                delete row.shortLabel;
            }
        },
    },
});

// Name and Short follow the row's first target after its list changes.
function refreshRowNames(modal, draft, index)
{
    const firstTarget = ToTargetIds(draft.mappings[index].to)[SYS_NUMS.zero];
    const attribute = (draft.newAttributes || []).find(entry => entry.id === firstTarget);
    const labelInput = modal.querySelectorAll(MIGRATION_UI.nameInputSelector)[index];
    const shortInput = modal.querySelectorAll(MIGRATION_UI.shortInputSelector)[index];
    labelInput.value = attribute?.label || SYS_TOKENS.empty;
    shortInput.value = attribute?.shortLabel || SYS_TOKENS.empty;
}

function createMigrationPicker(
    modal,
    draft,
    index,
    pickerName,
)
{
    const spec = MIGRATION_UI.pickers[pickerName];
    const behaviour = MIGRATION_PICKERS[pickerName];
    return CreateSearchableDropdown({
        doc: document,
        items: behaviour.items(draft),
        texts: SystemsTextGroup(spec.textKey),
        config: systemsConfig.multiSelectDropdown,
        initialIds: ToTargetIds(draft.mappings[index][spec.field]),
        onSelectionChange: selectedIds =>
        {
            behaviour.store(draft.mappings[index], selectedIds);
            syncDraftNewAttributes(draft);
            refreshRowNames(modal, draft, index);
            resetMigrationPreview(modal);
        },
    });
}

function mountMigrationPickers(modal, draft)
{
    releaseMigrationPickers(modal);
    Object.entries(MIGRATION_UI.pickers).forEach(([pickerName, spec]) =>
    {
        modal.querySelectorAll(spec.hostSelector).forEach(host =>
        {
            const picker = createMigrationPicker(
                modal,
                draft,
                Number(host.dataset[spec.hostKey]),
                pickerName,
            );
            host.append(picker.node, picker.chips);
            migrationPickers.push(picker);
        });
    });
    modal.addEventListener(DomEvent.PointerDown, closeMigrationPickersOutside);
    modal.addEventListener(DomEvent.Close, handleMigrationModalClose);
}

function renderMigrationModal(modal)
{
    const draft = attrState.migrationDraft;
    const preview = attrState.migrationPreview;
    const attrById = new Map((draft.newAttributes || []).map(attr => [attr.id, attr]));
    const disableDelete = draft.mappings.length <= SYS_NUMS.one;
    const mappingRows = draft.mappings.map((row, index) => migrationRowHtml(
        row,
        index,
        attrById,
        disableDelete,
    ));
    const emptyPreviewHtml = MutedTextHtml({ text: SystemsText('migrationWizard.emptyPreview') });
    const renderChangeHtml = change =>
    {
        const plural = change.changeCount > SYS_NUMS.one ? 's' : SYS_TOKENS.empty;
        const diffEntries = change.entries.map(entry => DivHtml({
            className: COMP_CLS.diffEntry,
            content: EscapeHtml(`${entry.label}: ${entry.before} -> ${entry.after}`),
        }));
        return DetailsHtml({
            className: COMP_CLS.diffFile,
            summary: [
                StrongHtml({ text: change.path }),
                ' ',
                MutedTextHtml({
                    text: `(${change.changeCount} change${plural})`,
                    inline: SYS_FLAGS.yes,
                }),
            ],
            content: diffEntries,
        });
    };
    const danglingCls = preview?.summary?.danglingCount === SYS_NUMS.zero
        ? SYS_CHROME.badgeOkClass
        : SYS_CHROME.badgeErrClass;
    const previewHtml = preview
        ? JoinHtml([
            ToolbarGroupHtml({
                style: 'margin:8px 0',
                items: [
                    BadgeHtml({
                        label: `${preview.summary.totalFilesChanged} files changed`,
                        tone: SYS_CHROME.badgeOkClass,
                    }),
                    BadgeHtml({
                        label: `${preview.summary.totalEntriesChanged} entries updated`,
                        tone: SYS_CHROME.badgeOkClass,
                    }),
                    BadgeHtml({
                        label: `${preview.summary.danglingCount} dangling legacy keys`,
                        tone: danglingCls,
                    }),
                ],
            }),
            DivHtml({
                className: COMP_CLS.diffList,
                content: preview.changes.map(renderChangeHtml),
            }),
        ])
        : emptyPreviewHtml;
    const restoreBtn = attrState.lastBackupId
        ? ButtonHtml({
            id: 'mig-restore',
            label: SystemsText('migrationWizard.undoLastMigration'),
            variant: BTN_VARIANTS.base,
        })
        : SYS_TOKENS.empty;

    modal.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: SystemsText('migrationWizard.title'),
            actions: ToolbarGroupHtml({
                items: [
                    ButtonHtml({
                        id: 'mig-preset-5to4',
                        label: SystemsText('migrationWizard.presetFiveToFour'),
                    }),
                    ButtonHtml({
                        id: 'mig-preset-current',
                        label: SystemsText('migrationWizard.presetFromCurrent'),
                    }),
                    ButtonHtml({
                        id: 'mig-add-row',
                        label: SystemsText('migrationWizard.addMapping'),
                    }),
                    ButtonHtml({
                        id: 'mig-close',
                        label: SystemsText('migrationWizard.close'),
                    }),
                ],
            }),
        }),
        MutedTextHtml({
            text: SystemsText('migrationWizard.intro'),
            style: 'font-size:0.84rem;margin:6px 0',
        }),
        TableHtml({
            headers: [
                SystemsText('migrationWizard.columns.sources'),
                SYS_TOKENS.empty,
                SystemsText('migrationWizard.columns.targetId'),
                SystemsText('migrationWizard.columns.name'),
                SystemsText('migrationWizard.columns.short'),
                SystemsText('migrationWizard.columns.policy'),
                SYS_TOKENS.empty,
            ],
            rows: mappingRows,
        }),
        DivHtml({
            id: MIGRATION_UI.previewAreaId,
            style: 'margin-top:10px',
            content: previewHtml,
        }),
        ToolbarGroupHtml({
            style: 'margin-top:12px;justify-content:flex-end',
            items: [
                restoreBtn,
                ButtonHtml({
                    id: 'mig-preview',
                    label: SystemsText('migrationWizard.previewDiff'),
                    variant: BTN_VARIANTS.base,
                }),
                ButtonHtml({
                    id: 'mig-apply',
                    label: SystemsText('migrationWizard.applyMigration'),
                    variant: BTN_VARIANTS.base,
                    className: 's-btn-primary',
                    disabled: !preview,
                }),
            ],
        }),
    ]);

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
    mountMigrationPickers(modal, draft);
    modal.querySelectorAll(MIGRATION_UI.newTargetSelector).forEach(input =>
    {
        input.addEventListener('change', () =>
        {
            const idx = Number(input.dataset[MIGRATION_UI.newTargetKey]);
            const sanitized = input.value
                .trim()
                .replace(MIG_ID_SANITIZE_REGEX, '');
            if (!sanitized)
            {
                return;
            }
            const row = draft.mappings[idx];
            row.to = TargetsValue([...ToTargetIds(row.to), sanitized]);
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
    root.innerHTML = StudioShellHtml({
        toolbar: [
            ToolbarGroupHtml({
                items: [
                    SystemsSyncBadgeHtml(attrState.dirty, ATTR_PANEL.syncBadgeId),
                    SystemsFocusButtonHtml('attr-focus'),
                ],
            }),
            ToolbarGroupHtml({
                items: [
                    historyHtml,
                    ButtonHtml({
                        id: 'attr-revert',
                        label: SystemsText('common.revert'),
                        disabled: !attrState.dirty,
                    }),
                    ButtonHtml({
                        id: 'attr-open-wizard',
                        label: SystemsText('attributes.migrateButton'),
                        title: SystemsText('attributes.migrateTip'),
                    }),
                    ButtonHtml({
                        id: 'attr-save',
                        label: SystemsText('common.saveRebuild'),
                        variant: BTN_VARIANTS.primary,
                        disabled: !attrState.writable,
                    }),
                ],
            }),
        ],
        body: SplitLayoutHtml({
            className: COMP_CLS.grid3,
            panes: [
                PaneHtml({ id: 'attr-pane-list' }),
                PaneHtml({ id: 'attr-pane-editor' }),
                PaneHtml({ id: 'attr-pane-calc' }),
            ],
        }),
    });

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
