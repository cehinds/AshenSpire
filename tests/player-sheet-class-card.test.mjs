// A player sheet's own modifiers and triggers reach its characters.json row, so the class
// carrier mounts them in battle. Cases are in the fixture; the pack is a temp copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    cpSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fixture from './fixtures/player-sheet-class-card.json' with { type: 'json' };
import {
    DEFAULT_PACK,
    check,
    extract,
    write,
} from '../tools/character-sheets.mjs';
import { classCarrier } from '../src/engine/properties.js';

const PACK_FILES = [
    'characters.json',
    'enemyCards.json',
    'gear.json',
    'enemyRelics.json',
    'cards.json',
    'cardPools.json',
];
const SHEET_FOLDER = 'characters';
const TEXT = 'utf8';
const INDENT = 2;
const OWNER_KEY = 'player';

function clonePack()
{
    const dir = mkdtempSync(join(tmpdir(), 'player-sheet-class-card-'));
    for (const file of PACK_FILES)
    {
        cpSync(join(DEFAULT_PACK, file), join(dir, file));
    }
    cpSync(
        join(DEFAULT_PACK, SHEET_FOLDER),
        join(dir, SHEET_FOLDER),
        { recursive: true },
    );
    return dir;
}

function sheetPath(dir)
{
    return join(dir, SHEET_FOLDER, `${fixture.classId}.json`);
}

function editSheet(dir, change)
{
    const sheet = JSON.parse(readFileSync(sheetPath(dir), TEXT));
    change(sheet);
    writeFileSync(sheetPath(dir), `${JSON.stringify(sheet, null, INDENT)}\n`);
}

function rowOf(dir)
{
    const rows = JSON.parse(readFileSync(join(dir, 'characters.json'), TEXT));
    return rows.find((row) => row.id === fixture.classId);
}

function withClassCard(dir)
{
    editSheet(dir, (sheet) =>
    {
        sheet.modifiers = fixture.modifiers;
        sheet.triggers = fixture.triggers;
    });
}

test('a sheet\'s modifiers and triggers are written to its row', () =>
{
    const dir = clonePack();
    try
    {
        withClassCard(dir);
        assert.deepEqual(write(dir).problems, []);
        assert.deepEqual(rowOf(dir).modifiers, fixture.modifiers);
        assert.deepEqual(rowOf(dir).triggers, fixture.triggers);
        assert.deepEqual(check(dir), []);
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('a row\'s modifiers and triggers come back into its sheet', () =>
{
    const dir = clonePack();
    try
    {
        withClassCard(dir);
        write(dir);
        rmSync(join(dir, SHEET_FOLDER), { recursive: true });
        extract(dir);
        const sheet = JSON.parse(readFileSync(sheetPath(dir), TEXT));
        assert.deepEqual(sheet.modifiers, fixture.modifiers);
        assert.deepEqual(sheet.triggers, fixture.triggers);
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('a modifiers key that is not a list is refused', () =>
{
    const dir = clonePack();
    try
    {
        editSheet(dir, (sheet) =>
        {
            sheet.modifiers = fixture.notAList.modifiers;
        });
        assert.match(check(dir).join('\n'), /"modifiers" must be a list/);
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('the class carrier mounts the sheet\'s modifiers and triggers', () =>
{
    const registries = {
        classes: { get: () => fixture.registries.classes.def },
        gameProfile: {
            modules: {},
            content: {
                characters: [
                    {
                        id: fixture.classId,
                        modifiers: fixture.modifiers,
                        triggers: fixture.triggers,
                    },
                ],
            },
        },
    };
    const carrier = classCarrier(
        registries,
        fixture.classId,
        OWNER_KEY,
    );
    assert.deepEqual(carrier.modifiers, fixture.modifiers);
    assert.deepEqual(carrier.triggers, fixture.triggers);
});
