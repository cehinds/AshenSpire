// The action marks now come from the Sigils data; they must be the marks the code once held.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTION_SIGILS } from '../src/content/combatSigils.js';
import { sigilHtml } from '../src/ui/components/combatSigilView.js';
import baseline from './fixtures/action-sigils-baseline.json' with { type: 'json' };
import look from './fixtures/action-sigils-look.json' with { type: 'json' };

const bare = id => id.slice(look.idPrefix.length);

test(look.title, () =>
{
    assert.deepEqual(Object.keys(ACTION_SIGILS), baseline.map(row => bare(row.id)));
    for (const row of baseline)
    {
        const found = ACTION_SIGILS[bare(row.id)];
        assert.equal(found.label, row.label, row.id);
        assert.equal(found.help, row.help, row.id);
        assert.equal(found.shape, row.shape, row.id);
        assert.equal(found.solid, row.solid, row.id);
    }
});

test(look.colorTitle, () =>
{
    assert.ok(!sigilHtml(bare(look.plainId)).includes(look.styleText));
});
