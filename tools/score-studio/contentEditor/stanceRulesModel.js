// The stance list of the Core bundle and the bonus rows behind it, read from and written to the
// open files of the store. Saving rewrites the engine keys the list derives (src/model/stanceList.js).
import {
    CopyBonusRow,
    DuplicateStance,
    RemoveStances,
    SetStancesEnabled,
    StanceListEngineKeys,
    StanceRulesProblems,
    UniqueStanceId,
} from '../../../src/model/stanceList.js';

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

    Triangle()
    {
        return pathObject(this.Settings(), [this.config.paths.triangle]);
    }

    /** The list the game plays: the bundle's own, else the module default. */
    List()
    {
        const { triangle, list } = this.config.paths;
        const own = this.Settings()[triangle]?.[list];
        const fallback = readPath(this.store.Root(this.config.files.defaults), [
            triangle,
            list,
        ]);
        return structuredClone(own ?? fallback ?? []);
    }

    /** Writes the list and every engine key it derives; the files count as changed. */
    SetList(list)
    {
        const triangle = this.Triangle();
        triangle[this.config.paths.list] = list;
        Object.assign(triangle, StanceListEngineKeys(list));
        this.store.MarkChanged(this.bundleFile);
    }

    // The list as shown plus the bundle's other triangle keys, so reads and predictions are checked.
    Problems(list)
    {
        return StanceRulesProblems({
            ...this.Triangle(),
            stances: list,
        });
    }

    BonusRows()
    {
        return readPath(this.store.Root(this.config.files.bonuses), this.config.paths.bonuses) || {};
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

    /** One entry changed in place (the modal's fields). */
    UpdateEntry(id, changes)
    {
        const list = this.List().map(entry => entry.id === id
            ? {
                ...entry,
                ...changes,
            }
            : entry);
        this.SetList(list);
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
}
