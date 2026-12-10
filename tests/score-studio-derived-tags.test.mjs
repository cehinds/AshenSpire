// Derived card tags are recomputed from the card's fields. Cases are in the fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/score-studio-derived-tags.json' with { type: 'json' };

const store = new Map();
globalThis.localStorage ??= {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};
globalThis.location ??= cases.location;
await import('../tools/score-studio/studio/cardEdit.js');
const { RefreshDerivedTags, SetCardKind, CARD_TYPE_ROWS } = await import(
    '../tools/score-studio/studio/cardModel.js'
);

const { testNames } = cases;

function targetingOf(card)
{
    return card.tags.filter(tag => tag.startsWith(cases.targetingPrefix));
}

test(testNames.defendSelf, () =>
{
    const card = structuredClone(cases.smashCopy);
    RefreshDerivedTags(card);
    assert.deepEqual(targetingOf(card), cases.selfTags);
    cases.staleTags.forEach(tag => assert.ok(!card.tags.includes(tag)));
});

test(testNames.selfSpellings, () =>
{
    const guardRow = CARD_TYPE_ROWS.find(row =>
        row.baseType === cases.guardBaseType && row.maneuver
    );
    const expected = [
        ...cases.guardTags,
        `${cases.maneuverPrefix}${guardRow.maneuver}`,
    ];
    for (const target of cases.blockTargets)
    {
        const card = structuredClone(cases.attackCopy);
        card.cardType = guardRow.id;
        if (target)
        {
            card.effects[0].target = target;
        }
        RefreshDerivedTags(card);
        assert.deepEqual([...card.tags].sort(), expected.sort());
    }
});

test(testNames.kindDefault, () =>
{
    const card = structuredClone(cases.blankSkill);
    SetCardKind(card, cases.attackKind);
    assert.deepEqual(targetingOf(card).sort(), [...cases.singleTags].sort());
});

test(testNames.keepsFreshTags, () =>
{
    const card = structuredClone(cases.smashCopy);
    RefreshDerivedTags(card);
    const once = structuredClone(card);
    RefreshDerivedTags(card);
    assert.deepEqual(card, once);
});

test(testNames.classification, () =>
{
    const card = structuredClone(cases.smashCopy);
    RefreshDerivedTags(card);
    assert.ok(card.tags.includes(cases.classificationTag));
});
