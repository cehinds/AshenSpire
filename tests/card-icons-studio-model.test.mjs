import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AddTagPattern,
  CanDeleteTemplate,
  DeleteTemplate,
  GetAtPath,
  MoveItem,
  MoveTagPattern,
  ParseDocument,
  RemoveTagPattern,
  SaveAsTemplate,
  SaveTemplate,
  SerializeDocument,
  SetActiveTemplate,
  SetAssignedTags,
  SetAtPath,
  SetIconHidden,
  SetIconOverride,
  SyncGroupMax,
  WorkingFor,
} from '../tools/score-studio/studio/cardIconsModel.js';
import { ReadAuthoredSetting } from '../tools/lib/gameSettings.mjs';
import { ValueText } from '../tools/score-studio/contentEditor/keyedPath.js';

const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/card-icons-model-cases.json', import.meta.url),
  'utf8',
));
const fileText = ValueText(ReadAuthoredSetting('balanceCardIconRail'));
const railDocument = ParseDocument(fileText);

const NOTE_PREFIX = '$note:';

// A path starting with $note: names a literal key of the file's note block.
function valueAt(written, path)
{
  return path.startsWith(NOTE_PREFIX)
    ? written.$note[path.slice(NOTE_PREFIX.length)]
    : GetAtPath(written, path);
}

const Ops = {
  set: (working, op) => SetAtPath(working, op.path, op.value),
  moveGroup: (working, op) => MoveItem(working.groups, op.from, op.to),
  moveTag: (working, op) => MoveTagPattern(working, op),
  addTag: (working, op) => AddTagPattern(working, op.group, op.pattern),
  removeTag: (working, op) => RemoveTagPattern(working, op.group, op.index),
  assign: (working, op) => SetAssignedTags(working, op.icon, op.tags),
  override: (working, op) => SetIconOverride(working, op.icon, op.key, op.value),
  hideIcon: (working, op) => SetIconHidden(working, op.icon, op.hidden),
};

function differingLines(before, after)
{
  const left = before.split('\n');
  const right = after.split('\n');
  const length = Math.max(left.length, right.length);
  let count = 0;
  for (let index = 0; index < length; index += 1)
  {
    count += left[index] === right[index] ? 0 : 1;
  }
  return count;
}

test('the file reads and writes back byte for byte', () =>
{
  assert.equal(SerializeDocument(railDocument), fileText);
});

for (const editCase of fixture.cases)
{
  test(`card icons edit: ${editCase.name}`, () =>
  {
    const working = WorkingFor(railDocument, editCase.template);
    for (const op of editCase.ops)
    {
      Ops[op.op](working, op);
    }
    SyncGroupMax(working, 5);
    const saved = SaveTemplate(railDocument, editCase.template, working);
    const writtenText = SerializeDocument(saved);
    const written = ParseDocument(writtenText);
    for (const [path, value] of Object.entries(editCase.document || {}))
    {
      assert.deepEqual(GetAtPath(written, path), value, path);
    }
    for (const path of editCase.absent || [])
    {
      assert.equal(valueAt(written, path), undefined, path);
    }
    for (const path of editCase.present || [])
    {
      assert.notEqual(valueAt(written, path), undefined, path);
    }
    if (editCase.changedLines !== undefined)
    {
      assert.equal(differingLines(fileText, writtenText), editCase.changedLines);
    }
  });
}

test('save as template adds a template of just the differences, with a fresh id', () =>
{
  const working = WorkingFor(railDocument, fixture.baseTemplateId);
  SetAtPath(working, 'maxIcons', 2);
  const first = SaveAsTemplate(railDocument, 'My Rail', working);
  const second = SaveAsTemplate(first.railDocument, 'My Rail', working);
  assert.deepEqual(first.railDocument.templates[first.templateId].overrides, { maxIcons: 2 });
  assert.notEqual(second.templateId, first.templateId);
  assert.equal(first.railDocument.templates[first.templateId].name, 'My Rail');
});

test('deleting a template removes it and the game falls back to the base template', () =>
{
  const used = SetActiveTemplate(railDocument, 'full');
  const deleted = DeleteTemplate(used, 'full');
  assert.equal(deleted.templates.full, undefined);
  assert.equal(deleted.activeTemplate, fixture.baseTemplateId);
  assert.equal(CanDeleteTemplate(railDocument, fixture.baseTemplateId), false);
  assert.equal(CanDeleteTemplate(railDocument, 'full'), true);
});
