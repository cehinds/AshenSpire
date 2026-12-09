// The Enemies section of Game rules: full visual enemy editor with art preview/upload,
// stats, level & CR overrides, Boss/Elite/Enemy role, Act & map node placement, drop rates,
// enemy cards & AI weights, equipment, relics, weaknesses, range, phases, and Role/Act filters.
import { EXTENDS_KEY } from '../../../src/config/extendsMerge.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { ContentSection } from './contentSection.js';
import { Button, El } from './dom.js';
import {
    EnemyTierId,
    FindEnemyEncounters,
} from './enemiesModel.js';
import { BuildEnemyEditorBody } from './enemiesPanels.js';
import ENEMIES_CFG from './enemiesSection.json' with { type: 'json' };

const {
    dom: DOM,
    filters: FILTERS,
    flags: FLAGS,
    numbers: NUMS,
    strings: STR,
} = ENEMIES_CFG;
const TAGS = DOM.tags;
const ATTRS = DOM.attributes;

function loadStylesheet(fileName)
{
    const href = String(new URL(`${STR.relativePrefix}${fileName}`, import.meta.url));
    const selector = FillTemplate(DOM.linkHrefSelector, { href });
    if (document.head.querySelector(selector))
    {
        return;
    }
    document.head.append(El(TAGS.link, {
        attributes: {
            [ATTRS.rel]: STR.stylesheetRel,
            [ATTRS.href]: href,
        },
    }));
}

export class EnemiesSection extends ContentSection
{
    constructor(options)
    {
        super(options);
        this.onOpenSection = options.onOpenSection || null;
        this.enemyConfig = ENEMIES_CFG;
        this.tierFilter = FILTERS.all;
        this.actFilter = FILTERS.all;
        this.cardById = new Map();
    }

    async Load()
    {
        loadStylesheet(this.enemyConfig.stylesheet);
        const entries = await super.Load();
        const extraFiles = [
            ...Object.values(this.enemyConfig.files),
            ...this.enemyConfig.acts.map((act) => act.file),
        ];
        await Promise.all(extraFiles.map((file) => this.store.Load(file).catch(() => null)));
        this.RebuildCardIndex();
        return entries;
    }

    SafeRoot(path)
    {
        try
        {
            return this.store.Root(path);
        }
        catch
        {
            return null;
        }
    }

    RebuildCardIndex()
    {
        const list = this.SafeRoot(this.enemyConfig.files.enemyCards) || [];
        this.cardById = new Map(list.map((card) => [card.id, card]));
    }

    MatchesEnemyFilters(entry)
    {
        const sheet = entry.Read();
        if (this.tierFilter !== FILTERS.all)
        {
            if (EnemyTierId(sheet, this.enemyConfig) !== this.tierFilter)
            {
                return FLAGS.no;
            }
        }
        if (this.actFilter !== FILTERS.all)
        {
            const encounters = FindEnemyEncounters(this.store, sheet.id, this.enemyConfig);
            if (this.actFilter === FILTERS.unplaced)
            {
                return encounters.length === NUMS.zero;
            }
            const wantedAct = Number(this.actFilter);
            return encounters.some((item) => item.act.act === wantedAct);
        }
        return FLAGS.yes;
    }

    FilteredEntries()
    {
        return this.entries.filter((entry) => this.MatchesEnemyFilters(entry));
    }

    Show(entries)
    {
        const selectedKey = this.selected?.key;
        this.entries = entries;
        this.problems.ResetChecks(`${this.config.id}${STR.pipe}`);
        entries.forEach((entry) => this.RunChecks(entry));
        const visible = this.FilteredEntries();
        const previous = visible.find((entry) => entry.key === selectedKey);
        this.selected = previous || visible[NUMS.zero] || null;
        this.list.Render(visible, this.selected);
        this.DecorateHeaders(visible);
        this.templates.ShowPicker();
        this.RenderFilterBar(visible.length);
        this.RenderForm();
    }

    Filter(text)
    {
        const visible = this.FilteredEntries();
        this.list.Filter(text, visible, this.selected);
        this.DecorateHeaders(visible);
        if (this.selected)
        {
            this.list.AttachForm(this.selected, this.panes.formRow);
        }
    }

    DecorateHeaders(visibleEntries)
    {
        const classes = this.enemyConfig.classes;
        for (const entry of visibleEntries)
        {
            const parts = this.list.cards.get(entry);
            if (!parts?.header)
            {
                continue;
            }
            const sheet = entry.Read();
            const tierId = EnemyTierId(sheet, this.enemyConfig);
            const tierLabel = this.enemyConfig.tiers.find((t) => t.id === tierId)?.label || tierId;
            const encounters = FindEnemyEncounters(this.store, sheet.id, this.enemyConfig);
            const acts = [...new Set(encounters.map((item) => item.act.shortLabel))];

            const existingBadges = parts.header.querySelector(`${STR.dot}${classes.entryBadges}`);
            existingBadges?.remove();

            const badgeNodes = [El(TAGS.span, { className: classes.badge, text: tierLabel })];
            if (acts.length > NUMS.zero)
            {
                badgeNodes.push(El(TAGS.span, {
                    className: classes.badge,
                    text: acts.join(STR.commaSpace),
                }));
            }
            const badges = El(TAGS.span, { className: classes.entryBadges }, badgeNodes);
            parts.value.before(badges);
        }
    }

    RenderFilterBar(shownCount)
    {
        const classes = this.enemyConfig.classes;
        const text = this.enemyConfig.text;
        const existing = this.panes.newBar.querySelector(`${STR.dot}${classes.filterBar}`);
        existing?.remove();

        const tierOptions = [
            { id: FILTERS.all, label: text.allTiers },
            ...this.enemyConfig.tiers.map((tier) => ({ id: tier.id, label: tier.label })),
        ];
        const actOptions = [
            { id: FILTERS.all, label: text.allActs },
            ...this.enemyConfig.acts.map((act) => ({ id: String(act.act), label: act.shortLabel })),
            { id: FILTERS.unplaced, label: text.unassignedAct },
        ];

        const makePill = (label, active, onClick) =>
        {
            const btn = Button(label, classes.filterBtn, onClick);
            btn.classList.toggle(classes.filterActive, active);
            return btn;
        };

        const tierGroup = El(TAGS.div, { className: classes.filterGroup }, tierOptions.map((opt) =>
            makePill(opt.label, this.tierFilter === opt.id, () =>
            {
                this.tierFilter = opt.id;
                this.Show(this.entries);
            })));
        const actGroup = El(TAGS.div, { className: classes.filterGroup }, actOptions.map((opt) =>
            makePill(opt.label, this.actFilter === opt.id, () =>
            {
                this.actFilter = opt.id;
                this.Show(this.entries);
            })));
        const count = El(TAGS.span, {
            className: classes.filterCount,
            text: FillTemplate(text.showingCount, {
                shown: shownCount,
                total: this.entries.length,
            }),
        });
        const bar = El(TAGS.div, { className: classes.filterBar }, [tierGroup, actGroup, count]);
        this.panes.newBar.append(bar);
    }

    DamageTypes()
    {
        const combatRules = this.SafeRoot(this.enemyConfig.files.combatRules);
        const keys = combatRules?.damageTypes
            ? Object.keys(combatRules.damageTypes)
            : [];
        return keys.length > NUMS.zero
            ? keys
            : this.enemyConfig.defaultDamageTypes;
    }

    // A templated entry is edited as a copy of its resolved view; the raw entry changes only
    // when an edit commits, so drawing the form never overrides the inherited values.
    DraftSheet(entry)
    {
        const raw = entry.Read();
        if (raw?.[EXTENDS_KEY] === undefined || !entry.View)
        {
            return {
                sheet: raw,
                commit: () => {},
            };
        }
        const sheet = structuredClone(entry.View());
        sheet[EXTENDS_KEY] = raw[EXTENDS_KEY];
        return {
            sheet,
            commit: () =>
            {
                Object.keys(raw).forEach((key) => delete raw[key]);
                Object.assign(raw, structuredClone(sheet));
            },
        };
    }

    FormFields(entry)
    {
        if (this.showJson)
        {
            return super.FormFields(entry);
        }
        this.RebuildCardIndex();
        const { sheet, commit } = this.DraftSheet(entry);
        const enemyCards = this.SafeRoot(this.enemyConfig.files.enemyCards) || [];
        const gearList = this.SafeRoot(this.enemyConfig.files.gear) || [];
        const relicList = this.SafeRoot(this.enemyConfig.files.relics) || [];
        const balanceLevels = this.SafeRoot(this.enemyConfig.files.balanceLevels) || {};
        const balanceRewards = this.SafeRoot(this.enemyConfig.files.balanceRewards) || {};
        const allEnemyIds = this.entries.map((item) => item.Read().id).filter(Boolean);

        const editorBody = BuildEnemyEditorBody({
            sheet,
            store: this.store,
            config: this.enemyConfig,
            classes: this.enemyConfig.classes,
            text: this.enemyConfig.text,
            enemyCards,
            cardById: this.cardById,
            gearList,
            relicList,
            balanceLevels,
            balanceRewards,
            damageTypes: this.DamageTypes(),
            allEnemyIds,
            setStatus: (message, isError) => this.setStatus?.(message, isError),
            onSheetChange: (redraw) =>
            {
                commit();
                this.store.MarkChanged(entry.file);
                if (redraw)
                {
                    this.RenderForm();
                }
                else
                {
                    this.AfterChange();
                }
                this.DecorateHeaders(this.FilteredEntries());
            },
            onFileChange: (filePath, redraw) =>
            {
                this.store.MarkChanged(filePath);
                if (redraw)
                {
                    this.RenderForm();
                }
                else
                {
                    this.AfterChange();
                }
                this.DecorateHeaders(this.FilteredEntries());
            },
            onRefresh: () =>
            {
                this.RenderForm();
                this.DecorateHeaders(this.FilteredEntries());
            },
            onEditCard: this.onOpenSection
                ? (cardId) => this.onOpenSection(this.enemyConfig.enemyCardsSectionId, cardId)
                : null,
        });
        return [editorBody];
    }
}
