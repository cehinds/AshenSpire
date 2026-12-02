import test from 'node:test';
import assert from 'node:assert/strict';
import { DuplicateCollectionRow, MoveCollectionRow } from '../tools/score-studio/contentEditor/collectionRows.js';

test('collection rows keep duplicate references and unknown fields through duplicate and reorder', () =>
{
    const rows = [{ enemies: ['hound', 'hound'], extra: { value: 4 } }, { id: 'other' }];
    DuplicateCollectionRow(rows, 0);
    rows[1].extra.value = 8;
    assert.equal(rows[0].extra.value, 4);
    MoveCollectionRow(rows, 1, 2);
    assert.deepEqual(rows[2], { enemies: ['hound', 'hound'], extra: { value: 8 } });
    MoveCollectionRow(rows, -1, 0);
    assert.equal(rows.length, 3);
});
