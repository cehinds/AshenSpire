import test from 'node:test';
import assert from 'node:assert/strict';
import { FitSettingsFor } from '../src/ui/components/fitRules.js';
import { balance } from '../src/content/balance.js';
import fixture from './fixtures/fit-rules.json' with { type: 'json' };

const { attack: ATTACK, power: POWER } = fixture.cardTypes;
const shipped = balance.illustratedCard.textRules;
const [overrideTitle, specificTitle, allTitle, noneTitle] = fixture.titles;
const base = {
    ...fixture.base,
    spacing: balance.illustratedCard.rules.textBox.spacing,
};

function settingsOf(cardType, rules = fixture.rules)
{
    return FitSettingsFor(
        cardType,
        base,
        {
            ...shipped,
            inherit: fixture.inherit,
            rules,
        },
    );
}

function subset(settings, expected)
{
    return Object.fromEntries(Object.keys(expected).map((key) => [key, settings[key]]));
}

test(overrideTitle, () =>
{
    const attack = settingsOf(ATTACK);

    assert.equal(attack.mode, fixture.types.attack.mode);
    assert.equal(settingsOf(fixture.none).mode, fixture.types.attack.mode);
    assert.equal(base.mode, fixture.base.mode);
});

test(specificTitle, () =>
{
    const power = settingsOf(POWER);

    assert.deepEqual(subset(power, fixture.types.power), fixture.types.power);
});

test(allTitle, () =>
{
    const attack = settingsOf(ATTACK);

    assert.equal(attack.padding.all, fixture.types.attack.padding.all);
    assert.equal(attack.padding.top, fixture.types.attack.padding.top);
    assert.equal(attack.padding.bottom, fixture.types.attack.padding.bottom);
});

test(noneTitle, () =>
{
    assert.deepEqual(settingsOf(ATTACK, fixture.noRules), base);
});
