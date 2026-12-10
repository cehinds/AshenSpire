// Effects default: the authored balance.ui.effects.default decides for a profile that never chose.
// Cases come from tests/fixtures/settings-defaults.json; no number is pinned here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { balance } from '../src/content/balance.js';
import { effectsEnabled, migrateEffectsSetting } from '../src/ui/performance.js';
import { SETTINGS_ROWS } from '../src/ui/models/SettingsRowsModel.js';

const READERS = JSON.parse(readFileSync(
    new URL('./fixtures/settings-defaults.json', import.meta.url),
    'utf8',
)).readers;
const AUTHORED_DEFAULT = balance.ui.effects.default;
const EFFECTS_ROW_KEY = 'effects';

test(READERS.testNames.unsaved, () =>
{
    assert.equal(
        effectsEnabled({}),
        AUTHORED_DEFAULT,
    );
    const row = SETTINGS_ROWS.find((candidate) => candidate.key === EFFECTS_ROW_KEY);
    assert.equal(
        row.def,
        AUTHORED_DEFAULT,
    );
});

test(READERS.testNames.explicit, () =>
{
    for (const saved of READERS.savedChoices)
    {
        assert.equal(
            effectsEnabled({ effects: saved }),
            saved,
        );
    }
});

test(READERS.testNames.migration, () =>
{
    const settings = {
        [READERS.retiredKey]: READERS.retiredFullValue,
    };
    assert.equal(
        effectsEnabled(settings),
        true,
    );
    assert.equal(
        migrateEffectsSetting(settings),
        true,
    );
    assert.equal(
        settings.effects,
        true,
    );
    assert.equal(
        Object.hasOwn(settings, READERS.retiredKey),
        false,
    );
});
