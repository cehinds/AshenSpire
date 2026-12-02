import controls from './sandboxControls.json' with { type: 'json' };

const config = controls.scenario;

export function ScenarioProblem(value, available)
{
    if (!Number.isInteger(value.seed) || value.seed < 0 || value.seed > config.maxSeed)
    {
        return 'badSeed';
    }
    if (!available.classes.includes(value.classId)
        || !available.enemies.includes(value.enemyId)
        || (value.deckId && !available.decks.includes(value.deckId)))
    {
        return 'unavailable';
    }
    return null;
}

export function LoadScenarios(storage)
{
    try
    {
        const rows = JSON.parse(storage.getItem(config.storage) || '[]');
        return Array.isArray(rows)
            ? rows.filter(row => row && typeof row.id === 'string' && typeof row.name === 'string')
            : [];
    }
    catch
    {
        return [];
    }
}

export function SaveScenario(storage, rows, value)
{
    const next = rows.filter(row => row.id !== value.id);
    next.push(structuredClone(value));
    storage.setItem(config.storage, JSON.stringify(next));
    return next;
}
