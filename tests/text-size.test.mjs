import test from 'node:test';
import assert from 'node:assert/strict';
import {
    AutoScaleOf,
    CardPxOf,
    DesignPxOf,
    FitBehaviourOf,
    MigrateTextRules,
    ScaledSize,
    ScaleOfSize,
} from '../src/model/textSize.js';
import fixture from './fixtures/text-size.json' with { type: 'json' };

const [
    designTitle,
    migrateTitle,
    keepTitle,
    behaviourTitle,
    cardTitle,
    scaledTitle,
    autoTitle,
] = fixture.titles;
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
    const [ability, reminder, kept] = moved.rules;
    const wanted = (scale) => scale * fixture.basePx;

    assert.equal(ability.sizePt, fixture.expectedPt.ability);
    assert.equal(reminder.sizePt, fixture.expectedPt.reminder);
    assert.equal(moved.global.sizePt, fixture.expectedPt.global);
    assert.equal(ability.sizeScale, '');
    assert.ok(Math.abs(wanted(fixture.scale) - DesignPxOf(ability.sizePt, units))
        < fixture.toleranceDesignPx);
    assert.equal(kept.sizePt, fixture.already);
});

test(keepTitle, () =>
{
    const rules = { ...fixture.ownerRules, sizeUnits: units };
    const moved = MigrateTextRules(rules, fixture.basePx);
    const again = MigrateTextRules(moved, fixture.basePx);
    const authored = ScaleOfSize(moved.rules[0].sizePt, units, fixture.authoredBasePx);

    assert.deepEqual(again, moved);
    assert.ok(Math.abs(authored * fixture.authoredBasePx
        - DesignPxOf(moved.rules[0].sizePt, units)) < fixture.toleranceDesignPx);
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

test(scaledTitle, () =>
{
    const { scaled } = fixture;

    assert.equal(ScaledSize(scaled.size, scaled.factor, units), scaled.expected);
    assert.equal(
        ScaledSize(scaled.small.size, scaled.small.factor, units),
        scaled.small.expected,
    );
});

test(autoTitle, () =>
{
    const { behaviours } = fixture;
    const off = { ...fixture.autoOff, fitBehaviours: behaviours };
    const on = { ...fixture.autoOn, fitBehaviours: behaviours };

    assert.equal(FitBehaviourOf(off), behaviours.fixed);
    assert.equal(AutoScaleOf(off), false);
    assert.equal(FitBehaviourOf(on), behaviours.shrink);
    assert.equal(AutoScaleOf(on), true);
});
