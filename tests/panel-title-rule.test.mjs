// The pane head's title rule: hidden only when the tab label says the same thing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/panel-title-rule.json' with { type: 'json' };
import { ShowsPaneTitle } from '../tools/score-studio/studio/workspace/panels/panelsTitleRule.js';

for (const titleCase of fixture.cases)
{
    test(titleCase.name, () =>
    {
        assert.equal(ShowsPaneTitle({
            title: titleCase.title,
            tabLabel: titleCase.tabLabel,
        }), titleCase.expected);
    });
}
