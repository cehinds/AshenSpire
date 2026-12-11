import test from 'node:test';
import assert from 'node:assert/strict';
import { rulesBoxGrow } from '../src/ui/components/illustratedCard.js';
import { RulesEdgeClearancePx } from '../src/ui/components/rulesTextBox.js';
import { balance } from '../src/content/balance.js';
import fixture from './fixtures/rules-top-space.json' with { type: 'json' };

const shipped = balance.illustratedCard.rules.textBox;
const [noBadgeTitle, badgeTitle, clearanceTitle] = fixture.titles;

test(noBadgeTitle, () =>
{
    assert.equal(rulesBoxGrow(fixture.models.noBadge), shipped.boxGrow.withoutBadge);
    assert.equal(rulesBoxGrow(fixture.models.nullBadge), shipped.boxGrow.withoutBadge);
    assert.equal(rulesBoxGrow(undefined), shipped.boxGrow.withoutBadge);
    assert.equal(shipped.boxGrow.withoutBadge, 0);
});

test(badgeTitle, () =>
{
    assert.equal(rulesBoxGrow(fixture.models.badge), shipped.boxGrow.withBadge);
    assert.ok(shipped.boxGrow.withBadge > shipped.boxGrow.withoutBadge);
});

test(clearanceTitle, () =>
{
    for (const { setting, px } of fixture.clearance)
    {
        assert.equal(RulesEdgeClearancePx({ edgeClearancePx: setting }), px, String(setting));
    }
});
