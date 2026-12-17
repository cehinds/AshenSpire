// tests/ui-commands-params.test.mjs - every UI command declares a closed params schema.
// File, names and messages are data in tests/fixtures/ui-commands-params.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/ui-commands-params.json' with { type: 'json' };
import { LoadCommandRegistry } from '../engine/commands/upgrade.js';
import { ResolveRefs, SchemaErrors } from '../engine/commands/schemaCheck.js';

const NAME = fixture.testName;
const MESSAGE = fixture.messages;
const ROOT = join(
    dirname(fileURLToPath(import.meta.url)),
    fixture.repoRootFromTests,
);

function loadRegistry()
{
    const text = readFileSync(
        join(ROOT, fixture.registryPath),
        fixture.fileEncoding,
    );

    return LoadCommandRegistry(JSON.parse(text));
}

function problem(subject, message)
{
    return [
        subject,
        message,
    ].join(fixture.messageJoiner);
}

function resolvedParams(registry, command)
{
    return ResolveRefs(
        command.params,
        registry.defs ?? {},
    );
}

function exampleProblems(registry, commandId)
{
    const command = registry.commands[commandId];
    const examples = command.examples ?? [];
    const params = resolvedParams(registry, command);

    if (examples.length === 0)
    {
        return [problem(commandId, MESSAGE.noExample)];
    }

    return examples
        .filter(example => SchemaErrors(params, example.params).length > 0)
        .map(() => problem(commandId, MESSAGE.badExample));
}

test(NAME.loads, () =>
{
    assert.doesNotThrow(loadRegistry);
});

test(NAME.closed, () =>
{
    const registry = loadRegistry();
    const open = Object.entries(registry.commands)
        .filter(([, command]) =>
        {
            return resolvedParams(registry, command).additionalProperties !== fixture.closedValue;
        })
        .map(([commandId]) => problem(commandId, MESSAGE.notClosed));

    assert.deepEqual(open, []);
});

test(NAME.examples, () =>
{
    const registry = loadRegistry();
    const problems = Object.keys(registry.commands)
        .flatMap(commandId => exampleProblems(registry, commandId));

    assert.deepEqual(problems, []);
});

test(NAME.defs, () =>
{
    const registry = loadRegistry();
    const open = Object.entries(registry.defs ?? {})
        .filter(([, schema]) =>
        {
            return schema.type === fixture.objectType
                && schema.additionalProperties !== fixture.closedValue;
        })
        .map(([name]) => problem(name, MESSAGE.defNotClosed));

    assert.deepEqual(open, []);
});
