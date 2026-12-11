// Card views: the generated style hides a part only where a view says so.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import FIXTURE from './fixtures/card-views.json' with { type: 'json' };
import { balance } from '../src/content/balance.js';
import { CardViewsCss } from '../src/model/cardViewsCss.js';
import {
    CardMounts,
    TagCardView,
} from '../src/ui/components/cardViews.js';

const sections = balance.illustratedCard.textRules.sections;

function configWith(change)
{
    const config = structuredClone(balance.cardViews);
    change(config);
    return config;
}

function viewOf(config, id)
{
    return config.views.find((view) => view.id === id);
}

function cssOf(config)
{
    return CardViewsCss(config, sections);
}

test(FIXTURE.titles.shipped, () =>
{
    assert.equal(cssOf(balance.cardViews), FIXTURE.emptyCss);
});

test(FIXTURE.titles.hideOne, () =>
{
    const config = configWith((draft) =>
    {
        viewOf(draft, FIXTURE.views.hand).parts[FIXTURE.partIds.reminder] = FIXTURE.states.hide;
    });
    const css = cssOf(config);
    assert.match(css, new RegExp(`\\[${config.mountAttribute}="hand"\\]`));
    assert.ok(css.includes(FIXTURE.selectors.reminder));
    assert.ok(!css.includes(`="${FIXTURE.views.reward}"`));
    assert.ok(!css.includes(FIXTURE.selectors.rank));
});

test(FIXTURE.titles.inherit, () =>
{
    const config = configWith((draft) =>
    {
        draft.defaults.parts[FIXTURE.partIds.rank] = FIXTURE.states.hide;
        viewOf(draft, FIXTURE.views.reward).parts[FIXTURE.partIds.rank] = FIXTURE.states.show;
        viewOf(draft, FIXTURE.views.hand).parts[FIXTURE.partIds.rank] = FIXTURE.states.inherit;
    });
    const rules = cssOf(config).split('\n');
    const hiddenIn = rules.filter((rule) => rule.includes(FIXTURE.selectors.rank));
    assert.ok(hiddenIn.some((rule) => rule.includes('[data-card-view="hand"]')));
    assert.ok(!hiddenIn.some((rule) => rule.startsWith(`[data-card-view="reward"]`)));
    const untagged = hiddenIn.find((rule) => rule.includes(':not('));
    assert.ok(untagged.includes('[data-card-view="reward"] *'));
});

test(FIXTURE.titles.narrow, () =>
{
    const config = configWith((draft) =>
    {
        draft.defaults.minWidthPx[FIXTURE.partIds.reminder] = FIXTURE.narrowWidthPx;
    });
    assert.ok(cssOf(config).includes(FIXTURE.narrowQuery));
    const overridden = configWith((draft) =>
    {
        draft.defaults.minWidthPx[FIXTURE.partIds.reminder] = FIXTURE.narrowWidthPx;
        viewOf(draft, FIXTURE.views.hand).minWidthPx[FIXTURE.partIds.reminder] = 0;
        viewOf(draft, FIXTURE.views.handSelected).minWidthPx[FIXTURE.partIds.reminder] = 0;
    });
    const rules = cssOf(overridden).split('\n');
    const scoped = (mount) => rules.some((rule) => rule.includes(`{ [data-card-view="${mount}"] `));
    assert.ok(!scoped('hand'));
    assert.ok(scoped('reward'));
});

test(FIXTURE.titles.level, () =>
{
    const config = configWith((draft) =>
    {
        viewOf(draft, FIXTURE.views.hand).parts[FIXTURE.partIds.rank] = FIXTURE.states.hide;
    });
    const rule = cssOf(config);
    assert.ok(rule.includes(`:not([${config.levelAttribute}="${FIXTURE.selectedLevel}"])`));
});

test(FIXTURE.titles.tag, () =>
{
    const attributes = {};
    const holder = {
        setAttribute: (name, value) =>
        {
            attributes[name] = value;
        },
    };
    TagCardView(holder, CardMounts.hand);
    assert.equal(attributes[balance.cardViews.mountAttribute], CardMounts.hand);
});
