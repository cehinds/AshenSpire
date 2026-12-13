import { ScoringDiffKeys } from '../../../weightsStaging.js';
import { ProfileValues, UpdateWeights } from './weights.js';
import table from './balance.json' with { type: 'json' };

function load(storage)
{
    try
    {
        const text = storage.getItem(table.profileKey);
        const profiles = text === null
            ? []
            : JSON.parse(text);
        if (Array.isArray(profiles) && profiles.every(validProfile))
        {
            return profiles;
        }
    }
    catch
    {
        throw new Error(table.words.noStorage);
    }
    throw new Error(table.words.badProfile);
}

function validProfile(profile)
{
    return typeof profile?.name === typeof '' && profile.name.trim()
        && Array.isArray(profile.values) && profile.values.length
        && profile.values.every(edit =>
            typeof edit?.id === typeof '' && Number.isFinite(edit.value)
        );
}

function store(storage, profiles)
{
    try
    {
        storage.setItem(table.profileKey, JSON.stringify(profiles));
    }
    catch
    {
        throw new Error(table.words.storage);
    }
}

/**
 * Stores a named collection of typed weights, never a game snapshot or executable formulas.
 * @param {Storage} storage Browser storage for this origin.
 * @returns {object} Profile list, save, remove and load commands.
 */
export function ProfileStore(storage)
{
    return {
        list: () => load(storage),
        save(name, scoring)
        {
            const profiles = load(storage);
            const key = name.trim();
            const exists = profiles.some(row => row.name.toLowerCase() === key.toLowerCase());
            if (!key || exists)
            {
                throw new Error(table.words.missing);
            }
            const entry = { name: key, values: ProfileValues(scoring) };
            store(storage, [entry, ...profiles]);
        },
        remove(name)
        {
            const profiles = load(storage).filter(row => row.name !== name);
            store(storage, profiles);
        },
        stage: (scoring, profile) => UpdateWeights(scoring, profile.values),
    };
}

/**
 * Extracts scoring-specific changes from the active Studio undo chain.
 * @param {object} source Current undo entries, saved baseline and applied table.
 * @returns {Array} Weight snapshots newest first, without copying card or asset data.
 */
export function BalanceHistory(source)
{
    const entries = [];
    let current = source.applied;
    for (let index = source.history.length - 1; index >= 0; index--)
    {
        const before = JSON.parse(source.history[index]).scoring;
        if (before)
        {
            const changes = ScoringDiffKeys(before, current);
            if (changes.length)
            {
                entries.push({
                    steps: source.history.length - index,
                    changes,
                    before,
                    after: current,
                });
            }
            current = before;
        }
    }
    return entries;
}
