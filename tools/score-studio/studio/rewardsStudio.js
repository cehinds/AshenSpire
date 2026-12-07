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
    SystemsSyncBadgeHtml,
} from './kit/systemsChrome.js';
import { CreateSystemsStore } from './kit/systemsStore.js';
import {
    SystemsFocusButtonHtml,
    ToggleSystemsFocus,
} from './kit/systemsFocus.js';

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
            kind: 'cinders',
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
    const ruleName = EscapeHtml(
        rule.name || SystemsText('rewards.rules.defaultRuleName', { index: index + SYS_NUMS.one }),
    );
    const enabledChecked = rule.enabled !== SYS_FLAGS.no
        ? SYS_CHROME.attrChecked
        : '';
    const guarChecked = freq.guaranteed
        ? SYS_CHROME.attrChecked
        : '';
    const pityChecked = freq.pity?.enabled
        ? SYS_CHROME.attrChecked
        : '';
    const onLbl = EscapeHtml(SystemsText('rewards.rules.enabledLabel'));
    const removeLbl = EscapeHtml(SystemsText('common.remove'));
    const whenPill = EscapeHtml(SystemsText('rewards.rules.whenPill'));
    const ifPill = EscapeHtml(SystemsText('rewards.rules.ifPill'));
    const poolLbl = EscapeHtml(SystemsText('rewards.rules.poolLabel'));
    const anyLbl = EscapeHtml(SystemsText('common.any'));
    const actLbl = EscapeHtml(SystemsText('rewards.rules.actLabel'));
    const floorsLbl = EscapeHtml(SystemsText('rewards.rules.floorsLabel'));
    const minLbl = EscapeHtml(SystemsText('rewards.rules.minLabel'));
    const maxLbl = EscapeHtml(SystemsText('rewards.rules.maxLabel'));
    const classLbl = EscapeHtml(SystemsText('rewards.rules.classLabel'));
    const oddsPill = EscapeHtml(SystemsText('rewards.rules.oddsPill'));
    const guarLbl = EscapeHtml(SystemsText('rewards.rules.guaranteedLabel'));
    const chanceLbl = EscapeHtml(SystemsText('rewards.rules.chancePctLabel'));
    const pityLbl = EscapeHtml(SystemsText('rewards.rules.pityLabel'));
    const stepLbl = EscapeHtml(SystemsText('rewards.rules.pityStepLabel'));
    const everyNLbl = EscapeHtml(SystemsText('rewards.rules.everyNLabel'));
    const capLbl = EscapeHtml(SystemsText('rewards.rules.capPerRunLabel'));
    const infPh = EscapeHtml(SystemsText('rewards.rules.infPlaceholder'));
    const givePill = EscapeHtml(SystemsText('rewards.rules.givePill'));
    const choicesLbl = EscapeHtml(SystemsText('rewards.rules.choicesLabel'));
    const whenOpts = REWARD_TRIGGERS
        .map(trig => SystemsOptionHtml(trig.id, trig.label, rule.when === trig.id))
        .join('');
    const poolOpts = SYS_POOLS
        .map(poolId =>
        {
            const label = SystemsText(`progression.poolOptions.${poolId}`);
            return SystemsOptionHtml(poolId, label, rule.if?.pool === poolId);
        })
        .join('');
    const classOpts = CLASS_IDS
        .map(cls => SystemsOptionHtml(cls, cls, rule.if?.classId === cls))
        .join('');
    const giveOpts = REWARD_GIVE_KINDS
        .map(kind => SystemsOptionHtml(kind.id, kind.label, give.kind === kind.id))
        .join('');
    const tableOpts = lootTables
        .map(tbl => SystemsOptionHtml(tbl.id, tbl.name || tbl.id, give.lootTableId === tbl.id))
        .join('');
    const selectTableLbl = EscapeHtml(SystemsText('rewards.rules.selectTable'));
    const lootTableHtml = give.kind === REWARD_KINDS.lootTable
        ? `
            <select class="rb-inline-input" data-g="lootTableId">
                <option value="">${selectTableLbl}</option>
                ${tableOpts}
            </select>
        `
        : SYS_TOKENS.empty;
    const isScalarGive = give.kind === REWARD_KINDS.cinders || give.kind === REWARD_KINDS.xp;
    const giveParamsHtml = isScalarGive
        ? `
            <span class="studio-muted">${minLbl}</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:60px"
                data-g="min"
                value="${give.min ?? REWARD_UI.defaultCindersMin}"
            />
            <span class="studio-muted">${maxLbl}</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:60px"
                data-g="max"
                value="${give.max ?? REWARD_UI.defaultCindersMax}"
            />
        `
        : `
            <span class="studio-muted">${choicesLbl}</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:52px"
                min="${REWARD_BOUNDS.choicesMin}"
                max="${REWARD_BOUNDS.choicesMax}"
                data-g="choices"
                value="${give.choices ?? REWARD_UI.defaultOfferChoices}"
            />
        `;
    return `
        <div class="rb-card-head">
            <input
                type="text"
                class="rb-inline-input"
                data-r="name"
                value="${ruleName}"
                style="flex:1"
            />
            <label class="studio-check">
                <input type="checkbox" data-r="enabled"${enabledChecked} /> ${onLbl}
            </label>
            <button type="button" class="s-btn s-btn-sm" data-r="del">${removeLbl}</button>
        </div>
        <div class="rb-clause-row">
            <span class="rb-pill is-when">${whenPill}</span>
            <select class="rb-inline-input" data-r="when">${whenOpts}</select>
        </div>
        <div class="rb-clause-row">
            <span class="rb-pill is-if">${ifPill}</span>
            <span class="studio-muted">${poolLbl}</span>
            <select class="rb-inline-input" data-if="pool">
                <option value="">${anyLbl}</option>
                ${poolOpts}
            </select>
            <span class="studio-muted">${actLbl}</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:52px"
                min="${REWARD_BOUNDS.actMin}"
                max="${REWARD_BOUNDS.actMax}"
                placeholder="${anyLbl}"
                data-if="act"
                value="${rule.if?.act ?? SYS_TOKENS.empty}"
            />
            <span class="studio-muted">${floorsLbl}</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:52px"
                min="${REWARD_BOUNDS.floorMin}"
                max="${REWARD_BOUNDS.floorMax}"
                placeholder="${minLbl}"
                data-if="floorMin"
                value="${rule.if?.floorMin ?? SYS_TOKENS.empty}"
            />
            <span>-</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:52px"
                min="${REWARD_BOUNDS.floorMin}"
                max="${REWARD_BOUNDS.floorMax}"
                placeholder="${maxLbl}"
                data-if="floorMax"
                value="${rule.if?.floorMax ?? SYS_TOKENS.empty}"
            />
            <span class="studio-muted">${classLbl}</span>
            <select class="rb-inline-input" data-if="classId">
                <option value="">${anyLbl}</option>
                ${classOpts}
            </select>
        </div>
        <div class="rb-clause-row">
            <span class="rb-pill is-limit">${oddsPill}</span>
            <label class="studio-check">
                <input type="checkbox" data-f="guaranteed"${guarChecked} /> ${guarLbl}
            </label>
            <span class="studio-muted">${chanceLbl}</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:58px"
                min="${REWARD_BOUNDS.percentMin}"
                max="${REWARD_BOUNDS.percentMax}"
                data-f="chancePct"
                value="${freq.chancePct ?? SYS_NUMS.percentScale}"
            />
            <label class="studio-check">
                <input type="checkbox" data-f="pityOn"${pityChecked} /> ${pityLbl}
            </label>
            <span class="studio-muted">${stepLbl}</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:54px"
                min="${REWARD_BOUNDS.percentMin}"
                max="${REWARD_BOUNDS.percentMax}"
                data-f="pityStep"
                value="${freq.pity?.stepPct ?? REWARD_UI.defaultCindersMin}"
            />
            <span class="studio-muted">${everyNLbl}</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:48px"
                min="${REWARD_BOUNDS.everyNMin}"
                max="${REWARD_BOUNDS.everyNMax}"
                data-f="everyN"
                value="${freq.everyN ?? SYS_NUMS.one}"
            />
            <span class="studio-muted">${capLbl}</span>
            <input
                type="number"
                class="rb-inline-input"
                style="width:52px"
                min="${REWARD_BOUNDS.capMin}"
                max="${REWARD_BOUNDS.capMax}"
                placeholder="${infPh}"
                data-cap="maxPerRun"
                value="${caps.maxPerRun ?? SYS_TOKENS.empty}"
            />
        </div>
        <div class="rb-clause-row">
            <span class="rb-pill is-do">${givePill}</span>
            <select class="rb-inline-input" data-g="kind">${giveOpts}</select>
            ${lootTableHtml}
            ${giveParamsHtml}
        </div>
    `;
}

function renderRulesSubView(host)
{
    const rules = rewardState.balanceRewards.customRules;
    const lootTables = rewardState.balanceRewards.lootTables;
    const rulesHeading = EscapeHtml(
        SystemsText('rewards.rules.heading', { count: rules.length }),
    );
    const addRuleLabel = EscapeHtml(SystemsText('rewards.rules.addButton'));
    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${rulesHeading}</h3>
            <button id="rew-add-rule" class="s-btn s-btn-sm s-btn-primary" type="button">
                ${addRuleLabel}
            </button>
        </div>
        <div id="rew-rules-list" class="rb-list"></div>
    `;
    const list = host.querySelector('#rew-rules-list');
    if (rules.length === ZERO_COUNT)
    {
        list.innerHTML = `<p class="studio-muted">${SystemsText('rewards.rules.emptyState')}</p>`;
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
    const tablesHead = EscapeHtml(
        SystemsText('rewards.tables.heading', { count: tables.length }),
    );
    const newTableLabel = EscapeHtml(SystemsText('rewards.tables.newButton'));
    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${tablesHead}</h3>
            <button id="lt-new" class="s-btn s-btn-sm s-btn-primary" type="button">
                ${newTableLabel}
            </button>
        </div>
        <div class="sys-toolbar-group" id="lt-pills"></div>
        <div id="lt-body"></div>
    `;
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
        const emptyTables = EscapeHtml(SystemsText('rewards.tables.emptyState'));
        body.innerHTML = `<p class="studio-muted">${emptyTables}</p>`;
        return;
    }
    const nameLbl = EscapeHtml(SystemsText('rewards.tables.nameLabel'));
    const addItemLbl = EscapeHtml(SystemsText('rewards.tables.addItemLabel'));
    const dropHint = EscapeHtml(SystemsText('rewards.tables.dropzoneHint'));
    const colItem = EscapeHtml(SystemsText('rewards.tables.colItem'));
    const colKind = EscapeHtml(SystemsText('rewards.tables.colKind'));
    const colWeight = EscapeHtml(SystemsText('rewards.tables.colWeight'));
    const colMult = EscapeHtml(SystemsText('rewards.tables.colClassMult'));
    const dropzoneStyle = [
        'padding:8px',
        'border:1px dashed var(--s-border,#4a4134)',
        'border-radius:6px',
        'margin-bottom:8px',
        'font-size:0.78rem',
    ].join(';');
    body.innerHTML = `
        <div class="sys-form-grid" style="margin-bottom:8px">
            <div class="sys-field">
                <label>${nameLbl}</label>
                <input id="lt-name" type="text" value="${EscapeHtml(active.name || active.id)}" />
            </div>
            <div class="sys-field">
                <label>${addItemLbl}</label>
                <div id="lt-picker"></div>
            </div>
        </div>
        <div id="lt-dropzone" class="studio-muted" style="${dropzoneStyle}">
            ${dropHint}
        </div>
        <table class="sys-table">
            <thead>
                <tr>
                    <th>${colItem}</th>
                    <th>${colKind}</th>
                    <th>${colWeight}</th>
                    <th>${colMult}</th>
                    <th></th>
                </tr>
            </thead>
            <tbody id="lt-rows"></tbody>
        </table>
    `;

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
        tr.innerHTML = `
            <td><strong>${EscapeHtml(entry.name || entry.id)}</strong></td>
            <td><span class="sys-badge">${EscapeHtml(entry.kind)}</span></td>
            <td>
                <input
                    type="number"
                    min="${REWARD_BOUNDS.weightMin}"
                    max="${REWARD_BOUNDS.weightMax}"
                    value="${weightVal}"
                    data-w
                />
            </td>
            <td>
                <input
                    type="number"
                    min="${REWARD_BOUNDS.affinityMin}"
                    max="${REWARD_BOUNDS.affinityMax}"
                    step="${REWARD_BOUNDS.affinityStep}"
                    value="${multVal}"
                    data-m
                />
            </td>
            <td><button type="button" class="s-btn s-btn-sm" data-del>X</button></td>
        `;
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

    const edHead = EscapeHtml(SystemsText('rewards.enemyDrops.heading'));
    const selectEnemyLbl = EscapeHtml(SystemsText('rewards.enemyDrops.selectEnemyLabel'));
    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${edHead}</h3>
        </div>
        <div class="sys-field" style="margin-bottom:8px">
            <label>${selectEnemyLbl}</label>
            <div id="ed-enemy-picker"></div>
        </div>
        <div id="ed-editor"></div>
    `;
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
        const noneHtml = SystemsText(
            'rewards.enemyDrops.noneForEnemy',
            { enemyId: EscapeHtml(selectedId) },
        );
        const createLbl = EscapeHtml(
            SystemsText('rewards.enemyDrops.createButton', { enemyId: selectedId }),
        );
        ed.innerHTML = `
            <p class="studio-muted">${noneHtml}</p>
            <button id="ed-create" class="s-btn s-btn-sm s-btn-primary" type="button">
                ${createLbl}
            </button>
        `;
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

    const cminLbl = EscapeHtml(SystemsText('rewards.enemyDrops.cindersMin'));
    const cmaxLbl = EscapeHtml(SystemsText('rewards.enemyDrops.cindersMax'));
    const xpLbl = EscapeHtml(SystemsText('rewards.enemyDrops.bonusXp'));
    const pctLbl = EscapeHtml(SystemsText('rewards.enemyDrops.bonusDropChance'));
    const addRelicLbl = EscapeHtml(SystemsText('rewards.enemyDrops.addRelicButton'));
    const addFlaskLbl = EscapeHtml(SystemsText('rewards.enemyDrops.addFlaskButton'));
    const addTableLbl = EscapeHtml(SystemsText('rewards.enemyDrops.addTableButton'));
    const delOverrideLbl = EscapeHtml(SystemsText('rewards.enemyDrops.deleteOverrideButton'));
    const addTableBtn = tables.length
        ? `<button id="ed-add-table" class="s-btn s-btn-sm" type="button">${addTableLbl}</button>`
        : '';
    const bonusChanceVal = override.bonusDropChancePct ?? REWARD_UI.defaultBonusDropChancePct;
    const renderDropRow = (
        drop,
        idx,
        label,
        delAttr,
    ) =>
    {
        const targetRef = EscapeHtml(drop.itemId || drop.lootTableId || SYS_TOKENS.empty);
        return (
            `<li>${label} <strong>${EscapeHtml(drop.kind)}</strong> ${targetRef} `
            + `<button type="button" class="s-btn s-btn-sm" ${delAttr}="${idx}">x</button></li>`
        );
    };
    const guarPrefix = EscapeHtml(SystemsText('rewards.enemyDrops.guaranteedPrefix'));
    const bonusPrefix = EscapeHtml(
        SystemsText(
            'rewards.enemyDrops.bonusPrefix',
            { pct: override.bonusDropChancePct },
        ),
    );
    const guarRowsHtml = (override.guaranteedDrops || [])
        .map((drop, idx) => renderDropRow(
            drop,
            idx,
            guarPrefix,
            'data-del-g',
        ))
        .join('');
    const bonusRowsHtml = (override.bonusDrops || [])
        .map((drop, idx) => renderDropRow(
            drop,
            idx,
            bonusPrefix,
            'data-del-b',
        ))
        .join('');
    const cminVal = override.cinders?.[SYS_NUMS.zero] ?? SYS_NUMS.zero;
    const cmaxVal = override.cinders?.[SYS_NUMS.one] ?? SYS_NUMS.zero;
    const xpVal = override.xpBonus ?? SYS_NUMS.zero;
    ed.innerHTML = `
        <div class="sys-form-grid">
            <div class="sys-field">
                <label>${cminLbl}</label>
                <input
                    id="ed-cmin"
                    type="number"
                    min="${REWARD_BOUNDS.nonNegativeMin}"
                    value="${cminVal}"
                />
            </div>
            <div class="sys-field">
                <label>${cmaxLbl}</label>
                <input
                    id="ed-cmax"
                    type="number"
                    min="${REWARD_BOUNDS.nonNegativeMin}"
                    value="${cmaxVal}"
                />
            </div>
            <div class="sys-field">
                <label>${xpLbl}</label>
                <input
                    id="ed-xp"
                    type="number"
                    min="${REWARD_BOUNDS.nonNegativeMin}"
                    value="${xpVal}"
                />
            </div>
            <div class="sys-field">
                <label>${pctLbl}</label>
                <input
                    id="ed-pct"
                    type="number"
                    min="${REWARD_BOUNDS.percentMin}"
                    max="${REWARD_BOUNDS.percentMax}"
                    value="${bonusChanceVal}"
                />
            </div>
        </div>
        <div class="sys-toolbar-group" style="margin-top:8px">
            <button id="ed-add-guar" class="s-btn s-btn-sm" type="button">${addRelicLbl}</button>
            <button id="ed-add-flask" class="s-btn s-btn-sm" type="button">${addFlaskLbl}</button>
            ${addTableBtn}
            <button id="ed-remove" class="s-btn s-btn-sm" type="button">${delOverrideLbl}</button>
        </div>
        <ul style="font-size:0.8rem;margin-top:8px">
            ${guarRowsHtml}
            ${bonusRowsHtml}
        </ul>
    `;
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
    const bpHead = EscapeHtml(SystemsText('rewards.basePools.heading'));
    const cardChoicesLbl = EscapeHtml(SystemsText('rewards.basePools.cardChoices'));
    const bossRelicsLbl = EscapeHtml(SystemsText('rewards.basePools.bossRelicChoices'));
    const flaskBaseLbl = EscapeHtml(SystemsText('rewards.basePools.flaskBasePct'));
    const flaskStepLbl = EscapeHtml(SystemsText('rewards.basePools.flaskStepPct'));
    const normCardLbl = EscapeHtml(SystemsText('rewards.basePools.normalCardPct'));
    const eliteCardLbl = EscapeHtml(SystemsText('rewards.basePools.eliteCardPct'));
    const cardChoicesVal = br.cardChoices ?? REWARD_UI.defaultOfferChoices;
    const bossRelicsVal = br.bossRelicChoices ?? REWARD_UI.defaultOfferChoices;
    const flaskBaseVal = br.flaskDropBasePct ?? REWARD_UI.defaultFlaskBasePct;
    const flaskStepVal = br.flaskDropStepPct ?? REWARD_UI.defaultLootWeight;
    const normCardVal = br.cardRewards?.chancePct?.normal ?? REWARD_UI.defaultLootWeight;
    const eliteCardVal = br.cardRewards?.chancePct?.elite ?? REWARD_UI.defaultLootWeight;
    host.innerHTML = `
        <div class="sys-pane-head"><h3>${bpHead}</h3></div>
        <div class="sys-form-grid">
            <div class="sys-field">
                <label>${cardChoicesLbl}</label>
                <input
                    id="bp-card-choices"
                    type="number"
                    min="${REWARD_BOUNDS.cardChoicesMin}"
                    max="${REWARD_BOUNDS.cardChoicesMax}"
                    value="${cardChoicesVal}"
                />
            </div>
            <div class="sys-field">
                <label>${bossRelicsLbl}</label>
                <input
                    id="bp-boss-relics"
                    type="number"
                    min="${REWARD_BOUNDS.bossRelicChoicesMin}"
                    max="${REWARD_BOUNDS.bossRelicChoicesMax}"
                    value="${bossRelicsVal}"
                />
            </div>
            <div class="sys-field">
                <label>${flaskBaseLbl}</label>
                <input
                    id="bp-flask-base"
                    type="number"
                    min="${REWARD_BOUNDS.percentMin}"
                    max="${REWARD_BOUNDS.percentMax}"
                    value="${flaskBaseVal}"
                />
            </div>
            <div class="sys-field">
                <label>${flaskStepLbl}</label>
                <input
                    id="bp-flask-step"
                    type="number"
                    min="${REWARD_BOUNDS.percentMin}"
                    max="${REWARD_BOUNDS.percentMax}"
                    value="${flaskStepVal}"
                />
            </div>
            <div class="sys-field">
                <label>${normCardLbl}</label>
                <input
                    id="bp-card-norm"
                    type="number"
                    min="${REWARD_BOUNDS.percentMin}"
                    max="${REWARD_BOUNDS.percentMax}"
                    value="${normCardVal}"
                />
            </div>
            <div class="sys-field">
                <label>${eliteCardLbl}</label>
                <input
                    id="bp-card-elite"
                    type="number"
                    min="${REWARD_BOUNDS.percentMin}"
                    max="${REWARD_BOUNDS.percentMax}"
                    value="${eliteCardVal}"
                />
            </div>
        </div>
    `;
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
    const actOptionsHtml = REWARD_UI.actNumbers
        .map(actNum =>
        {
            const label = SystemsText('rewards.simulator.actOption', { act: actNum });
            return SystemsOptionHtml(String(actNum), label, actNum === rewardState.simAct);
        })
        .join('');
    const perActCinders = EscapeHtml(
        SystemsText('rewards.simulator.perActSuffix', { value: perAct.cinders }),
    );
    const perActCards = EscapeHtml(
        SystemsText('rewards.simulator.perActSuffix', { value: perAct.cards }),
    );
    const perActRelics = EscapeHtml(
        SystemsText('rewards.simulator.perActSuffix', { value: perAct.relics }),
    );
    const perActFlasks = EscapeHtml(
        SystemsText('rewards.simulator.perActSuffix', { value: perAct.flasks }),
    );
    const simHead = EscapeHtml(SystemsText('rewards.simulator.heading'));
    const runBtnLbl = EscapeHtml(
        SystemsText('rewards.simulator.runButton', { fights: rewardState.simFights }),
    );
    const poolLbl = EscapeHtml(SystemsText('rewards.simulator.poolLabel'));
    const actLbl = EscapeHtml(SystemsText('rewards.simulator.actLabel'));
    const classLbl = EscapeHtml(SystemsText('rewards.simulator.classLabel'));
    const enemyLbl = EscapeHtml(SystemsText('rewards.simulator.enemyLabel'));
    const genericOpt = EscapeHtml(SystemsText('rewards.simulator.genericEncounter'));
    const colPool = EscapeHtml(SystemsText('rewards.simulator.colPool'));
    const colCard = EscapeHtml(SystemsText('rewards.simulator.colCardPct'));
    const colFlask = EscapeHtml(SystemsText('rewards.simulator.colFlaskBase'));
    const colCinders = EscapeHtml(SystemsText('rewards.simulator.colAvgCinders'));
    const colRules = EscapeHtml(SystemsText('rewards.simulator.colCustomRules'));
    const expHead = EscapeHtml(
        SystemsText('rewards.simulator.expectedHeading', { fights: sim.fights }),
    );
    const cindersFightLbl = EscapeHtml(SystemsText('rewards.simulator.cindersPerFight'));
    const cardsRunLbl = EscapeHtml(
        SystemsText('rewards.simulator.cardsPerRun', { fights: sim.fights }),
    );
    const relicsRunLbl = EscapeHtml(
        SystemsText('rewards.simulator.relicsPerRun', { fights: sim.fights }),
    );
    const flasksRunLbl = EscapeHtml(
        SystemsText('rewards.simulator.flasksPerRun', { fights: sim.fights }),
    );

    const simPoolOpts = SYS_POOLS
        .map(poolId => SystemsOptionHtml(poolId, poolId, poolId === rewardState.simPool))
        .join('');
    const simClassOpts = CLASS_IDS
        .map(cls => SystemsOptionHtml(cls, cls, cls === rewardState.simClass))
        .join('');
    const simEnemyOpts = registries.enemies.all()
        .map(enemy => SystemsOptionHtml(
            enemy.id,
            enemy.name || enemy.id,
            enemy.id === rewardState.simEnemyId,
        ))
        .join('');
    const oddsRowsHtml = SYS_POOLS
        .map(poolId => `
            <tr>
                <td><strong>${poolId}</strong></td>
                <td>${odds[poolId].cardOfferPct}%</td>
                <td>${odds[poolId].flaskBasePct}%</td>
                <td>${odds[poolId].cindersAvg}</td>
                <td>${odds[poolId].matchingRules.length}</td>
            </tr>
        `)
        .join('');
    const metricBarsHtml = actMetrics
        .map(metric =>
        {
            const rawPct = Math.round((metric.val / metric.max) * SYS_NUMS.percentScale);
            const pct = Math.min(SYS_NUMS.percentScale, rawPct);
            return `
                <div class="sys-bar-row">
                    <span>${EscapeHtml(metric.label)}</span>
                    <div class="sys-bar-track">
                        <div class="sys-bar-fill" style="width:${pct}%"></div>
                    </div>
                    <strong>${metric.val}</strong>
                </div>
            `;
        })
        .join('');
    host.innerHTML = `
        <div class="sys-pane-head">
            <h3>${simHead}</h3>
            <button id="rew-sim-run" class="s-btn s-btn-sm s-btn-primary" type="button">
                ${runBtnLbl}
            </button>
        </div>
        <div class="sys-form-grid">
            <div class="sys-field">
                <label>${poolLbl}</label>
                <select id="rew-sim-pool">
                    ${simPoolOpts}
                </select>
            </div>
            <div class="sys-field">
                <label>${actLbl}</label>
                <select id="rew-sim-act">
                    ${actOptionsHtml}
                </select>
            </div>
            <div class="sys-field">
                <label>${classLbl}</label>
                <select id="rew-sim-class">
                    ${simClassOpts}
                </select>
            </div>
            <div class="sys-field">
                <label>${enemyLbl}</label>
                <select id="rew-sim-enemy">
                    <option value="">${genericOpt}</option>
                    ${simEnemyOpts}
                </select>
            </div>
        </div>
        <table class="sys-table">
            <thead>
                <tr>
                    <th>${colPool}</th>
                    <th>${colCard}</th>
                    <th>${colFlask}</th>
                    <th>${colCinders}</th>
                    <th>${colRules}</th>
                </tr>
            </thead>
            <tbody>
                ${oddsRowsHtml}
            </tbody>
        </table>
        <div class="sys-pane-head" style="margin-top:6px"><h3>${expHead}</h3></div>
        <div class="sys-stat-cards">
            <div class="sys-stat-card">
                <span class="stat-label">${cindersFightLbl}</span>
                <span class="stat-value">${sim.averagesPerFight.cinders}</span>
                <span class="stat-formula">${perActCinders}</span>
            </div>
            <div class="sys-stat-card">
                <span class="stat-label">${cardsRunLbl}</span>
                <span class="stat-value">${sim.totals.cards}</span>
                <span class="stat-formula">${perActCards}</span>
            </div>
            <div class="sys-stat-card">
                <span class="stat-label">${relicsRunLbl}</span>
                <span class="stat-value">${sim.totals.relics}</span>
                <span class="stat-formula">${perActRelics}</span>
            </div>
            <div class="sys-stat-card">
                <span class="stat-label">${flasksRunLbl}</span>
                <span class="stat-value">${sim.totals.flasks}</span>
                <span class="stat-formula">${perActFlasks}</span>
            </div>
        </div>
        <div class="sys-chart" style="margin-top:6px">
            ${metricBarsHtml}
        </div>
    `;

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
    const revertDisabled = rewardState.dirty
        ? ''
        : SYS_CHROME.attrDisabled;
    const saveDisabled = rewardState.writable
        ? ''
        : SYS_CHROME.attrDisabled;
    const revertLabel = EscapeHtml(SystemsText('common.revert'));
    const saveLabel = EscapeHtml(SystemsText('common.saveRebuild'));

    root.innerHTML = `
        <div class="sys-studio">
            <div class="sys-toolbar">
                <div class="sys-toolbar-group">
                    ${SystemsSyncBadgeHtml(rewardState.dirty)}
                    ${SystemsFocusButtonHtml('rew-focus')}
                </div>
                <div class="sys-toolbar-group">
                    ${historyHtml}
                    <button id="rew-revert" class="s-btn s-btn-sm" type="button"${revertDisabled}>
                        ${revertLabel}
                    </button>
                    <button
                        id="rew-save"
                        class="s-btn s-btn-sm s-btn-primary"
                        type="button"${saveDisabled}
                    >${saveLabel}</button>
                </div>
            </div>
            <div class="sys-subtabs">
                ${SystemsSubtabsHtml(REWARD_SUBTABS, rewardState.subTab)}
            </div>
            <div class="sys-grid-2">
                <div id="rew-pane-main" class="sys-pane"></div>
                <div id="rew-pane-sim" class="sys-pane"></div>
            </div>
        </div>
    `;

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
    root.querySelector('#rew-revert').addEventListener('click', () => rewardStore.revert());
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
