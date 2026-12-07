import test from 'node:test';
import assert from 'node:assert/strict';
import { CheckSystemsTextGuard } from '../tools/systems-text-check.mjs';

test('Dynamic Systems Studio text keys resolve cleanly with zero hardcoded Toasts', () =>
{
    const result = CheckSystemsTextGuard();
    assert.equal(
        result.ok,
        true,
        `SystemsText guard failed:\n${result.errors.join('\n')}`,
    );
    assert.ok(result.checkedCount > 50, `Expected >50 checked keys, got ${result.checkedCount}`);
});
