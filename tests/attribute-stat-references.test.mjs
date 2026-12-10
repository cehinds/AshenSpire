// What names a stat across the game's content, and the save check built on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    cpSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
} from 'node:path';
import fixture from './fixtures/attribute-stat-references.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import {
    GetPathBundleMap,
    PATH_BUNDLE_KEYS,
} from '../src/model/pathRegistry.js';
import { SaveAttributeStudioConfig } from '../tools/attribute-migrate.mjs';
import { AttributeSaveProblems } from '../tools/score-studio/studio/attributeSaveProblems.js';
import { StatReferencesInContent } from '../tools/score-studio/studio/attributeStatReferences.js';
import {
    WithStatAdded,
    WithStatRemoved,
} from '../tools/score-studio/studio/attributeStatEdit.js';

const REPO_ROOT = dirname(import.meta.dirname);
const studioPaths = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeStudio);
const featurePaths = GetPathBundleMap(PATH_BUNDLE_KEYS.attributeFeatureSwitches);
const statId = fixture.newStat.id;

function tableWithStat()
{
    return WithStatAdded({
        table: contentBundle.derivedStatRules,
        fields: fixture.newStat,
    });
}

function isNumberAmount(effect)
{
    return typeof effect.amount === fixture.numberType;
}

function firstDamageEffect(cards)
{
    const card = cards.find(candidate => candidate.effects?.some(isNumberAmount));
    return {
        card,
        effect: card.effects.find(isNumberAmount),
    };
}

function useStat(effect)
{
    effect.amount = structuredClone(fixture.statOfSource);
    effect.if = structuredClone(fixture.statSource);
}

function bundleUsingStat()
{
    const cards = structuredClone(contentBundle.cards);
    const { card, effect } = firstDamageEffect(cards);
    useStat(effect);
    return {
        bundle: {
            ...contentBundle,
            cards,
            derivedStatRules: tableWithStat(),
        },
        cardId: card.id,
    };
}

test(fixture.names.found, () =>
{
    const { bundle, cardId } = bundleUsingStat();
    const found = StatReferencesInContent({
        statId,
        bundle,
        table: WithStatRemoved({
            table: bundle.derivedStatRules,
            statId,
        }),
    });
    const expected = fixture.expected.map(row => (
        {
            ...row,
            owner: row.owner.replace(fixture.cardToken, cardId),
        }
    ));
    assert.deepEqual(found, expected);
});

test(fixture.names.unused, () =>
{
    const { bundle } = bundleUsingStat();
    assert.deepEqual(StatReferencesInContent({
        statId: fixture.unusedId,
        bundle,
        table: bundle.derivedStatRules,
    }), []);
});

test(fixture.names.saveCheck, () =>
{
    const { bundle, cardId } = bundleUsingStat();
    const problems = AttributeSaveProblems({
        derivedStatRules: contentBundle.derivedStatRules,
        attributes: contentBundle.attributes,
        content: bundle,
    });
    assert.ok(problems.some(problem => problem.path.includes(cardId)));
    assert.ok(problems.some(problem => problem.msg.includes(statId)));
});

test(fixture.names.saveOk, () =>
{
    const { bundle } = bundleUsingStat();
    const problems = AttributeSaveProblems({
        derivedStatRules: bundle.derivedStatRules,
        attributes: contentBundle.attributes,
        content: bundle,
    });
    assert.deepEqual(problems, []);
});

function withRoot(run)
{
    const root = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    [...Object.values(studioPaths), ...Object.values(featurePaths)].forEach(relPath =>
    {
        const target = join(root, relPath);
        mkdirSync(dirname(target), { recursive: true });
        cpSync(join(REPO_ROOT, relPath), target);
    });
    try
    {
        run(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

test(fixture.names.server, () =>
{
    const { effect } = firstDamageEffect(contentBundle.cards);
    const saved = {
        amount: effect.amount,
        if: effect.if,
    };
    useStat(effect);
    try
    {
        withRoot(root =>
        {
            const rulesPath = studioPaths.derivedStatRules;
            const before = readFileSync(join(root, rulesPath), fixture.encoding);
            assert.throws(
                () => SaveAttributeStudioConfig(
                    root,
                    { derivedStatRules: contentBundle.derivedStatRules },
                    { rebuild: false },
                ),
                new RegExp(statId),
            );
            assert.equal(readFileSync(join(root, rulesPath), fixture.encoding), before);
        });
    }
    finally
    {
        effect.amount = saved.amount;
        if (saved.if === undefined)
        {
            delete effect.if;
        }
        else
        {
            effect.if = saved.if;
        }
    }
});
