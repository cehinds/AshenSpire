// The trigger rule text form: a rule written as one sentence with {keywords}.
// Cases live in tests/fixtures/trigger-rule-text.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-rule-text.json' with { type: 'json' };
import scenarioFixture from './fixtures/attribute-trigger-rules.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { attributeTriggersConfig as triggersConfig } from '../src/content/generated/attributeTriggersConfig.js';
import { RunTriggerScenario } from './helpers/attribute-trigger-harness.mjs';
import { TriggerRuleVocab } from '../src/model/triggerRuleVocab.js';
import { FormatRuleText } from '../src/model/triggerRuleTextFormat.js';
import { ParseRuleText } from '../src/model/triggerRuleTextParse.js';
import { SuggestRuleTokens } from '../src/model/triggerRuleTextSuggest.js';
import { NormalizeTriggerRule } from '../src/model/triggerRuleTextForm.js';

const vocab = TriggerRuleVocab(fixture.attribute);

for (const formatCase of fixture.formatCases)
{
    test(`writes ${formatCase.name}`, () =>
    {
        assert.equal(FormatRuleText(formatCase.rule, vocab), formatCase.text);
    });
}

test('writing a rule leaves the rule as it was', () =>
{
    for (const formatCase of fixture.formatCases)
    {
        const before = structuredClone(formatCase.rule);
        FormatRuleText(formatCase.rule, vocab);
        assert.deepEqual(formatCase.rule, before);
    }
});

test('the canonical form folds the older spellings into the newer', () =>
{
    const older = fixture.formatCases[1].rule;
    assert.deepEqual(NormalizeTriggerRule(older), {
        when: 'cardPlayed',
        if: { cardType: 'spell' },
        do: [
            {
                op: 'block',
                target: 'self',
                scaleByAttribute: true,
                scale: 1,
                flat: 0,
            },
        ],
    });
});

for (const parseCase of fixture.parseCases)
{
    test(`reads ${parseCase.name}`, () =>
    {
        const parsed = ParseRuleText(parseCase.text, vocab);
        assert.equal(parsed.ok, true, JSON.stringify(parsed));
        assert.deepEqual(parsed.rule, NormalizeTriggerRule(parseCase.rule));
    });
}

for (const badCase of fixture.badCases)
{
    test(`refuses ${badCase.name}`, () =>
    {
        const parsed = ParseRuleText(badCase.text, vocab);
        assert.equal(parsed.ok, false, `read as ${JSON.stringify(parsed.rule)}`);
        assert.equal(parsed.at, badCase.at, parsed.message);
        assert.equal(parsed.end, badCase.end, parsed.message);
        assert.ok(parsed.message.includes(badCase.contains), parsed.message);
    });
}

test('writing a rule and reading it back gives its canonical form', () =>
{
    for (const formatCase of fixture.formatCases)
    {
        const parsed = ParseRuleText(FormatRuleText(formatCase.rule, vocab), vocab);
        assert.equal(parsed.ok, true, `${formatCase.name}: ${JSON.stringify(parsed)}`);
        assert.deepEqual(parsed.rule, NormalizeTriggerRule(formatCase.rule), formatCase.name);
    }
});

test('the sentence is a fixed point: writing what was read gives the same text', () =>
{
    for (const formatCase of fixture.formatCases)
    {
        const first = FormatRuleText(formatCase.rule, vocab);
        const second = FormatRuleText(ParseRuleText(first, vocab).rule, vocab);
        assert.equal(second, first, formatCase.name);
    }
});

test('every rule the evaluator scenarios use writes and reads back to the same behaviour', () =>
{
    for (const scenario of scenarioFixture.scenarios)
    {
        const rule = {
            do: scenarioFixture.defaultDo,
            ...scenario.rule,
        };
        const parsed = ParseRuleText(FormatRuleText(rule, vocab), vocab);
        assert.equal(parsed.ok, true, `${scenario.name}: ${JSON.stringify(parsed)}`);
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

test('every rule the shipped attributes carry writes and reads back', () =>
{
    for (const attribute of contentBundle.attributes)
    {
        const attributeVocab = TriggerRuleVocab(attribute);
        for (const rule of attribute.triggeredRules ?? [])
        {
            const parsed = ParseRuleText(FormatRuleText(rule, attributeVocab), attributeVocab);
            assert.equal(parsed.ok, true, `${attribute.id}.${rule.id}: ${JSON.stringify(parsed)}`);
            assert.deepEqual(parsed.rule, NormalizeTriggerRule(rule));
        }
    }
});

test('every event, alias and op the evaluator knows has a keyword', () =>
{
    const events = [...triggersConfig.events, ...Object.keys(triggersConfig.eventAliases)];
    const aliasedOps = Object.values(triggersConfig.opAliases);
    const ops = [...triggersConfig.ops, ...aliasedOps];
    for (const event of events)
    {
        assert.ok(vocab.events[event], `no keyword for event ${event}`);
    }
    for (const op of ops)
    {
        assert.ok(vocab.ops[op], `no keyword for op ${op}`);
    }
    for (const op of Object.keys(vocab.ops))
    {
        assert.ok(triggersConfig.ops.includes(op), `${op} is not an op the evaluator runs`);
    }
});

for (const suggestCase of fixture.suggestCases)
{
    test(`suggests ${suggestCase.name}`, () =>
    {
        const found = SuggestRuleTokens(
            suggestCase.text,
            suggestCase.caret,
            vocab,
            suggestCase.force ?? false,
        );
        const inserts = found.items.map(item => item.insert);
        assert.equal(found.start, suggestCase.start);
        assert.equal(found.end, suggestCase.end);
        if (suggestCase.expectEmpty)
        {
            assert.deepEqual(inserts, []);
        }
        assert.deepEqual(
            inserts.slice(0, (suggestCase.insertsStartWith ?? []).length),
            suggestCase.insertsStartWith ?? [],
        );
        for (const wanted of suggestCase.insertsInclude ?? [])
        {
            assert.ok(inserts.includes(wanted), `${wanted} missing from ${inserts.join(' ')}`);
        }
        for (const unwanted of suggestCase.insertsExclude ?? [])
        {
            assert.ok(!inserts.includes(unwanted), `${unwanted} should not be offered`);
        }
    });
}

test('each suggestion carries what the caret list shows', () =>
{
    const found = SuggestRuleTokens('When {', 6, vocab);
    for (const item of found.items)
    {
        assert.ok(item.label && item.insert && item.detail && item.kind, JSON.stringify(item));
    }
});
