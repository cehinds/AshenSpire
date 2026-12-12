import test from 'node:test';
import assert from 'node:assert/strict';
import { AutoScaleFor } from '../src/ui/components/fitRules.js';
import fixture from './fixtures/auto-scale-for.json' with { type: 'json' };

const [inheritTitle, overrideTitle] = fixture.titles;

function resolved(box, rules)
{
    const textBox = {
        ...box,
        fitBehaviours: fixture.behaviours,
        autoScaleWords: fixture.words,
    };
    const textRules = {
        fit: fixture.fit,
        inherit: fixture.inherit,
        targets: fixture.targets,
        rules,
    };

    return AutoScaleFor(fixture.section, fixture.cardType, '', textBox, textRules);
}

test(inheritTitle, () =>
{
    assert.equal(resolved(fixture.boxOn, []), true);
    assert.equal(resolved(fixture.boxOff, []), false);
    assert.equal(resolved(fixture.boxOff, fixture.blankRules), false);
});

test(overrideTitle, () =>
{
    assert.equal(resolved(fixture.boxOn, fixture.offRules), false);
    assert.equal(resolved(fixture.boxOff, fixture.onRules), true);
});
