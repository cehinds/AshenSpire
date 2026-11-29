// Score Studio source-text pins, read from tests/fixtures/score-studio-source-contracts.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    StudioFunction,
    StudioModuleEntries,
    StudioSourceFiles,
    StudioSourcePaths,
    UnlistedStudioModules,
} from './helpers/score-studio-source.mjs';

const CONTRACTS_FILE = fileURLToPath(
    new URL('./fixtures/score-studio-source-contracts.json', import.meta.url),
);
const GLOBAL_FLAG = 'g';
const MODULE_DIR = 'studio';
const { contracts } = JSON.parse(readFileSync(CONTRACTS_FILE, 'utf8'));

function matchCount(text, contract)
{
    const extraFlags = (contract.flags || '').replace(GLOBAL_FLAG, '');
    const pattern = new RegExp(contract.pattern, GLOBAL_FLAG + extraFlags);
    return text.match(pattern)?.length ?? 0;
}

function isNamedModule(file, moduleNames)
{
    const path = file.path.replaceAll('\\', '/');
    return moduleNames.some(name => path.endsWith(`/${MODULE_DIR}/${name}`));
}

function contractTexts(contract)
{
    if (contract.inModules)
    {
        const files = StudioSourceFiles().filter(file => isNamedModule(file, contract.inModules));
        assert.equal(files.length, contract.inModules.length, `${contract.id}: modules exist`);
        return files.map(file => file.text);
    }
    if (contract.inFunction)
    {
        return [StudioFunction(contract.inFunction).body];
    }
    return StudioSourceFiles().map(file => file.text);
}

function assertContract(contract)
{
    const total = contractTexts(contract)
        .map(text => matchCount(text, contract))
        .reduce((sum, count) => sum + count, 0);
    const message = `${contract.id}: ${contract.why}`;
    if (Number.isInteger(contract.count))
    {
        assert.equal(total, contract.count, message);
        return;
    }
    assert.ok(total >= contract.min, `${message} (found ${total}, need ${contract.min})`);
}

test('the Score Studio module manifest names distinct files that exist', () =>
{
    const ids = StudioModuleEntries().map(entry => entry.id);
    assert.equal(new Set(ids).size, ids.length, 'module ids are distinct');
    for (const path of StudioSourcePaths())
    {
        assert.ok(existsSync(path), `${path} exists`);
    }
    assert.deepEqual(UnlistedStudioModules(), [], 'every module under studio/ is in the manifest');
});

test('every source contract has an id, a pattern, a reason and one bound', () =>
{
    const ids = contracts.map(contract => contract.id);
    assert.equal(new Set(ids).size, ids.length, 'contract ids are distinct');
    for (const contract of contracts)
    {
        assert.equal(typeof contract.pattern, 'string', `${contract.id} has a pattern`);
        assert.ok(contract.why, `${contract.id} says why`);
        const hasCount = Number.isInteger(contract.count);
        const hasMin = Number.isInteger(contract.min);
        assert.ok(hasCount !== hasMin, `${contract.id} sets exactly one of count and min`);
    }
});

for (const contract of contracts)
{
    test(`score studio source contract: ${contract.id}`, () =>
    {
        assertContract(contract);
    });
}
