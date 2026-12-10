// One part of a rule written and read on its own (FormatRuleNode, ParseRuleNode), for Studio's
// per-row editor. Cases live in tests/fixtures/trigger-rule-node-text.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-rule-node-text.json' with { type: 'json' };
import textFixture from './fixtures/trigger-rule-text.json' with { type: 'json' };
import {
    FormatRuleNode,
    ParseRuleNode,
    SuggestRuleTokens,
    TriggerRuleVocab,
} from '../src/model/triggerRuleText.js';

const vocab = TriggerRuleVocab(textFixture.attribute, textFixture.attributes);
const { labels } = fixture;

for (const roundTrip of fixture.roundTrip)
{
    test(labels.writes + roundTrip.name, () =>
    {
        assert.equal(FormatRuleNode(roundTrip.node, roundTrip.kind, vocab), roundTrip.text);
    });
    test(labels.roundTrips + roundTrip.name, () =>
    {
        const written = FormatRuleNode(roundTrip.node, roundTrip.kind, vocab);
        const read = ParseRuleNode(written, roundTrip.kind, vocab);
        assert.equal(read.ok, true, JSON.stringify(read));
        const again = ParseRuleNode(roundTrip.text, roundTrip.kind, vocab);
        assert.deepEqual(read.node, again.node);
        assert.equal(FormatRuleNode(read.node, roundTrip.kind, vocab), roundTrip.text);
    });
}

for (const parseCase of fixture.parse)
{
    test(labels.parses + parseCase.name, () =>
    {
        const read = ParseRuleNode(parseCase.text, parseCase.kind, vocab);
        assert.equal(read.ok, true, JSON.stringify(read));
        assert.deepEqual(read.node, parseCase.node);
    });
}

for (const badCase of fixture.bad)
{
    test(labels.refuses + badCase.name, () =>
    {
        const read = ParseRuleNode(badCase.text, badCase.kind, vocab);
        assert.equal(read.ok, false);
        assert.equal(read.at, badCase.at);
        assert.equal(read.end, badCase.end);
        assert.ok(read.message.includes(badCase.contains), labels.found + badCase.contains);
    });
}

for (const suggestCase of fixture.suggest)
{
    test(labels.suggests + suggestCase.name, () =>
    {
        const found = SuggestRuleTokens(
            suggestCase.text,
            suggestCase.text.length,
            vocab,
            false,
            suggestCase.kind,
        );
        const inserts = found.items.map(item => item.insert);
        assert.equal(found.start, suggestCase.start);
        assert.equal(found.end, suggestCase.end);
        for (const wanted of suggestCase.insertsInclude)
        {
            assert.ok(inserts.includes(wanted), wanted + labels.space + inserts.join(labels.space));
        }
    });
}
