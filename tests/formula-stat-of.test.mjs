// The statOf formula op: evaluation, card-face words, and the content door's reference check.
import test from 'node:test';
import assert from 'node:assert/strict';
import spec from './fixtures/formula-stat-of.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { evaluate, describeFormula, FORMULA_OPS } from '../src/model/formulas.js';
import { validateFormula } from '../src/model/validate.js';
import { idSetProblems } from '../src/model/validate/idSets.js';

const SELF = spec.selfEntity;

function evalCtx(entity)
{
    return { entities: { [SELF]: entity } };
}

function statOfNode(key, extra = {})
{
    return {
        f: spec.opName,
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
    assert.ok(FORMULA_OPS.includes(spec.opName));
    const ctx = evalCtx(spec.entity);
    assert.equal(evaluate(statOfNode(spec.attributeId), ctx), spec.expected.attribute);
    assert.equal(evaluate(statOfNode(spec.entityRatingId), ctx), spec.expected.rating);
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
    for (const name of spec.describeNames)
    {
        assert.equal(describeFormula(spec.describe[name].node), spec.describe[name].text, name);
    }
    for (const name of spec.describeBadNames)
    {
        assert.equal(describeFormula(spec.describe[name].node), undefined, name);
    }
});

test(spec.names.refused, () =>
{
    const node = statOfNode(spec.customId);
    const problems = doorProblems(node, false);
    assert.ok(problems.some(problem => problem.path === [spec.formulaPath, spec.keyField].join(spec.pathJoin)));
    const wrongField = doorProblems(statOfNode(spec.customId, { per: spec.badPer }), true);
    assert.ok(wrongField.some(problem => problem.path === [spec.formulaPath, spec.perField].join(spec.pathJoin)));
});

test(spec.names.accepted, () =>
{
    assert.deepEqual(doorProblems(statOfNode(spec.customId), true), []);
    assert.deepEqual(doorProblems(statOfNode(spec.attributeId), false), []);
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
