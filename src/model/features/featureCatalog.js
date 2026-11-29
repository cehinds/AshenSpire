// Builds the feature catalog from the JSON under content/source/features/: templates merged by
// `extends`, {values.x} and {derived.x} tokens filled, switches and `requires` worked out.
import { FillTemplate } from '../textTemplate.js';
import { LookUpPath } from '../valuePath.js';
import { evaluateRaw } from '../formulas.js';
import { FeatureMigrationProblems, MigrationProblemCodes } from './featureMigrations.js';

const EXTENDS_KEY = 'extends';
const NOTE_KEY = '$note';
const FEATURE_PLACEHOLDER_KEY = '$feature';
const PART_PLACEHOLDER_KEY = 'part';
const VALUE_PLACEHOLDER_KEY = 'value';
const PLACEHOLDER_KEYS = Object.freeze([
    FEATURE_PLACEHOLDER_KEY,
    PART_PLACEHOLDER_KEY,
]);
const TOKEN_SCOPES = Object.freeze([
    'values',
    'derived',
]);
const SWITCH_SCOPE = 'feature';
const WHOLE_TOKEN = /^\{((?:values|derived|feature)\.[\w.]+)\}$/;
const ANY_TOKEN = /\{((?:values|derived|feature)\.[\w.]+)\}/g;
const METHOD_KEY = 'method';
const STATUS_KIND = 'status';
const STATUS_ID_KEY = 'statusId';
const MAX_TEMPLATE_DEPTH = 16;
const NUMBER_FIELD_TYPE = 'number';
const BLANK_KEY = 'blankIs';

export const FeatureProblemCodes = Object.freeze({
    unknownTemplate: 'unknownTemplate',
    templateCycle: 'templateCycle',
    duplicateFeature: 'duplicateFeature',
    unknownRequirement: 'unknownRequirement',
    unknownEvent: 'unknownEvent',
    unknownMethod: 'unknownMethod',
    unknownParam: 'unknownParam',
    missingParam: 'missingParam',
    unknownToken: 'unknownToken',
    unknownFeature: 'unknownFeature',
    unknownPart: 'unknownPart',
    unknownValue: 'unknownValue',
    unknownField: 'unknownField',
    requirementOff: 'requirementOff',
    requirementCycle: 'requirementCycle',
    badFormula: 'badFormula',
    placeholderClash: 'placeholderClash',
    missingStatusId: 'missingStatusId',
    badFieldValue: 'badFieldValue',
    ...MigrationProblemCodes,
});

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mergeDeep(base, over)
{
    const merged = structuredClone(base);
    for (const [key, value] of Object.entries(over))
    {
        const bothObjects = isPlainObject(value) && isPlainObject(merged[key]);
        merged[key] = bothObjects
            ? mergeDeep(merged[key], value)
            : structuredClone(value);
    }
    return merged;
}

function withoutKeys(entry, keys)
{
    return Object.fromEntries(Object.entries(entry).filter(([key]) => !keys.includes(key)));
}

function problem(featureId, path, code, tokens = {})
{
    return {
        feature: featureId,
        path,
        code,
        tokens,
    };
}

function resolveTemplate(templates, name, problems, depth = 0)
{
    const template = templates[name];
    if (!isPlainObject(template))
    {
        problems.push(problem(null, name, FeatureProblemCodes.unknownTemplate, { name }));
        return {};
    }
    if (depth > MAX_TEMPLATE_DEPTH)
    {
        problems.push(problem(null, name, FeatureProblemCodes.templateCycle, { name }));
        return {};
    }
    const own = withoutKeys(template, [EXTENDS_KEY]);
    const parentName = template[EXTENDS_KEY];
    return parentName
        ? mergeDeep(resolveTemplate(templates, parentName, problems, depth + 1), own)
        : own;
}

function resolveEntry(rawFeature, templates, problems)
{
    const templateName = rawFeature[EXTENDS_KEY];
    const own = withoutKeys(rawFeature, [EXTENDS_KEY]);
    if (!templateName)
    {
        return own;
    }
    const base = withoutKeys(resolveTemplate(templates, templateName, problems), [NOTE_KEY]);
    return {
        ...mergeDeep(base, own),
        template: templateName,
    };
}

// {feature.on} is the feature's own switch, so a part can carry it into an old home.
function tokenScope(feature)
{
    return {
        ...Object.fromEntries(TOKEN_SCOPES.map(scope => [scope, feature[scope] ?? {}])),
        [SWITCH_SCOPE]: {
            on: feature.on === true,
        },
    };
}

function fillString(text, scope, onMissing)
{
    const whole = WHOLE_TOKEN.exec(text);
    if (whole)
    {
        const { found, value } = LookUpPath(scope, whole[1]);
        if (!found)
        {
            onMissing(whole[1]);
        }
        return found
            ? value
            : text;
    }
    for (const [, token] of text.matchAll(ANY_TOKEN))
    {
        if (!LookUpPath(scope, token).found)
        {
            onMissing(token);
        }
    }
    return FillTemplate(text, scope);
}

// Fills every {values.x} / {derived.x} token in `value`; a whole-string token keeps its type.
export function FillFeatureTokens(value, scope, onMissing = () => {})
{
    if (typeof value === 'string')
    {
        return fillString(value, scope, onMissing);
    }
    if (Array.isArray(value))
    {
        return value.map(item => FillFeatureTokens(item, scope, onMissing));
    }
    if (isPlainObject(value))
    {
        const entries = Object.entries(value);
        return Object.fromEntries(entries.map(([key, item]) =>
        {
            return [
                key,
                FillFeatureTokens(item, scope, onMissing),
            ];
        }));
    }
    return value;
}

function evaluateDerived(featureId, name, filled, problems)
{
    try
    {
        return evaluateRaw(filled);
    }
    catch (error)
    {
        problems.push(problem(
            featureId,
            `derived.${name}`,
            FeatureProblemCodes.badFormula,
            { message: error.message },
        ));
        return null;
    }
}

function computeDerived(feature, report, problems)
{
    // A derived value may name an earlier one, so each formula reads the results so far.
    const derived = {};
    for (const [name, formula] of Object.entries(feature.derived ?? {}))
    {
        const scope = tokenScope({
            ...feature,
            derived,
        });
        const filled = FillFeatureTokens(formula, scope, report(`derived.${name}`));
        derived[name] = evaluateDerived(feature.id, name, filled, problems);
    }
    return derived;
}

function missingTokenReporter(featureId, problems)
{
    return path => token =>
    {
        problems.push(problem(featureId, path, FeatureProblemCodes.unknownToken, { token }));
    };
}

function switchedOn(features, featureId, path = [])
{
    const feature = features[featureId];
    if (!feature || feature.enabled === false || path.includes(featureId))
    {
        return false;
    }
    const nextPath = [
        ...path,
        featureId,
    ];
    return (feature.requires ?? []).every(required => switchedOn(features, required, nextPath));
}

function requirementCycle(features, featureId, path = [])
{
    if (path.includes(featureId))
    {
        return [
            ...path,
            featureId,
        ];
    }
    const nextPath = [
        ...path,
        featureId,
    ];
    for (const required of features[featureId]?.requires ?? [])
    {
        const cycle = requirementCycle(features, required, nextPath);
        if (cycle)
        {
            return cycle;
        }
    }
    return null;
}

function fillFeature(feature, problems)
{
    const report = missingTokenReporter(feature.id, problems);
    const valued = feature.on
        ? feature
        : mergeDeep(feature, feature.whenOff ?? {});
    const withDerived = {
        ...valued,
        derived: computeDerived(valued, report, problems),
    };
    const scope = tokenScope(withDerived);
    return {
        ...withDerived,
        parts: FillFeatureTokens(withDerived.parts ?? {}, scope, report('parts')),
        rules: FillFeatureTokens(withDerived.rules ?? [], scope, report('rules')),
    };
}

function checkRequirements(features, problems)
{
    for (const feature of Object.values(features))
    {
        const cycle = requirementCycle(features, feature.id);
        if (cycle)
        {
            problems.push(problem(
                feature.id,
                'requires',
                FeatureProblemCodes.requirementCycle,
                { cycle: cycle.join(' > ') },
            ));
            continue;
        }
        for (const [index, required] of (feature.requires ?? []).entries())
        {
            const path = `requires.${index}`;
            if (!features[required])
            {
                problems.push(problem(
                    feature.id,
                    path,
                    FeatureProblemCodes.unknownRequirement,
                    { required },
                ));
            }
            else if (feature.enabled !== false && !switchedOn(features, required))
            {
                problems.push(problem(
                    feature.id,
                    path,
                    FeatureProblemCodes.requirementOff,
                    { required },
                ));
            }
        }
    }
}

function checkStep(feature, step, path, catalog, problems)
{
    const method = catalog.methods.methods[step[METHOD_KEY]];
    if (!method)
    {
        problems.push(problem(
            feature.id,
            path,
            FeatureProblemCodes.unknownMethod,
            { method: step[METHOD_KEY] },
        ));
        return;
    }
    const params = method.params ?? {};
    const unknownNames = Object.keys(step).filter(key => key !== METHOD_KEY && !params[key]);
    const missingNames = Object.keys(params).filter(key => step[key] === undefined);
    for (const name of unknownNames)
    {
        problems.push(problem(
            feature.id,
            `${path}.${name}`,
            FeatureProblemCodes.unknownParam,
            { name },
        ));
    }
    for (const name of missingNames)
    {
        problems.push(problem(
            feature.id,
            `${path}.${name}`,
            FeatureProblemCodes.missingParam,
            { name },
        ));
    }
}

function checkRules(feature, catalog, problems)
{
    for (const [ruleIndex, rule] of (feature.rules ?? []).entries())
    {
        const rulePath = `rules.${ruleIndex}`;
        if (!catalog.parent.events?.[rule.on])
        {
            problems.push(problem(
                feature.id,
                `${rulePath}.on`,
                FeatureProblemCodes.unknownEvent,
                { event: rule.on },
            ));
        }
        for (const [stepIndex, step] of (rule.do ?? []).entries())
        {
            checkStep(feature, step, `${rulePath}.do.${stepIndex}`, catalog, problems);
        }
    }
}

function checkStatusId(feature, problems)
{
    if (feature.kind === STATUS_KIND && !feature[STATUS_ID_KEY])
    {
        problems.push(problem(feature.id, STATUS_ID_KEY, FeatureProblemCodes.missingStatusId));
    }
}

// A field that names its type holds that type; a blank one holds its `blankIs` value.
function fieldValueFits(spec, value)
{
    if (spec?.type !== NUMBER_FIELD_TYPE || Number.isFinite(value))
    {
        return true;
    }
    return Object.hasOwn(spec, BLANK_KEY) && value === spec[BLANK_KEY];
}

function checkFields(feature, problems)
{
    for (const [path, spec] of Object.entries(feature.fields ?? {}))
    {
        const lookup = LookUpPath(feature, path);
        if (!lookup.found)
        {
            problems.push(problem(
                feature.id,
                `fields.${path}`,
                FeatureProblemCodes.unknownField,
                { path },
            ));
        }
        else if (!fieldValueFits(spec, lookup.value))
        {
            problems.push(problem(
                feature.id,
                path,
                FeatureProblemCodes.badFieldValue,
                { path },
            ));
        }
    }
}

function collectFeatures(rawFeatures, templates, problems)
{
    const features = {};
    for (const rawFeature of rawFeatures)
    {
        if (features[rawFeature.id])
        {
            problems.push(problem(
                rawFeature.id,
                'id',
                FeatureProblemCodes.duplicateFeature,
                { id: rawFeature.id },
            ));
            continue;
        }
        features[rawFeature.id] = resolveEntry(rawFeature, templates, problems);
    }
    return features;
}

// { catalog, problems } from the parsed parent, templates, methods and feature files.
export function BuildFeatureCatalog({ parent, templates, methods, features: rawFeatures })
{
    const problems = [];
    const resolved = collectFeatures(rawFeatures, templates, problems);
    const catalog = {
        parent,
        templates,
        methods,
        features: {},
    };
    checkRequirements(resolved, problems);
    for (const [featureId, feature] of Object.entries(resolved))
    {
        const on = switchedOn(resolved, featureId);
        const filled = fillFeature({ ...feature, on }, problems);
        checkRules(filled, catalog, problems);
        checkFields(filled, problems);
        checkStatusId(filled, problems);
        problems.push(...FeatureMigrationProblems(filled, parent));
        catalog.features[featureId] = filled;
    }
    return {
        catalog,
        problems,
    };
}

// {"$feature": id, "value": "values.x"} stands for one filled number or word of the feature.
function projectValue(
    feature,
    path,
    where,
)
{
    const { found, value } = LookUpPath(feature, path);
    if (!found)
    {
        throw new Error(`${where}: ${FeatureProblemCodes.unknownValue} '${feature.id}.${path}'`);
    }
    return structuredClone(value);
}

function projectPlaceholder(placeholder, catalog, where)
{
    const featureId = placeholder[FEATURE_PLACEHOLDER_KEY];
    const partName = placeholder[PART_PLACEHOLDER_KEY];
    const feature = catalog.features[featureId];
    if (!feature)
    {
        throw new Error(`${where}: ${FeatureProblemCodes.unknownFeature} '${featureId}'`);
    }
    if (Object.hasOwn(placeholder, VALUE_PLACEHOLDER_KEY))
    {
        return projectValue(
            feature,
            placeholder[VALUE_PLACEHOLDER_KEY],
            where,
        );
    }
    if (!isPlainObject(feature.parts?.[partName]))
    {
        throw new Error(`${where}: ${FeatureProblemCodes.unknownPart} '${featureId}.${partName}'`);
    }
    const own = withoutKeys(placeholder, PLACEHOLDER_KEYS);
    const clash = Object.keys(own).find(key => Object.hasOwn(feature.parts[partName], key));
    if (clash)
    {
        throw new Error(`${where}: ${FeatureProblemCodes.placeholderClash} '${clash}'`);
    }
    return {
        ...own,
        ...structuredClone(feature.parts[partName]),
    };
}

// Replaces each {"$feature": id, "part": name} object in `data` with that feature's part.
// Each {"$feature": id, "value": path} object becomes that one value.
export function ProjectFeatureParts(data, catalog, where = '')
{
    if (Array.isArray(data))
    {
        return data.map((item, index) =>
        {
            return ProjectFeatureParts(item, catalog, `${where}[${index}]`);
        });
    }
    if (!isPlainObject(data))
    {
        return data;
    }
    if (Object.hasOwn(data, FEATURE_PLACEHOLDER_KEY))
    {
        return projectPlaceholder(data, catalog, where);
    }
    const entries = Object.entries(data);
    return Object.fromEntries(entries.map(([key, value]) =>
    {
        return [
            key,
            ProjectFeatureParts(value, catalog, `${where}.${key}`),
        ];
    }));
}

// The plain-word line for one problem, from the `problems` words in features.json.
export function FeatureProblemText(catalog, entry)
{
    const template = catalog.parent.problems?.[entry.code] ?? entry.code;
    return FillTemplate(template, entry.tokens);
}
