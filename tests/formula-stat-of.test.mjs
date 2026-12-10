// The statOf formula op: evaluation, card-face words, and the content door's reference check.
import test from 'node:test';
import assert from 'node:assert/strict';
import spec from './fixtures/formula-stat-of.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { evaluate, describeFormula, FORMULA_OPS } from '../src/model/formulas.js';
import { validateFormula } from '../src/model/validate.js';
import { idSetProblems } from '../src/model/validate/idSets.js';

const SELF = 'self';

function evalCtx(entity)
{
    return { entities: { [SELF]: entity } };
}

function statOfNode(key, extra = {})
{
    return {
        f: 'statOf',
        key,
        of: SELF,
        ...extra,
    };
}

function doorProblems(node, withCustomRow, version = spec.tableVersion)
{
    const bundle = { ...contentBundle };
    if (withCustomRow)
    {
        const table = structuredClone(contentBundle.derivedStatRules);
        table.rulesetVersion = version;
        table.rules[spec.customId] = structuredClone(spec.customRow);
        table.presentation[spec.customId] = structuredClone(spec.customPresentation);
        bundle.derivedStatRules = table;
    }
    const found = {};
    idSetProblems(bundle, () => {}, found);
    const problems = [];
    const err = (path, message) => problems.push({ path, message });
    validateFormula(node, spec.formulaPath, { err, ids: found.ids });
    return problems;
}

test(spec.names.eval, () =>
{
    assert.ok(FORMULA_OPS.includes('statOf'));
    const ctx = evalCtx(spec.entity);
    assert.equal(evaluate(statOfNode('might'), ctx), spec.expected.attribute);
    assert.equal(evaluate(statOfNode('ward'), ctx), spec.expected.rating);
    assert.equal(evaluate(statOfNode(spec.customId), ctx), spec.expected.custom);
    const scaled = statOfNode(spec.customId, { per: spec.per });
    assert.equal(evaluate(scaled, ctx), spec.expected.scaledCustom);
});

test(spec.names.missing, () =>
{
    const missing = evaluate(statOfNode(spec.missingKey), evalCtx(spec.entity));
    assert.equal(missing, spec.expected.missing);
    assert.equal(evaluate(statOfNode(spec.customId), evalCtx({})), spec.expected.missing);
});

test(spec.names.describe, () =>
{
    for (const name of ['plain', 'scaled', 'fractional'])
    {
        assert.equal(describeFormula(spec.describe[name].node), spec.describe[name].text, name);
    }
    for (const name of ['badOf', 'badField'])
    {
        assert.equal(describeFormula(spec.describe[name].node), undefined, name);
    }
});

test(spec.names.refused, () =>
{
    const node = statOfNode(spec.customId);
    const problems = doorProblems(node, false);
    assert.ok(problems.some(problem => problem.path === `${spec.formulaPath}.key`));
    const wrongField = doorProblems(statOfNode(spec.customId, { per: 'x' }), true);
    assert.ok(wrongField.some(problem => problem.path === `${spec.formulaPath}.per`));
});

test(spec.names.accepted, () =>
{
    assert.deepEqual(doorProblems(statOfNode(spec.customId), true), []);
    assert.deepEqual(doorProblems(statOfNode('might'), false), []);
});

test(spec.names.ratingOnOldTable, () =>
{
    const table = structuredClone(contentBundle.derivedStatRules);
    table.rulesetVersion = spec.oldTableVersion;
    const found = {};
    idSetProblems({ ...contentBundle, derivedStatRules: table }, () => {}, found);
    const problems = [];
    const err = (path, message) => problems.push(message);
    validateFormula(statOfNode(spec.ratingId), spec.formulaPath, { err, ids: found.ids });
    assert.deepEqual(problems, []);
});

test(spec.names.bundleAttribute, () =>
{
    const own = [{ id: spec.bundleAttributeId, order: 0 }];
    const found = {};
    idSetProblems({ ...contentBundle, attributes: own }, () => {}, found);
    const problems = [];
    const err = (path, message) => problems.push(message);
    validateFormula(statOfNode(spec.bundleAttributeId), spec.formulaPath, { err, ids: found.ids });
    assert.deepEqual(problems, []);
});
