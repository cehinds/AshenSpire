// The hit tables the combat screen and the counter still read (SPEC §5): accuracy, evasion,
// the stance-advantage table and the target outline (src/engine/combatRounds/resolver.js).
// Cases live in tests/fixtures/hit-tables.json; expected evasion comes from the shipped table.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import {
    accuracyFor,
    evasionFor,
    parseEvasionArmor,
    parseStanceAdvantage,
    stanceBonus,
    stanceOutline,
} from '../src/engine/combatRounds/resolver.js';
import * as combatRounds from '../src/content/combatRounds.js';
import { LoadTestFixture } from './helpers/testFixture.mjs';

const FIXTURE = LoadTestFixture('hit-tables.json');
const { EVASION_ARMOR_CSV, STANCE_ADVANTAGE_CSV } = combatRounds;
const ARMOR_TABLE = parseEvasionArmor(EVASION_ARMOR_CSV);
const CARD_BONUS = new Map([[FIXTURE.evasionCard.name, FIXTURE.evasionCard.bonus]]);
const LINE_END = '\n';
const DEX_BASELINE = 1;

// A card table with the one row these tests price; the engine reads armor only.
const tables = () => ({
    armor: parseEvasionArmor(EVASION_ARMOR_CSV),
    cards: CARD_BONUS,
});

function accuracyInput(caseEntry)
{
    return {
        attrs: FIXTURE.attributes[caseEntry.attributes],
        level: caseEntry.level,
        tags: caseEntry.tags,
        accuracy: caseEntry.accuracy,
    };
}

function assertAccuracyCases(names)
{
    const cases = FIXTURE.accuracyCases.filter((caseEntry) => names.includes(caseEntry.name));
    assert.equal(
        cases.length,
        names.length,
        'every named accuracy case is in the fixture',
    );
    for (const caseEntry of cases)
    {
        assert.equal(
            accuracyFor(accuracyInput(caseEntry)),
            caseEntry.expected,
            caseEntry.name,
        );
    }
}

// base + min(DEX - 1, dexCap), never below 0, plus shield, card and flat evasion.
function expectedEvasion(input, armorTable)
{
    const armorName = input.evasionArmor ?? FIXTURE.defaultArmor;
    const row = armorTable?.get(armorName) ?? FIXTURE.builtInCloth;
    const dex = input.dex ?? input.attrs?.DEX ?? DEX_BASELINE;
    const dexTerm = Math.max(0, Math.min(dex - DEX_BASELINE, row.dexCap));
    const shield = FIXTURE.shieldBonus[input.shield] ?? 0;
    const card = input.evasionCard == null
        ? 0
        : CARD_BONUS.get(input.evasionCard);
    return row.base + dexTerm + shield + card + (input.evasion ?? 0);
}

function assertEvasionCases(cases, withTables)
{
    for (const caseEntry of cases)
    {
        const actual = withTables
            ? evasionFor(caseEntry.input, tables())
            : evasionFor(caseEntry.input);
        const armorTable = withTables
            ? ARMOR_TABLE
            : null;
        assert.equal(
            actual,
            expectedEvasion(caseEntry.input, armorTable),
            caseEntry.name,
        );
    }
}

function evasionCases(names)
{
    const cases = FIXTURE.evasionCases.filter((caseEntry) => names.includes(caseEntry.name));
    assert.equal(
        cases.length,
        names.length,
        'every named evasion case is in the fixture',
    );
    return cases;
}

function stanceKey(attacker, defender)
{
    return `${attacker}${FIXTURE.stanceKeySeparator}${defender}`;
}

function shippedCsvRows(text)
{
    const rows = text
        .split(LINE_END)
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(1);
    assert.ok(rows.length > 0, 'the shipped armour table has rows');
    return rows.map((line) => line.split(','));
}

function assertOutlineCases(table)
{
    const outline = FIXTURE.outline;
    for (const caseEntry of outline.cases)
    {
        const stage = outline[caseEntry.stage ?? 'revealedStage'];
        const target = outline[caseEntry.target ?? 'enemyTarget'];
        const aim = stanceOutline({
            card: {
                stance: caseEntry.card,
                target,
            },
            foe: {
                stance: caseEntry.foe,
            },
            stage,
            stanceTable: table,
        });
        assert.equal(
            aim,
            caseEntry.expected,
            caseEntry.name,
        );
    }
}

test('accuracyFor: level 1 Reaver STR3 DEX1 WIS1 INT1 has accuracy 5, and level 5 adds one', () =>
{
    assertAccuracyCases([
        'level 1 Reaver',
        'level 5 adds one',
        'level 4 adds nothing',
    ]);
});

test('accuracyFor: the quick tag adds 1 and the telegraphed tag takes away 2', () =>
{
    assertAccuracyCases([
        'quick tag',
        'telegraphed tag',
        'other tags add nothing',
    ]);
});

test('accuracyFor: a plain numeric accuracy still works, and an extra bonus adds to the total', () =>
{
    assertAccuracyCases([
        'plain numeric accuracy',
        'extra bonus adds to the attribute total',
        'nothing given',
    ]);
});

test('parseEvasionArmor: an empty base or dexCap cell throws, and the shipped table parses', () =>
{
    const header = FIXTURE.evasionArmorHeader;
    for (const badRow of FIXTURE.badEvasionRows)
    {
        const text = `${header}${LINE_END}${badRow.row}`;
        assert.throws(
            () => parseEvasionArmor(text),
            TypeError,
            badRow.name,
        );
    }
    const zero = FIXTURE.zeroEvasionRow;
    const zeroTable = parseEvasionArmor(`${header}${LINE_END}${zero.row}`);
    assert.equal(
        zeroTable.get(zero.armor).base,
        0,
        'a real 0 is still valid',
    );
    for (
        const [
            armor,
            base,
            dexCap,
        ] of shippedCsvRows(EVASION_ARMOR_CSV)
    )
    {
        assert.deepEqual(
            ARMOR_TABLE.get(armor),
            {
                base: Number(base),
                dexCap: Number(dexCap),
            },
            `${armor} parses to its CSV cells`,
        );
    }
});

test('evasionFor: Cloth, Leather and Plated follow base + min(DEX - 1, dexCap)', () =>
{
    assertEvasionCases(
        evasionCases([
            'Cloth DEX 1',
            'Leather DEX 3',
            'Plated caps DEX',
            'Chain caps DEX',
            'DEX 0 adds nothing',
        ]),
        true,
    );
});

test('evasionFor: Leather, DEX 3 and a buckler is evasion 3; another shield adds 0', () =>
{
    assertEvasionCases(
        evasionCases([
            'Leather DEX 3 and a buckler',
            'another shield adds 0',
        ]),
        true,
    );
});

test('evasionFor: a card adds its bonus, and an unknown card or armor throws', () =>
{
    assertEvasionCases(
        evasionCases([
            'a card adds its bonus',
            'a null card adds nothing',
        ]),
        true,
    );
    const throwing = FIXTURE.throwingEvasionCases.filter((caseEntry) => caseEntry.withTables);
    for (const caseEntry of throwing)
    {
        assert.throws(
            () => evasionFor(caseEntry.input, tables()),
            RangeError,
            caseEntry.name,
        );
    }
});

test('evasionFor: a missing dex takes attrs.DEX, and attrs.DEX alone counts as Cloth', () =>
{
    assertEvasionCases(
        evasionCases([
            'a missing dex takes attrs.DEX',
            'an explicit dex wins',
        ]),
        true,
    );
    assertEvasionCases(FIXTURE.builtInClothCases, false);
    assertEvasionCases(FIXTURE.flatEvasionCases, false);
    const throwing = FIXTURE.throwingEvasionCases.filter((caseEntry) => !caseEntry.withTables);
    for (const caseEntry of throwing)
    {
        assert.throws(
            () => evasionFor(caseEntry.input),
            RangeError,
            caseEntry.name,
        );
    }
});

test('stance-advantage table: the owner rows are present and every stance is in the tree', () =>
{
    const table = parseStanceAdvantage(STANCE_ADVANTAGE_CSV);
    for (const row of FIXTURE.ownerStanceRows)
    {
        const key = stanceKey(row.attacker, row.defender);
        assert.equal(
            table.get(key),
            row.bonus,
            row.note ?? key,
        );
    }
    const tree = new Set(FIXTURE.stanceTree);
    for (const key of table.keys())
    {
        const [attacker, defender] = key.split(FIXTURE.stanceKeySeparator);
        assert.equal(
            tree.has(attacker) && tree.has(defender),
            true,
            `unknown stance in ${key}`,
        );
    }
});

test('parseStanceAdvantage: a blank bonus defaults to 1, and a bad header throws', () =>
{
    const parse = FIXTURE.stanceParseCases;
    const table = parseStanceAdvantage(parse.text);
    for (const expected of parse.expected)
    {
        assert.equal(
            table.get(expected.key),
            expected.bonus,
            expected.note ?? expected.key,
        );
    }
    assert.throws(() => parseStanceAdvantage(parse.badHeader), TypeError);
});

test('stanceBonus and stanceOutline: green when the card wins, red when the foe wins, none when neutral or hidden', () =>
{
    const table = parseStanceAdvantage(STANCE_ADVANTAGE_CSV);
    for (const row of FIXTURE.ownerStanceRows)
    {
        assert.equal(
            stanceBonus(
                table,
                row.attacker,
                row.defender,
            ),
            row.bonus,
        );
        assert.equal(
            stanceBonus(
                null,
                row.attacker,
                row.defender,
            ),
            0,
        );
    }
    assertOutlineCases(table);
});

test('the content tables equal the CSVs in docs/alternative-combat-rounds, byte for byte', () =>
{
    const folder = fileURLToPath(new URL(FIXTURE.docsFolder, import.meta.url));
    for (const docsTable of FIXTURE.docsTables)
    {
        const docsText = readFileSync(`${folder}${docsTable.file}`, 'utf8');
        assert.equal(
            combatRounds[docsTable.name],
            docsText,
            `${docsTable.name} drifted`,
        );
    }
});
