// The trigger rule text form: a rule written as one sentence with {keywords}.
// Cases live in tests/fixtures/trigger-rule-text.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-rule-text.json' with { type: 'json' };
import scenarioFixture from './fixtures/attribute-trigger-rules.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import {
    attributeTriggersConfig as triggersConfig,
} from '../src/content/generated/attributeTriggersConfig.js';
import { ATTRIBUTE_TRIGGER_EVENTS } from '../src/engine/attributeTriggers.js';
import { RunTriggerScenario } from './helpers/attribute-trigger-harness.mjs';
import { TriggerRuleVocab } from '../src/model/triggerRuleVocab.js';
import { FormatRuleText } from '../src/model/triggerRuleTextFormat.js';
import { RuleTextGaps } from '../src/model/triggerRuleTextGaps.js';
import { ParseRuleText } from '../src/model/triggerRuleTextParse.js';
import { SuggestRuleTokens } from '../src/model/triggerRuleTextSuggest.js';
import { NormalizeTriggerRule } from '../src/model/triggerRuleTextForm.js';

const vocab = TriggerRuleVocab(fixture.attribute, fixture.attributes);
const { labels } = fixture;
const NONE = [];

function titled(prefix, name)
{
    return prefix + name;
}

function describeFailure(label, parsed)
{
    return [label, JSON.stringify(parsed)].join(labels.joinColon);
}

function roundTrip(rule, ruleVocab)
{
    return ParseRuleText(FormatRuleText(rule, ruleVocab), ruleVocab);
}

for (const formatCase of fixture.formatCases)
{
    test(titled(labels.writes, formatCase.name), () =>
    {
        assert.equal(FormatRuleText(formatCase.rule, vocab), formatCase.text);
    });
}

test(labels.leavesRule, () =>
{
    for (const formatCase of fixture.formatCases)
    {
        const before = structuredClone(formatCase.rule);
        FormatRuleText(formatCase.rule, vocab);
        assert.deepEqual(formatCase.rule, before);
    }
});

test(labels.foldsOlder, () =>
{
    const older = fixture.formatCases[fixture.foldsOlderCase.ruleIndex].rule;
    assert.deepEqual(NormalizeTriggerRule(older), fixture.foldsOlderCase.expected);
});

for (const parseCase of fixture.parseCases)
{
    test(titled(labels.reads, parseCase.name), () =>
    {
        const parsed = ParseRuleText(parseCase.text, vocab);
        assert.equal(parsed.ok, true, JSON.stringify(parsed));
        assert.deepEqual(parsed.rule, NormalizeTriggerRule(parseCase.rule));
    });
}

for (const badCase of fixture.badCases)
{
    test(titled(labels.refuses, badCase.name), () =>
    {
        const parsed = ParseRuleText(badCase.text, vocab);
        assert.equal(parsed.ok, false, titled(labels.readAs, JSON.stringify(parsed.rule)));
        assert.equal(parsed.at, badCase.at, parsed.message);
        assert.equal(parsed.end, badCase.end, parsed.message);
        assert.ok(parsed.message.includes(badCase.contains), parsed.message);
    });
}

test(labels.roundTrip, () =>
{
    for (const formatCase of fixture.formatCases)
    {
        const parsed = roundTrip(formatCase.rule, vocab);
        assert.equal(parsed.ok, true, describeFailure(formatCase.name, parsed));
        assert.deepEqual(parsed.rule, NormalizeTriggerRule(formatCase.rule), formatCase.name);
    }
});

test(labels.fixedPoint, () =>
{
    for (const formatCase of fixture.formatCases)
    {
        const first = FormatRuleText(formatCase.rule, vocab);
        const second = FormatRuleText(ParseRuleText(first, vocab).rule, vocab);
        assert.equal(second, first, formatCase.name);
    }
});

test(labels.sameBehaviour, () =>
{
    for (const scenario of scenarioFixture.scenarios.filter(found => !found.notWritableAsText))
    {
        const rule = {
            do: scenarioFixture.defaultDo,
            ...scenario.rule,
        };
        const parsed = roundTrip(rule, vocab);
        assert.equal(parsed.ok, true, describeFailure(scenario.name, parsed));
        const reread = {
            id: scenario.rule.id,
            enabled: scenario.rule.enabled,
            ...parsed.rule,
        };
        const before = RunTriggerScenario(scenarioFixture, scenario, rule);
        const after = RunTriggerScenario(scenarioFixture, scenario, reread);
        assert.deepEqual(after, before, scenario.name);
    }
});

test(labels.shipped, () =>
{
    for (const attribute of contentBundle.attributes)
    {
        const attributeVocab = TriggerRuleVocab(attribute);
        for (const rule of attribute.triggeredRules ?? NONE)
        {
            const parsed = roundTrip(rule, attributeVocab);
            assert.equal(parsed.ok, true, describeFailure(rule.id, parsed));
            assert.deepEqual(parsed.rule, NormalizeTriggerRule(rule));
        }
    }
});

test(labels.coverage, () =>
{
    const events = [...ATTRIBUTE_TRIGGER_EVENTS, ...Object.keys(triggersConfig.eventAliases)];
    const ops = [...triggersConfig.ops, ...Object.values(triggersConfig.opAliases)];
    for (const event of events)
    {
        assert.ok(vocab.events[event], titled(labels.noKeywordForEvent, event));
    }
    for (const op of ops)
    {
        assert.ok(vocab.ops[op], titled(labels.noKeywordForOp, op));
    }
    for (const op of Object.keys(vocab.ops))
    {
        assert.ok(triggersConfig.ops.includes(op), op + labels.notAnOp);
    }
});

for (const suggestCase of fixture.suggestCases)
{
    test(titled(labels.suggests, suggestCase.name), () =>
    {
        const found = SuggestRuleTokens(
            suggestCase.text,
            suggestCase.caret,
            vocab,
            suggestCase.force ?? false,
        );
        const inserts = found.items.map(item => item.insert);
        const listed = inserts.join(labels.space);
        const leading = suggestCase.insertsStartWith ?? NONE;
        assert.equal(found.start, suggestCase.start);
        assert.equal(found.end, suggestCase.end);
        if (suggestCase.expectEmpty)
        {
            assert.deepEqual(inserts, NONE);
        }
        assert.deepEqual(inserts.slice(0, leading.length), leading);
        for (const wanted of suggestCase.insertsInclude ?? NONE)
        {
            assert.ok(inserts.includes(wanted), wanted + labels.missingFrom + listed);
        }
        for (const unwanted of suggestCase.insertsExclude ?? NONE)
        {
            assert.ok(!inserts.includes(unwanted), unwanted + labels.shouldNotBeOffered);
        }
    });
}

test(labels.itemShape, () =>
{
    const found = SuggestRuleTokens(fixture.itemProbe.text, fixture.itemProbe.caret, vocab);
    for (const item of found.items)
    {
        assert.ok(item.label && item.insert && item.detail && item.kind, JSON.stringify(item));
    }
});

for (const gapCase of fixture.gapCases)
{
    test(titled(labels.gaps, gapCase.name), () =>
    {
        const before = structuredClone(gapCase.rule);
        assert.deepEqual(RuleTextGaps(gapCase.rule, vocab), gapCase.gaps);
        assert.deepEqual(gapCase.rule, before);
    });
}

test(labels.noGaps, () =>
{
    const rules = [
        ...fixture.formatCases.map(formatCase => formatCase.rule),
        ...scenarioFixture.scenarios
            .filter(scenario => !scenario.refusedByShapeCheck && !scenario.notWritableAsText)
            .map(scenario => scenario.rule),
    ];
    for (const rule of rules)
    {
        const lasting = RuleTextGaps(rule, vocab).filter(found => !found.harmless);
        assert.deepEqual(lasting, NONE, JSON.stringify(rule));
    }
});
