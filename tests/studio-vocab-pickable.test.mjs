// Every predicate and effect the rule builder offers can be filled in: each required argument has
// a field, and validating what it first saves reports problems without throwing. Blank text and
// reference fields are expected to be reported until the user fills them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/studio-vocab-pickable.json' with { type: 'json' };
import {
    TriggerEffectRows,
    TriggerPredicateRows,
} from '../src/model/triggerVocabulary.js';
import { ValidateTriggerRule } from '../src/model/validate/triggerRuleShape.js';

// The Studio modules read localStorage when loaded.
globalThis.localStorage ??= {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
};
const { VocabSchema, RequiredDefaults } = await import(
    '../tools/score-studio/studio/triggerVocabSchema.js'
);
const anyId = { has: () => true };
const schema = VocabSchema(() => [], fixture.attributeOps);

function problemsOf(rule)
{
    const errors = [];
    ValidateTriggerRule(rule, fixture.path, {
        ids: new Proxy({}, { get: () => anyId }),
        nodeIds: anyId,
        tagIds: anyId,
        skillIds: anyId,
        err: (path, message) => errors.push(path + fixture.join + message),
        warn: () => {},
    });
    return errors;
}

function requiredKeysOf(row)
{
    return row.arguments.filter(argument => argument.required).map(argument => argument.name);
}

for (const predicate of schema.predicates)
{
    test(fixture.labels.predicate + predicate.id, () =>
    {
        const row = TriggerPredicateRows().find(found => found.id === predicate.id);
        const fieldKeys = predicate.fields.map(field => field.key);
        assert.deepEqual(requiredKeysOf(row).filter(key => !fieldKeys.includes(key)), []);
        const part = {
            p: predicate.id,
            ...RequiredDefaults(predicate.fields),
        };
        assert.doesNotThrow(() => problemsOf({ when: fixture.when, if: part }));
    });
}

for (const option of schema.doOptions)
{
    const effect = schema.effects.find(entry => entry.id === option.id);
    if (!effect || schema.attributeOpIds.includes(option.id))
    {
        continue;
    }
    test(fixture.labels.effect + option.id, () =>
    {
        const row = TriggerEffectRows().find(found => found.id === option.id);
        const fieldKeys = effect.fields.map(field => field.key);
        assert.deepEqual(requiredKeysOf(row).filter(key => !fieldKeys.includes(key)), []);
        const part = {
            op: option.id,
            ...RequiredDefaults(effect.fields),
        };
        assert.doesNotThrow(() => problemsOf({ when: fixture.when, do: [part] }));
    });
}

test(fixture.labels.groupsLeftOut, () =>
{
    const ids = schema.predicates.map(predicate => predicate.id);
    fixture.groupPredicates.forEach(id => assert.equal(ids.includes(id), false, id));
});
