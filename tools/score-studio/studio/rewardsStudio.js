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
    SystemsSubtabsHtml,
    SystemsSyncBadgeHtml,
} from './kit/systemsChrome.js';
import { CreateSystemsStore } from './kit/systemsStore.js';
import {
    SystemsFocusButtonHtml,
    ToggleSystemsFocus,
} from './kit/systemsFocus.js';

const REWARD_PANEL = Object.freeze(systemsConfig.panels.rewards);
const REWARD_SUBTABS = Object.freeze(systemsConfig.rewardsUi.subTabs);
const { chrome: SYS_CHROME, toastLevels: TOAST_LEVELS, emptyCount: ZERO_COUNT } = systemsConfig;

const rewardState = {
    loaded: false,
    writable: true,
    dirty: false,
    subTab: 'rules', // 'rules' | 'tables' | 'enemies' | 'pools'
    balanceRewards: null,
    coreRewards: null,
    moduleRewards: null,
    baseline: null,
    undoStack: [],
    redoStack: [],
    selectedTableId: null,
    selectedEnemyId: null,
    simAct: 1,
    simPool: 'normal',
    simClass: 'reaver',
    simEnemyId: '',
    simFights: 100,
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
        const response = await fetch('/__studio/rewards/config');
        if (!response.ok)
        {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        rewardState.writable = data.writable !== false;
        rewardState.balanceRewards = Clone(data.balanceRewards || {});
        rewardState.coreRewards = Clone(data.coreRewards || {});
        rewardState.moduleRewards = Clone(data.moduleRewards || {});
    }
    catch
    {
        rewardState.writable = false;
        rewardState.balanceRewards = Clone(registries.balance.rewards || {});
        rewardState.coreRewards = {};
        rewardState.moduleRewards = {};
    }
    rewardState.balanceRewards.customRules ||= [];
    rewardState.balanceRewards.lootTables ||= [];
    rewardState.balanceRewards.enemyDrops ||= {};
    rewardStore.markBaseline();
    rewardStore.restoreSavedDraft();
    rewardState.loaded = true;
    if (!rewardState.selectedTableId && rewardState.balanceRewards.lootTables.length > 0)
    {
        rewardState.selectedTableId = rewardState.balanceRewards.lootTables[0].id;
    }
    if (!rewardState.selectedEnemyId)
    {
        rewardState.selectedEnemyId = registries.enemies.all()[0]?.id || null;
    }
    syncLive();
    runSimulation();
}

async function saveRewardsConfig()
{
    try
    {
        const response = await fetch('/__studio/rewards/config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                balanceRewards: rewardState.balanceRewards,
                coreRewards: Object.keys(rewardState.coreRewards || {}).length ? rewardState.coreRewards : undefined,
                moduleRewards: Object.keys(rewardState.moduleRewards || {}).length ? rewardState.moduleRewards : undefined,
            }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok)
        {
            throw new Error(data.error || `Save failed (${response.status})`);
        }
        rewardState.baseline = snapshotRewardData();
        rewardState.dirty = false;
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
        seed: 42,
    });
}

function catalogItems()
{
    const items = [];
    for (const card of registries.cards.all().slice(0, 200))
    {
        items.push({ id: `card:${card.id}`, rawId: card.id, kind: 'card', label: card.name || card.id, badge: card.rarity || 'card', meta: card.class || '' });
    }
    for (const relic of registries.relics.all())
    {
        items.push({ id: `relic:${relic.id}`, rawId: relic.id, kind: 'relic', label: relic.name || relic.id, badge: 'relic', meta: relic.rarity || '' });
    }
    for (const weapon of registries.equipment?.armaments || [])
    {
        items.push({ id: `weapon:${weapon.id}`, rawId: weapon.id, kind: 'weapon', label: weapon.name || weapon.id, badge: 'weapon', meta: weapon.rarity || '' });
    }
    for (const armor of registries.equipment?.armour || [])
    {
        items.push({ id: `armor:${armor.id}`, rawId: armor.id, kind: 'armor', label: armor.name || armor.id, badge: 'armor', meta: armor.classId || '' });
    }
    return items;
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
        const give = Array.isArray(rule.give) ? (rule.give[0] || {}) : (rule.give || { kind: 'cinders', min: 15, max: 30 });
        const freq = rule.frequency || { chancePct: 100, guaranteed: false, pity: { enabled: false, basePct: 25, stepPct: 15, resetOnDrop: true }, everyN: 1 };
        const caps = rule.caps || {};

        card.innerHTML = `
            <div class="rb-card-head">
                <input type="text" class="rb-inline-input" data-r="name" value="${EscapeHtml(rule.name || `Reward Rule ${index + 1}`)}" style="flex:1" />
                <label class="studio-check"><input type="checkbox" data-r="enabled" ${rule.enabled !== false ? 'checked' : ''} /> On</label>
                <button type="button" class="s-btn s-btn-sm" data-r="del">Remove</button>
            </div>
            <div class="rb-clause-row">
                <span class="rb-pill is-when">WHEN</span>
                <select class="rb-inline-input" data-r="when">
                    ${REWARD_TRIGGERS.map(t => `<option value="${t.id}" ${rule.when === t.id ? 'selected' : ''}>${EscapeHtml(t.label)}</option>`).join('')}
                </select>
            </div>
            <div class="rb-clause-row">
                <span class="rb-pill is-if">IF</span>
                <span class="studio-muted">Pool</span>
                <select class="rb-inline-input" data-if="pool">
                    <option value="">Any</option>
                    <option value="normal" ${rule.if?.pool === 'normal' ? 'selected' : ''}>Normal</option>
                    <option value="elite" ${rule.if?.pool === 'elite' ? 'selected' : ''}>Elite</option>
                    <option value="boss" ${rule.if?.pool === 'boss' ? 'selected' : ''}>Boss</option>
                </select>
                <span class="studio-muted">Act</span>
                <input type="number" class="rb-inline-input" style="width:52px" min="1" max="3" placeholder="Any" data-if="act" value="${rule.if?.act ?? ''}" />
                <span class="studio-muted">Floors</span>
                <input type="number" class="rb-inline-input" style="width:52px" min="1" max="99" placeholder="Min" data-if="floorMin" value="${rule.if?.floorMin ?? ''}" />
                <span>-</span>
                <input type="number" class="rb-inline-input" style="width:52px" min="1" max="99" placeholder="Max" data-if="floorMax" value="${rule.if?.floorMax ?? ''}" />
                <span class="studio-muted">Class</span>
                <select class="rb-inline-input" data-if="classId">
                    <option value="">Any</option>
                    ${['reaver', 'rogue', 'starseer', 'herald'].map(c => `<option value="${c}" ${rule.if?.classId === c ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
            </div>
            <div class="rb-clause-row">
                <span class="rb-pill is-limit">ODDS / PITY / CAPS</span>
                <label class="studio-check"><input type="checkbox" data-f="guaranteed" ${freq.guaranteed ? 'checked' : ''} /> Guaranteed</label>
                <span class="studio-muted">Chance %</span>
                <input type="number" class="rb-inline-input" style="width:58px" min="0" max="100" data-f="chancePct" value="${freq.chancePct ?? 100}" />
                <label class="studio-check"><input type="checkbox" data-f="pityOn" ${freq.pity?.enabled ? 'checked' : ''} /> Pity</label>
                <span class="studio-muted">+Step %</span>
                <input type="number" class="rb-inline-input" style="width:54px" min="0" max="100" data-f="pityStep" value="${freq.pity?.stepPct ?? 15}" />
                <span class="studio-muted">Every N</span>
                <input type="number" class="rb-inline-input" style="width:48px" min="1" max="99" data-f="everyN" value="${freq.everyN ?? 1}" />
                <span class="studio-muted">Cap/Run</span>
                <input type="number" class="rb-inline-input" style="width:52px" min="0" max="999" placeholder="Inf" data-cap="maxPerRun" value="${caps.maxPerRun ?? ''}" />
            </div>
            <div class="rb-clause-row">
                <span class="rb-pill is-do">GIVE</span>
                <select class="rb-inline-input" data-g="kind">
                    ${REWARD_GIVE_KINDS.map(k => `<option value="${k.id}" ${give.kind === k.id ? 'selected' : ''}>${EscapeHtml(k.label)}</option>`).join('')}
                </select>
                ${give.kind === 'lootTable' ? `
                    <select class="rb-inline-input" data-g="lootTableId">
                        <option value="">Select Table...</option>
                        ${lootTables.map(t => `<option value="${EscapeHtml(t.id)}" ${give.lootTableId === t.id ? 'selected' : ''}>${EscapeHtml(t.name || t.id)}</option>`).join('')}
                    </select>
                ` : ''}
                ${(give.kind === 'cinders' || give.kind === 'xp') ? `
                    <span class="studio-muted">Min</span>
                    <input type="number" class="rb-inline-input" style="width:60px" data-g="min" value="${give.min ?? 15}" />
                    <span class="studio-muted">Max</span>
                    <input type="number" class="rb-inline-input" style="width:60px" data-g="max" value="${give.max ?? 30}" />
                ` : `
                    <span class="studio-muted">Choices</span>
                    <input type="number" class="rb-inline-input" style="width:52px" min="1" max="10" data-g="choices" value="${give.choices ?? 3}" />
                `}
            </div>
        `;

        const mutateRule = fn =>
        {
            pushUndo();
            fn(rewardState.balanceRewards.customRules[index]);
            runSimulation();
            RenderRewardsStudio();
        };

        card.querySelector('[data-r="name"]').addEventListener('change', e => mutateRule(r => { r.name = e.target.value.trim(); }));
        card.querySelector('[data-r="enabled"]').addEventListener('change', e => mutateRule(r => { r.enabled = e.target.checked; }));
        card.querySelector('[data-r="when"]').addEventListener('change', e => mutateRule(r => { r.when = e.target.value; }));
        card.querySelector('[data-r="del"]').addEventListener('click', () =>
        {
            pushUndo();
            rewardState.balanceRewards.customRules.splice(index, 1);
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
                    r.if[key] = el.type === 'number' ? Number(el.value) : el.value;
                }
            }));
        });
        card.querySelector('[data-f="guaranteed"]').addEventListener('change', e => mutateRule(r => { (r.frequency ||= {}).guaranteed = e.target.checked; }));
        card.querySelector('[data-f="chancePct"]').addEventListener('change', e => mutateRule(r =>
        {
            r.frequency ||= {};
            r.frequency.chancePct = Number(e.target.value) || 0;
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
                basePct: r.frequency.chancePct ?? 25,
                stepPct: r.frequency.pity?.stepPct ?? 15,
                resetOnDrop: true,
            };
        }));
        card.querySelector('[data-f="pityStep"]').addEventListener('change', e => mutateRule(r =>
        {
            r.frequency ||= {};
            r.frequency.pity = {
                enabled: Boolean(r.frequency.pity?.enabled),
                basePct: r.frequency.chancePct ?? 25,
                stepPct: Number(e.target.value) || 0,
                resetOnDrop: true,
            };
        }));
        card.querySelector('[data-f="everyN"]').addEventListener('change', e => mutateRule(r => { (r.frequency ||= {}).everyN = Math.max(1, Number(e.target.value) || 1); }));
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
                const nextGive = Array.isArray(r.give) ? (r.give[0] || {}) : (r.give || {});
                const key = el.dataset.g;
                nextGive[key] = el.type === 'number' ? Number(el.value) : el.value;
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
            name: 'Elite Bonus Drop',
            enabled: true,
            when: 'combatWon',
            if: { pool: 'elite' },
            frequency: {
                guaranteed: false,
                chancePct: 40,
                pity: { enabled: true, basePct: 40, stepPct: 20, resetOnDrop: true },
                everyN: 1,
            },
            caps: {},
            give: [{ kind: 'cinders', min: 25, max: 50, choices: 1 }],
        });
        runSimulation();
        RenderRewardsStudio();
    });
}

function renderLootTablesSubView(host)
{
    const tables = rewardState.balanceRewards.lootTables;
    if (!rewardState.selectedTableId && tables.length > 0)
    {
        rewardState.selectedTableId = tables[0].id;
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
        btn.className = `s-btn s-btn-sm${table.id === rewardState.selectedTableId ? ' s-btn-primary' : ''}`;
        btn.textContent = `${table.name || table.id} (${table.entries?.length || 0})`;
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
        const id = `table_${tables.length + 1}`;
        tables.push({ id, name: `Loot Table ${tables.length + 1}`, entries: [] });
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
        <div id="lt-dropzone" style="padding:8px;border:1px dashed var(--s-border,#4a4134);border-radius:6px;margin-bottom:8px;font-size:0.78rem" class="studio-muted">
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
        config: { behavior: { multiSelect: false, showChips: false, showSelectAll: false } },
        onSelectionChange: ids =>
        {
            const picked = allItems.find(item => item.id === ids[0]);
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
                weight: 10,
                classAffinityMult: 1.5,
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
        tr.draggable = true;
        tr.addEventListener('dragstart', e => e.dataTransfer?.setData('text/plain', String(idx)));
        tr.addEventListener('dragover', e => e.preventDefault());
        tr.addEventListener('drop', e =>
        {
            e.preventDefault();
            const from = Number(e.dataTransfer?.getData('text/plain'));
            if (Number.isInteger(from) && from !== idx && from >= 0 && from < active.entries.length)
            {
                pushUndo();
                const [moved] = active.entries.splice(from, 1);
                active.entries.splice(idx, 0, moved);
                RenderRewardsStudio();
            }
        });
        tr.innerHTML = `
            <td><strong>${EscapeHtml(entry.name || entry.id)}</strong></td>
            <td><span class="sys-badge">${EscapeHtml(entry.kind)}</span></td>
            <td><input type="number" min="1" max="1000" value="${entry.weight ?? 10}" data-w /></td>
            <td><input type="number" min="0.1" max="10" step="0.1" value="${entry.classAffinityMult ?? 1.5}" data-m /></td>
            <td><button type="button" class="s-btn s-btn-sm" data-del>X</button></td>
        `;
        tr.querySelector('[data-w]').addEventListener('change', e =>
        {
            pushUndo();
            entry.weight = Math.max(1, Number(e.target.value) || 1);
            runSimulation();
        });
        tr.querySelector('[data-m]').addEventListener('change', e =>
        {
            pushUndo();
            entry.classAffinityMult = Math.max(0.1, Number(e.target.value) || 1);
        });
        tr.querySelector('[data-del]').addEventListener('click', () =>
        {
            pushUndo();
            active.entries.splice(idx, 1);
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
        badge: rewardState.balanceRewards.enemyDrops[e.id] ? 'custom' : '',
    }));
    const selectedId = rewardState.selectedEnemyId || enemies[0]?.id;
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
        config: { behavior: { multiSelect: false, showChips: false, showSelectAll: false } },
        onSelectionChange: ids =>
        {
            if (ids[0])
            {
                rewardState.selectedEnemyId = ids[0];
                rewardState.simEnemyId = ids[0];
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
                enabled: true,
                cinders: [20, 40],
                xpBonus: 15,
                bonusDropChancePct: 50,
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
    ed.innerHTML = `
        <div class="sys-form-grid">
            <div class="sys-field">
                <label>${cminLbl}</label>
                <input id="ed-cmin" type="number" min="0" value="${override.cinders?.[0] ?? 0}" />
            </div>
            <div class="sys-field">
                <label>${cmaxLbl}</label>
                <input id="ed-cmax" type="number" min="0" value="${override.cinders?.[1] ?? 0}" />
            </div>
            <div class="sys-field">
                <label>${xpLbl}</label>
                <input id="ed-xp" type="number" min="0" value="${override.xpBonus ?? 0}" />
            </div>
            <div class="sys-field">
                <label>${pctLbl}</label>
                <input id="ed-pct" type="number" min="0" max="100" value="${override.bonusDropChancePct ?? 50}" />
            </div>
        </div>
        <div class="sys-toolbar-group" style="margin-top:8px">
            <button id="ed-add-guar" class="s-btn s-btn-sm" type="button">${addRelicLbl}</button>
            <button id="ed-add-flask" class="s-btn s-btn-sm" type="button">${addFlaskLbl}</button>
            ${addTableBtn}
            <button id="ed-remove" class="s-btn s-btn-sm" type="button">${delOverrideLbl}</button>
        </div>
        <ul style="font-size:0.8rem;margin-top:8px">
            ${(override.guaranteedDrops || []).map((d, i) => `<li>Guaranteed: <strong>${EscapeHtml(d.kind)}</strong> ${EscapeHtml(d.itemId || d.lootTableId || '')} <button type="button" class="s-btn s-btn-sm" data-del-g="${i}">x</button></li>`).join('')}
            ${(override.bonusDrops || []).map((d, i) => `<li>Bonus (${override.bonusDropChancePct}%): <strong>${EscapeHtml(d.kind)}</strong> ${EscapeHtml(d.itemId || d.lootTableId || '')} <button type="button" class="s-btn s-btn-sm" data-del-b="${i}">x</button></li>`).join('')}
        </ul>
    `;
    const update = fn =>
    {
        pushUndo();
        fn(rewardState.balanceRewards.enemyDrops[selectedId]);
        runSimulation();
        RenderRewardsStudio();
    };
    ed.querySelector('#ed-cmin').addEventListener('change', e => update(o => { o.cinders = [Number(e.target.value) || 0, o.cinders?.[1] ?? 0]; }));
    ed.querySelector('#ed-cmax').addEventListener('change', e => update(o => { o.cinders = [o.cinders?.[0] ?? 0, Number(e.target.value) || 0]; }));
    ed.querySelector('#ed-xp').addEventListener('change', e => update(o => { o.xpBonus = Number(e.target.value) || 0; }));
    ed.querySelector('#ed-pct').addEventListener('change', e => update(o => { o.bonusDropChancePct = Number(e.target.value) || 0; }));
    ed.querySelector('#ed-add-guar').addEventListener('click', () => update(o =>
    {
        const firstRelic = registries.relics.all()[0]?.id || 'amberShard';
        o.guaranteedDrops = [...(o.guaranteedDrops || []), { kind: 'relics', itemId: firstRelic, choices: 1 }];
    }));
    ed.querySelector('#ed-add-flask').addEventListener('click', () => update(o =>
    {
        o.guaranteedDrops = [...(o.guaranteedDrops || []), { kind: 'flasks', amount: 1 }];
    }));
    ed.querySelector('#ed-add-table')?.addEventListener('click', () => update(o =>
    {
        o.bonusDrops = [...(o.bonusDrops || []), { kind: 'lootTable', lootTableId: tables[0].id, choices: 1 }];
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
        btn.addEventListener('click', () => update(o => { o.guaranteedDrops.splice(Number(btn.dataset.delG), 1); }));
    });
    ed.querySelectorAll('[data-del-b]').forEach(btn =>
    {
        btn.addEventListener('click', () => update(o => { o.bonusDrops.splice(Number(btn.dataset.delB), 1); }));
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
    host.innerHTML = `
        <div class="sys-pane-head"><h3>${bpHead}</h3></div>
        <div class="sys-form-grid">
            <div class="sys-field">
                <label>${cardChoicesLbl}</label>
                <input id="bp-card-choices" type="number" min="1" max="8" value="${br.cardChoices ?? 3}" />
            </div>
            <div class="sys-field">
                <label>${bossRelicsLbl}</label>
                <input id="bp-boss-relics" type="number" min="1" max="6" value="${br.bossRelicChoices ?? 3}" />
            </div>
            <div class="sys-field">
                <label>${flaskBaseLbl}</label>
                <input id="bp-flask-base" type="number" min="0" max="100" value="${br.flaskDropBasePct ?? 35}" />
            </div>
            <div class="sys-field">
                <label>${flaskStepLbl}</label>
                <input id="bp-flask-step" type="number" min="0" max="100" value="${br.flaskDropStepPct ?? 10}" />
            </div>
            <div class="sys-field">
                <label>${normCardLbl}</label>
                <input id="bp-card-norm" type="number" min="0" max="100" value="${br.cardRewards?.chancePct?.normal ?? 10}" />
            </div>
            <div class="sys-field">
                <label>${eliteCardLbl}</label>
                <input id="bp-card-elite" type="number" min="0" max="100" value="${br.cardRewards?.chancePct?.elite ?? 10}" />
            </div>
        </div>
    `;
    const bind = (sel, fn) => host.querySelector(sel)?.addEventListener('change', e =>
    {
        pushUndo();
        fn(Number(e.target.value) || 0);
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

    const actMetrics = [
        { label: SystemsText('rewards.simulator.cardsPerAct'), val: sim.expectedPerAct.cards, max: 20 },
        { label: SystemsText('rewards.simulator.relicsPerAct'), val: sim.expectedPerAct.relics, max: 15 },
        { label: SystemsText('rewards.simulator.flasksPerAct'), val: sim.expectedPerAct.flasks, max: 15 },
        { label: SystemsText('rewards.simulator.featsPerAct'), val: sim.expectedPerAct.feats, max: 10 },
        { label: SystemsText('rewards.simulator.cindersPerAct'), val: sim.expectedPerAct.cinders, max: 3000 },
    ];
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
                    ${['normal', 'elite', 'boss'].map(p => `<option value="${p}" ${p === rewardState.simPool ? 'selected' : ''}>${p}</option>`).join('')}
                </select>
            </div>
            <div class="sys-field">
                <label>${actLbl}</label>
                <select id="rew-sim-act">
                    ${[1, 2, 3].map(a => `<option value="${a}" ${a === rewardState.simAct ? 'selected' : ''}>${EscapeHtml(SystemsText('rewards.simulator.actOption', { act: a }))}</option>`).join('')}
                </select>
            </div>
            <div class="sys-field">
                <label>${classLbl}</label>
                <select id="rew-sim-class">
                    ${['reaver', 'rogue', 'starseer', 'herald'].map(c => `<option value="${c}" ${c === rewardState.simClass ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
            </div>
            <div class="sys-field">
                <label>${enemyLbl}</label>
                <select id="rew-sim-enemy">
                    <option value="">${genericOpt}</option>
                    ${registries.enemies.all().map(e => `<option value="${EscapeHtml(e.id)}" ${e.id === rewardState.simEnemyId ? 'selected' : ''}>${EscapeHtml(e.name || e.id)}</option>`).join('')}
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
                ${['normal', 'elite', 'boss'].map(p => `
                    <tr>
                        <td><strong>${p}</strong></td>
                        <td>${odds[p].cardOfferPct}%</td>
                        <td>${odds[p].flaskBasePct}%</td>
                        <td>${odds[p].cindersAvg}</td>
                        <td>${odds[p].matchingRules.length}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
        <div class="sys-pane-head" style="margin-top:6px"><h3>${expHead}</h3></div>
        <div class="sys-stat-cards">
            <div class="sys-stat-card">
                <span class="stat-label">${cindersFightLbl}</span>
                <span class="stat-value">${sim.averagesPerFight.cinders}</span>
                <span class="stat-formula">${EscapeHtml(SystemsText('rewards.simulator.perActSuffix', { value: sim.expectedPerAct.cinders }))}</span>
            </div>
            <div class="sys-stat-card">
                <span class="stat-label">${cardsRunLbl}</span>
                <span class="stat-value">${sim.totals.cards}</span>
                <span class="stat-formula">${EscapeHtml(SystemsText('rewards.simulator.perActSuffix', { value: sim.expectedPerAct.cards }))}</span>
            </div>
            <div class="sys-stat-card">
                <span class="stat-label">${relicsRunLbl}</span>
                <span class="stat-value">${sim.totals.relics}</span>
                <span class="stat-formula">${EscapeHtml(SystemsText('rewards.simulator.perActSuffix', { value: sim.expectedPerAct.relics }))}</span>
            </div>
            <div class="sys-stat-card">
                <span class="stat-label">${flasksRunLbl}</span>
                <span class="stat-value">${sim.totals.flasks}</span>
                <span class="stat-formula">${EscapeHtml(SystemsText('rewards.simulator.perActSuffix', { value: sim.expectedPerAct.flasks }))}</span>
            </div>
        </div>
        <div class="sys-chart" style="margin-top:6px">
            ${actMetrics.map(m => `
                <div class="sys-bar-row">
                    <span>${EscapeHtml(m.label)}</span>
                    <div class="sys-bar-track"><div class="sys-bar-fill" style="width:${Math.min(100, Math.round((m.val / m.max) * 100))}%"></div></div>
                    <strong>${m.val}</strong>
                </div>
            `).join('')}
        </div>
    `;

    host.querySelector('#rew-sim-pool').addEventListener('change', e => { rewardState.simPool = e.target.value; runSimulation(); RenderRewardsStudio(); });
    host.querySelector('#rew-sim-act').addEventListener('change', e => { rewardState.simAct = Number(e.target.value); runSimulation(); RenderRewardsStudio(); });
    host.querySelector('#rew-sim-class').addEventListener('change', e => { rewardState.simClass = e.target.value; runSimulation(); RenderRewardsStudio(); });
    host.querySelector('#rew-sim-enemy').addEventListener('change', e => { rewardState.simEnemyId = e.target.value; runSimulation(); RenderRewardsStudio(); });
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
    const root = document.getElementById('tab-rewards');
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
    if (rewardState.subTab === 'rules')
    {
        renderRulesSubView(mainPane);
    }
    else if (rewardState.subTab === 'tables')
    {
        renderLootTablesSubView(mainPane);
    }
    else if (rewardState.subTab === 'enemies')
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
