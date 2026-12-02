import controls from './sandboxControls.json' with { type: 'json' };

const config = controls.scenario;

export function ScenarioProblem(value, available)
{
    if (!Number.isInteger(value.seed) || value.seed < 0 || value.seed > config.maxSeed)
    {
        return config.tokens.badSeed;
    }
    if (!available.classes.includes(value.classId)
        || !available.enemies.includes(value.enemyId)
        || (value.deckId && !available.decks.includes(value.deckId)))
    {
        return config.tokens.unavailable;
    }
    return null;
}

export function LoadScenarios(storage)
{
    try
    {
        const rows = JSON.parse(storage.getItem(config.storage) || config.tokens.emptyList);
        return Array.isArray(rows)
            ? rows.filter(row => row && typeof row.id === config.tokens.string && typeof row.name === config.tokens.string)
            : [];
    }
    catch
    {
        return [];
    }
}

export function UpsertScenario(rows, value)
{
    const next = rows.filter(row => row.id !== value.id);
    next.push(structuredClone(value));
    return next;
}

export function SaveScenario(storage, rows, value)
{
    const next = UpsertScenario(rows, value);
    storage.setItem(config.storage, JSON.stringify(next));
    return next;
}

export function ScenarioFile(rows)
{
    return { kind: config.transfer.kind, version: config.transfer.version, scenarios: rows };
}

export function ParseScenarioFile(value)
{
    const data = JSON.parse(value);
    if (data?.kind !== config.transfer.kind || data.version !== config.transfer.version
        || !Array.isArray(data.scenarios) || data.scenarios.length > config.transfer.maxEntries)
    {
        throw new Error(config.transfer.kind);
    }
    for (const row of data.scenarios)
    {
        const fields = [row.id, row.name, row.classId, row.enemyId, row.deckId];
        if (!fields.every(value => typeof value === controls.scenario.valueType)
            || !row.id || !row.name || !Number.isInteger(row.seed)
            || row.seed < 0 || row.seed > config.maxSeed)
        {
            throw new Error(config.transfer.kind);
        }
    }
    return structuredClone(data.scenarios);
}
