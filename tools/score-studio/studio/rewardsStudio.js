// tools/score-studio/studio/rewardsStudio.js — Visual Rewards & Loot Table Designer
// (`WHEN -> IF -> FREQUENCY / ODDS / PITY / CAPS -> GIVE`, Named Loot Tables with drag-and-drop,
// Per-Enemy Drop Overrides, and Real-Time Effective Odds + "Simulate 100 Fights" Dry-Run Simulator).
import {
    EffectiveDropOdds,
    REWARD_GIVE_KINDS,
    REWARD_TRIGGERS,
    SimulateRewardFights,
} from '../../../src/model/rewardRules.js';
import {
    ApplyStudioRewardOverrides,
    Clone,
    EscapeHtml,
    registries,
} from './studioCore.js';
import { Toast } from './toast.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import { SystemsText } from './kit/systemsText.js';
import {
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
    ButtonHtml,
    ChartBarRowHtml,
    ChartHtml,
    CheckboxHtml,
    ClauseRowHtml,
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
    RuleCardHtml,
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
    pillTones: PILL_TONES,
} = compConfig;

const REWARD_PANEL = Object.freeze(systemsConfig.panels.rewards);
const REWARD_UI = Object.freeze(systemsConfig.rewardsUi);
const REWARD_BOUNDS = Object.freeze(REWARD_UI.inputBounds);
const REWARD_KINDS = Object.freeze(REWARD_UI.giveKinds);
const REWARD_SUBTABS = Object.freeze(REWARD_UI.subTabs);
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
    pools: SYS_POOLS,
} = systemsConfig;
const JSON_HEADERS = Object.freeze({
    [SYS_HTTP.contentTypeHeader]: SYS_HTTP.jsonMime,
});

const rewardState = {
    loaded: SYS_FLAGS.no,
    writable: SYS_FLAGS.yes,
    dirty: SYS_FLAGS.no,
    subTab: REWARD_UI.defaultSubTab,
    balanceRewards: null,
    coreRewards: null,
    moduleRewards: null,
    baseline: null,
    undoStack: [],
    redoStack: [],
    selectedTableId: null,
    selectedEnemyId: null,
    simAct: REWARD_UI.defaultSimAct,
    simPool: REWARD_UI.defaultSimPool,
    simClass: REWARD_UI.defaultSimClass,
    simEnemyId: '',
    simFights: REWARD_UI.defaultSimFights,
    simResult: null,
};

function snapshotRewardData()
{
    return Clone({
        balanceRewards: rewardState.balanceRewards,
        coreRewards: rewardState.coreRewards,
        moduleRewards: rewardState.moduleRewards,
    });
}

const rewardStore = CreateSystemsStore({
    draftKey: REWARD_PANEL.draftKey,
    panelId: REWARD_PANEL.panelId,
    state: rewardState,
    snapshot: snapshotRewardData,
    isValidDraft: payload => Boolean(payload?.balanceRewards),
    onSync: syncLive,
    onAfterHistory: () =>
    {
        runSimulation();
        RenderRewardsStudio();
    },
    onDraftRestored: () =>
    {
        Toast(SystemsText(REWARD_PANEL.restoredToastKey));
    },
});

function pushUndo()
{
    rewardStore.pushUndo();
}

function syncLive()
{
    ApplyStudioRewardOverrides(rewardState.balanceRewards);
}

async function loadRewardsConfig()
{
    try
    {
        const response = await fetch(SYS_ENDPOINTS.rewardsConfig);
        if (!response.ok)
        {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        rewardState.writable = data.writable !== SYS_FLAGS.no;
        rewardState.balanceRewards = Clone(data.balanceRewards || {});
        rewardState.coreRewards = Clone(data.coreRewards || {});
        rewardState.moduleRewards = Clone(data.moduleRewards || {});
    }
    catch
    {
        rewardState.writable = SYS_FLAGS.no;
        rewardState.balanceRewards = Clone(registries.balance.rewards || {});
        rewardState.coreRewards = {};
        rewardState.moduleRewards = {};
    }
    rewardState.balanceRewards.customRules ||= [];
    rewardState.balanceRewards.lootTables ||= [];
    rewardState.balanceRewards.enemyDrops ||= {};
    rewardStore.markBaseline();
    rewardStore.restoreSavedDraft();
    rewardState.loaded = SYS_FLAGS.yes;
    const hasTables = rewardState.balanceRewards.lootTables.length > SYS_NUMS.zero;
    if (!rewardState.selectedTableId && hasTables)
    {
        rewardState.selectedTableId = rewardState.balanceRewards.lootTables[SYS_NUMS.zero].id;
    }
    if (!rewardState.selectedEnemyId)
    {
        rewardState.selectedEnemyId = registries.enemies.all()[SYS_NUMS.zero]?.id || null;
    }
    syncLive();
    runSimulation();
}

async function saveRewardsConfig()
{
    try
    {
        const coreRewardsPayload = Object.keys(rewardState.coreRewards || {}).length
            ? rewardState.coreRewards
            : undefined;
        const moduleRewardsPayload = Object.keys(rewardState.moduleRewards || {}).length
            ? rewardState.moduleRewards
            : undefined;
        const response = await fetch(SYS_ENDPOINTS.rewardsConfig, {
            method: SYS_HTTP.methodPost,
            headers: JSON_HEADERS,
            body: JSON.stringify({
                balanceRewards: rewardState.balanceRewards,
                coreRewards: coreRewardsPayload,
                moduleRewards: moduleRewardsPayload,
            }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok)
        {
            throw new Error(data.error || `Save failed (${response.status})`);
        }
        rewardState.baseline = snapshotRewardData();
        rewardState.dirty = SYS_FLAGS.no;
        syncLive();
        Toast(
            SystemsText(
                'rewards.toasts.saved',
                { count: data.written?.length || ZERO_COUNT },
            ),
        );
        RenderRewardsStudio();
    }
    catch (error)
    {
        Toast(
            SystemsText('rewards.toasts.saveFailed', { message: error.message }),
            TOAST_LEVELS.error,
        );
    }
}

function runSimulation()
{
    rewardState.simResult = SimulateRewardFights({
        rewardsConfig: rewardState.balanceRewards,
        fights: rewardState.simFights,
        act: rewardState.simAct,
        pool: rewardState.simPool,
        classId: rewardState.simClass,
        enemyIds: rewardState.simEnemyId ? [rewardState.simEnemyId] : [],
        seed: REWARD_UI.simSeed,
    });
}

function catalogItems()
{
    const items = [];
    for (const card of registries.cards.all().slice(SYS_NUMS.zero, REWARD_UI.cardCatalogLimit))
    {
        items.push({
            id: `card:${card.id}`,
            rawId: card.id,
            kind: 'card',
            label: card.name || card.id,
            badge: card.rarity || REWARD_UI.fallbackCardBadge,
            meta: card.class || SYS_TOKENS.empty,
        });
    }
    for (const relic of registries.relics.all())
    {
        items.push({
            id: `relic:${relic.id}`,
            rawId: relic.id,
            kind: 'relic',
            label: relic.name || relic.id,
            badge: 'relic',
            meta: relic.rarity || SYS_TOKENS.empty,
        });
    }
    for (const weapon of registries.equipment?.armaments || [])
    {
        items.push({
            id: `weapon:${weapon.id}`,
            rawId: weapon.id,
            kind: 'weapon',
            label: weapon.name || weapon.id,
            badge: 'weapon',
            meta: weapon.rarity || SYS_TOKENS.empty,
        });
    }
    for (const armor of registries.equipment?.armour || [])
    {
        items.push({
            id: `armor:${armor.id}`,
            rawId: armor.id,
            kind: 'armor',
            label: armor.name || armor.id,
            badge: 'armor',
            meta: armor.classId || SYS_TOKENS.empty,
        });
    }
    return items;
}

function rewardRuleCardHtml(rule, index, lootTables)
{
    const give = Array.isArray(rule.give)
        ? (rule.give[SYS_NUMS.zero] || {})
        : (rule.give || {
            kind: REWARD_KINDS.cinders,
            min: REWARD_UI.defaultCindersMin,
            max: REWARD_UI.defaultCindersMax,
        });
    const freq = rule.frequency || {
        chancePct: SYS_NUMS.percentScale,
        guaranteed: SYS_FLAGS.no,
        pity: { ...REWARD_UI.defaultPity },
        everyN: SYS_NUMS.one,
    };
    const caps = rule.caps || {};
    const ruleName = rule.name
        || SystemsText('rewards.rules.defaultRuleName', { index: index + SYS_NUMS.one });
    const anyLbl = SystemsText('common.any');
    const minLbl = SystemsText('rewards.rules.minLabel');
    const maxLbl = SystemsText('rewards.rules.maxLabel');
    const whenOpts = JoinHtml(
        REWARD_TRIGGERS.map(trig => SystemsOptionHtml(trig.id, trig.label, rule.when === trig.id)),
    );
    const poolOpts = JoinHtml([
        OptionHtml({ value: SYS_TOKENS.empty, label: anyLbl }),
        ...SYS_POOLS.map(poolId => SystemsOptionHtml(
            poolId,
            SystemsText(`progression.poolOptions.${poolId}`),
            rule.if?.pool === poolId,
        )),
    ]);
    const classOpts = JoinHtml([
        OptionHtml({ value: SYS_TOKENS.empty, label: anyLbl }),
        ...CLASS_IDS.map(cls => SystemsOptionHtml(cls, cls, rule.if?.classId === cls)),
    ]);
    const giveOpts = JoinHtml(
        REWARD_GIVE_KINDS.map(kind => SystemsOptionHtml(
            kind.id,
            kind.label,
            give.kind === kind.id,
        )),
    );
    const tableOpts = JoinHtml([
        OptionHtml({ value: SYS_TOKENS.empty, label: SystemsText('rewards.rules.selectTable') }),
        ...lootTables.map(tbl => SystemsOptionHtml(
            tbl.id,
            tbl.name || tbl.id,
            give.lootTableId === tbl.id,
        )),
    ]);
    const lootTableHtml = give.kind === REWARD_KINDS.lootTable
        ? SelectHtml({
            className: COMP_CLS.inlineInput,
            data: { g: 'lootTableId' },
            optionsHtml: tableOpts,
        })
        : SYS_TOKENS.empty;
    const isScalarGive = give.kind === REWARD_KINDS.cinders || give.kind === REWARD_KINDS.xp;
    const giveParamsHtml = isScalarGive
        ? JoinHtml([
            MutedTextHtml({ text: minLbl, inline: SYS_FLAGS.yes }),
            InputHtml({
                type: INPUT_TYPES.number,
                className: COMP_CLS.inlineInput,
                style: 'width:60px',
                data: { g: 'min' },
                value: give.min ?? REWARD_UI.defaultCindersMin,
            }),
            MutedTextHtml({ text: maxLbl, inline: SYS_FLAGS.yes }),
            InputHtml({
                type: INPUT_TYPES.number,
                className: COMP_CLS.inlineInput,
                style: 'width:60px',
                data: { g: 'max' },
                value: give.max ?? REWARD_UI.defaultCindersMax,
            }),
        ])
        : JoinHtml([
            MutedTextHtml({
                text: SystemsText('rewards.rules.choicesLabel'),
                inline: SYS_FLAGS.yes,
            }),
            InputHtml({
                type: INPUT_TYPES.number,
                className: COMP_CLS.inlineInput,
                style: 'width:52px',
                min: REWARD_BOUNDS.choicesMin,
                max: REWARD_BOUNDS.choicesMax,
                data: { g: 'choices' },
                value: give.choices ?? REWARD_UI.defaultOfferChoices,
            }),
        ]);
    return RuleCardHtml({
        head: [
            InputHtml({
                type: INPUT_TYPES.text,
                className: COMP_CLS.inlineInput,
                style: 'flex:1',
                data: { r: 'name' },
                value: ruleName,
            }),
            CheckboxHtml({
                label: SystemsText('rewards.rules.enabledLabel'),
                checked: rule.enabled !== SYS_FLAGS.no,
                data: { r: 'enabled' },
            }),
            ButtonHtml({
                label: SystemsText('common.remove'),
                data: { r: 'del' },
            }),
        ],
        clauses: [
            ClauseRowHtml({
                pillLabel: SystemsText('rewards.rules.whenPill'),
                pillTone: PILL_TONES.when,
                content: SelectHtml({
                    className: COMP_CLS.inlineInput,
                    data: { r: 'when' },
                    optionsHtml: whenOpts,
                }),
            }),
            ClauseRowHtml({
                pillLabel: SystemsText('rewards.rules.ifPill'),
                pillTone: PILL_TONES.if,
                content: [
                    MutedTextHtml({
                        text: SystemsText('rewards.rules.poolLabel'),
                        inline: SYS_FLAGS.yes,
                    }),
                    SelectHtml({
                        className: COMP_CLS.inlineInput,
                        data: { if: 'pool' },
                        optionsHtml: poolOpts,
                    }),
                    MutedTextHtml({
                        text: SystemsText('rewards.rules.actLabel'),
                        inline: SYS_FLAGS.yes,
                    }),
                    InputHtml({
                        type: INPUT_TYPES.number,
                        className: COMP_CLS.inlineInput,
                        style: 'width:52px',
                        min: REWARD_BOUNDS.actMin,
                        max: REWARD_BOUNDS.actMax,
                        placeholder: anyLbl,
                        data: { if: 'act' },
                        value: rule.if?.act ?? SYS_TOKENS.empty,
                    }),
                    MutedTextHtml({
                        text: SystemsText('rewards.rules.floorsLabel'),
                        inline: SYS_FLAGS.yes,
                    }),
                    InputHtml({
                        type: INPUT_TYPES.number,
                        className: COMP_CLS.inlineInput,
                        style: 'width:52px',
                        min: REWARD_BOUNDS.floorMin,
                        max: REWARD_BOUNDS.floorMax,
                        placeholder: minLbl,
                        data: { if: 'floorMin' },
                        value: rule.if?.floorMin ?? SYS_TOKENS.empty,
                    }),
                    SpanHtml({ content: '-' }),
                    InputHtml({
                        type: INPUT_TYPES.number,
                        className: COMP_CLS.inlineInput,
                        style: 'width:52px',
                        min: REWARD_BOUNDS.floorMin,
                        max: REWARD_BOUNDS.floorMax,
                        placeholder: maxLbl,
                        data: { if: 'floorMax' },
                        value: rule.if?.floorMax ?? SYS_TOKENS.empty,
                    }),
                    MutedTextHtml({
                        text: SystemsText('rewards.rules.classLabel'),
                        inline: SYS_FLAGS.yes,
                    }),
                    SelectHtml({
                        className: COMP_CLS.inlineInput,
                        data: { if: 'classId' },
                        optionsHtml: classOpts,
                    }),
                ],
            }),
            ClauseRowHtml({
                pillLabel: SystemsText('rewards.rules.oddsPill'),
                pillTone: PILL_TONES.limit,
                content: [
                    CheckboxHtml({
                        label: SystemsText('rewards.rules.guaranteedLabel'),
                        checked: Boolean(freq.guaranteed),
                        data: { f: 'guaranteed' },
                    }),
                    MutedTextHtml({
                        text: SystemsText('rewards.rules.chancePctLabel'),
                        inline: SYS_FLAGS.yes,
                    }),
                    InputHtml({
                        type: INPUT_TYPES.number,
                        className: COMP_CLS.inlineInput,
                        style: 'width:58px',
                        min: REWARD_BOUNDS.percentMin,
                        max: REWARD_BOUNDS.percentMax,
                        data: { f: 'chancePct' },
                        value: freq.chancePct ?? SYS_NUMS.percentScale,
                    }),
                    CheckboxHtml({
                        label: SystemsText('rewards.rules.pityLabel'),
                        checked: Boolean(freq.pity?.enabled),
                        data: { f: 'pityOn' },
                    }),
                    MutedTextHtml({
                        text: SystemsText('rewards.rules.pityStepLabel'),
                        inline: SYS_FLAGS.yes,
                    }),
                    InputHtml({
                        type: INPUT_TYPES.number,
                        className: COMP_CLS.inlineInput,
                        style: 'width:54px',
                        min: REWARD_BOUNDS.percentMin,
                        max: REWARD_BOUNDS.percentMax,
                        data: { f: 'pityStep' },
                        value: freq.pity?.stepPct ?? REWARD_UI.defaultCindersMin,
                    }),
                    MutedTextHtml({
                        text: SystemsText('rewards.rules.everyNLabel'),
                        inline: SYS_FLAGS.yes,
                    }),
                    InputHtml({
                        type: INPUT_TYPES.number,
                        className: COMP_CLS.inlineInput,
                        style: 'width:48px',
                        min: REWARD_BOUNDS.everyNMin,
                        max: REWARD_BOUNDS.everyNMax,
                        data: { f: 'everyN' },
                        value: freq.everyN ?? SYS_NUMS.one,
                    }),
                    MutedTextHtml({
                        text: SystemsText('rewards.rules.capPerRunLabel'),
                        inline: SYS_FLAGS.yes,
                    }),
                    InputHtml({
                        type: INPUT_TYPES.number,
                        className: COMP_CLS.inlineInput,
                        style: 'width:52px',
                        min: REWARD_BOUNDS.capMin,
                        max: REWARD_BOUNDS.capMax,
                        placeholder: SystemsText('rewards.rules.infPlaceholder'),
                        data: { cap: 'maxPerRun' },
                        value: caps.maxPerRun ?? SYS_TOKENS.empty,
                    }),
                ],
            }),
            ClauseRowHtml({
                pillLabel: SystemsText('rewards.rules.givePill'),
                pillTone: PILL_TONES.do,
                content: [
                    SelectHtml({
                        className: COMP_CLS.inlineInput,
                        data: { g: 'kind' },
                        optionsHtml: giveOpts,
                    }),
                    lootTableHtml,
                    giveParamsHtml,
                ],
            }),
        ],
    });
}

function renderRulesSubView(host)
{
    const rules = rewardState.balanceRewards.customRules;
    const lootTables = rewardState.balanceRewards.lootTables;
    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: SystemsText('rewards.rules.heading', { count: rules.length }),
            actions: ButtonHtml({
                id: 'rew-add-rule',
                label: SystemsText('rewards.rules.addButton'),
                variant: BTN_VARIANTS.primary,
            }),
        }),
        DivHtml({ id: 'rew-rules-list', className: COMP_CLS.ruleList }),
    ]);
    const list = host.querySelector('#rew-rules-list');
    if (rules.length === ZERO_COUNT)
    {
        list.innerHTML = MutedTextHtml({ text: SystemsText('rewards.rules.emptyState') });
    }

    rules.forEach((rule, index) =>
    {
        const card = document.createElement('div');
        card.className = 'rb-card';
        card.innerHTML = rewardRuleCardHtml(rule, index, lootTables);

        const mutateRule = fn =>
        {
            pushUndo();
            fn(rewardState.balanceRewards.customRules[index]);
            runSimulation();
            RenderRewardsStudio();
        };

        card.querySelector('[data-r="name"]').addEventListener('change', e =>
        {
            mutateRule(r => { r.name = e.target.value.trim(); });
        });
        card.querySelector('[data-r="enabled"]').addEventListener('change', e =>
        {
            mutateRule(r => { r.enabled = e.target.checked; });
        });
        card.querySelector('[data-r="when"]').addEventListener('change', e =>
        {
            mutateRule(r => { r.when = e.target.value; });
        });
        card.querySelector('[data-r="del"]').addEventListener('click', () =>
        {
            pushUndo();
            rewardState.balanceRewards.customRules.splice(index, SYS_NUMS.one);
            runSimulation();
            RenderRewardsStudio();
        });
        card.querySelectorAll('[data-if]').forEach(el =>
        {
            el.addEventListener('change', () => mutateRule(r =>
            {
                r.if ||= {};
                const key = el.dataset.if;
                if (el.value === '')
                {
                    delete r.if[key];
                }
                else
                {
                    r.if[key] = el.type === SYS_TOKENS.inputTypeNumber
                        ? Number(el.value)
                        : el.value;
                }
            }));
        });
        card.querySelector('[data-f="guaranteed"]').addEventListener('change', e =>
        {
            mutateRule(r =>
            {
                r.frequency ||= {};
                r.frequency.guaranteed = e.target.checked;
            });
        });
        card.querySelector('[data-f="chancePct"]').addEventListener('change', e => mutateRule(r =>
        {
            r.frequency ||= {};
            r.frequency.chancePct = Number(e.target.value) || SYS_NUMS.zero;
            if (r.frequency.pity)
            {
                r.frequency.pity.basePct = r.frequency.chancePct;
            }
        }));
        card.querySelector('[data-f="pityOn"]').addEventListener('change', e => mutateRule(r =>
        {
            r.frequency ||= {};
            r.frequency.pity = {
                enabled: e.target.checked,
                basePct: r.frequency.chancePct ?? REWARD_UI.defaultPity.basePct,
                stepPct: r.frequency.pity?.stepPct ?? REWARD_UI.defaultCindersMin,
                resetOnDrop: SYS_FLAGS.yes,
            };
        }));
        card.querySelector('[data-f="pityStep"]').addEventListener('change', e => mutateRule(r =>
        {
            r.frequency ||= {};
            r.frequency.pity = {
                enabled: Boolean(r.frequency.pity?.enabled),
                basePct: r.frequency.chancePct ?? REWARD_UI.defaultPity.basePct,
                stepPct: Number(e.target.value) || SYS_NUMS.zero,
                resetOnDrop: SYS_FLAGS.yes,
            };
        }));
        card.querySelector('[data-f="everyN"]').addEventListener('change', e =>
        {
            mutateRule(r =>
            {
                r.frequency ||= {};
                r.frequency.everyN = Math.max(SYS_NUMS.one, Number(e.target.value) || SYS_NUMS.one);
            });
        });
        card.querySelector('[data-cap="maxPerRun"]').addEventListener('change', e => mutateRule(r =>
        {
            r.caps ||= {};
            if (e.target.value === '')
            {
                delete r.caps.maxPerRun;
            }
            else
            {
                r.caps.maxPerRun = Number(e.target.value);
            }
        }));
        card.querySelectorAll('[data-g]').forEach(el =>
        {
            el.addEventListener('change', () => mutateRule(r =>
            {
                const nextGive = Array.isArray(r.give)
                    ? (r.give[SYS_NUMS.zero] || {})
                    : (r.give || {});
                const key = el.dataset.g;
                nextGive[key] = el.type === SYS_TOKENS.inputTypeNumber
                    ? Number(el.value)
                    : el.value;
                r.give = [nextGive];
            }));
        });

        list.append(card);
    });

    host.querySelector('#rew-add-rule').addEventListener('click', () =>
    {
        pushUndo();
        rewardState.balanceRewards.customRules.push({
            id: `reward_rule_${Date.now()}`,
            name: SystemsText('rewards.rules.newRuleDefaultName'),
            enabled: SYS_FLAGS.yes,
            when: 'combatWon',
            if: { pool: 'elite' },
            frequency: {
                guaranteed: SYS_FLAGS.no,
                chancePct: REWARD_UI.newRulePity.basePct,
                pity: { ...REWARD_UI.newRulePity },
                everyN: SYS_NUMS.one,
            },
            caps: {},
            give: [{ ...REWARD_UI.newRuleGive }],
        });
        runSimulation();
        RenderRewardsStudio();
    });
}

function renderLootTablesSubView(host)
{
    const tables = rewardState.balanceRewards.lootTables;
    if (!rewardState.selectedTableId && tables.length > SYS_NUMS.zero)
    {
        rewardState.selectedTableId = tables[SYS_NUMS.zero].id;
    }
    const active = tables.find(t => t.id === rewardState.selectedTableId) || null;
    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: SystemsText('rewards.tables.heading', { count: tables.length }),
            actions: ButtonHtml({
                id: 'lt-new',
                label: SystemsText('rewards.tables.newButton'),
                variant: BTN_VARIANTS.primary,
            }),
        }),
        ToolbarGroupHtml({ id: 'lt-pills' }),
        DivHtml({ id: 'lt-body' }),
    ]);
    const pills = host.querySelector('#lt-pills');
    for (const table of tables)
    {
        const btn = document.createElement('button');
        btn.type = 'button';
        const primaryCls = table.id === rewardState.selectedTableId
            ? ' s-btn-primary'
            : '';
        btn.className = `s-btn s-btn-sm${primaryCls}`;
        btn.textContent = `${table.name || table.id} (${table.entries?.length || SYS_NUMS.zero})`;
        btn.addEventListener('click', () =>
        {
            rewardState.selectedTableId = table.id;
            RenderRewardsStudio();
        });
        pills.append(btn);
    }
    host.querySelector('#lt-new').addEventListener('click', () =>
    {
        pushUndo();
        const id = `table_${tables.length + SYS_NUMS.one}`;
        tables.push({ id, name: `Loot Table ${tables.length + SYS_NUMS.one}`, entries: [] });
        rewardState.selectedTableId = id;
        RenderRewardsStudio();
    });

    const body = host.querySelector('#lt-body');
    if (!active)
    {
        body.innerHTML = MutedTextHtml({ text: SystemsText('rewards.tables.emptyState') });
        return;
    }
    const dropzoneStyle = [
        'padding:8px',
        'border:1px dashed var(--s-border,#4a4134)',
        'border-radius:6px',
        'margin-bottom:8px',
        'font-size:0.78rem',
    ].join(';');
    body.innerHTML = JoinHtml([
        FormGridHtml({
            style: 'margin-bottom:8px',
            fields: [
                FieldHtml({
                    label: SystemsText('rewards.tables.nameLabel'),
                    control: InputHtml({
                        id: 'lt-name',
                        type: INPUT_TYPES.text,
                        value: active.name || active.id,
                    }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.tables.addItemLabel'),
                    control: DivHtml({ id: 'lt-picker' }),
                }),
            ],
        }),
        DivHtml({
            id: 'lt-dropzone',
            className: COMP_CLS.muted,
            style: dropzoneStyle,
            content: EscapeHtml(SystemsText('rewards.tables.dropzoneHint')),
        }),
        TableHtml({
            bodyId: 'lt-rows',
            headers: [
                SystemsText('rewards.tables.colItem'),
                SystemsText('rewards.tables.colKind'),
                SystemsText('rewards.tables.colWeight'),
                SystemsText('rewards.tables.colClassMult'),
                SYS_TOKENS.empty,
            ],
        }),
    ]);

    body.querySelector('#lt-name').addEventListener('change', e =>
    {
        pushUndo();
        active.name = e.target.value.trim() || active.id;
        RenderRewardsStudio();
    });

    const allItems = catalogItems();
    const picker = CreateSearchableDropdown({
        doc: document,
        items: allItems,
        initialIds: [],
        texts: { searchPlaceholder: SystemsText('rewards.tables.searchPlaceholder') },
        config: {
            behavior: {
                multiSelect: SYS_FLAGS.no,
                showChips: SYS_FLAGS.no,
                showSelectAll: SYS_FLAGS.no,
            },
        },
        onSelectionChange: ids =>
        {
            const picked = allItems.find(item => item.id === ids[SYS_NUMS.zero]);
            if (!picked)
            {
                return;
            }
            pushUndo();
            active.entries.push({
                id: picked.rawId,
                kind: picked.kind,
                name: picked.label,
                rarity: picked.badge,
                weight: REWARD_UI.defaultLootWeight,
                classAffinityMult: REWARD_UI.defaultClassAffinityMult,
            });
            runSimulation();
            RenderRewardsStudio();
        },
    });
    body.querySelector('#lt-picker').append(picker.node);

    const tbody = body.querySelector('#lt-rows');
    active.entries.forEach((entry, idx) =>
    {
        const tr = document.createElement('tr');
        tr.draggable = SYS_FLAGS.yes;
        tr.addEventListener('dragstart', e => e.dataTransfer?.setData('text/plain', String(idx)));
        tr.addEventListener('dragover', e => e.preventDefault());
        tr.addEventListener('drop', e =>
        {
            e.preventDefault();
            const from = Number(e.dataTransfer?.getData('text/plain'));
            const canSwap = Number.isInteger(from)
                && from !== idx
                && from >= SYS_NUMS.zero
                && from < active.entries.length;
            if (canSwap)
            {
                pushUndo();
                const [moved] = active.entries.splice(from, SYS_NUMS.one);
                active.entries.splice(idx, SYS_NUMS.zero, moved);
                RenderRewardsStudio();
            }
        });
        const weightVal = entry.weight ?? REWARD_UI.defaultLootWeight;
        const multVal = entry.classAffinityMult ?? REWARD_UI.defaultClassAffinityMult;
        tr.innerHTML = JoinHtml([
            TableCellHtml({ html: StrongHtml({ text: entry.name || entry.id }) }),
            TableCellHtml({ html: BadgeHtml({ label: entry.kind }) }),
            TableCellHtml({
                html: InputHtml({
                    type: INPUT_TYPES.number,
                    min: REWARD_BOUNDS.weightMin,
                    max: REWARD_BOUNDS.weightMax,
                    value: weightVal,
                    data: { w: SYS_TOKENS.empty },
                }),
            }),
            TableCellHtml({
                html: InputHtml({
                    type: INPUT_TYPES.number,
                    min: REWARD_BOUNDS.affinityMin,
                    max: REWARD_BOUNDS.affinityMax,
                    step: REWARD_BOUNDS.affinityStep,
                    value: multVal,
                    data: { m: SYS_TOKENS.empty },
                }),
            }),
            TableCellHtml({
                html: ButtonHtml({
                    label: 'X',
                    data: { del: SYS_TOKENS.empty },
                }),
            }),
        ]);
        tr.querySelector('[data-w]').addEventListener('change', e =>
        {
            pushUndo();
            entry.weight = Math.max(SYS_NUMS.one, Number(e.target.value) || SYS_NUMS.one);
            runSimulation();
        });
        tr.querySelector('[data-m]').addEventListener('change', e =>
        {
            pushUndo();
            entry.classAffinityMult = Math.max(
                REWARD_UI.minClassAffinityMult,
                Number(e.target.value) || SYS_NUMS.one,
            );
        });
        tr.querySelector('[data-del]').addEventListener('click', () =>
        {
            pushUndo();
            active.entries.splice(idx, SYS_NUMS.one);
            runSimulation();
            RenderRewardsStudio();
        });
        tbody.append(tr);
    });
}

function renderEnemyDropsSubView(host)
{
    const enemies = registries.enemies.all();
    const enemyItems = enemies.map(e => ({
        id: e.id,
        label: e.name || e.id,
        badge: rewardState.balanceRewards.enemyDrops[e.id]
            ? SystemsText('rewards.enemyDrops.customBadge')
            : '',
    }));
    const selectedId = rewardState.selectedEnemyId || enemies[SYS_NUMS.zero]?.id;
    const override = rewardState.balanceRewards.enemyDrops[selectedId] || null;
    const tables = rewardState.balanceRewards.lootTables;

    host.innerHTML = JoinHtml([
        PaneHeadHtml({ heading: SystemsText('rewards.enemyDrops.heading') }),
        FieldHtml({
            label: SystemsText('rewards.enemyDrops.selectEnemyLabel'),
            style: 'margin-bottom:8px',
            control: DivHtml({ id: 'ed-enemy-picker' }),
        }),
        DivHtml({ id: 'ed-editor' }),
    ]);
    const picker = CreateSearchableDropdown({
        doc: document,
        items: enemyItems,
        initialIds: selectedId ? [selectedId] : [],
        texts: { searchPlaceholder: SystemsText('rewards.enemyDrops.searchPlaceholder') },
        config: {
            behavior: {
                multiSelect: SYS_FLAGS.no,
                showChips: SYS_FLAGS.no,
                showSelectAll: SYS_FLAGS.no,
            },
        },
        onSelectionChange: ids =>
        {
            if (ids[SYS_NUMS.zero])
            {
                rewardState.selectedEnemyId = ids[SYS_NUMS.zero];
                rewardState.simEnemyId = ids[SYS_NUMS.zero];
                runSimulation();
                RenderRewardsStudio();
            }
        },
    });
    host.querySelector('#ed-enemy-picker').append(picker.node);

    const ed = host.querySelector('#ed-editor');
    if (!override)
    {
        ed.innerHTML = JoinHtml([
            MutedTextHtml({
                html: SystemsText(
                    'rewards.enemyDrops.noneForEnemy',
                    { enemyId: EscapeHtml(selectedId) },
                ),
            }),
            ButtonHtml({
                id: 'ed-create',
                label: SystemsText('rewards.enemyDrops.createButton', { enemyId: selectedId }),
                variant: BTN_VARIANTS.primary,
            }),
        ]);
        ed.querySelector('#ed-create').addEventListener('click', () =>
        {
            pushUndo();
            rewardState.balanceRewards.enemyDrops[selectedId] = {
                enabled: SYS_FLAGS.yes,
                cinders: [
                    REWARD_UI.enemyDropDefaultCindersMin,
                    REWARD_UI.enemyDropDefaultCindersMax,
                ],
                xpBonus: REWARD_UI.defaultCindersMin,
                bonusDropChancePct: REWARD_UI.defaultBonusDropChancePct,
                guaranteedDrops: [],
                bonusDrops: [],
            };
            rewardState.simEnemyId = selectedId;
            runSimulation();
            RenderRewardsStudio();
        });
        return;
    }

    const addTableBtn = tables.length
        ? ButtonHtml({
            id: 'ed-add-table',
            label: SystemsText('rewards.enemyDrops.addTableButton'),
        })
        : SYS_TOKENS.empty;
    const bonusChanceVal = override.bonusDropChancePct ?? REWARD_UI.defaultBonusDropChancePct;
    const renderDropRow = (
        drop,
        idx,
        label,
        delKey,
    ) =>
    {
        const targetRef = EscapeHtml(drop.itemId || drop.lootTableId || SYS_TOKENS.empty);
        return ListRowHtml({
            content: [
                EscapeHtml(label),
                ' ',
                StrongHtml({ text: drop.kind }),
                ' ',
                targetRef,
                ' ',
                ButtonHtml({
                    label: 'x',
                    data: { [delKey]: idx },
                }),
            ],
        });
    };
    const guarPrefix = SystemsText('rewards.enemyDrops.guaranteedPrefix');
    const bonusPrefix = SystemsText(
        'rewards.enemyDrops.bonusPrefix',
        { pct: override.bonusDropChancePct },
    );
    const dropRows = [
        ...(override.guaranteedDrops || []).map((drop, idx) => renderDropRow(
            drop,
            idx,
            guarPrefix,
            'del-g',
        )),
        ...(override.bonusDrops || []).map((drop, idx) => renderDropRow(
            drop,
            idx,
            bonusPrefix,
            'del-b',
        )),
    ];
    const cminVal = override.cinders?.[SYS_NUMS.zero] ?? SYS_NUMS.zero;
    const cmaxVal = override.cinders?.[SYS_NUMS.one] ?? SYS_NUMS.zero;
    const xpVal = override.xpBonus ?? SYS_NUMS.zero;
    ed.innerHTML = JoinHtml([
        FormGridHtml({
            fields: [
                FieldHtml({
                    label: SystemsText('rewards.enemyDrops.cindersMin'),
                    control: InputHtml({
                        id: 'ed-cmin',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.nonNegativeMin,
                        value: cminVal,
                    }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.enemyDrops.cindersMax'),
                    control: InputHtml({
                        id: 'ed-cmax',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.nonNegativeMin,
                        value: cmaxVal,
                    }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.enemyDrops.bonusXp'),
                    control: InputHtml({
                        id: 'ed-xp',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.nonNegativeMin,
                        value: xpVal,
                    }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.enemyDrops.bonusDropChance'),
                    control: InputHtml({
                        id: 'ed-pct',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.percentMin,
                        max: REWARD_BOUNDS.percentMax,
                        value: bonusChanceVal,
                    }),
                }),
            ],
        }),
        ToolbarGroupHtml({
            style: 'margin-top:8px',
            items: [
                ButtonHtml({
                    id: 'ed-add-guar',
                    label: SystemsText('rewards.enemyDrops.addRelicButton'),
                }),
                ButtonHtml({
                    id: 'ed-add-flask',
                    label: SystemsText('rewards.enemyDrops.addFlaskButton'),
                }),
                addTableBtn,
                ButtonHtml({
                    id: 'ed-remove',
                    label: SystemsText('rewards.enemyDrops.deleteOverrideButton'),
                }),
            ],
        }),
        ListHtml({
            items: dropRows,
            style: 'font-size:0.8rem;margin-top:8px',
        }),
    ]);
    const update = fn =>
    {
        pushUndo();
        fn(rewardState.balanceRewards.enemyDrops[selectedId]);
        runSimulation();
        RenderRewardsStudio();
    };
    ed.querySelector('#ed-cmin').addEventListener('change', e =>
    {
        update(o =>
        {
            o.cinders = [
                Number(e.target.value) || SYS_NUMS.zero,
                o.cinders?.[SYS_NUMS.one] ?? SYS_NUMS.zero,
            ];
        });
    });
    ed.querySelector('#ed-cmax').addEventListener('change', e =>
    {
        update(o =>
        {
            o.cinders = [
                o.cinders?.[SYS_NUMS.zero] ?? SYS_NUMS.zero,
                Number(e.target.value) || SYS_NUMS.zero,
            ];
        });
    });
    ed.querySelector('#ed-xp').addEventListener('change', e =>
    {
        update(o => { o.xpBonus = Number(e.target.value) || SYS_NUMS.zero; });
    });
    ed.querySelector('#ed-pct').addEventListener('change', e =>
    {
        update(o => { o.bonusDropChancePct = Number(e.target.value) || SYS_NUMS.zero; });
    });
    ed.querySelector('#ed-add-guar').addEventListener('click', () => update(o =>
    {
        const firstRelic = registries.relics.all()[ZERO_COUNT]?.id || REWARD_UI.fallbackRelicId;
        o.guaranteedDrops = [
            ...(o.guaranteedDrops || []),
            {
                kind: 'relics',
                itemId: firstRelic,
                choices: SYS_NUMS.one,
            },
        ];
    }));
    ed.querySelector('#ed-add-flask').addEventListener('click', () => update(o =>
    {
        o.guaranteedDrops = [
            ...(o.guaranteedDrops || []),
            { kind: 'flasks', amount: SYS_NUMS.one },
        ];
    }));
    ed.querySelector('#ed-add-table')?.addEventListener('click', () => update(o =>
    {
        o.bonusDrops = [
            ...(o.bonusDrops || []),
            {
                kind: 'lootTable',
                lootTableId: tables[SYS_NUMS.zero].id,
                choices: SYS_NUMS.one,
            },
        ];
    }));
    ed.querySelector('#ed-remove').addEventListener('click', () =>
    {
        pushUndo();
        delete rewardState.balanceRewards.enemyDrops[selectedId];
        runSimulation();
        RenderRewardsStudio();
    });
    ed.querySelectorAll('[data-del-g]').forEach(btn =>
    {
        btn.addEventListener('click', () =>
        {
            update(o => { o.guaranteedDrops.splice(Number(btn.dataset.delG), SYS_NUMS.one); });
        });
    });
    ed.querySelectorAll('[data-del-b]').forEach(btn =>
    {
        btn.addEventListener('click', () =>
        {
            update(o => { o.bonusDrops.splice(Number(btn.dataset.delB), SYS_NUMS.one); });
        });
    });
}

function renderBasePoolsSubView(host)
{
    const br = rewardState.balanceRewards;
    host.innerHTML = JoinHtml([
        PaneHeadHtml({ heading: SystemsText('rewards.basePools.heading') }),
        FormGridHtml({
            fields: [
                FieldHtml({
                    label: SystemsText('rewards.basePools.cardChoices'),
                    control: InputHtml({
                        id: 'bp-card-choices',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.cardChoicesMin,
                        max: REWARD_BOUNDS.cardChoicesMax,
                        value: br.cardChoices ?? REWARD_UI.defaultOfferChoices,
                    }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.basePools.bossRelicChoices'),
                    control: InputHtml({
                        id: 'bp-boss-relics',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.bossRelicChoicesMin,
                        max: REWARD_BOUNDS.bossRelicChoicesMax,
                        value: br.bossRelicChoices ?? REWARD_UI.defaultOfferChoices,
                    }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.basePools.flaskBasePct'),
                    control: InputHtml({
                        id: 'bp-flask-base',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.percentMin,
                        max: REWARD_BOUNDS.percentMax,
                        value: br.flaskDropBasePct ?? REWARD_UI.defaultFlaskBasePct,
                    }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.basePools.flaskStepPct'),
                    control: InputHtml({
                        id: 'bp-flask-step',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.percentMin,
                        max: REWARD_BOUNDS.percentMax,
                        value: br.flaskDropStepPct ?? REWARD_UI.defaultLootWeight,
                    }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.basePools.normalCardPct'),
                    control: InputHtml({
                        id: 'bp-card-norm',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.percentMin,
                        max: REWARD_BOUNDS.percentMax,
                        value: br.cardRewards?.chancePct?.normal ?? REWARD_UI.defaultLootWeight,
                    }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.basePools.eliteCardPct'),
                    control: InputHtml({
                        id: 'bp-card-elite',
                        type: INPUT_TYPES.number,
                        min: REWARD_BOUNDS.percentMin,
                        max: REWARD_BOUNDS.percentMax,
                        value: br.cardRewards?.chancePct?.elite ?? REWARD_UI.defaultLootWeight,
                    }),
                }),
            ],
        }),
    ]);
    const bind = (sel, fn) => host.querySelector(sel)?.addEventListener('change', e =>
    {
        pushUndo();
        fn(Number(e.target.value) || SYS_NUMS.zero);
        runSimulation();
        RenderRewardsStudio();
    });
    bind('#bp-card-choices', v => { br.cardChoices = v; });
    bind('#bp-boss-relics', v => { br.bossRelicChoices = v; });
    bind('#bp-flask-base', v => { br.flaskDropBasePct = v; });
    bind('#bp-flask-step', v => { br.flaskDropStepPct = v; });
    bind('#bp-card-norm', v => { ((br.cardRewards ||= {}).chancePct ||= {}).normal = v; });
    bind('#bp-card-elite', v => { ((br.cardRewards ||= {}).chancePct ||= {}).elite = v; });
}

function renderSimulatorPane(host)
{
    const odds = EffectiveDropOdds(rewardState.balanceRewards, {
        act: rewardState.simAct,
        classId: rewardState.simClass,
        enemyId: rewardState.simEnemyId || null,
    });
    const sim = rewardState.simResult || SimulateRewardFights({
        rewardsConfig: rewardState.balanceRewards,
        fights: rewardState.simFights,
        act: rewardState.simAct,
        pool: rewardState.simPool,
        classId: rewardState.simClass,
        enemyIds: rewardState.simEnemyId ? [rewardState.simEnemyId] : [],
    });

    const perAct = sim.expectedPerAct;
    const actMetrics = [
        {
            label: SystemsText('rewards.simulator.cardsPerAct'),
            val: perAct.cards,
            max: REWARD_UI.simBarMax.cards,
        },
        {
            label: SystemsText('rewards.simulator.relicsPerAct'),
            val: perAct.relics,
            max: REWARD_UI.simBarMax.relics,
        },
        {
            label: SystemsText('rewards.simulator.flasksPerAct'),
            val: perAct.flasks,
            max: REWARD_UI.simBarMax.flasks,
        },
        {
            label: SystemsText('rewards.simulator.featsPerAct'),
            val: perAct.feats,
            max: REWARD_UI.simBarMax.feats,
        },
        {
            label: SystemsText('rewards.simulator.cindersPerAct'),
            val: perAct.cinders,
            max: REWARD_UI.simBarMax.cinders,
        },
    ];
    const actOptionsHtml = JoinHtml(
        REWARD_UI.actNumbers.map(actNum => SystemsOptionHtml(
            String(actNum),
            SystemsText('rewards.simulator.actOption', { act: actNum }),
            actNum === rewardState.simAct,
        )),
    );
    const simPoolOpts = JoinHtml(
        SYS_POOLS.map(poolId => SystemsOptionHtml(poolId, poolId, poolId === rewardState.simPool)),
    );
    const simClassOpts = JoinHtml(
        CLASS_IDS.map(cls => SystemsOptionHtml(cls, cls, cls === rewardState.simClass)),
    );
    const simEnemyOpts = JoinHtml([
        OptionHtml({
            value: SYS_TOKENS.empty,
            label: SystemsText('rewards.simulator.genericEncounter'),
        }),
        ...registries.enemies.all().map(enemy => SystemsOptionHtml(
            enemy.id,
            enemy.name || enemy.id,
            enemy.id === rewardState.simEnemyId,
        )),
    ]);
    const oddsRows = SYS_POOLS.map(poolId => TableRowHtml({
        cells: [
            TableCellHtml({ html: StrongHtml({ text: poolId }) }),
            TableCellHtml({ text: `${odds[poolId].cardOfferPct}%` }),
            TableCellHtml({ text: `${odds[poolId].flaskBasePct}%` }),
            TableCellHtml({ text: String(odds[poolId].cindersAvg) }),
            TableCellHtml({ text: String(odds[poolId].matchingRules.length) }),
        ],
    }));
    const metricBars = actMetrics.map(metric =>
    {
        const rawPct = Math.round((metric.val / metric.max) * SYS_NUMS.percentScale);
        return ChartBarRowHtml({
            label: metric.label,
            widthPct: Math.min(SYS_NUMS.percentScale, rawPct),
            valueHtml: StrongHtml({ text: String(metric.val) }),
        });
    });
    host.innerHTML = JoinHtml([
        PaneHeadHtml({
            heading: SystemsText('rewards.simulator.heading'),
            actions: ButtonHtml({
                id: 'rew-sim-run',
                label: SystemsText(
                    'rewards.simulator.runButton',
                    { fights: rewardState.simFights },
                ),
                variant: BTN_VARIANTS.primary,
            }),
        }),
        FormGridHtml({
            fields: [
                FieldHtml({
                    label: SystemsText('rewards.simulator.poolLabel'),
                    control: SelectHtml({ id: 'rew-sim-pool', optionsHtml: simPoolOpts }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.simulator.actLabel'),
                    control: SelectHtml({ id: 'rew-sim-act', optionsHtml: actOptionsHtml }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.simulator.classLabel'),
                    control: SelectHtml({ id: 'rew-sim-class', optionsHtml: simClassOpts }),
                }),
                FieldHtml({
                    label: SystemsText('rewards.simulator.enemyLabel'),
                    control: SelectHtml({ id: 'rew-sim-enemy', optionsHtml: simEnemyOpts }),
                }),
            ],
        }),
        TableHtml({
            headers: [
                SystemsText('rewards.simulator.colPool'),
                SystemsText('rewards.simulator.colCardPct'),
                SystemsText('rewards.simulator.colFlaskBase'),
                SystemsText('rewards.simulator.colAvgCinders'),
                SystemsText('rewards.simulator.colCustomRules'),
            ],
            rows: oddsRows,
        }),
        PaneHeadHtml({
            heading: SystemsText('rewards.simulator.expectedHeading', { fights: sim.fights }),
            style: 'margin-top:6px',
        }),
        StatCardsGridHtml({
            cards: [
                StatCardHtml({
                    label: SystemsText('rewards.simulator.cindersPerFight'),
                    value: sim.averagesPerFight.cinders,
                    formula: SystemsText(
                        'rewards.simulator.perActSuffix',
                        { value: perAct.cinders },
                    ),
                }),
                StatCardHtml({
                    label: SystemsText('rewards.simulator.cardsPerRun', { fights: sim.fights }),
                    value: sim.totals.cards,
                    formula: SystemsText('rewards.simulator.perActSuffix', { value: perAct.cards }),
                }),
                StatCardHtml({
                    label: SystemsText('rewards.simulator.relicsPerRun', { fights: sim.fights }),
                    value: sim.totals.relics,
                    formula: SystemsText(
                        'rewards.simulator.perActSuffix',
                        { value: perAct.relics },
                    ),
                }),
                StatCardHtml({
                    label: SystemsText('rewards.simulator.flasksPerRun', { fights: sim.fights }),
                    value: sim.totals.flasks,
                    formula: SystemsText(
                        'rewards.simulator.perActSuffix',
                        { value: perAct.flasks },
                    ),
                }),
            ],
        }),
        ChartHtml({
            style: 'margin-top:6px',
            rows: metricBars,
        }),
    ]);

    host.querySelector('#rew-sim-pool').addEventListener('change', e =>
    {
        rewardState.simPool = e.target.value;
        runSimulation();
        RenderRewardsStudio();
    });
    host.querySelector('#rew-sim-act').addEventListener('change', e =>
    {
        rewardState.simAct = Number(e.target.value);
        runSimulation();
        RenderRewardsStudio();
    });
    host.querySelector('#rew-sim-class').addEventListener('change', e =>
    {
        rewardState.simClass = e.target.value;
        runSimulation();
        RenderRewardsStudio();
    });
    host.querySelector('#rew-sim-enemy').addEventListener('change', e =>
    {
        rewardState.simEnemyId = e.target.value;
        runSimulation();
        RenderRewardsStudio();
    });
    host.querySelector('#rew-sim-run').addEventListener('click', () =>
    {
        runSimulation();
        RenderRewardsStudio();
        Toast(
            SystemsText('rewards.toasts.simulated', { fights: rewardState.simFights }),
        );
    });
}

export async function RenderRewardsStudio()
{
    const root = document.getElementById(REWARD_PANEL.panelId);
    if (!root)
    {
        return;
    }
    if (!rewardState.loaded)
    {
        await loadRewardsConfig();
    }
    const historyHtml = SystemsHistoryButtonsHtml({
        prefix: 'rew',
        canUndo: rewardState.undoStack.length > ZERO_COUNT,
        canRedo: rewardState.redoStack.length > ZERO_COUNT,
    });
    root.innerHTML = StudioShellHtml({
        toolbar: [
            ToolbarGroupHtml({
                items: [
                    SystemsSyncBadgeHtml(rewardState.dirty),
                    SystemsFocusButtonHtml('rew-focus'),
                ],
            }),
            ToolbarGroupHtml({
                items: [
                    historyHtml,
                    ButtonHtml({
                        id: 'rew-save',
                        label: SystemsText('common.saveRebuild'),
                        variant: BTN_VARIANTS.primary,
                        disabled: !rewardState.writable,
                    }),
                    SystemsMenuButtonHtml('rew-menu'),
                ],
            }),
        ],
        body: [
            DivHtml({
                className: COMP_CLS.subtabs,
                content: SystemsSubtabsHtml(REWARD_SUBTABS, rewardState.subTab),
            }),
            SplitLayoutHtml({
                panes: [
                    PaneHtml({ id: 'rew-pane-main' }),
                    PaneHtml({ id: 'rew-pane-sim' }),
                ],
            }),
        ],
    });

    root.querySelector('#rew-focus').addEventListener('click', () =>
    {
        ToggleSystemsFocus();
        RenderRewardsStudio();
    });
    for (const subtab of REWARD_SUBTABS)
    {
        root.querySelector(`#${subtab.id}`).addEventListener('click', () =>
        {
            rewardState.subTab = subtab.tab;
            RenderRewardsStudio();
        });
    }
    root.querySelector('#rew-undo').addEventListener('click', () => rewardStore.undo());
    root.querySelector('#rew-redo').addEventListener('click', () => rewardStore.redo());
    BindSystemsMenu(root, 'rew-menu', () => [
        {
            label: SystemsText('common.revert'),
            disabled: !rewardState.dirty,
            run: () => rewardStore.revert(),
        },
    ]);
    root.querySelector('#rew-save').addEventListener('click', async () =>
    {
        await saveRewardsConfig();
        if (!rewardState.dirty)
        {
            rewardStore.clearDraft();
        }
    });

    const mainPane = root.querySelector('#rew-pane-main');
    if (rewardState.subTab === REWARD_UI.subTabIds.rules)
    {
        renderRulesSubView(mainPane);
    }
    else if (rewardState.subTab === REWARD_UI.subTabIds.tables)
    {
        renderLootTablesSubView(mainPane);
    }
    else if (rewardState.subTab === REWARD_UI.subTabIds.enemies)
    {
        renderEnemyDropsSubView(mainPane);
    }
    else
    {
        renderBasePoolsSubView(mainPane);
    }
    renderSimulatorPane(root.querySelector('#rew-pane-sim'));
}

export function Wire()
{
    rewardStore.bindShortcuts();
    document.getElementById(REWARD_PANEL.quickButtonId)?.addEventListener(
        'click',
        () =>
        {
            document.querySelector(REWARD_PANEL.tabSelector)?.click();
        },
    );
}
