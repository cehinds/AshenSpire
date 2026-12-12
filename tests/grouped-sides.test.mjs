import test from 'node:test';
import assert from 'node:assert/strict';
import { ResolveSpacing, SpacingOf } from '../src/ui/components/boxSpacing.js';
import { RulesTextBoxStyle } from '../src/ui/components/rulesTextBox.js';
import {
    EffectiveSides,
    HasOverrides,
    HeaderOf,
    NormalizeGrouped,
    SetAllSides,
    SetOneSide,
} from '../src/model/groupedSides.js';
import { balance } from '../src/content/balance.js';
import fixture from './fixtures/grouped-sides.json' with { type: 'json' };

const shipped = balance.illustratedCard.rules.textBox;
const config = shipped.spacing;
const [
    modesTitle,
    inheritTitle,
    legacyTitle,
    styleTitle,
    headerTitle,
    childTitle,
    mixedTitle,
    blankTitle,
    migrateTitle,
] = fixture.titles;
const { keys } = fixture;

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

test(headerTitle, () =>
{
    const { start, typed, cleared } = fixture.header;

    assert.deepEqual(SetAllSides(start, keys, typed), cleared);
    assert.equal(HasOverrides(cleared, keys), false);
});

test(childTitle, () =>
{
    const { start, side, typed, after, effective } = fixture.child;
    const next = SetOneSide(start, side, typed);

    assert.deepEqual(next, after);
    assert.deepEqual(EffectiveSides(next, keys), effective);
    assert.equal(HasOverrides(next, keys), fixture.child.hasOverrides);
    assert.equal(HasOverrides(start, keys), fixture.child.noOverrides);
});

test(mixedTitle, () =>
{
    const { grouped, header, same, sameHeader } = fixture.mixed;

    assert.deepEqual(HeaderOf(grouped, keys), header);
    assert.deepEqual(HeaderOf(same, keys), sameHeader);
});

test(blankTitle, () =>
{
    const { grouped, effective } = fixture.inherit2;

    assert.deepEqual(EffectiveSides(grouped, keys), effective);
});

test(migrateTitle, () =>
{
    for (const { old, migrated } of fixture.migrate)
    {
        assert.deepEqual(NormalizeGrouped(old, keys), migrated, JSON.stringify(old));
    }
});

