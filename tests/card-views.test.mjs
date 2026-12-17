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

const { sections } = balance.illustratedCard.textRules;
const { ruleSeparator } = FIXTURE;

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

function rulesOf(config)
{
    return CardViewsCss(config, sections).split(ruleSeparator);
}

function startsScoped(rule, mount)
{
    return rule.startsWith(FIXTURE.mountScopes[mount]);
}

function opensScoped(rule, mount)
{
    return rule.includes(`${FIXTURE.ruleOpener}${FIXTURE.mountScopes[mount]}`);
}

test(FIXTURE.titles.shipped, () =>
{
    assert.equal(CardViewsCss(balance.cardViews, sections), FIXTURE.emptyCss);
});

test(FIXTURE.titles.hideOne, () =>
{
    const config = configWith((draft) =>
    {
        viewOf(draft, FIXTURE.views.hand).parts[FIXTURE.partIds.reminder] = FIXTURE.states.hide;
    });
    const rules = rulesOf(config);
    assert.ok(rules.some((rule) => startsScoped(rule, FIXTURE.mounts.hand)));
    assert.ok(rules.every((rule) => rule.includes(FIXTURE.selectors.reminder)));
    assert.ok(!rules.some((rule) => startsScoped(rule, FIXTURE.mounts.reward)));
});

test(FIXTURE.titles.inherit, () =>
{
    const config = configWith((draft) =>
    {
        draft.defaults.parts[FIXTURE.partIds.rank] = FIXTURE.states.hide;
        viewOf(draft, FIXTURE.views.reward).parts[FIXTURE.partIds.rank] = FIXTURE.states.show;
        viewOf(draft, FIXTURE.views.hand).parts[FIXTURE.partIds.rank] = FIXTURE.states.inherit;
    });
    const rules = rulesOf(config);
    assert.ok(rules.some((rule) => startsScoped(rule, FIXTURE.mounts.hand)));
    assert.ok(!rules.some((rule) => startsScoped(rule, FIXTURE.mounts.reward)));
    const untagged = rules.find((rule) => rule.includes(FIXTURE.untaggedMark));
    assert.ok(untagged.includes(FIXTURE.excludedReward));
});

test(FIXTURE.titles.narrow, () =>
{
    const config = configWith((draft) =>
    {
        draft.defaults.minWidthPx[FIXTURE.partIds.reminder] = FIXTURE.narrowWidthPx;
    });
    assert.ok(rulesOf(config).some((rule) => rule.startsWith(FIXTURE.narrowQuery)));
    const overridden = configWith((draft) =>
    {
        draft.defaults.minWidthPx[FIXTURE.partIds.reminder] = FIXTURE.narrowWidthPx;
        viewOf(draft, FIXTURE.views.hand).minWidthPx[FIXTURE.partIds.reminder] = 0;
        viewOf(draft, FIXTURE.views.handSelected).minWidthPx[FIXTURE.partIds.reminder] = 0;
    });
    const rules = rulesOf(overridden);
    assert.ok(!rules.some((rule) => opensScoped(rule, FIXTURE.mounts.hand)));
    assert.ok(rules.some((rule) => opensScoped(rule, FIXTURE.mounts.reward)));
});

test(FIXTURE.titles.level, () =>
{
    const config = configWith((draft) =>
    {
        viewOf(draft, FIXTURE.views.hand).parts[FIXTURE.partIds.rank] = FIXTURE.states.hide;
    });
    assert.ok(rulesOf(config).some((rule) => rule.includes(FIXTURE.notSelected)));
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
    TagCardView(holder, CardMounts[FIXTURE.mounts.hand]);
    assert.equal(attributes[balance.cardViews.mountAttribute], FIXTURE.mounts.hand);
});
