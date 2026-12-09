// The stance list of the Core bundle, its bonus rows, and named stance ruleset presets,
// read from the store's open files. A change also rewrites the engine keys the list derives.
import {
    ApplyStancePreset,
    CopyBonusRow,
    DuplicateStance,
    RemoveStances,
    RenameStanceId,
    SetStancesEnabled,
    StanceListEngineKeys,
    StancePresetSnapshot,
    StanceRulesProblems,
    SwitchStanceKind,
    UniqueStanceId,
} from '../../../src/model/stanceList.js';

const NON_ALNUM = /[^a-zA-Z0-9]+/g;

function pathObject(root, keys)
{
    let node = root;
    for (const key of keys)
    {
        node[key] ??= {};
        node = node[key];
    }
    return node;
}

function readPath(root, keys)
{
    return keys.reduce((node, key) => node?.[key], root);
}

function presetSlug(name, taken, presetConfig)
{
    const words = String(name || '').trim().split(NON_ALNUM).filter(Boolean);
    const base = words.length
        ? words
            .map((word, index) => index === 0
                ? word.toLowerCase()
                : `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}`)
            .join('')
        : presetConfig.fallbackSlug;
    let candidate = base;
    let count = presetConfig.duplicateStartIndex;
    while (taken.has(candidate))
    {
        candidate = `${base}${count}`;
        count += 1;
    }
    return candidate;
}

export class StanceRulesModel
{
    constructor(
        store,
        config,
        bundleFile,
    )
    {
        this.store = store;
        this.config = config;
        this.bundleFile = bundleFile;
    }

    Load()
    {
        const { defaults, bonuses } = this.config.files;
        return Promise.all([
            this.store.Load(this.bundleFile),
            this.store.Load(defaults),
            this.store.Load(bonuses),
        ]);
    }

    Settings()
    {
        return pathObject(this.store.Root(this.bundleFile), this.config.paths.settings);
    }

    DefaultSettings()
    {
        return this.store.Root(this.config.files.defaults) || {};
    }

    RulesBlock()
    {
        return pathObject(this.Settings(), [this.config.paths.rulesBlock]);
    }

    /** The list the game plays: the bundle's own, else the module default. */
    List()
    {
        const { rulesBlock, list } = this.config.paths;
        const own = this.Settings()[rulesBlock]?.[list];
        const fallback = readPath(this.DefaultSettings(), [
            rulesBlock,
            list,
        ]);
        return structuredClone(own ?? fallback ?? []);
    }

    /** Writes the list and every engine key it derives; the files count as changed. */
    SetList(list)
    {
        const block = this.RulesBlock();
        block[this.config.paths.list] = list;
        Object.assign(block, StanceListEngineKeys(list));
        this.store.MarkChanged(this.bundleFile);
    }

    // The list as shown plus the other rules-block keys, so reads and predictions are checked.
    Problems(list)
    {
        return StanceRulesProblems({
            ...this.RulesBlock(),
            stances: list,
        });
    }

    BonusRows()
    {
        const root = this.store.Root(this.config.files.bonuses);
        return readPath(root, this.config.paths.bonuses) || {};
    }

    BonusRowKeys(skipKeys = [])
    {
        const skip = new Set(skipKeys);
        return Object.keys(this.BonusRows()).filter(key => !skip.has(key));
    }

    SetBonusRows(rows)
    {
        const root = this.store.Root(this.config.files.bonuses);
        const keys = this.config.paths.bonuses;
        const parent = pathObject(root, keys.slice(0, -1));
        parent[keys.at(-1)] = rows;
        this.store.MarkChanged(this.config.files.bonuses);
    }

    SetBonusValue(rowKey, valueKey, value)
    {
        const rows = this.BonusRows();
        rows[rowKey] = {
            ...rows[rowKey],
            [valueKey]: value,
        };
        this.SetBonusRows(rows);
    }

    Remove(ids)
    {
        this.SetList(RemoveStances(this.List(), ids));
    }

    Duplicate(ids)
    {
        let list = this.List();
        for (const id of ids)
        {
            list = DuplicateStance(list, id, this.config.text.copyWord);
        }
        this.SetList(list);
    }

    SetEnabled(ids, enabled)
    {
        this.SetList(SetStancesEnabled(this.List(), ids, enabled));
    }

    Add()
    {
        const list = this.List();
        const base = this.config.newEntry;
        const id = UniqueStanceId(list, base.idPrefix);
        this.SetList([
            ...list,
            {
                ...structuredClone(base),
                id,
                name: this.config.text.newName,
            },
        ]);
        return id;
    }

    /** Appends a fully configured new stance or tag entry. */
    AddEntry(entry)
    {
        const list = this.List();
        this.SetList([
            ...list,
            structuredClone(entry),
        ]);
        return entry.id;
    }

    /**
     * Updates one entry in place, safely handling kind conversion (stance <-> tag)
     * and optional id rename across the whole triangle configuration.
     */
    UpdateEntry(id, changes)
    {
        const list = this.List();
        const original = list.find(entry => entry.id === id);
        if (!original)
        {
            return;
        }
        const nextId = changes.id || id;
        const kindChanged = changes.kind && changes.kind !== original.kind;
        let updatedList = kindChanged
            ? SwitchStanceKind(list, id, changes.kind)
            : list;
        updatedList = updatedList.map(entry => entry.id === id
            ? {
                ...structuredClone(changes),
                id,
                enabled: changes.enabled ?? entry.enabled,
            }
            : entry);
        this.SetList(updatedList);
        if (nextId !== id)
        {
            const renamed = RenameStanceId(this.RulesBlock(), id, nextId);
            const settings = this.Settings();
            settings[this.config.paths.rulesBlock] = renamed;
            this.store.MarkChanged(this.bundleFile);
        }
    }

    /** Bonus numbers copied from the source stance's row to every target's row. */
    CopyWeights(sourceId, targetIds)
    {
        const list = this.List();
        const keyOf = id => list.find(entry => entry.id === id)?.bonusKey;
        const targets = targetIds.map(keyOf).filter(Boolean);
        const source = keyOf(sourceId);
        if (!source)
        {
            return;
        }
        this.SetBonusRows(CopyBonusRow(this.BonusRows(), source, targets));
    }

    /** Named custom stance rulesets saved in modules.stances.settings.presets. */
    Presets()
    {
        return this.Settings()[this.config.preset.storageKey] || {};
    }

    ActivePresetId()
    {
        const id = this.Settings()[this.config.preset.activeKey];
        return id && this.Presets()[id]
            ? id
            : '';
    }

    SavePreset(name, overwriteId = '')
    {
        const { storageKey, activeKey } = this.config.preset;
        const { rulesBlock, list } = this.config.paths;
        const settings = this.Settings();
        const presets = { ...(settings[storageKey] || {}) };
        const id = overwriteId && presets[overwriteId]
            ? overwriteId
            : presetSlug(name, new Set(Object.keys(presets)), this.config.preset);
        const fallbackBlock = this.DefaultSettings()[rulesBlock];
        const currentBlock = {
            ...(fallbackBlock ? structuredClone(fallbackBlock) : {}),
            ...structuredClone(this.RulesBlock()),
            [list]: this.List(),
        };
        presets[id] = StancePresetSnapshot(
            {
                ...settings,
                [rulesBlock]: currentBlock,
            },
            name,
            fallbackBlock,
        );
        settings[storageKey] = presets;
        settings[activeKey] = id;
        this.store.MarkChanged(this.bundleFile);
        return id;
    }

    ApplyPreset(presetId)
    {
        const settings = this.Settings();
        if (!settings[this.config.preset.storageKey]?.[presetId])
        {
            return false;
        }
        const applied = ApplyStancePreset(settings, presetId);
        Object.assign(settings, applied);
        this.store.MarkChanged(this.bundleFile);
        return true;
    }

    ApplyBuiltIn(rulesetId)
    {
        const { activeKey, defaultRuleset } = this.config.preset;
        const { rulesBlock, list } = this.config.paths;
        const settings = this.Settings();
        settings.ruleset = rulesetId;
        delete settings[activeKey];
        if (rulesetId === defaultRuleset)
        {
            const defaults = this.DefaultSettings()[rulesBlock];
            if (defaults)
            {
                const entries = structuredClone(defaults[list] || []);
                settings[rulesBlock] = {
                    ...structuredClone(defaults),
                    [list]: entries,
                    ...StanceListEngineKeys(entries),
                };
            }
        }
        this.store.MarkChanged(this.bundleFile);
    }

    DeletePreset(presetId)
    {
        const { storageKey, activeKey } = this.config.preset;
        const settings = this.Settings();
        if (!settings[storageKey]?.[presetId])
        {
            return;
        }
        const remaining = { ...settings[storageKey] };
        delete remaining[presetId];
        if (Object.keys(remaining).length)
        {
            settings[storageKey] = remaining;
        }
        else
        {
            delete settings[storageKey];
        }
        if (settings[activeKey] === presetId)
        {
            delete settings[activeKey];
        }
        this.store.MarkChanged(this.bundleFile);
    }
}
