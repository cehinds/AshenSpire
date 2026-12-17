// tests/keyed-target-scope.test.mjs - a keyed path is accepted only inside the settings folder.
// Every value is data in tests/fixtures/keyed-target-scope.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/keyed-target-scope.json' with { type: 'json' };
import { ResolveSettingsTarget } from '../tools/lib/gameSettings.mjs';
import { IsEditableContentPath } from '../tools/owner/ownerPaths.mjs';

const { testNames } = cases;

test(testNames.resolve, () =>
{
    assert.ok(ResolveSettingsTarget(cases.insidePath));
    for (const path of cases.outsidePaths)
    {
        assert.throws(
            () => ResolveSettingsTarget(path),
            new RegExp(cases.errorPattern),
            path,
        );
    }
});

test(testNames.owner, () =>
{
    assert.equal(IsEditableContentPath(cases.insidePath), true);
    assert.equal(IsEditableContentPath(cases.plainEditablePath), true);
    for (const path of cases.outsidePaths)
    {
        assert.equal(
            IsEditableContentPath(path),
            false,
            path,
        );
    }
});
