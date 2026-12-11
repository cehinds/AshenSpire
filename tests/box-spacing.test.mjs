import test from 'node:test';
import assert from 'node:assert/strict';
import { ResolveSpacing, SpacingOf } from '../src/ui/components/boxSpacing.js';
import { RulesTextBoxStyle } from '../src/ui/components/rulesTextBox.js';
import { balance } from '../src/content/balance.js';
import fixture from './fixtures/box-spacing.json' with { type: 'json' };

const shipped = balance.illustratedCard.rules.textBox;
const config = shipped.spacing;
const [modesTitle, inheritTitle, legacyTitle, styleTitle] = fixture.titles;

test(modesTitle, () =>
{
    for (const { stored, sides } of fixture.modes)
    {
        assert.deepEqual(ResolveSpacing(stored, config), sides, JSON.stringify(stored));
    }
});

test(inheritTitle, () =>
{
    const { global, stored, sides, axisStored, axisSides } = fixture.inherit;

    assert.deepEqual(ResolveSpacing(stored, config, global), sides);
    assert.deepEqual(ResolveSpacing(axisStored, config, global), axisSides);
});

test(legacyTitle, () =>
{
    const { textBox, sides, own, ownSides } = fixture.legacy;
    const oldSave = { spacing: config, ...textBox };
    const newSave = { spacing: config, ...own };

    assert.deepEqual(ResolveSpacing(SpacingOf(oldSave, fixture.kind.padding), config), sides);
    assert.deepEqual(ResolveSpacing(SpacingOf(newSave, fixture.kind.padding), config), ownSides);
});

test(styleTitle, () =>
{
    const { padding, margin, variables, absent } = fixture.style;
    const style = RulesTextBoxStyle({ ...shipped, padding, margin });

    for (const [name, value] of Object.entries(variables))
    {
        assert.ok(style.includes(name + fixture.separator + value), name);
    }
    for (const name of absent)
    {
        assert.ok(!style.includes(name), name);
    }
});
