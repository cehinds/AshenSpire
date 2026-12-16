import { rogueTrail as road } from './effectConfig.js';
import marchKeys from './marches.json' with { type: 'json' };

const config = road.campaign;
const tables = new WeakMap();
export const MarchCardsKey = marchKeys.cardsContentKey;

export function MarchProfile(profile)
{
    return config.enabled && profile?.id === config.profile &&
        profile.modules?.rewards?.mode === marchKeys.configuredMode &&
        profile.modules.cards?.mode === marchKeys.configuredMode;
}

export function MarchRun(run)
{
    return MarchProfile(run?.gameProfile) && run.marchVersion === config.version;
}

// Build fresh card rows, leaving the saved profile and its content hash intact.
export function MarchCards(profile, rows)
{
    if (!MarchProfile(profile) || !rows?.length || !profile.modules.resources?.include?.includes(marchKeys.staminaResource)) return rows;
    if (tables.has(rows)) return tables.get(rows);
    const additions = [];
    for (const spec of [...road.cards, ...road.heroCards])
    {
        if (rows.some(card => card.id === spec.id)) continue;
        const template = rows.find(card => card.id === road.rules.templates[spec.type]);
        if (!template) continue;
        const shared = config.shared.includes(spec.id);
        const hero = shared ? marchKeys.sharedClass : spec.class;
        const allowedClasses = shared ? Object.keys(config.deckPower) : [hero];
        additions.push(Object.freeze({
            ...template, ...spec, class: hero, allowedClasses, staminaCost: spec.cost,
            tags: [...new Set([...(spec.tags ?? template.tags), ...template.tags.filter(tag => tag.startsWith(marchKeys.classificationPrefix))])],
            flavor: road.rules.title,
        }));
    }
    const result = Object.freeze([...rows, ...additions]);
    tables.set(rows, result);
    return result;
}

export function StartMarch(run, registries)
{
    if (!MarchProfile(run.gameProfile)) return;
    run.marchVersion = config.version;
    const cardId = config.deckPower[run.class];
    if (!cardId || !registries.cards.has(cardId) || !Array.isArray(run.sideboard)) return;
    if ([...run.deck, ...run.sideboard].some(ref => ref.cardId === cardId)) return;
    run.sideboard.push({ cardId, instanceId: road.rules.prefix + run.class, upgraded: false });
}
