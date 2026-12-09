// tools/score-studio/studio/progressionStudio.js — Unified Enemy Progression & Challenge Rating (CR)
// Auto-Balancer: Mode A (Floor/Act/Step Scaling) vs Mode B (CR & Encounter Budget), Enemy CR Breakdown
// & Manual Override, Lock/Protect Encounters (Bosses locked by default), Batch Auto-Rebalance,
// and Interactive Floor-by-Floor Difficulty Curve Chart.
import {
    AutoAdjustEncounter,
    BatchRebalanceEncounters,
    BuildDifficultyCurve,
    ComputeEnemyCR,
    DEFAULT_CR_BUDGETS,
    DEFAULT_CR_FORMULA,
    EvaluateEncounterCR,
    IsEncounterLocked,
    ResolveEncounterActFloor,
} from '../../../src/model/enemyCR.js';
import { levelsConfig } from '../../../src/content/generated/levelsConfig.js';
import {
    CalibrateDifficultyCurveWithCombat,
    ResolveCalibrationConfig,
} from '../../../src/engine/crCalibration.js';
import {
    ApplyStudioProgressionOverrides,
    Clone,
    EscapeHtml,
    registries,
    studioRegistries,
    UNLOCK_META,
} from './studioCore.js';
import { Toast } from './toast.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import { SystemsText } from './kit/systemsText.js';
import {
    SystemsCheckboxHtml,
    SystemsHistoryButtonsHtml,
    SystemsOptionHtml,
    SystemsSubtabsHtml,
    BindSystemsMenu,
    SystemsMenuButtonHtml,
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
    BreakHtml,
    ButtonHtml,
    ChartBarRowHtml,
    ChartHtml,
    DivHtml,
    FieldHtml,
    FormGridHtml,
    InputHtml,
    JoinHtml,
    MutedTextHtml,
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

const PROG_PANEL = Object.freeze(systemsConfig.panels.progression);
const PROG_UI = Object.freeze(systemsConfig.progressionUi);
const PROG_BOUNDS = Object.freeze(PROG_UI.inputBounds);
const PROG_POOLS = Object.freeze(PROG_UI.pools);
const PROG_ALL_POOLS = Object.freeze([PROG_UI.allPoolId, ...PROG_UI.pools]);
const PROG_SUBTABS = Object.freeze(PROG_UI.subTabs);
const {
    numbers: SYS_NUMS,
    flags: SYS_FLAGS,
    tokens: SYS_TOKENS,
    chrome: SYS_CHROME,
    toastLevels: TOAST_LEVELS,
    emptyCount: ZERO_COUNT,
    endpoints: SYS_ENDPOINTS,
    http: SYS_HTTP,
    acts: SYS_ACTS,
} = systemsConfig;
const JSON_HEADERS = Object.freeze({
    [SYS_HTTP.contentTypeHeader]: SYS_HTTP.jsonMime,
});
const { progressionModes: PROG_MODES, statusIds: STATUS_IDS } = levelsConfig;

const progState = {
    loaded: SYS_FLAGS.no,
    writable: SYS_FLAGS.yes,
    dirty: SYS_FLAGS.no,
    subTab: PROG_UI.defaultSubTab,
    balanceLevels: null,
    charactersDefaults: null,
    encounters: [],
    baseline: null,
    undoStack: [],
    redoStack: [],
    selectedEnemyId: null,
    poolFilter: PROG_UI.allPoolId,
    curvePool: PROG_UI.defaultCurvePool,
    allowCompositionChange: SYS_FLAGS.no,
    calibrationCurve: null,
    lastBatchReport: null,
};

function snapshotProgData()
{
    return Clone({
        balanceLevels: progState.balanceLevels,
        charactersDefaults: progState.charactersDefaults,
    });
}

const progStore = CreateSystemsStore({
    draftKey: PROG_PANEL.draftKey,
    panelId: PROG_PANEL.panelId,
    state: progState,
    snapshot: snapshotProgData,
    isValidDraft: payload => Boolean(payload?.balanceLevels),
    onSync: syncLive,
    onAfterHistory: () =>
    {
        RenderProgressionStudio();
    },
    onDraftRestored: () =>
    {
        Toast(SystemsText(PROG_PANEL.restoredToastKey));
    },
});

function pushUndo()
{
    progStore.pushUndo();
}

function syncLive()
{
    ApplyStudioProgressionOverrides(progState.balanceLevels);
}

async function loadProgConfig()
{
    try
    {
        const response = await fetch(SYS_ENDPOINTS.progressionConfig);
        if (!response.ok)
        {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        progState.writable = data.writable !== SYS_FLAGS.no;
        progState.balanceLevels = Clone(data.balanceLevels || {});
        progState.charactersDefaults = Clone(data.charactersDefaults || {});
        progState.encounters = Clone(data.encounters || registries.encounters.all());
    }
    catch
    {
        progState.writable = SYS_FLAGS.no;
        progState.balanceLevels = Clone(registries.balance.levels || {});
        progState.charactersDefaults = {};
        progState.encounters = Clone(registries.encounters.all());
    }
    progState.balanceLevels.mode ||= PROG_MODES.floorStep;
    progState.balanceLevels.crFormula = {
        ...DEFAULT_CR_FORMULA,
        ...(progState.balanceLevels.crFormula || {}),
    };
    progState.balanceLevels.crBudgets = Clone(
        progState.balanceLevels.crBudgets || DEFAULT_CR_BUDGETS,
    );
    progState.balanceLevels.overrides ||= {};
    progState.balanceLevels.lockedEncounters ||= {};
    progState.balanceLevels.encounterAdjustments ||= {};
    progStore.markBaseline();
    progStore.restoreSavedDraft();
    progState.loaded = SYS_FLAGS.yes;
    if (!progState.selectedEnemyId)
    {
        progState.selectedEnemyId = registries.enemies.all()[SYS_NUMS.zero]?.id || null;
    }
    syncLive();
}

async function saveProgConfig()
{
    try
    {
        const charDefaultsPayload = Object.keys(progState.charactersDefaults || {}).length
            ? progState.charactersDefaults
            : undefined;
        const response = await fetch(SYS_ENDPOINTS.progressionConfig, {
            method: SYS_HTTP.methodPost,
            headers: JSON_HEADERS,
            body: JSON.stringify({
                balanceLevels: progState.balanceLevels,
                charactersDefaults: charDefaultsPayload,
            }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok)
        {
            throw new Error(data.error || `Save failed (${response.status})`);
        }
        progState.baseline = snapshotProgData();
        progState.dirty = SYS_FLAGS.no;
        syncLive();
        Toast(
            SystemsText(
                'progression.toasts.saved',
                { count: data.written?.length || ZERO_COUNT },
            ),
        );
        RenderProgressionStudio();
    }
    catch (error)
    {
        Toast(
            SystemsText('progression.toasts.saveFailed', { message: error.message }),
            TOAST_LEVELS.error,
        );
    }
}

function enemiesMap()
{
    return new Map(registries.enemies.all().map(enemy => [enemy.id, enemy]));
}

function poolOptionsHtml(poolIds, selectedPool)
{
    return poolIds
        .map(poolId =>
        {
            const label = SystemsText(`progression.poolOptions.${poolId}`);
            return SystemsOptionHtml(poolId, label, selectedPool === poolId);
        })
        .join('');
}

function squadSizeToggleHtml(checked)
{
    return SystemsCheckboxHtml({
        id: 'prog-allow-comp',
        checked,
        labelKey: 'progression.tuneSquadLabel',
        titleKey: 'progression.tuneSquadTip',
    });
}

function encounterStatusMeta(status)
{
    if (status === STATUS_IDS.onTarget)
    {
        return {
            badgeClass: SYS_CHROME.badgeOkClass,
            label: SystemsText('progression.status.onTarget'),
        };
    }
    if (status === STATUS_IDS.underTuned)
    {
        return {
            badgeClass: SYS_CHROME.badgeWarnClass,
            label: SystemsText('progression.status.under'),
        };
    }
    return {
        badgeClass: SYS_CHROME.badgeErrClass,
        label: SystemsText('progression.status.over'),
    };
}

function encounterRowHtml(enc, ev)
{
    const statusMeta = encounterStatusMeta(ev.status);
    const metaText = SystemsText(
        'progression.encounterMeta',
        {
            act: ev.act,
            floor: ev.floor,
            hpMult: ev.hpMult,
            damageMult: ev.damageMult,
        },
    );
    const targetText = SystemsText(
        'progression.targetMeta',
        {
            target: ev.budget.target,
            min: ev.budget.min,
            max: ev.budget.max,
        },
    );
    const membersText = ev.members.map(member => member.enemyId).join(PROG_UI.memberSeparator);
    return JoinHtml([
        TableCellHtml({
            html: JoinHtml([
                StrongHtml({ text: enc.id }),
                BreakHtml(),
                MutedTextHtml({
                    text: metaText,
                    inline: SYS_FLAGS.yes,
                    style: 'font-size:0.72rem',
                }),
            ]),
        }),
        TableCellHtml({ text: ev.pool }),
        TableCellHtml({ text: membersText, className: COMP_CLS.colWrap }),
        TableCellHtml({
            html: JoinHtml([
                StrongHtml({ text: String(ev.combinedCr) }),
                BreakHtml(),
                MutedTextHtml({
                    text: targetText,
                    inline: SYS_FLAGS.yes,
                    style: 'font-size:0.72rem',
                }),
            ]),
        }),
        TableCellHtml({
            html: BadgeHtml({
                label: statusMeta.label,
                tone: statusMeta.badgeClass,
            }),
        }),
        TableCellHtml({
            html: InputHtml({
                type: INPUT_TYPES.checkbox,
                checked: Boolean(ev.locked),
                title: SystemsText('progression.lockTip'),
                data: { lock: SYS_TOKENS.empty },
            }),
        }),
        TableCellHtml({
            html: ButtonHtml({
                label: SystemsText('progression.adjustButton'),
                disabled: Boolean(ev.locked),
                data: { adjust: SYS_TOKENS.empty },
            }),
        }),
    ]);
}

function renderEncountersSubView(host)
{
    const map = enemiesMap();
    const filtered = progState.encounters.filter(
        enc => progState.poolFilter === PROG_UI.allPoolId || enc.pool === progState.poolFilter,
    );

    const evals = filtered.map(enc =>
    {
        const { act, floor } = ResolveEncounterActFloor(enc, progState.balanceLevels);
        return EvaluateEncounterCR(
            enc,
            map,
            {
                act,
                floor,
                crConfig: progState.balanceLevels,
            },
        );
    });

    const onTarget = evals.filter(entry => entry.status === STATUS_IDS.onTarget).length;
    const lockedCount = evals.filter(entry => entry.locked).length;
    const headingText = SystemsText('progression.encountersHeading', { count: filtered.length });
    const summaryText = SystemsText(
        'progression.encountersSummary',
        {
            onTarget,
            locked: lockedCount,
        },
    );
    const batchReport = progState.lastBatchReport;
    const batchReportHtml = batchReport
        ? ToolbarGroupHtml({
            style: 'margin-bottom:6px',
            items: [
                BadgeHtml({
                    label: SystemsText(
                        'progression.batchAdjustedBadge',
                        { count: batchReport.adjustedCount },
                    ),
                    tone: SYS_CHROME.badgeOkClass,
                }),
                BadgeHtml({
                    label: SystemsText(
                        'progression.batchLockedBadge',
                        { count: batchReport.lockedCount },
                    ),
                    tone: SYS_CHROME.badgeWarnClass,
                }),
            ],
        })
        : SYS_TOKENS.empty;

    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            headingHtml: JoinHtml([
                EscapeHtml(headingText),
                ' ',
                MutedTextHtml({
                    text: summaryText,
                    inline: SYS_FLAGS.yes,
                    style: 'font-weight:400;font-size:0.76rem',
                }),
            ]),
            actions: ToolbarGroupHtml({
                items: [
                    SelectHtml({
                        id: 'prog-pool-filter',
                        className: COMP_CLS.inlineInput,
                        optionsHtml: poolOptionsHtml(PROG_ALL_POOLS, progState.poolFilter),
                    }),
                    squadSizeToggleHtml(progState.allowCompositionChange),
                    ButtonHtml({
                        id: 'prog-batch-rebalance',
                        label: SystemsText('progression.batchAutoAdjust'),
                        variant: BTN_VARIANTS.primary,
                    }),
                ],
            }),
        }),
        batchReportHtml,
        DivHtml({
            className: COMP_CLS.tableWrap,
            content: TableHtml({
                headers: PROG_UI.encounterColumns.map(key => SystemsText(key)),
                bodyId: 'prog-enc-tbody',
            }),
        }),
    ]);

    host.querySelector('#prog-pool-filter').addEventListener('change', e =>
    {
        progState.poolFilter = e.target.value;
        RenderProgressionStudio();
    });
    host.querySelector('#prog-allow-comp').addEventListener('change', e =>
    {
        progState.allowCompositionChange = e.target.checked;
    });
    host.querySelector('#prog-batch-rebalance').addEventListener('click', () =>
    {
        pushUndo();
        const report = BatchRebalanceEncounters(filtered, map, {
            crConfig: progState.balanceLevels,
            allowCompositionChange: progState.allowCompositionChange,
        });
        progState.balanceLevels.encounterAdjustments = {
            ...(progState.balanceLevels.encounterAdjustments || {}),
            ...report.nextAdjustments,
        };
        progState.lastBatchReport = report;
        progState.calibrationCurve = null;
        syncLive();
        Toast(
            SystemsText(
                'progression.toasts.batchAdjusted',
                {
                    adjusted: report.adjustedCount,
                    locked: report.lockedCount,
                },
            ),
        );
        RenderProgressionStudio();
    });

    const tbody = host.querySelector('#prog-enc-tbody');
    evals.forEach((ev, index) =>
    {
        const enc = filtered[index];
        const tr = document.createElement('tr');
        tr.innerHTML = encounterRowHtml(enc, ev);
        tr.querySelector('[data-lock]').addEventListener('change', e =>
        {
            pushUndo();
            progState.balanceLevels.lockedEncounters[enc.id] = e.target.checked;
            RenderProgressionStudio();
        });
        tr.querySelector('[data-adjust]').addEventListener('click', () =>
        {
            pushUndo();
            const res = AutoAdjustEncounter(enc, map, {
                act: ev.act,
                floor: ev.floor,
                crConfig: progState.balanceLevels,
                allowCompositionChange: progState.allowCompositionChange,
            });
            if (!res.skipped && res.adjustment)
            {
                progState.balanceLevels.encounterAdjustments[enc.id] = res.adjustment;
                Toast(
                    SystemsText(
                        'progression.toasts.autoAdjusted',
                        {
                            id: enc.id,
                            cr: res.after.combinedCr,
                            hpMult: res.adjustment.hpMult,
                            damageMult: res.adjustment.damageMult,
                        },
                    ),
                );
            }
            RenderProgressionStudio();
        });
        tbody.append(tr);
    });
}

function renderScalingSubView(host)
{
    const scaling = progState.charactersDefaults?.enemyLevelScaling || {};
    const levels = scaling.levels || {};
    const budgets = progState.balanceLevels.crBudgets || DEFAULT_CR_BUDGETS;
    const modeAHead = EscapeHtml(SystemsText('progression.scaling.modeAHeading'));
    const rangeLabel = EscapeHtml(SystemsText('progression.scaling.levelRangeMode'));
    const fpsLabel = EscapeHtml(SystemsText('progression.scaling.floorsPerStep'));
    const hpStepLabel = EscapeHtml(SystemsText('progression.scaling.hpPerStep'));
    const bossStepsLabel = EscapeHtml(SystemsText('progression.scaling.bossSteps'));
    const colAct = EscapeHtml(SystemsText('progression.scaling.colAct'));
    const colMinion = EscapeHtml(SystemsText('progression.scaling.colMinionSteps'));
    const colElite = EscapeHtml(SystemsText('progression.scaling.colEliteSteps'));
    const colBoss = EscapeHtml(SystemsText('progression.scaling.colBossLevel'));
    const modeBHead = EscapeHtml(SystemsText('progression.scaling.modeBHeading'));
    const colActPool = EscapeHtml(SystemsText('progression.scaling.colActPool'));
    const colMinCr = EscapeHtml(SystemsText('progression.scaling.colMinCr'));
    const colTargetCr = EscapeHtml(SystemsText('progression.scaling.colTargetCr'));
    const colMaxCr = EscapeHtml(SystemsText('progression.scaling.colMaxCr'));
    const colEnemies = EscapeHtml(SystemsText('progression.scaling.colMinMaxEnemies'));
    const colPerFloor = EscapeHtml(SystemsText('progression.scaling.colPerFloor'));

    const fpsVal = scaling.floorsPerStep ?? PROG_UI.defaultFloorsPerStep;
    const hpStepVal = scaling.hpPerStep ?? PROG_UI.defaultHpPerStep;
    const bossVal = scaling.bossSteps ?? PROG_UI.defaultBossSteps;
    const rangeModes = PROG_UI.levelRangeModes;

    const rangeOptionsHtml = [
        SystemsOptionHtml(
            rangeModes.clamp,
            SystemsText('progression.scaling.rangeClampOption'),
            scaling.levelRange === rangeModes.clamp,
        ),
        SystemsOptionHtml(
            rangeModes.actTable,
            SystemsText('progression.scaling.rangeActTableOption'),
            scaling.levelRange === rangeModes.actTable,
        ),
    ].join('');

    const actLevelRows = SYS_ACTS.map(act =>
    {
        const actLvls = levels[act] || {};
        const minionText = (
            actLvls.minion || PROG_UI.defaultActLevels.minion
        ).join(PROG_UI.memberSeparator);
        const eliteText = (
            actLvls.elite || PROG_UI.defaultActLevels.elite
        ).join(PROG_UI.memberSeparator);
        const actBossVal = actLvls.boss ?? PROG_UI.defaultActLevels.boss;
        return TableRowHtml({
            cells: [
                TableCellHtml({ html: StrongHtml({ text: act.toUpperCase() }) }),
                TableCellHtml({
                    html: InputHtml({
                        type: INPUT_TYPES.text,
                        className: COMP_CLS.inlineInput,
                        style: 'width:100px',
                        data: { lvl: `${act}.minion` },
                        value: minionText,
                    }),
                }),
                TableCellHtml({
                    html: InputHtml({
                        type: INPUT_TYPES.text,
                        className: COMP_CLS.inlineInput,
                        style: 'width:100px',
                        data: { lvl: `${act}.elite` },
                        value: eliteText,
                    }),
                }),
                TableCellHtml({
                    html: InputHtml({
                        type: INPUT_TYPES.number,
                        min: PROG_BOUNDS.levelMin,
                        max: PROG_BOUNDS.levelMax,
                        data: { lvl: `${act}.boss` },
                        value: actBossVal,
                    }),
                }),
            ],
        });
    });
    const budgetRows = SYS_ACTS.flatMap(act => PROG_POOLS.map(pool =>
    {
        const row = budgets[act]?.[pool] || DEFAULT_CR_BUDGETS[act][pool];
        const prefix = `${act}.${pool}`;
        return TableRowHtml({
            cells: [
                TableCellHtml({ html: StrongHtml({ text: `${act.toUpperCase()} ${pool}` }) }),
                TableCellHtml({
                    html: InputHtml({
                        type: INPUT_TYPES.number,
                        data: { bud: `${prefix}.min` },
                        value: row.min,
                    }),
                }),
                TableCellHtml({
                    html: InputHtml({
                        type: INPUT_TYPES.number,
                        data: { bud: `${prefix}.target` },
                        value: row.target,
                    }),
                }),
                TableCellHtml({
                    html: InputHtml({
                        type: INPUT_TYPES.number,
                        data: { bud: `${prefix}.max` },
                        value: row.max,
                    }),
                }),
                TableCellHtml({ text: `${row.minEnemies}–${row.maxEnemies}` }),
                TableCellHtml({
                    html: InputHtml({
                        type: INPUT_TYPES.number,
                        data: { bud: `${prefix}.perFloorSlope` },
                        value: row.perFloorSlope ?? ZERO_COUNT,
                    }),
                }),
            ],
        });
    }));

    host.innerHTML = JoinHtml([
        PaneHeadHtml({ heading: modeAHead }),
        FormGridHtml({
            fields: [
                FieldHtml({
                    label: rangeLabel,
                    control: SelectHtml({ id: 'sc-range', optionsHtml: rangeOptionsHtml }),
                }),
                FieldHtml({
                    label: fpsLabel,
                    control: InputHtml({
                        id: 'sc-fps',
                        type: INPUT_TYPES.number,
                        min: PROG_BOUNDS.floorsPerStepMin,
                        max: PROG_BOUNDS.floorsPerStepMax,
                        value: fpsVal,
                    }),
                }),
                FieldHtml({
                    label: hpStepLabel,
                    control: InputHtml({
                        id: 'sc-hpstep',
                        type: INPUT_TYPES.number,
                        step: PROG_BOUNDS.hpPerStepStep,
                        min: PROG_BOUNDS.hpPerStepMin,
                        max: PROG_BOUNDS.hpPerStepMax,
                        value: hpStepVal,
                    }),
                }),
                FieldHtml({
                    label: bossStepsLabel,
                    control: InputHtml({
                        id: 'sc-boss',
                        type: INPUT_TYPES.number,
                        min: PROG_BOUNDS.bossStepsMin,
                        max: PROG_BOUNDS.bossStepsMax,
                        value: bossVal,
                    }),
                }),
            ],
        }),
        TableHtml({
            style: 'margin-top:8px',
            headers: [
                colAct,
                colMinion,
                colElite,
                colBoss,
            ],
            rows: actLevelRows,
        }),
        PaneHeadHtml({
            heading: modeBHead,
            style: 'margin-top:12px',
        }),
        TableHtml({
            headers: [
                colActPool,
                colMinCr,
                colTargetCr,
                colMaxCr,
                colEnemies,
                colPerFloor,
            ],
            rows: budgetRows,
        }),
    ]);

    host.querySelector('#sc-range')?.addEventListener('change', event =>
    {
        pushUndo();
        scaling.levelRange = event.target.value;
    });
    host.querySelector('#sc-fps')?.addEventListener('change', event =>
    {
        pushUndo();
        scaling.floorsPerStep = Math.max(
            levelsConfig.stepIncrement,
            Number(event.target.value) || PROG_UI.defaultFloorsPerStep,
        );
    });
    host.querySelector('#sc-hpstep')?.addEventListener('change', event =>
    {
        pushUndo();
        scaling.hpPerStep = Math.max(ZERO_COUNT, Number(event.target.value) || ZERO_COUNT);
    });
    host.querySelector('#sc-boss')?.addEventListener('change', event =>
    {
        pushUndo();
        scaling.bossSteps = Math.max(ZERO_COUNT, Number(event.target.value) || ZERO_COUNT);
    });

    host.querySelectorAll('[data-lvl]').forEach(input =>
    {
        input.addEventListener('change', () =>
        {
            pushUndo();
            const [act, tier] = input.dataset.lvl.split('.');
            scaling.levels ||= {};
            scaling.levels[act] ||= Clone(PROG_UI.defaultActLevels);
            const minLevel = levelsConfig.stepIncrement;
            if (tier === levelsConfig.bossPool)
            {
                scaling.levels[act].boss = Math.max(minLevel, Number(input.value) || minLevel);
            }
            else
            {
                const parsedSteps = input.value
                    .split(PROG_UI.listDelimiter)
                    .map(part => Math.max(minLevel, Math.round(Number(part.trim()) || minLevel)))
                    .filter(Boolean);
                if (parsedSteps.length)
                {
                    scaling.levels[act][tier] = parsedSteps;
                }
            }
        });
    });

    host.querySelectorAll('[data-bud]').forEach(input =>
    {
        input.addEventListener('change', () =>
        {
            pushUndo();
            const [act, pool, field] = input.dataset.bud.split('.');
            progState.balanceLevels.crBudgets[act][pool][field] = Number(input.value)
                || ZERO_COUNT;
            RenderProgressionStudio();
        });
    });
}

function renderFormulaSubView(host)
{
    const formula = progState.balanceLevels.crFormula;
    const fields = PROG_UI.formulaKeys.map(key => FieldHtml({
        label: SystemsText(`progression.formula.${key}`),
        control: InputHtml({
            type: INPUT_TYPES.number,
            step: PROG_BOUNDS.weightStep,
            min: PROG_BOUNDS.weightMin,
            data: { crw: key },
            value: formula[key] ?? DEFAULT_CR_FORMULA[key],
        }),
    }));
    host.innerHTML = JoinHtml([
        PaneHeadHtml({ heading: SystemsText('progression.formula.heading') }),
        FormGridHtml({ fields }),
    ]);
    host.querySelectorAll('[data-crw]').forEach(input =>
    {
        input.addEventListener('change', () =>
        {
            pushUndo();
            progState.balanceLevels.crFormula[input.dataset.crw] = Number(input.value)
                || ZERO_COUNT;
            RenderProgressionStudio();
        });
    });
}

function empiricalBadgeHtml(point, healthyWinRatePct)
{
    const empirical = point.empirical;
    if (!empirical?.sampleFights)
    {
        return SYS_TOKENS.empty;
    }
    const tone = empirical.winRatePct >= healthyWinRatePct
        ? SYS_CHROME.badgeOkClass
        : SYS_CHROME.badgeWarnClass;
    return BadgeHtml({
        label: SystemsText(
            'progression.empiricalBadge',
            {
                winRatePct: empirical.winRatePct,
                avgTurns: empirical.avgTurns,
                avgHpLost: empirical.avgHpLost,
            },
        ),
        tone,
        style: 'margin-left:4px',
    });
}

function curveRowHtml(point, maxCr, healthyWinRatePct)
{
    const fillPct = Math.min(
        PROG_UI.percentScale,
        Math.round((point.avgCr / maxCr) * PROG_UI.percentScale),
    );
    const tooltip = SystemsText(
        'progression.curveBarTooltip',
        {
            avgCr: point.avgCr,
            targetCr: point.targetCr,
            avgHp: point.avgHp,
            avgDmg: point.avgDmg,
        },
    );
    const badgeHtml = empiricalBadgeHtml(point, healthyWinRatePct);
    return ChartBarRowHtml({
        labelHtml: StrongHtml({ text: point.label }),
        widthPct: fillPct,
        barTitle: tooltip,
        valueHtml: SpanHtml({
            content: [
                `${point.avgCr} `,
                MutedTextHtml({
                    text: `/${point.targetCr}`,
                    inline: SYS_FLAGS.yes,
                }),
                ' ',
                badgeHtml,
            ],
        }),
    });
}

function renderRightInspectorAndCurve(host)
{
    const map = enemiesMap();
    const enemies = registries.enemies.all();
    const selected = map.get(progState.selectedEnemyId) || enemies[SYS_NUMS.zero];
    let cr = null;
    if (selected)
    {
        cr = ComputeEnemyCR(selected, {
            level: PROG_UI.defaultInspectLevel,
            crConfig: progState.balanceLevels,
        });
    }
    const curve = BuildDifficultyCurve(
        progState.encounters,
        map,
        {
            crConfig: progState.balanceLevels,
            pool: progState.curvePool,
        },
    );
    const maxCr = Math.max(
        PROG_UI.minCurveMaxCr,
        ...curve.map(point => Math.max(point.avgCr, point.targetCr)),
    );
    const calibrationCfg = ResolveCalibrationConfig(progState.balanceLevels);
    const healthyWinRate = calibrationCfg.healthyWinRatePct
        ?? systemsConfig.progressionUi.healthyWinRatePct;
    const hasCalibrated = progState.calibrationCurve
        && progState.calibrationCurve.pool === progState.curvePool;
    const activeCurve = hasCalibrated
        ? progState.calibrationCurve.points
        : curve;
    const curveRows = activeCurve.map(point => curveRowHtml(point, maxCr, healthyWinRate));
    const crCardHtml = cr
        ? JoinHtml([
            StatCardsGridHtml({
                style: 'margin-bottom:8px',
                cards: [
                    StatCardHtml({
                        label: SystemsText('progression.inspector.finalCr'),
                        value: cr.cr,
                        formula: SystemsText(
                            'progression.inspector.bandFormula',
                            { band: cr.band },
                        ),
                    }),
                    StatCardHtml({
                        label: SystemsText('progression.inspector.autoCr'),
                        value: cr.rawCr,
                        formula: SystemsText(
                            'progression.inspector.autoFormula',
                            {
                                hp: cr.effectiveHp,
                                dmg: cr.avgDamage,
                            },
                        ),
                    }),
                    StatCardHtml({
                        label: SystemsText('progression.inspector.manualOverride'),
                        valueHtml: InputHtml({
                            id: 'prog-cr-override',
                            type: INPUT_TYPES.number,
                            step: PROG_BOUNDS.crOverrideStep,
                            min: PROG_BOUNDS.crOverrideMin,
                            placeholder: SystemsText('progression.inspector.autoPlaceholder'),
                            value: cr.manualOverride ?? SYS_TOKENS.empty,
                            className: COMP_CLS.inlineInput,
                            style: 'width:78px;margin-top:4px',
                        }),
                    }),
                ],
            }),
            TableHtml({
                style: 'margin-bottom:10px',
                headers: [
                    SystemsText('progression.inspector.colFactor'),
                    SystemsText('progression.inspector.colRaw'),
                    SystemsText('progression.inspector.colWeight'),
                    SystemsText('progression.inspector.colShare'),
                ],
                rows: cr.breakdown.map(part => TableRowHtml({
                    cells: [
                        TableCellHtml({ text: part.label }),
                        TableCellHtml({ text: String(part.raw) }),
                        TableCellHtml({ text: `×${part.weight}` }),
                        TableCellHtml({ html: StrongHtml({ text: String(part.contribution) }) }),
                    ],
                })),
            }),
        ])
        : SYS_TOKENS.empty;

    host.innerHTML = JoinHtml([
        PaneHeadHtml({ heading: SystemsText('progression.inspector.heading') }),
        DivHtml({ id: 'prog-enemy-picker', style: 'margin-bottom:8px' }),
        crCardHtml,
        PaneHeadHtml({
            heading: SystemsText('progression.curveHeading'),
            actions: ToolbarGroupHtml({
                items: [
                    SelectHtml({
                        id: 'prog-curve-pool',
                        className: COMP_CLS.inlineInput,
                        optionsHtml: poolOptionsHtml(PROG_POOLS, progState.curvePool),
                    }),
                    ButtonHtml({
                        id: 'prog-calibrate-combat',
                        label: SystemsText('progression.calibrateButton'),
                        title: SystemsText('progression.calibrateTip'),
                    }),
                ],
            }),
        }),
        ChartHtml({ rows: curveRows }),
    ]);

    const enemyItems = enemies.map(enemy => ({
        id: enemy.id,
        label: enemy.name || enemy.id,
        meta: enemy.size || SYS_TOKENS.empty,
    }));
    const initialIds = selected
        ? [selected.id]
        : [];
    const picker = CreateSearchableDropdown({
        doc: document,
        items: enemyItems,
        initialIds,
        texts: {
            searchPlaceholder: SystemsText('progression.inspector.searchPlaceholder'),
        },
        config: {
            behavior: {
                multiSelect: SYS_FLAGS.no,
                showChips: SYS_FLAGS.no,
                showSelectAll: SYS_FLAGS.no,
            },
        },
        onSelectionChange: ids =>
        {
            if (ids[ZERO_COUNT])
            {
                progState.selectedEnemyId = ids[ZERO_COUNT];
                RenderProgressionStudio();
            }
        },
    });
    host.querySelector('#prog-enemy-picker').append(picker.node);

    host.querySelector('#prog-cr-override')?.addEventListener('change', event =>
    {
        if (!selected)
        {
            return;
        }
        pushUndo();
        if (event.target.value === '')
        {
            delete progState.balanceLevels.overrides[selected.id];
        }
        else
        {
            progState.balanceLevels.overrides[selected.id] = Number(event.target.value)
                || ZERO_COUNT;
        }
        RenderProgressionStudio();
    });
    host.querySelector('#prog-curve-pool')?.addEventListener('change', event =>
    {
        progState.curvePool = event.target.value;
        RenderProgressionStudio();
    });
    host.querySelector('#prog-calibrate-combat')?.addEventListener('click', () =>
    {
        const calCfg = ResolveCalibrationConfig(progState.balanceLevels);
        const fightsPerPoint = calCfg.fightsPerPoint
            ?? systemsConfig.progressionUi.defaultCalibrationFights;
        const calibrated = CalibrateDifficultyCurveWithCombat(
            progState.encounters,
            map,
            {
                registries: studioRegistries,
                crConfig: progState.balanceLevels,
                pool: progState.curvePool,
                fightsPerPoint,
                profileMeta: UNLOCK_META,
            },
        );
        progState.calibrationCurve = {
            pool: progState.curvePool,
            points: calibrated,
        };
        Toast(
            SystemsText(
                'progression.toasts.calibrated',
                {
                    count: calibrated.length,
                    pool: progState.curvePool,
                },
            ),
        );
        RenderProgressionStudio();
    });
}

export async function RenderProgressionStudio()
{
    const root = document.getElementById(PROG_PANEL.panelId);
    if (!root)
    {
        return;
    }
    if (!progState.loaded)
    {
        await loadProgConfig();
    }
    const mode = progState.balanceLevels.mode || PROG_MODES.floorStep;
    const floorStepLabel = SystemsText('progression.modes.floorStep');
    const crBudgetLabel = SystemsText('progression.modes.crBudget');
    const modeOptionsHtml = [
        SystemsOptionHtml(PROG_MODES.floorStep, floorStepLabel, mode === PROG_MODES.floorStep),
        SystemsOptionHtml(PROG_MODES.crBudget, crBudgetLabel, mode === PROG_MODES.crBudget),
    ].join('');
    const historyHtml = SystemsHistoryButtonsHtml({
        prefix: 'prog',
        canUndo: progState.undoStack.length > ZERO_COUNT,
        canRedo: progState.redoStack.length > ZERO_COUNT,
    });
    root.innerHTML = StudioShellHtml({
        toolbar: [
            ToolbarGroupHtml({
                items: [
                    SelectHtml({
                        id: 'prog-mode',
                        className: COMP_CLS.inlineInput,
                        optionsHtml: modeOptionsHtml,
                    }),
                    SystemsSyncBadgeHtml(progState.dirty),
                    SystemsFocusButtonHtml('prog-focus'),
                ],
            }),
            ToolbarGroupHtml({
                items: [
                    historyHtml,
                    ButtonHtml({
                        id: 'prog-save',
                        label: SystemsText('common.saveRebuild'),
                        variant: BTN_VARIANTS.primary,
                        disabled: !progState.writable,
                    }),
                    SystemsMenuButtonHtml('prog-menu'),
                ],
            }),
        ],
        body: [
            DivHtml({
                className: COMP_CLS.subtabs,
                content: SystemsSubtabsHtml(PROG_SUBTABS, progState.subTab),
            }),
            SplitLayoutHtml({
                panes: [
                    PaneHtml({ id: 'prog-pane-main' }),
                    PaneHtml({ id: 'prog-pane-side' }),
                ],
            }),
        ],
    });

    root.querySelector('#prog-focus').addEventListener('click', () =>
    {
        ToggleSystemsFocus();
        RenderProgressionStudio();
    });
    root.querySelector('#prog-mode').addEventListener('change', event =>
    {
        pushUndo();
        progState.balanceLevels.mode = event.target.value;
        const modeKey = event.target.value === PROG_MODES.crBudget
            ? 'progression.modes.crBudgetShort'
            : 'progression.modes.floorStepShort';
        Toast(
            SystemsText('progression.toasts.modeChanged', { mode: SystemsText(modeKey) }),
        );
        RenderProgressionStudio();
    });
    for (const subtab of PROG_SUBTABS)
    {
        root.querySelector(`#${subtab.id}`).addEventListener('click', () =>
        {
            progState.subTab = subtab.tab;
            RenderProgressionStudio();
        });
    }
    root.querySelector('#prog-undo').addEventListener('click', () => progStore.undo());
    root.querySelector('#prog-redo').addEventListener('click', () => progStore.redo());
    BindSystemsMenu(root, 'prog-menu', () => [
        {
            label: SystemsText('common.revert'),
            disabled: !progState.dirty,
            run: () => progStore.revert(),
        },
    ]);
    root.querySelector('#prog-save').addEventListener('click', async () =>
    {
        await saveProgConfig();
        if (!progState.dirty)
        {
            progStore.clearDraft();
        }
    });

    const mainPane = root.querySelector('#prog-pane-main');
    if (progState.subTab === PROG_UI.subTabIds.encounters)
    {
        renderEncountersSubView(mainPane);
    }
    else if (progState.subTab === PROG_UI.subTabIds.scaling)
    {
        renderScalingSubView(mainPane);
    }
    else
    {
        renderFormulaSubView(mainPane);
    }
    renderRightInspectorAndCurve(root.querySelector('#prog-pane-side'));
}

export function Wire()
{
    progStore.bindShortcuts();
    document.getElementById(PROG_PANEL.quickButtonId)?.addEventListener(
        'click',
        () =>
        {
            document.querySelector(PROG_PANEL.tabSelector)?.click();
        },
    );
}
