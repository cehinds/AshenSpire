// tests/checkers/enemySheetRow.mjs — the profile enemy row a sheet builds, from JSON alone.
// The sheet goes through the sheet build (rowFromSheet), then the characters module's enemy view.

import { join } from 'node:path';
import { resolveCharacterDeck } from '../../engine/kernel/gameConfig.js';
import { DEFAULT_PACK, rowFromSheet, sheetsDir } from '../../tools/character-sheets.mjs';
import { ResolveContentEntry } from '../../tools/lib/content-templates.mjs';

const TIER_PREFIX = 'tier.';
const DEFAULT_TIER = 'minion';
const SHEET_EXTENSION = '.json';
const PLAYER_BLOCK = 'player';
const NESTED_BLOCKS = Object.freeze([
    'presentation',
    'enemy',
]);

function tierOf(row)
{
    const tag = (row.tags ?? []).find(entry => entry.startsWith(TIER_PREFIX));
    return tag
        ? tag.slice(TIER_PREFIX.length)
        : DEFAULT_TIER;
}

// A templated sheet resolves as the sheet build resolves it, by its Core enemies path.
function resolvedSheet(sheet)
{
    const path = join(sheetsDir(DEFAULT_PACK), `${sheet.id}${SHEET_EXTENSION}`);
    return ResolveContentEntry(path, sheet);
}

// The characters module lifts the presentation and enemy blocks onto the row.
function flatRow(characterRow)
{
    const flat = { ...characterRow };
    for (const block of NESTED_BLOCKS)
    {
        Object.assign(flat, characterRow[block] ?? {});
        delete flat[block];
    }
    return flat;
}

function build(
    sheet,
    profile,
    settings,
)
{
    const characterRow = rowFromSheet(resolvedSheet(sheet));
    const row = flatRow(characterRow);
    row.defaultDeck = resolveCharacterDeck(
        characterRow,
        profile.content,
        profile.modules.gear,
        settings.cardPoolRules,
    );
    row.tier = tierOf(characterRow);
    if (!settings.equipment)
    {
        row.defaultRelics = [];
    }
    return row;
}

// The characters folder also holds player sheets; only an enemy sheet has no player block.
function isEnemySheet(sheet)
{
    return !Object.hasOwn(sheet, PLAYER_BLOCK);
}

export const EnemySheetRow = Object.freeze({
    IsEnemySheet: isEnemySheet,
    Build: build,
    TierOf: tierOf,
});
