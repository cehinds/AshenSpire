// The card half of a Studio Save: merge by id into the game's card file, refuse ids outside
// its namespaces, and put the build outputs back when a rebuild step fails.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    MergePackCards,
    MergedPackCardsText,
    MergedResourceVariantsText,
    PackCardDataProblem,
    PackCardsBuildSteps,
    PackResourceVariantsPath,
    RebuildFromPackCards,
} from '../tools/score-studio-pack-cards.mjs';
import { StudioPackCardsPath } from '../tools/score-studio/studioSaveFiles.js';
import { ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE_NAME = 'score-studio-pack-cards.json';
const TEXT_ENCODING = 'utf8';
const LINE_BREAK = '\n';

const cases = ReadTestFixture(FIXTURE_NAME);
const { build, merge, strikeId, newId } = cases;
const packPath = fileURLToPath(new URL(`../${StudioPackCardsPath}`, import.meta.url));
const packText = readFileSync(packPath, TEXT_ENCODING);
const packCards = JSON.parse(packText);

// A card as it sits in the file: one array level deep.
function cardText(card)
{
    const indent = ' '.repeat(cases.jsonIndent);
    return JSON.stringify(card, null, cases.jsonIndent)
        .split(LINE_BREAK)
        .map((line) => `${indent}${line}`)
        .join(LINE_BREAK);
}

function cardChange(id, set = {}, unset = [])
{
    return {
        id,
        set,
        unset,
    };
}

function saveData(cards, removedCardIds = [])
{
    return {
        cards,
        removedCardIds,
    };
}

function mergeEditData(removedId)
{
    return saveData(
        [
            cardChange(strikeId, merge.strikeSet, [merge.strikeUnset]),
            cardChange(newId, merge.newCardSet),
        ],
        [removedId],
    );
}

test('pack cards: a merge changes the edited card only; every other card keeps its bytes', () =>
{
    const removedId = packCards.at(-1).id;
    const data = mergeEditData(removedId);
    const mergedText = MergedPackCardsText(packText, data);
    const merged = JSON.parse(mergedText);
    const strike = merged.find((card) => card.id === strikeId);
    const original = packCards.find((card) => card.id === strikeId);
    assert.equal(strike.name, merge.strikeSet.name);
    assert.equal(merge.strikeUnset in strike, false);
    const keptOrder = Object.keys(original).filter((key) => key !== merge.strikeUnset);
    assert.deepEqual(Object.keys(strike), keptOrder, 'key order is kept');
    assert.deepEqual(merged.at(-1), {
        id: newId,
        ...merge.newCardSet,
    });
    assert.equal(merged.some((card) => card.id === removedId), false);
    const untouched = packCards.filter((card) => card.id !== strikeId && card.id !== removedId);
    for (const card of untouched)
    {
        assert.ok(mergedText.includes(cardText(card)), `${card.id} keeps its bytes`);
    }
});

test('pack cards: no change gives back the same bytes', () =>
{
    assert.equal(MergedPackCardsText(packText, saveData([])), packText);
});

test('pack cards: ids outside core. and custom., private keys and bad shapes are refused', () =>
{
    for (const data of cases.refusedData)
    {
        assert.ok(PackCardDataProblem(data), JSON.stringify(data));
    }
    assert.equal(PackCardDataProblem(saveData([cardChange(strikeId)])), null);
});

test('pack cards: a new card without a name is refused', () =>
{
    const data = saveData([cardChange(newId)]);
    assert.throws(() => MergedPackCardsText(packText, data), new RegExp(cases.missingNameError));
});

function withTempRoot(run)
{
    const root = mkdtempSync(join(tmpdir(), cases.tempPrefix));
    try
    {
        return run(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

function put(root, relativePath, text)
{
    const target = join(root, relativePath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
}

// A build step that rewrites every output, then fails on the last step.
function failingAtLastStep(root)
{
    return (step) =>
    {
        put(root, build.generatedFile, build.generatedAfter);
        put(root, build.strayGeneratedFile, build.strayText);
        put(root, build.lockFile, build.lockAfter);
        if (step === PackCardsBuildSteps.at(-1))
        {
            throw new Error(build.failure);
        }
    };
}

test('pack cards: the build runs every step in order and a failed step restores the outputs', () =>
{
    withTempRoot((root) =>
    {
        const pathOf = (relativePath) => join(root, relativePath);
        put(root, build.generatedFile, build.generatedBefore);
        put(root, build.lockFile, build.lockBefore);
        const ran = [];
        const rebuilt = RebuildFromPackCards(pathOf, (step) => ran.push(step));
        assert.deepEqual(ran, PackCardsBuildSteps);
        assert.equal(rebuilt.length, PackCardsBuildSteps.length);
        assert.throws(
            () => RebuildFromPackCards(pathOf, failingAtLastStep(root)),
            new RegExp(build.failure),
        );
        const generated = readFileSync(pathOf(build.generatedFile), TEXT_ENCODING);
        assert.equal(generated, build.generatedBefore);
        assert.equal(readFileSync(pathOf(build.lockFile), TEXT_ENCODING), build.lockBefore);
        assert.equal(existsSync(pathOf(build.strayGeneratedFile)), false);
    });
});

function refusedSchemaData()
{
    const notANumber = cases.notANumberFields.map((field) => ({ [field]: Number.NaN }));
    const sets = [
        ...cases.refusedSets,
        ...notANumber,
    ];
    const setChanges = sets.map((set) => saveData([cardChange(strikeId, set)]));
    const unsetChanges = cases.refusedUnsets.map((unset) =>
        saveData([cardChange(strikeId, {}, unset)])
    );
    return [
        ...setChanges,
        ...unsetChanges,
    ];
}

test('pack cards: set values are type-checked against the card schema', () =>
{
    for (const data of refusedSchemaData())
    {
        assert.ok(PackCardDataProblem(data), JSON.stringify(data.cards[0]));
    }
    for (const card of packCards)
    {
        const { id, ...set } = card;
        const data = saveData([cardChange(id, set)]);
        assert.equal(PackCardDataProblem(data), null, `${id} as authored passes`);
    }
});

test('pack cards: resourceVariants syncs added, re-priced, and removed cards only', () =>
{
    const variantsPath = fileURLToPath(
        new URL(`../${PackResourceVariantsPath}`, import.meta.url),
    );
    const variantsText = readFileSync(variantsPath, TEXT_ENCODING);
    const before = JSON.parse(variantsText);
    const { newCard, repriceSet } = cases.variants;
    const keptId = strikeId;
    const otherIds = packCards
        .map((card) => card.id)
        .filter((id) => id !== keptId && id in before);
    const [repricedId, removedId] = otherIds;
    const data = saveData(
        [
            cardChange(keptId, merge.strikeSet),
            cardChange(repricedId, repriceSet),
            cardChange(newId, newCard),
        ],
        [removedId],
    );
    const mergedCards = MergePackCards(packCards, data);
    const afterText = MergedResourceVariantsText(variantsText, mergedCards, data);
    const after = JSON.parse(afterText);
    assert.deepEqual(after[keptId], before[keptId]);
    assert.deepEqual(after[repricedId], cases.variants.expectedRepriced);
    assert.deepEqual(after[newId], cases.variants.expectedNew);
    assert.equal(removedId in after, false);
    assert.equal(
        MergedResourceVariantsText(variantsText, packCards, saveData([])),
        variantsText,
    );
});
