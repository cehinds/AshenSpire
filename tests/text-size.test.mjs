import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CardPxOf,
    DesignPxOf,
    FitBehaviourOf,
    MigrateTextRules,
    ScaleOfSize,
} from '../src/model/textSize.js';
import fixture from './fixtures/text-size.json' with { type: 'json' };

const [designTitle, migrateTitle, keepTitle, behaviourTitle, cardTitle] = fixture.titles;
const { units } = fixture;

test(designTitle, () =>
{
    assert.ok(Math.abs(DesignPxOf(fixture.twelvePt, units) - fixture.twelvePtDesignPx)
        < fixture.toleranceDesignPx);
});

test(migrateTitle, () =>
{
    const rules = { ...fixture.ownerRules, sizeUnits: units };
    const moved = MigrateTextRules(rules, fixture.basePx);
    const before = fixture.ownerRules.rules[0].sizeScale * fixture.basePx;
    const after = DesignPxOf(moved.rules[0].sizePt, units);
    const globalAfter = DesignPxOf(moved.global.sizePt, units);

    assert.ok(Math.abs(before - after) < fixture.toleranceDesignPx);
    assert.ok(Math.abs(fixture.ownerRules.global.sizeScale * fixture.basePx - globalAfter)
        < fixture.toleranceDesignPx);
    assert.equal(moved.rules[0].sizeScale, '');
    assert.ok(Math.abs(ScaleOfSize(moved.rules[0].sizePt, units, fixture.basePx) - fixture.scale)
        < fixture.toleranceDesignPx);
});

test(keepTitle, () =>
{
    const rules = { ...fixture.ownerRules, sizeUnits: units };
    const moved = MigrateTextRules(rules, fixture.basePx);

    assert.equal(moved.rules[1].sizePt, fixture.already);
});

test(behaviourTitle, () =>
{
    const { behaviours } = fixture;

    assert.equal(FitBehaviourOf({ ...fixture.growing, fitBehaviours: behaviours }), behaviours.grow);
    assert.equal(
        FitBehaviourOf({ ...fixture.shrinking, fitBehaviours: behaviours }),
        behaviours.shrink,
    );
});

test(cardTitle, () =>
{
    assert.equal(
        Math.round(CardPxOf(fixture.twelvePt, units, fixture.cardWidthPx)),
        fixture.cardPx,
    );
});
