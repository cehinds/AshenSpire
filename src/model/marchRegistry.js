import { rogueTrail } from './effectConfig.js';
import { GearTypeRow, GearTypeDefaultsEnabled } from './gearEffects.js';
import { MarchRun } from './marches.js';
import registryKeys from './marchRegistry.json' with { type: 'json' };

const rules = rogueTrail.campaign;

// Count type and item bonuses together. Hand occupancy is a slot rule.
export function MarchPiece(piece, catalog)
{
    if (piece.marchRarity) return piece;
    const armor = piece.kind === registryKeys.armorKind;
    const key = piece.gearId || piece.id;
    const item = catalog.find(row => (row.kind === registryKeys.armorKind) === armor &&
        (row.source?.id || row.id) === key && (!row.classes || row.classes.includes(piece.classId)));
    const count = rules.rarities[item?.rarity];
    if (!count) return piece;
    const type = GearTypeRow(piece)?.mods || [];
    const entries = [...(piece.mods || []), ...type];
    const structural = entries.filter(raw => raw.startsWith(registryKeys.twoHandedPrefix));
    const choices = [...entries, ...rules.spare].filter(raw => !structural.includes(raw));
    const modifiers = new Map();
    for (const mod of choices)
    {
        const field = mod.split(registryKeys.modSeparator)[0];
        if (!modifiers.has(field)) modifiers.set(field, mod);
        if (modifiers.size === count) break;
    }
    const mods = [...new Set(structural), ...modifiers.values()];
    const base = mods.filter(mod => type.includes(mod) && !piece.mods?.includes(mod));
    return { ...piece, marchRarity: item.rarity, marchTypeCount: base.length,
        mods: [...base, ...mods.filter(mod => !base.includes(mod))] };
}

function overlay(table, rows)
{
    const changes = new Map(rows.map(row => [row.id, row]));
    return {
        ...table,
        get: id => changes.get(id) ?? table.get(id),
        all: () => table.all().map(row => changes.get(row.id) ?? row),
    };
}

export function MarchRegistry(base, run, roadArt)
{
    if (!MarchRun(run)) return base;
    const equipment = { ...base.equipment };
    if (GearTypeDefaultsEnabled(run))
    {
        for (const slot of registryKeys.equipmentSlots)
        {
            equipment[slot] = equipment[slot].map(row => MarchPiece(row, run.gameProfile.content.gear));
        }
    }
    const actors = [];
    for (const [id, firstMove] of Object.entries(rules.lead))
    {
        if (!base.enemies.has(id)) continue;
        const actor = base.enemies.get(id);
        if (actor.moves[firstMove]) actors.push({ ...actor, firstMove });
    }
    return { ...base, equipment, roadArt, enemies: overlay(base.enemies, actors) };
}

// Encounter pools define each enemy's stature. Attach guests only to the
// selected fight so they retain their own pool, including after a reload.
export function MarchEncounter(registries, run, id)
{
    const room = registries.encounters.get(id);
    if (!MarchRun(run)) return room;
    const variant = rules.variants[id];
    if (!variant || !registries.enemies.has(variant.partner)) return room;
    if (room.enemies.length !== 1 || room.enemies[0] !== variant.actor) return room;
    return { ...room, enemies: [variant.actor, variant.partner] };
}

// Keep the standard moves in other rooms. Rebuild the same variant on resume.
export function MarchFight(base, encounter)
{
    const spec = rules.variants[encounter.id];
    if (!spec || !encounter.enemies.includes(spec.partner)) return { ...base };
    const enemy = structuredClone(base.enemies.get(spec.actor));
    for (const [key, values] of Object.entries(spec.moves))
    {
        if (!enemy.moves[key]) continue;
        Object.assign(enemy.moves[key], values);
        if (enemy.moves[key].damage === null) delete enemy.moves[key].damage;
    }
    enemy.firstMove = spec.opener;
    enemy.name = rules.titles[spec.actor];
    return { ...base, enemies: overlay(base.enemies, [enemy]) };
}
