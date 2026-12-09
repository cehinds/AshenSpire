import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FieldDiffers,
  ResetField,
} from '../tools/score-studio/studio/fieldReset.js';

const cases = JSON.parse(readFileSync(
  new URL('./fixtures/field-reset-cases.json', import.meta.url),
  'utf8',
));
const data = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/fieldMenuData.json', import.meta.url),
  'utf8',
));
const targets = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/contextMenuTargets.json', import.meta.url),
  'utf8',
));

for (const [name, spec] of Object.entries(cases.resets))
{
  test(`reset ${name} copies only that field back from the game card`, () =>
  {
    const def = structuredClone(cases.edited);
    assert.equal(
      FieldDiffers(
        def,
        cases.shipped,
        spec,
      ),
      true,
    );
    ResetField(
      def,
      cases.shipped,
      spec,
    );
    for (const [key, value] of Object.entries(cases.expect[name]))
    {
      if (value === null)
      {
        assert.equal(
          key in def,
          false,
          key,
        );
        continue;
      }
      assert.deepEqual(
        def[key],
        value,
        key,
      );
    }
    assert.equal(
      FieldDiffers(
        def,
        cases.shipped,
        spec,
      ),
      false,
    );
  });
}

test('a reset leaves the other fields of the card alone', () =>
{
  const def = structuredClone(cases.edited);
  ResetField(
    def,
    cases.shipped,
    cases.resets.name,
  );
  assert.equal(def.rarity, cases.edited.rarity);
  assert.equal(def.cost, cases.edited.cost);
  assert.deepEqual(def.tags, cases.edited.tags);
});

test('every field target names a list, reset and weight kind that exist', () =>
{
  const fields = targets.targets.filter(target => target.menu === 'cardField');
  assert.ok(fields.length >= 10);
  for (const target of fields)
  {
    assert.ok(!target.list || data.lists[target.list], `${target.id} list`);
    assert.ok(!target.reset || data.resets[target.reset], `${target.id} reset`);
    const kind = target.weight?.kind;
    assert.ok(!kind || ['static', 'attribute'].includes(kind) || data.weightKinds[kind], target.id);
  }
  assert.equal(data.lists.cardTypes.section, 'cardTypes');
  assert.equal(data.lists.rarities.section, 'rarities');
  assert.equal(data.lists.targets.section, 'customTags');
});
