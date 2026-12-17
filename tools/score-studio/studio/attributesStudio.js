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
import { ATTRIBUTE_TRIGGER_OPS } from '../engineAdapter.js';
import {
    ApplyStudioAttributeOverrides,
    Clone,
    EscapeHtml,
    featureCatalog,
    registries,
} from './studioCore.js';
import { Toast } from './toast.js';
import { GameWriters, RunGameWrite, WritesToGame } from './projectWriteGuard.js';
import { attributeRules } from '../../../src/content/generated/attributeRules.js';
import {
    MigrationSourceItems,
    MigrationTargetItems,
    NewTargetItem,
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
import stepperConfig from './kit/components/numberStepper.json' with { type: 'json' };
import { BindNumberSteppers } from './kit/components/numberStepper.js';
import { CalcControlsHtml } from './attributeCalcControls.js';
import {
    BindEditorForm,
    EditorFormHtml,
} from './attributeEditorForm.js';
import {
    ApplySectionJson,
    MountAttributeCode,
    ReadSectionJson,
} from './attributeCodeSections.js';
import { CodeToggleHtml } from './kit/sectionCode.js';
import { CreateListHandlers } from './attributeListActions.js';
import { CreateSaveHandlers } from './attributeSaveUi.js';
import {
    CreateSectionHandlers,
    SectionBlockHtml,
    SectionBlockOf,
    SectionHead,
    ToastSectionSaved,
    UpdateHead,
} from './attributeSectionUi.js';
import {
    CalcFormulaParts,
    CalcFormulaText,
} from './calcEditModel.js';
import {
    BindCalcEdit,
    CalcFormulaHtml,
} from './calcInlineEdit.js';
import { CreateCalcEditHandlers } from './calcEditHandlers.js';
import refreshConfig from './attributeRefresh.json' with { type: 'json' };
import { ScopesToRun } from './attributeRefreshModel.js';
import { PreserveViewState } from './kit/viewState.js';

const PANES = refreshConfig.selectors;
import sectionUiConfig from './attributeSectionUi.json' with { type: 'json' };
import {
    IsSectionDirty,
    SectionResetData,
    SectionSaveData,
} from './sectionSaveModel.js';
import {
    IsRuleDirty,
    ReadRuleImport,
    RuleSaveData,
} from './ruleSaveModel.js';
import {
    CreateRuleTools,
    RuleImportError,
    ToastRule,
} from './attributeRuleTools.js';
import {
    ExtraDoFields,
    ExtraIfFields,
} from './attributeTriggerFields.js';
import { CreateAmountField } from './attributeAmountField.js';
import {
    PreviewAmount,
    WhenText,
} from './triggerAmountPreview.js';
import { CreateNodeEdit } from './attributeRuleNodeEdit.js';
import { ActionFormulaVocab } from '../../../src/model/actionFormula.js';
import ruleTemplateConfig from './triggerRuleTemplates.json' with { type: 'json' };
import { CreateRuleTemplates } from './attributeRuleTemplates.js';
import { CreateRuleTextLine } from './attributeRuleTextLine.js';
import ruleToolsConfig from './attributeRuleTools.json' with { type: 'json' };
import { BindSectionHead } from './kit/components/sectionHead.js';
import saveModelConfig from './attributeSaveModel.json' with { type: 'json' };
import {
    DirtyAttributeIds,
    SingleAttributeSave,
} from './attributeSaveModel.js';
import {
    BindMappingReorder,
    MappingGripCellHtml,
} from './attributeMigrationReorder.js';
import {
    AttributeItemHtml,
    BindAttributeList,
} from './attributeListView.js';
import {
    BindGroupToggles,
    FocusStatFormula,
    FormulaGroupChoices,
    GroupedHtml,
    RenderFormulaGroups,
} from './attributeFormulaView.js';
import {
    ShowAddStatDialog,
    ShowRemoveStatDialog,
} from './attributeStatDialog.js';
import { StatReferencesInContent } from './attributeStatReferences.js';
import { contentBundle } from '../../../src/content/index.js';
import {
    StatReferences,
    WithStatAdded,
    WithStatRemoved,
} from './attributeStatEdit.js';
import {
    PresentedRuleIds,
    StatLabels,
    StatShortLabels,
} from './attributeStatPresentation.js';
import {
    FeatureSwitchesFromCatalog,
    IsStatOn,
    StatToggleChange,
} from './attributeStatSwitches.js';
import {
    RulesNeedChange,
    RulesWithEnabled,
    StatsSwitchChange,
} from './attributeBulkEdit.js';
import { derivedStatCatalog } from '../../../src/content/generated/derivedStatCatalog.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import {
    BindSectionFold,
    SetSectionFold,
} from './kit/sectionFold.js';
import { DomEvent } from './kit/dom.js';
import { RenderRuleBuilder } from './kit/ruleBuilder.js';
import { VocabSchema } from './triggerVocabSchema.js';
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    SystemsText,
    SystemsTextGroup,
} from './kit/systemsText.js';
import {
    BindSystemsMenu,
    SystemsHistoryButtonsHtml,
    SystemsMenuButtonHtml,
    SystemsSyncBadgeHtml,
} from './kit/systemsChrome.js';
import { CreateSystemsStore } from './kit/systemsStore.js';
import {
    RebuildErrorMessage,
    SavedButNotRebuilt,
} from './attributeSaveReply.js';
import {
    AttributeSaveProblems,
    ProblemSummary,
} from './attributeSaveProblems.js';
import {
    AttributeTransferActions,
    AttributeTransferMenuEntries,
} from './attributeTransferUi.js';
import { StudioUi } from './studioState.js';
import { WithCurrentDerivedRuleset } from './derivedRulesetStamp.js';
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
    InputHtml,
    JoinHtml,
    ListHtml,
    ListRowHtml,
    MutedTextHtml,
    OptionHtml,
    PaneHeadHtml,
    PaneHtml,
    SelectHtml,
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
const { inputBounds: ATTR_BOUNDS } = ATTR_DEFAULTS;
const JSON_HEADERS = Object.freeze({
    [SYS_HTTP.contentTypeHeader]: SYS_HTTP.jsonMime,
});
const MIG_ID_SANITIZE_REGEX = new RegExp(
    attributeMigrationConfig.idSanitizePattern,
    attributeMigrationConfig.patterns.globalFlag,
);
const MIGRATION_UI = systemsConfig.migrationWizard;
const GOVERNS_UI = ATTR_DEFAULTS.governs;
const FORMULA_VIEW = ATTR_DEFAULTS.formulaView;
const LIST_VIEW = ATTR_DEFAULTS.listView;
const EDITOR_FORM = ATTR_DEFAULTS.editorForm;
const CODE_IDS = ATTR_DEFAULTS.codeSectionIds;
const CALC_CONTROLS = ATTR_DEFAULTS.calcControls;
const STEPPER_CONFIG = stepperConfig;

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
    featureSwitches: {},
    attributeRules: null,
    creationModes: [],
    coreStats: null,
    charactersDefaults: null,
    baseline: null,
    selectedId: null,
    openId: null,
    focusId: null,
    undoStack: [],
    redoStack: [],
    lastBackupId: null,
    calcClass: ATTR_DEFAULTS.defaultCalcClass,
    calcLevel: ATTR_DEFAULTS.defaultCalcLevel,
    calcAttrs: {},
    migrationDraft: null,
    migrationPreview: null,
    showDisabled: SYS_FLAGS.yes,
};

function snapshotAttrData()
{
    return Clone({
        attributes: attrState.attributes,
        derivedStatRules: attrState.derivedStatRules,
        featureSwitches: attrState.featureSwitches,
        attributeRules: attrState.attributeRules,
        coreStats: attrState.coreStats,
        charactersDefaults: attrState.charactersDefaults,
    });
}

// A draft saved under an older derived-stat ruleset reads as the current one.
function restoreAttrData(targetState, data)
{
    const current = WithCurrentDerivedRuleset(data, ATTR_DEFAULTS.derivedRulesetVersion);
    return Object.assign(targetState, current);
}

const attrStore = CreateSystemsStore({
    draftKey: ATTR_PANEL.draftKey,
    panelId: ATTR_PANEL.panelId,
    state: attrState,
    snapshot: snapshotAttrData,
    restore: restoreAttrData,
    isValidDraft: payload => (
        Array.isArray(payload?.attributes)
        && payload.attributes.length > SYS_NUMS.zero
    ),
    onSync: syncLiveOverrides,
    onAfterHistory: () =>
    {
        RefreshAttributes();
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
        attrState.writable = data.writable !== SYS_FLAGS.no && WritesToGame(GameWriters.attributesSave);
        attrState.attributes = Clone(data.attributes || []);
        attrState.derivedStatRules = Clone(
            data.derivedStatRules || {
                rulesetVersion: ATTR_DEFAULTS.derivedRulesetVersion,
                defaults: { perLevel: SYS_NUMS.zero },
                rules: {},
            },
        );
        attrState.featureSwitches = Clone(data.featureSwitches || {});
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
        attrState.featureSwitches = FeatureSwitchesFromCatalog({
            catalog: derivedStatCatalog,
            featureCatalog,
        });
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

function postAttributeConfig(body)
{
    return RunGameWrite(
        GameWriters.attributesSave,
        () => sendAttributeConfig(body),
        (text) =>
        {
            throw new Error(text);
        },
    );
}

async function sendAttributeConfig(body)
{
    const response = await fetch(SYS_ENDPOINTS.attributesConfig, {
        method: SYS_HTTP.methodPost,
        headers: JSON_HEADERS,
        body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!SavedButNotRebuilt(response.ok, data) && (!response.ok || !data.ok))
    {
        throw new Error(data.error || `Save failed (${response.status})`);
    }
    return data;
}

const SAVE_ONE_TEXT = [
    ATTR_DEFAULTS.listView.textPath,
    ATTR_DEFAULTS.listView.transferTextName,
    saveModelConfig.texts.savedOne,
].join(ATTR_DEFAULTS.listView.pathJoin);

function toastSaveFailed(error)
{
    Toast(
        SystemsText('attributes.toasts.saveFailed', { message: error.message }),
        { tone: TOAST_LEVELS.error },
    );
}

let savedFlashId = null;
let savedFlashTimer = null;

function flashSaved(id)
{
    savedFlashId = id;
    clearTimeout(savedFlashTimer);
    savedFlashTimer = setTimeout(() =>
    {
        savedFlashId = null;
        RefreshAttributes(refreshConfig.bundles.saved);
    }, saveModelConfig.savedFlashMs);
}

let saveChain = Promise.resolve();
let pendingSaves = ZERO_COUNT;

// Saves run one after another, each from the saved copy the one before left.
function queueSave(task)
{
    pendingSaves += SYS_NUMS.one;
    saveChain = saveChain
        .then(task)
        .finally(() =>
        {
            pendingSaves -= SYS_NUMS.one;
            RefreshAttributes(refreshConfig.bundles.saved);
        });
    RefreshAttributes(refreshConfig.bundles.saved);
    return saveChain;
}

function saveOneAttribute(id)
{
    return queueSave(() => postOneAttribute(id));
}

// Only this attribute's entry changes in the saved copy; every other draft stays a draft.
async function postOneAttribute(id)
{
    const attribute = attrState.attributes.find(entry => entry.id === id);
    const saved = attrState.baseline;
    if (!attribute || !saved)
    {
        return;
    }
    const attributes = SingleAttributeSave(
        saved.attributes,
        Clone(attribute),
        attrState.attributes,
    );
    try
    {
        const data = await postAttributeConfig({
            ...saved,
            attributes,
            derivedStatRules: {
                ...saved.derivedStatRules,
                rulesetVersion: ATTR_DEFAULTS.derivedRulesetVersion,
            },
        });
        attrState.baseline = {
            ...saved,
            attributes,
        };
        flashSaved(id);
        Toast(SystemsText(SAVE_ONE_TEXT, {
            id,
            count: data.written?.length || ZERO_COUNT,
        }));
        RefreshAttributes(refreshConfig.bundles.saved);
    }
    catch (error)
    {
        toastSaveFailed(error);
    }
}

const SECTION_IDS = sectionUiConfig.sections;
let savedSectionId = null;
let savedSectionTimer = null;

function sectionFlags(id)
{
    const draft = {
        attributes: attrState.attributes,
        derivedStatRules: attrState.derivedStatRules,
        featureSwitches: attrState.featureSwitches,
    };
    return {
        isDirty: id !== SECTION_IDS.calculator && IsSectionDirty({
            saved: attrState.baseline,
            draft,
            section: id,
            attributeId: attrState.selectedId,
        }),
        isSaved: savedSectionId === id,
        isSaving: pendingSaves > ZERO_COUNT,
    };
}

function flashSection(id)
{
    savedSectionId = id;
    clearTimeout(savedSectionTimer);
    savedSectionTimer = setTimeout(() =>
    {
        savedSectionId = null;
        RefreshAttributes(refreshConfig.bundles.saved);
    }, saveModelConfig.savedFlashMs);
}

// Only this section's part of the saved copy changes; every other part stays as saved.
async function postSection(id)
{
    const saved = attrState.baseline;
    if (!saved)
    {
        return;
    }
    const data = SectionSaveData({
        saved,
        draft: Clone({
            attributes: attrState.attributes,
            derivedStatRules: attrState.derivedStatRules,
            featureSwitches: attrState.featureSwitches,
        }),
        section: id,
        attributeId: attrState.selectedId,
    });
    await postSavedData(data, (count) =>
    {
        flashSection(id);
        ToastSectionSaved(id, count);
    });
}

// What was sent becomes the saved copy; `after` runs the feedback for the part that was saved.
async function postSavedData(data, after)
{
    try
    {
        const result = await postAttributeConfig({
            ...data,
            derivedStatRules: {
                ...data.derivedStatRules,
                rulesetVersion: ATTR_DEFAULTS.derivedRulesetVersion,
            },
        });
        attrState.baseline = data;
        after(result.written?.length || ZERO_COUNT);
        RefreshAttributes(refreshConfig.bundles.saved);
    }
    catch (error)
    {
        toastSaveFailed(error);
    }
}

let savedRuleId = null;
let savedRuleTimer = null;

function selectedRules()
{
    const selected = attrState.attributes.find(attr => attr.id === attrState.selectedId);
    return selected?.triggeredRules ?? [];
}

function ruleFlags(ruleId)
{
    const rule = selectedRules().find(entry => entry.id === ruleId);
    return {
        isDirty: Boolean(rule) && IsRuleDirty({
            saved: attrState.baseline,
            rule,
            attributeId: attrState.selectedId,
        }),
        isSaved: savedRuleId === ruleId,
        isSaving: pendingSaves > ZERO_COUNT,
    };
}

async function postRule(rule)
{
    const saved = attrState.baseline;
    if (!saved)
    {
        return;
    }
    const data = RuleSaveData({
        saved,
        rule: Clone(rule),
        attributeId: attrState.selectedId,
    });
    await postSavedData(data, () =>
    {
        savedRuleId = rule.id;
        clearTimeout(savedRuleTimer);
        savedRuleTimer = setTimeout(() =>
        {
            savedRuleId = null;
            RefreshAttributes(refreshConfig.bundles.ruleMarks);
        }, saveModelConfig.savedFlashMs);
        ToastRule(ruleToolsConfig.toastNames.saved, { [ruleToolsConfig.tokens.name]: rule.name });
    });
}

function importRule(rule, fileText)
{
    const read = ReadRuleImport(fileText);
    const problem = read.code
        ? RuleImportError(read.code)
        : ApplySectionJson(
            codeContext,
            SECTION_IDS.triggers,
            selectedRules().map(entry => (
                entry.id === rule.id
                    ? read.rule
                    : entry
            )),
        );
    const names = ruleToolsConfig.toastNames;
    const tokens = ruleToolsConfig.tokens;
    if (problem)
    {
        ToastRule(names.importFailed, { [tokens.message]: problem });
        return;
    }
    ToastRule(names.imported, { [tokens.name]: read.rule.name });
}

async function copyRuleJson(rule)
{
    await navigator.clipboard.writeText(JSON.stringify(rule, null, saveModelConfig.file.indent));
    ToastRule(ruleToolsConfig.toastNames.copied);
}

// Saves the template list through the attributes save queue; a failure reaches the caller.
function saveTemplateList(list)
{
    let failure = null;
    const task = async () =>
    {
        try
        {
            await postAttributeConfig({
                [ruleTemplateConfig.payloadKey]: {
                    ...ruleTemplateConfig,
                    [ruleTemplateConfig.listKey]: list,
                },
            });
        }
        catch (error)
        {
            failure = error;
        }
    };
    return queueSave(task).then(() =>
    {
        if (failure)
        {
            throw failure;
        }
    });
}

const ruleTemplates = CreateRuleTemplates(() => attrState.attributes, saveTemplateList);

const ruleTools = CreateRuleTools({
    flags: ruleFlags,
    saveRule: rule => queueSave(() => postRule(rule)),
    copyJson: copyRuleJson,
    importRule,
    saveTemplate: rule => ruleTemplates.SaveAsTemplate(
        rule,
        attrState.attributes.find(attr => attr.id === attrState.selectedId),
    ),
});

function saveSection(id)
{
    return queueSave(() => postSection(id));
}

function resetSection(id)
{
    if (!attrState.baseline)
    {
        return;
    }
    pushUndo();
    const next = SectionResetData({
        saved: Clone(attrState.baseline),
        draft: {
            attributes: attrState.attributes,
            derivedStatRules: attrState.derivedStatRules,
            featureSwitches: attrState.featureSwitches,
        },
        section: id,
        attributeId: attrState.selectedId,
    });
    attrState.attributes = next.attributes;
    attrState.derivedStatRules = next.derivedStatRules;
    attrState.featureSwitches = next.featureSwitches ?? attrState.featureSwitches;
    ensureCalcAttrs();
    RefreshAttributes();
}

const triggerBounds = {
    attributeMax: ATTR_DEFAULTS.ruleMaxCount,
    percent: SYS_NUMS.percentScale,
};
let triggerSchema = null;
let triggerBuilder = null;

// The new rule's card is added to the body; the cards already there are left alone.
function addTriggerRule(rule)
{
    const selected = attrState.attributes.find(attr => attr.id === attrState.selectedId);
    if (!selected || !triggerBuilder)
    {
        return;
    }
    pushUndo();
    selected.triggeredRules = [...(selected.triggeredRules || []), structuredClone(rule)];
    const card = triggerBuilder.Append(rule);
    RefreshAttributes(refreshConfig.bundles.addTrigger);
    card.querySelector(refreshConfig.focusSelector)?.focus();
}

function resetCalcInputs()
{
    attrState.calcClass = ATTR_DEFAULTS.defaultCalcClass;
    attrState.calcLevel = ATTR_DEFAULTS.defaultCalcLevel;
    attrState.calcAttrs = {};
    ensureCalcAttrs();
    RefreshAttributes(refreshConfig.bundles.calculator);
}

function sectionHandlers(id)
{
    return CreateSectionHandlers({
        state: attrState,
        pushUndo,
        render: scopes => RefreshAttributes(scopes),
        afterChange: ensureCalcAttrs,
        saveSection,
        resetSection,
        readSection: sectionId => ReadSectionJson(codeContext, sectionId),
        applyJson: (sectionId, value) => ApplySectionJson(codeContext, sectionId, value),
        addAttribute,
        migrate: openMigrationWizard,
        collapseRows: () =>
        {
            attrState.openId = null;
            RefreshAttributes(refreshConfig.bundles.closeEditor);
        },
        addStat: () => addStat(FORMULA_VIEW.otherGroup.id),
        setAllEnabled,
        showsDisabled: () => attrState.showDisabled,
        toggleShowDisabled,
        setExpanded,
        calcInputs,
        addRule: () => addTriggerRule(triggerSchema.defaultRule()),
        presets: () => (triggerSchema?.presets || []).map(preset => (
            {
                label: preset.label,
                add: () => addTriggerRule(preset.rule()),
            }
        )),
        resetInputs: resetCalcInputs,
    }, id);
}

function sectionTitle(id)
{
    const titles = {
        [SECTION_IDS.list]: () => SystemsText(
            'attributes.list.heading',
            { count: attrState.attributes.length },
        ),
        [SECTION_IDS.formulas]: () => SystemsText('attributes.editor.formulasHeading'),
        [SECTION_IDS.triggers]: () => SystemsText('attributes.editor.triggersHeading'),
        [SECTION_IDS.calculator]: () => SystemsText('attributes.calculator.heading'),
    };
    return titles[id]();
}

function sectionBlock(id, { bodyHtml, withAdd = SYS_FLAGS.no })
{
    return SectionBlockHtml({
        id,
        headHtml: SectionHead({
            id,
            title: sectionTitle(id),
            codeHtml: CodeToggleHtml(CODE_IDS[id]),
            flags: sectionFlags(id),
            withAdd,
        }),
        bodyHtml,
    });
}

// Heads are updated where they stand, so their buttons and folds keep their bindings.
function refreshHeads(root)
{
    Object.values(SECTION_IDS).forEach((id) =>
    {
        const head = root.querySelector(
            refreshConfig.selectors.headTemplate.replace(refreshConfig.selectors.idToken, id),
        );
        if (head)
        {
            UpdateHead(head, {
                title: sectionTitle(id),
                flags: sectionFlags(id),
            });
        }
    });
}

function bindHead(host, id)
{
    BindSectionHead(host, id, sectionHandlers(id));
    BindSectionFold(host, id);
}

function restoreOneAttribute(id)
{
    const saved = attrState.baseline?.attributes?.find(entry => entry.id === id);
    const index = attrState.attributes.findIndex(entry => entry.id === id);
    if (!saved || index < ZERO_COUNT)
    {
        return;
    }
    pushUndo();
    attrState.attributes[index] = Clone(saved);
    ensureCalcAttrs();
    RefreshAttributes();
}

function saveProblemsToast(problems)
{
    Toast(
        SystemsText(ATTR_DEFAULTS.saveToastTexts.invalid, { detail: ProblemSummary(problems) }),
        { tone: TOAST_LEVELS.error },
    );
}

// A migration or restore wrote its files; a failed rebuild afterwards is a warning, not a failure.
function warnIfNotRebuilt(data)
{
    const message = RebuildErrorMessage(data);
    if (message === null)
    {
        return;
    }
    Toast(
        SystemsText(ATTR_DEFAULTS.saveToastTexts.migrationRebuildFailed, { message }),
        { tone: TOAST_LEVELS.warning },
    );
}

function savedToast(data)
{
    const rebuildError = data.errors?.[ZERO_COUNT];
    if (rebuildError)
    {
        Toast(
            SystemsText(ATTR_DEFAULTS.saveToastTexts.rebuildFailed, {
                count: data.written?.length || ZERO_COUNT,
                message: rebuildError.message,
            }),
            { tone: TOAST_LEVELS.warning },
        );
        return;
    }
    Toast(
        SystemsText(ATTR_DEFAULTS.saveToastTexts.saved, {
            count: data.written?.length || ZERO_COUNT,
        }),
        { tone: TOAST_LEVELS.success },
    );
}

async function saveToRepo()
{
    syncCoreStatsAndDefaults();
    const derivedStatRules = {
        ...attrState.derivedStatRules,
        rulesetVersion: ATTR_DEFAULTS.derivedRulesetVersion,
    };
    const problems = AttributeSaveProblems({
        derivedStatRules,
        attributes: attrState.attributes,
        content: contentBundle,
    });
    if (problems.length > ZERO_COUNT)
    {
        saveProblemsToast(problems);
        return;
    }
    try
    {
        const data = await postAttributeConfig({
            attributes: attrState.attributes,
            derivedStatRules,
            featureSwitches: attrState.featureSwitches,
            attributeRules: attrState.attributeRules,
            coreStats: attrState.coreStats,
            charactersDefaults: attrState.charactersDefaults,
        });
        attrState.baseline = snapshotAttrData();
        attrState.dirty = SYS_FLAGS.no;
        syncLiveOverrides();
        savedToast(data);
        RefreshAttributes(refreshConfig.bundles.saved);
    }
    catch (error)
    {
        toastSaveFailed(error);
    }
}

const listHandlers = {
    ...CreateListHandlers({
        state: attrState,
        pushUndo,
        render: scopes => RefreshAttributes(scopes),
        afterChange: ensureCalcAttrs,
    }),
    ...CreateSaveHandlers({
        state: attrState,
        pushUndo,
        render: scopes => RefreshAttributes(scopes),
        afterChange: ensureCalcAttrs,
        saveOne: saveOneAttribute,
        restoreOne: restoreOneAttribute,
    }),
};

const codeContext = {
    state: attrState,
    pushUndo,
    render: scopes => RefreshAttributes(scopes),
    afterChange: ensureCalcAttrs,
};

const editorContext = {
    state: attrState,
    pushUndo,
    render: scopes => RefreshAttributes(scopes),
    mountGoverns: (container, attribute) => mountGovernsPicker(container, attribute),
};

function addAttribute()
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
    RefreshAttributes();
}

function focusRow(host)
{
    const key = attrState.focusId;
    attrState.focusId = null;
    const items = [...host.querySelectorAll(LIST_VIEW.selectors.item)];
    const item = items.find(node => node.dataset[LIST_VIEW.dataKeys.key] === key);
    item?.querySelector(LIST_VIEW.selectors.row).focus();
}

function renderListPane(host)
{
    const dirtyIds = new Set(DirtyAttributeIds(attrState.baseline?.attributes, attrState.attributes));
    host.innerHTML = JoinHtml([
        SectionHead({
            id: SECTION_IDS.list,
            title: sectionTitle(SECTION_IDS.list),
            codeHtml: CodeToggleHtml(CODE_IDS.list),
            flags: sectionFlags(SECTION_IDS.list),
            withAdd: SYS_FLAGS.yes,
        }),
        DivHtml({
            id: 'attr-list-items',
            className: LIST_VIEW.classes.list,
            content: attrState.attributes.map(attribute => AttributeItemHtml({
                attribute,
                isSelected: attribute.id === attrState.selectedId,
                isOpen: attribute.id === attrState.openId,
                isDirty: attrState.baseline !== null && dirtyIds.has(attribute.id),
                isSaved: attribute.id === savedFlashId,
                isSaving: pendingSaves > ZERO_COUNT,
                editorHtml: attribute.id === attrState.openId
                    ? EditorFormHtml(attribute)
                    : '',
            })),
        }),
    ]);
    BindAttributeList(host, {
        attributes: attrState.attributes,
        handlers: listHandlers,
    });
    bindHead(host, SECTION_IDS.list);
    focusRow(host);
    const openAttribute = attrState.attributes.find(item => item.id === attrState.openId);
    if (openAttribute)
    {
        BindEditorForm(host.querySelector(EDITOR_FORM.selectors.editor), openAttribute, editorContext);
    }
}

let governsPicker = null;

function closeGovernsPickerOutside(event)
{
    governsPicker?.closeIfOutside(event.target);
}

function governsStatItems()
{
    const statIds = Object.keys(attrState.derivedStatRules?.rules || {});
    const labels = StatLabels(attrState.derivedStatRules);
    return statIds.map(statId => (
        {
            id: statId,
            label: labels[statId] || statId,
        }
    ));
}

function governsChipContent(attributeId)
{
    const shortLabels = StatShortLabels(attrState.derivedStatRules);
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
    root.querySelector('#attr-save').disabled = !attrState.writable;
    root.querySelector('#attr-undo').disabled = !attrState.undoStack.length;
    root.querySelector('#attr-redo').disabled = !attrState.redoStack.length;
}

// A pick redraws only what shows weights, so the open list keeps its scroll and focus.
function refreshGovernedViews()
{
    RefreshAttributes(refreshConfig.bundles.formulaEdit);
    governsPicker?.refreshChips();
}

const sectionRefreshers = {
    [refreshConfig.scopes.list]: root => renderListPane(root.querySelector(PANES.list)),
    [refreshConfig.scopes.editor]: root => renderEditorPane(root.querySelector(PANES.editor)),
    [refreshConfig.scopes.formulas]: root => refreshEditorBody(root, PANES.formulasBody),
    [refreshConfig.scopes.triggers]: root => refreshEditorBody(root, PANES.triggersBody),
    [refreshConfig.scopes.ruleMarks]: root => ruleTools.updateMarks(root),
    [refreshConfig.scopes.calculator]: root => renderCalculatorPane(root.querySelector(PANES.calculator)),
    [refreshConfig.scopes.code]: root => MountAttributeCode(root, codeContext),
    [refreshConfig.scopes.heads]: refreshHeads,
};

// A section body that is not on screen (no attribute selected) needs the whole editor pane.
function refreshEditorBody(root, selector)
{
    const selected = attrState.attributes.find(attr => attr.id === attrState.selectedId);
    const body = root.querySelector(selector);
    if (!body || !selected)
    {
        renderEditorPane(root.querySelector(PANES.editor));
        return;
    }
    if (selector === PANES.formulasBody)
    {
        renderFormulaTable(body);
        return;
    }
    renderTriggersBody(body, selected);
}

/**
 * Redraws only the named parts of the tab (attributeRefresh.json), keeping scroll, open details
 * and focus. No scopes means every part; an empty list refreshes only the toolbar.
 */
export function RefreshAttributes(scopes)
{
    const root = document.getElementById(ATTR_PANEL.panelId);
    if (!root?.querySelector(PANES.list))
    {
        return RenderAttributesStudio();
    }
    PreserveViewState(root, () =>
    {
        ScopesToRun(scopes).forEach(scope => sectionRefreshers[scope](root));
    });
    refreshAttrChrome(root);
    return undefined;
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

function triggerFieldContext(selected)
{
    return {
        shortLabel: selected.shortLabel,
        attributes: () => attrState.attributes,
        bounds: triggerBounds,
    };
}

function triggerSchemaFor(selected)
{
    return {
        ...VocabSchema(() => attrState.attributes, TRIGGER_OP_OPTIONS),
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
            ...ExtraIfFields(triggerFieldContext(selected)),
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
            ...ExtraDoFields(triggerFieldContext(selected)),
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
    };
}

function renderEditorPane(host)
{
    const selected = attrState.attributes.find(attr => attr.id === attrState.selectedId);
    if (!selected)
    {
        host.innerHTML = MutedTextHtml({ text: SystemsText('attributes.editor.emptyState') });
        return;
    }
    host.innerHTML = JoinHtml([
        sectionBlock(SECTION_IDS.formulas, {
            bodyHtml: DivHtml({ id: 'attr-formulas-wrap' }),
        }),
        sectionBlock(SECTION_IDS.triggers, {
            bodyHtml: DivHtml({ id: 'attr-triggers-wrap' }),
            withAdd: SYS_FLAGS.yes,
        }),
    ]);

    BindGroupToggles(host);
    bindHead(SectionBlockOf(host, SECTION_IDS.formulas), SECTION_IDS.formulas);
    bindHead(SectionBlockOf(host, SECTION_IDS.triggers), SECTION_IDS.triggers);
    renderFormulaTable(host.querySelector('#attr-formulas-wrap'));
    renderTriggersBody(host.querySelector('#attr-triggers-wrap'), selected);
}

function renderTriggersBody(container, selected)
{
    triggerSchema = {
        ...triggerSchemaFor(selected),
        hideFooter: SYS_FLAGS.yes,
        amountField: CreateAmountField(selected, () => attrState.attributes),
        nodeEdit: CreateNodeEdit(selected, attrState.attributes),
        emptyText: SystemsText('attributes.section.emptyRules'),
        ruleTools,
        ruleText: CreateRuleTextLine(selected, attrState.attributes, ruleTemplates),
    };
    triggerBuilder = RenderRuleBuilder({
        doc: document,
        container,
        rules: selected.triggeredRules || [],
        schema: triggerSchema,
        onChange: nextRules =>
        {
            pushUndo();
            selected.triggeredRules = nextRules;
            RefreshAttributes(refreshConfig.bundles.triggerEdit);
        },
    });
}

function statRuleIds()
{
    return PresentedRuleIds(attrState.derivedStatRules);
}

function editFormulaRows(nextRows)
{
    pushUndo();
    attrState.derivedStatRules.rulesetVersion = ATTR_DEFAULTS.derivedRulesetVersion;
    attrState.derivedStatRules.rules = {
        ...attrState.derivedStatRules.rules,
        ...nextRows,
    };
    refreshGovernedViews();
}

function applyStatChange(change)
{
    if (!change.rules && !change.featureSwitches)
    {
        return;
    }
    pushUndo();
    attrState.derivedStatRules.rulesetVersion = ATTR_DEFAULTS.derivedRulesetVersion;
    attrState.derivedStatRules.rules = {
        ...attrState.derivedStatRules.rules,
        ...change.rules,
    };
    attrState.featureSwitches = change.featureSwitches ?? attrState.featureSwitches;
    refreshGovernedViews();
}

function toggleStat(statId, isOn)
{
    applyStatChange(StatToggleChange({
        statId,
        isOn,
        table: attrState.derivedStatRules,
        featureSwitches: attrState.featureSwitches,
        catalog: derivedStatCatalog,
    }));
}

function enableAllStats(isOn)
{
    applyStatChange(StatsSwitchChange({
        statIds: statRuleIds(),
        isOn,
        table: attrState.derivedStatRules,
        featureSwitches: attrState.featureSwitches,
        catalog: derivedStatCatalog,
    }));
}

function setRulesEnabled(isEnabled)
{
    const selected = attrState.attributes.find(attr => attr.id === attrState.selectedId);
    if (!selected || !RulesNeedChange(selected.triggeredRules, isEnabled))
    {
        return;
    }
    pushUndo();
    selected.triggeredRules = RulesWithEnabled(selected.triggeredRules, isEnabled);
    RefreshAttributes(refreshConfig.bundles.triggerEdit);
}

function setAllEnabled(sectionId, isEnabled)
{
    if (sectionId === SECTION_IDS.formulas)
    {
        enableAllStats(isEnabled);
        return;
    }
    setRulesEnabled(isEnabled);
}

function toggleShowDisabled()
{
    attrState.showDisabled = !attrState.showDisabled;
    RefreshAttributes(refreshConfig.bundles.formulaEdit);
}

// A hidden stat is a disabled one; the views draw only what this lets through.
function shownStatRuleIds()
{
    return statRuleIds().filter(statId => attrState.showDisabled || IsStatOn({
        statId,
        table: attrState.derivedStatRules,
        featureSwitches: attrState.featureSwitches,
        catalog: derivedStatCatalog,
    }));
}

function setExpanded(sectionId, isOpen)
{
    const block = SectionBlockOf(document.getElementById(ATTR_PANEL.panelId), sectionId);
    if (sectionId === SECTION_IDS.triggers)
    {
        SetSectionFold(block, sectionId, !isOpen);
        return;
    }
    block.querySelectorAll(FORMULA_VIEW.selectors.group).forEach((group) =>
    {
        group.open = isOpen;
    });
}

function calcInputs()
{
    return {
        class: attrState.calcClass,
        level: attrState.calcLevel,
        attributes: attrState.calcAttrs,
    };
}

// A loaded or imported set replaces the four tables at once, so one Undo brings them back.
function applyAttributesDocument(data)
{
    pushUndo();
    const current = WithCurrentDerivedRuleset(data, ATTR_DEFAULTS.derivedRulesetVersion);
    attrState.attributes = Clone(current.attributes);
    attrState.derivedStatRules = Clone(current.derivedStatRules);
    attrState.attributeRules = Clone(current.attributeRules);
    attrState.featureSwitches = Clone(current.featureSwitches);
    attrState.selectedId = attrState.attributes.some(entry => entry.id === attrState.selectedId)
        ? attrState.selectedId
        : null;
    ensureCalcAttrs();
    RefreshAttributes();
}

const transferContext = {
    read: () => attrState,
    apply: applyAttributesDocument,
};

async function addStat(groupId)
{
    const fields = await ShowAddStatDialog({
        table: attrState.derivedStatRules,
        attributeIds: attrState.attributes.map(attribute => attribute.id),
        groups: FormulaGroupChoices(),
        groupId,
    });
    if (!fields)
    {
        return;
    }
    pushUndo();
    attrState.derivedStatRules = WithStatAdded({
        table: attrState.derivedStatRules,
        fields,
    });
    refreshGovernedViews();
    FocusStatFormula(fields.id);
}

function weightCountOf(statId)
{
    const row = attrState.derivedStatRules.rules[statId] ?? {};
    const attributeIds = new Set(attrState.attributes.map(attribute => attribute.id));
    return Object.keys(row).filter(key => attributeIds.has(key)).length;
}

// Everything that would dangle: the attributes' formulas and the game's `stat` and `statOf` uses.
function statReferencesOf(statId)
{
    const withoutStat = WithStatRemoved({
        table: attrState.derivedStatRules,
        statId,
    });
    return [
        ...StatReferences({
            statId,
            attributes: attrState.attributes,
        }),
        ...StatReferencesInContent({
            statId,
            bundle: {
                ...contentBundle,
                attributes: attrState.attributes,
            },
            table: withoutStat,
        }),
    ];
}

async function removeStat(statId)
{
    const labels = StatLabels(attrState.derivedStatRules);
    const confirmed = await ShowRemoveStatDialog({
        label: labels[statId] || statId,
        weightCount: weightCountOf(statId),
        references: statReferencesOf(statId),
    });
    if (!confirmed)
    {
        return;
    }
    pushUndo();
    attrState.derivedStatRules = WithStatRemoved({
        table: attrState.derivedStatRules,
        statId,
    });
    refreshGovernedViews();
}

function renderFormulaTable(host)
{
    RenderFormulaGroups({
        host,
        table: attrState.derivedStatRules,
        featureSwitches: attrState.featureSwitches,
        onToggle: toggleStat,
        onAddStat: addStat,
        onRemoveStat: removeStat,
        rules: attrState.derivedStatRules?.rules || {},
        attributes: attrState.attributes,
        ruleIds: statRuleIds(),
        shownRuleIds: shownStatRuleIds(),
        defaultWeight: attributeMigrationConfig.defaultWeight,
        onEdit: editFormulaRows,
    });
}

function applyCalcChange(control, value)
{
    const calcKey = control.dataset[CALC_CONTROLS.dataKeys.calcKey];
    const focused = control.contains(document.activeElement)
        && document.activeElement.matches(STEPPER_CONFIG.selectors.input);
    attrState.calcFocusKey = focused
        ? calcKey
        : null;
    if (calcKey === CALC_CONTROLS.levelKey)
    {
        attrState.calcLevel = value || SYS_NUMS.one;
    }
    else
    {
        attrState.calcAttrs[calcKey] = value || SYS_NUMS.zero;
    }
    renderCalculatorPane(
        document.querySelector(CALC_CONTROLS.paneSelector),
        { keepControls: SYS_FLAGS.yes },
    );
}

function restoreCalcFocus(host)
{
    const wanted = attrState.calcFocusKey;
    attrState.calcFocusKey = null;
    const control = wanted && [...host.querySelectorAll(STEPPER_CONFIG.selectors.control)]
        .find(node => node.dataset[CALC_CONTROLS.dataKeys.calcKey] === wanted);
    control?.querySelector(STEPPER_CONFIG.selectors.input).focus();
}

function statCardHtml(statId, rowLabels)
{
    const row = resolvedRuleRow(attrState.derivedStatRules, statId, attrState.calcClass);
    const receipt = row
        ? statRowValue(row, {
            attributes: attrState.calcAttrs,
            level: attrState.calcLevel,
            statId,
            lenientAttributes: SYS_FLAGS.yes,
        })
        : {
            value: SYS_NUMS.zero,
            base: SYS_NUMS.zero,
            terms: {},
            levelBonus: SYS_NUMS.zero,
        };
    const parts = CalcFormulaParts({
        plainRow: attrState.derivedStatRules?.rules?.[statId],
        resolvedRow: row,
        receipt,
    });
    return StatCardHtml({
        label: rowLabels[statId] || statId,
        value: receipt.value,
        formula: CalcFormulaText(parts),
        formulaHtml: CalcFormulaHtml({
            statId,
            parts,
        }),
    });
}

const calcEditHandlers = CreateCalcEditHandlers({
    state: attrState,
    keepAtZero: FORMULA_VIEW.keepAtZero,
    lenient: SYS_FLAGS.yes,
    apply: editFormulaRows,
});

// Every attribute and derived stat at the calculator's values, by id, for a stored formula.
function calcVariables()
{
    const derived = statRuleIds().map(statId =>
    {
        const row = resolvedRuleRow(attrState.derivedStatRules, statId, attrState.calcClass);
        const receipt = row
            ? statRowValue(row, {
                attributes: attrState.calcAttrs,
                level: attrState.calcLevel,
                statId,
                lenientAttributes: SYS_FLAGS.yes,
            })
            : null;
        return [statId, receipt?.value ?? SYS_NUMS.zero];
    });
    return {
        ...attrState.calcAttrs,
        ...Object.fromEntries(derived),
    };
}

// With keepControls the control lines stay in place, so a slider being dragged is not replaced.
function renderCalculatorPane(host, { keepControls = SYS_FLAGS.no } = {})
{
    ensureCalcAttrs();
    const keptControls = keepControls
        ? host.querySelector(CALC_CONTROLS.gridSelector)
        : null;
    const rowLabels = StatShortLabels(attrState.derivedStatRules);
    const cardById = new Map(statRuleIds().map(statId => [statId, statCardHtml(statId, rowLabels)]));

    const triggerLines = attrState.attributes.flatMap(attr =>
        (attr.triggeredRules || [])
            .filter(rule => rule && rule.enabled !== SYS_FLAGS.no)
            .map(rule =>
            {
                const action = Array.isArray(rule.do)
                    ? (rule.do[SYS_NUMS.zero] || {})
                    : (rule.do || {});
                const scaled = PreviewAmount(action, {
                    ownerValue: attrState.calcAttrs[attr.id] ?? SYS_NUMS.zero,
                    level: attrState.calcLevel,
                    attributes: attrState.calcAttrs,
                    values: calcVariables(),
                    vocab: ActionFormulaVocab(attrState.attributes),
                    defaultRounding: ATTR_DEFAULTS.defaultRounding,
                });
                const cardTypeHint = rule.if?.cardType
                    ? ` (${EscapeHtml(rule.if.cardType)})`
                    : SYS_TOKENS.empty;
                return ListRowHtml({
                    content: [
                        StrongHtml({ text: attr.label }),
                        ': When ',
                        CodeInlineHtml(WhenText(rule.when)),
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

    host.innerHTML = JoinHtml([
        SectionHead({
            id: SECTION_IDS.calculator,
            title: sectionTitle(SECTION_IDS.calculator),
            codeHtml: CodeToggleHtml(CODE_IDS.calculator),
            flags: sectionFlags(SECTION_IDS.calculator),
            withSave: SYS_FLAGS.no,
        }),
        CalcControlsHtml({
            classIds: CLASS_IDS,
            calcClass: attrState.calcClass,
            calcLevel: attrState.calcLevel,
            attributes: attrState.attributes,
            calcAttrs: attrState.calcAttrs,
            fallbackValue: SYS_NUMS.one,
        }),
        GroupedHtml({
            scope: FORMULA_VIEW.scopes.readout,
            table: attrState.derivedStatRules,
            ruleIds: shownStatRuleIds(),
            bodyHtml: ids => StatCardsGridHtml({ cards: ids.map(id => cardById.get(id)) }),
        }),
        PaneHeadHtml({
            heading: SystemsText('attributes.calculator.activeRulesHeading'),
            style: 'margin-top:6px',
        }),
        rulesListHtml,
    ]);

    bindHead(host, SECTION_IDS.calculator);
    if (keptControls)
    {
        host.querySelector(CALC_CONTROLS.gridSelector).replaceWith(keptControls);
        return;
    }
    host.querySelector('#attr-calc-class')?.addEventListener('change', event =>
    {
        attrState.calcClass = event.target.value;
        RefreshAttributes(refreshConfig.bundles.calculator);
    });
    BindNumberSteppers(host, applyCalcChange);
    BindCalcEdit(host, calcEditHandlers);
    restoreCalcFocus(host);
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
            MappingGripCellHtml(),
            TableCellHtml({ html: pickerHostHtml(MIGRATION_UI.pickers.sources, index) }),
            TableCellHtml({ text: '->' }),
            TableCellHtml({ html: pickerHostHtml(MIGRATION_UI.pickers.targets, index) }),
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

function pickerConfig(spec)
{
    const base = systemsConfig.multiSelectDropdown;
    return {
        ...base,
        behavior: {
            ...base.behavior,
            ...spec.behavior,
        },
    };
}

function pickerTexts(spec)
{
    const texts = SystemsTextGroup(spec.textKey);
    return {
        ...texts,
        formatCreate: id => SystemsText(`${spec.textKey}.createOption`, { id }),
    };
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
        texts: pickerTexts(spec),
        config: pickerConfig(spec),
        initialIds: ToTargetIds(draft.mappings[index][spec.field]),
        createItem: text => NewTargetItem(
            text,
            behaviour.items(draft),
            MIG_ID_SANITIZE_REGEX,
        ),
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
            bodyId: MIGRATION_UI.reorder.bodyId,
            headers: [
                SYS_TOKENS.empty,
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
    BindMappingReorder(modal.querySelector(MIGRATION_UI.reorder.bodySelector), draft, () =>
    {
        syncDraftNewAttributes(draft);
        attrState.migrationPreview = null;
        renderMigrationModal(modal);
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
            if (!SavedButNotRebuilt(response.ok, data) && (!response.ok || !data.ok))
            {
                throw new Error(data.error || `Apply failed (${response.status})`);
            }
            warnIfNotRebuilt(data);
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
            RefreshAttributes();
        }
        catch (error)
        {
            Toast(
                SystemsText('migrationWizard.toasts.applyFailed', { message: error.message }),
                { tone: TOAST_LEVELS.error },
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
            if (!SavedButNotRebuilt(response.ok, data) && (!response.ok || !data.ok))
            {
                throw new Error(data.error || `Restore failed (${response.status})`);
            }
            warnIfNotRebuilt(data);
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
            RefreshAttributes();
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
    if (root.querySelector(PANES.list))
    {
        RefreshAttributes();
        return;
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
                        id: 'attr-save',
                        label: SystemsText('common.saveRebuild'),
                        variant: BTN_VARIANTS.primary,
                        disabled: !attrState.writable,
                    }),
                    SystemsMenuButtonHtml('attr-menu'),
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
        RefreshAttributes([]);
    });
    root.querySelector('#attr-undo').addEventListener('click', () => attrStore.undo());
    root.querySelector('#attr-redo').addEventListener('click', () => attrStore.redo());
    BindSystemsMenu(root, 'attr-menu', () => [
        {
            label: SystemsText('common.revert'),
            disabled: !attrState.dirty,
            run: () => attrStore.revert(),
        },
        {
            label: SystemsText('attributes.migrateButton'),
            run: openMigrationWizard,
        },
        ...AttributeTransferMenuEntries(transferContext),
    ]);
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
    MountAttributeCode(root, codeContext);
}

export function Wire()
{
    StudioUi.attributesUi = AttributeTransferActions(transferContext);
    attrStore.bindShortcuts();
    document.getElementById(ATTR_PANEL.quickButtonId)?.addEventListener(
        'click',
        () =>
        {
            document.querySelector(ATTR_PANEL.tabSelector)?.click();
        },
    );
}
