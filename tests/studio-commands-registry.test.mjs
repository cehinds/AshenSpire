// tests/studio-commands-registry.test.mjs - Studio's wiring files and command registry agree.
// Files, ids and messages are data in tests/fixtures/studio-commands-registry.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/studio-commands-registry.json' with { type: 'json' };
import { LoadCommandRegistry } from '../engine/commands/upgrade.js';
import { ResolveRefs, SchemaErrors } from '../engine/commands/schemaCheck.js';

const NAME = fixture.testName;
const MESSAGE = fixture.messages;
const ROOT = join(
    dirname(fileURLToPath(import.meta.url)),
    fixture.repoRootFromTests,
);

function readText(relativePath)
{
    return readFileSync(
        join(ROOT, relativePath),
        fixture.fileEncoding,
    );
}

function readJson(relativePath)
{
    return JSON.parse(readText(relativePath));
}

function isRecord(value)
{
    return value !== null && typeof value === fixture.objectType;
}

function isText(value)
{
    return typeof value === fixture.stringType;
}

function matchesWhere(node, collector)
{
    const { where } = collector;

    return !where || node[where.key] === where.equals;
}

function isWanted(node, collector)
{
    const value = node[collector.field];
    const listed = !collector.valueIn || collector.valueIn.includes(value);

    return isText(value) && listed && matchesWhere(node, collector);
}

function deepFields(
    node,
    collector,
    found = [],
)
{
    if (!isRecord(node))
    {
        return found;
    }

    if (isWanted(node, collector))
    {
        found.push(node[collector.field]);
    }

    Object.values(node).forEach(child =>
        deepFields(
            child,
            collector,
            found,
        )
    );

    return found;
}

function itemFields(items, collector)
{
    return items
        .filter(item => isRecord(item) && isWanted(item, collector))
        .map(item => item[collector.field]);
}

const COLLECTORS = {
    keys: node => Object.keys(node),
    values: node => node,
    field: (node, collector) => itemFields(node, collector),
    deepField: (node, collector) => deepFields(node, collector),
};

function nodeAt(root, pathParts)
{
    return pathParts.reduce((node, part) => node[part], root);
}

function collectIds(source)
{
    const root = readJson(source.idsFile ?? source.file);
    const found = source.collect.flatMap(collector =>
    {
        return COLLECTORS[collector.mode](nodeAt(root, collector.path), collector);
    });

    return new Set(found.filter(id => !fixture.ignoreIds.includes(id)));
}

function problem(subject, message)
{
    return [
        subject,
        message,
    ].join(fixture.messageJoiner);
}

function commandKey(area, id)
{
    return [
        fixture.scope,
        area,
        id,
    ].join(fixture.idJoiner);
}

function areaOf(key)
{
    return key.split(fixture.idJoiner)[1];
}

function idOf(key)
{
    return key.split(fixture.idJoiner).slice(fixture.idPrefixParts).join(fixture.idJoiner);
}

const REGISTRY = readJson(fixture.registryPath);
const AREAS = new Map(fixture.sources.map(source => [source.area, source]));

test(NAME.loads, () =>
{
    const loaded = LoadCommandRegistry(REGISTRY);

    assert.equal(loaded.format, REGISTRY.format);

    for (const [key, entry] of Object.entries(loaded.commands))
    {
        const schema = ResolveRefs(entry.params, loaded.defs ?? {});

        assert.equal(
            entry.scope,
            fixture.scope,
            key,
        );
        assert.ok(entry.examples.length > 0, problem(key, MESSAGE.noExamples));

        for (const example of entry.examples)
        {
            assert.deepEqual(
                SchemaErrors(schema, example.params),
                [],
                key,
            );
        }
    }
});

test(NAME.sync, () =>
{
    const keys = Object.keys(REGISTRY.commands);

    for (const source of fixture.sources)
    {
        const ids = collectIds(source);

        assert.ok(ids.size > 0, problem(source.area, MESSAGE.noIds));

        for (const id of ids)
        {
            const wanted = commandKey(source.area, id);

            assert.equal(
                keys.filter(key => key === wanted).length,
                fixture.exactlyOne,
                wanted,
            );
        }

        const owned = keys.filter(key => areaOf(key) === source.area);

        assert.deepEqual(
            owned.filter(key => !ids.has(idOf(key))),
            [],
            source.area,
        );
    }

    assert.deepEqual(
        keys.filter(key => !AREAS.has(areaOf(key))),
        [],
        MESSAGE.unknownArea,
    );
});

test(NAME.handlers, () =>
{
    for (const [key, entry] of Object.entries(REGISTRY.commands))
    {
        const [file, handlerId] = entry.handler.split(fixture.handlerJoiner);
        const source = AREAS.get(areaOf(key));

        assert.ok(existsSync(join(ROOT, file)), problem(key, MESSAGE.noFile));
        assert.equal(
            handlerId,
            idOf(key),
            problem(key, MESSAGE.wrongId),
        );

        if (source.handlerMentionsIds)
        {
            assert.ok(readText(file).includes(handlerId), problem(key, MESSAGE.notMentioned));
        }
    }
});

test(NAME.closedParams, () =>
{
    const defs = REGISTRY.defs ?? {};

    for (const [key, entry] of Object.entries(REGISTRY.commands))
    {
        const schema = ResolveRefs(entry.params, defs);

        assert.equal(
            schema.additionalProperties,
            fixture.closedValue,
            problem(key, MESSAGE.openParams),
        );
    }
});
