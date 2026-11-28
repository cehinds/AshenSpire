// The Balance impact panel scores saved and unsaved content with the same steps as the
// combat-power report, and its compare keeps only moved rows and tier crossings.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { contentBundle } from '../src/content/index.js';
import { cardCombatPower, itemCombatPower } from '../src/content/generated/combatPower.js';
import { scoring } from '../src/content/generated/scoring.js';
import { FamilyTagIndex, ItemPropertyRules } from '../src/model/combatPowerRows.js';
import { CompareGroups } from '../tools/score-studio/contentEditor/impactCompare.js';
import {
    BuildImpactGroups,
    IMPACT_KINDS,
} from '../tools/score-studio/contentEditor/impactSubjects.js';
import { REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';

const TEXT_ENCODING = 'utf8';
const CONFIG_FOLDER = join(REPO_ROOT, 'tools/score-studio/contentEditor');
const IMPACT = readJson(join(CONFIG_FOLDER, EDITOR_CONFIG.configFiles.impact));
const CASES = readJson(join(REPO_ROOT, 'tests/fixtures/balance-impact-cases.json'));
const JSON_EXTENSION = '.json';

function readJson(path)
{
    return JSON.parse(readFileSync(path, TEXT_ENCODING));
}

function folderEntries(folder)
{
    const hidden = (name) => name.startsWith('_') || !name.endsWith(JSON_EXTENSION);
    const names = readdirSync(join(REPO_ROOT, folder)).filter((name) => !hidden(name));
    return names.map((name) => readJson(join(REPO_ROOT, folder, name)));
}

function savedContent()
{
    const content = {};
    for (const subject of IMPACT.subjects)
    {
        content[subject.id] = subject.file
            ? readJson(join(REPO_ROOT, subject.file))
            : folderEntries(subject.folder);
    }
    return content;
}

function scoringContext()
{
    return {
        scoring,
        itemRules: ItemPropertyRules(contentBundle.propertyRules),
        relicTags: FamilyTagIndex(contentBundle.tagging, [IMPACT.relics.tagFamily]),
        cache: new Map(),
    };
}

function compareEdit(edit)
{
    const before = savedContent();
    const after = structuredClone(before);
    edit(after);
    const context = scoringContext();
    return CompareGroups(
        BuildImpactGroups(IMPACT, before, context),
        BuildImpactGroups(IMPACT, after, context),
    );
}

// A pinned scoring override keeps a card's CP fixed, so the edit skips pinned cards.
function isPinned(card)
{
    return Boolean(card.scoringOverride || scoring.overrides?.[card.id]);
}

function raiseFirstDamage(cards)
{
    const card = cards.find((entry) =>
    {
        const hasEffect = (entry.effects || []).some((effect) => effect.op === CASES.editOp);
        return hasEffect && !isPinned(entry);
    });
    const effect = card.effects.find((candidate) => candidate.op === CASES.editOp);
    effect.amount += CASES.amountAdd;
    return card;
}

function groupOf(compare, id)
{
    return compare.groups.find((group) => group.id === id);
}

test('every subject names a known kind, real files and configured metrics', () =>
{
    for (const subject of IMPACT.subjects)
    {
        assert.ok(IMPACT_KINDS.includes(subject.kind), subject.id);
        assert.ok(subject.file || subject.folder, subject.id);
        for (const metric of [...subject.metrics, subject.boundary])
        {
            assert.ok(IMPACT.metrics[metric], `${subject.id}: ${metric}`);
        }
    }
    const bands = IMPACT.enemies.difficulty.bands;
    assert.ok(!('below' in bands.at(-1)), 'the last band is open-ended');
});

test('saved content scores the same CP and rank as the generated combat-power table', () =>
{
    const groups = BuildImpactGroups(IMPACT, savedContent(), scoringContext());
    const byId = new Map(groups.map((group) => [group.id, group]));
    for (const [key, row] of Object.entries(byId.get(CASES.cardSubject).rows))
    {
        const expected = cardCombatPower[key];
        assert.ok(expected, key);
        assert.deepEqual(row.values, { cp: expected.cp, rank: expected.rank }, key);
    }
    for (const [key, row] of Object.entries(byId.get(CASES.relicSubject).rows))
    {
        const expected = itemCombatPower[CASES.relicKeyPrefix + key];
        if (expected)
        {
            assert.deepEqual(row.values, { cp: expected.cp, rank: expected.rank }, key);
        }
    }
});

test('unchanged content shows no change', () =>
{
    const compare = compareEdit(() => {});
    assert.equal(compare.changedCount, 0);
    assert.deepEqual(compare.crossings, []);
});

test('raising a card effect raises its CP and lists the rank crossing', () =>
{
    let edited = null;
    const compare = compareEdit((content) =>
    {
        edited = raiseFirstDamage(content[CASES.cardSubject]);
    });
    const changed = groupOf(compare, CASES.cardSubject).changed;
    const row = changed.find((entry) => entry.key === edited.id);
    assert.ok(row.after.cp > row.before.cp);
    if (row.after.rank !== row.before.rank)
    {
        assert.ok(compare.crossings.some((crossing) => crossing.key === edited.id));
    }
});

test('an enemy card edit moves the deck CP of every enemy that plays it', () =>
{
    let edited = null;
    const compare = compareEdit((content) =>
    {
        edited = raiseFirstDamage(content[CASES.enemyCardSubject]);
    });
    const prefix = IMPACT.enemies.deckRefPrefix;
    const players = savedContent()[CASES.enemySubject].filter((enemy) =>
    {
        return (enemy.deck || []).includes(prefix + edited.id);
    });
    const moved = groupOf(compare, CASES.enemySubject).changed;
    assert.ok(players.length > 0);
    for (const enemy of players)
    {
        const row = moved.find((entry) => entry.key === enemy.id);
        assert.ok(row.after.deckCp > row.before.deckCp, enemy.id);
        assert.ok(row.after.difficulty > row.before.difficulty, enemy.id);
    }
});

test('pre-scored groups compare the same way, for changes scored outside the editor', () =>
{
    const sample = CASES.groupsCase;
    const group = (values) =>
    {
        return {
            id: sample.id,
            label: sample.label,
            metrics: sample.metrics,
            boundary: sample.boundary,
            rows: {
                [sample.key]: {
                    name: sample.name,
                    values,
                },
            },
        };
    };
    const compare = CompareGroups([group(sample.before)], [group(sample.after)]);
    assert.equal(compare.changedCount, 1);
    assert.equal(compare.crossings[0].from, sample.before.rank);
    assert.equal(compare.crossings[0].to, sample.after.rank);
});
