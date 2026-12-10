// The </> code views of the Attributes tab: what each section reads as JSON, and how Apply checks
// and writes it. Every write that edits saved data pushes one undo step first.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    attributeMigrationConfig,
} from '../../../src/content/generated/attributeMigrationConfig.js';
import {
    ATTRIBUTE_TRIGGER_EVENTS,
    ATTRIBUTE_TRIGGER_OPS,
} from '../../../src/engine/attributeTriggers.js';
import { MountSectionCode } from './kit/sectionCode.js';
import {
    CheckAttribute,
    CheckAttributeList,
    CheckCalculator,
    CheckFormulaRules,
    CheckGoverned,
    CheckTriggerRules,
} from './attributeCodeChecks.js';
import refreshConfig from './attributeRefresh.json' with { type: 'json' };
import {
    GovernedStats,
    SetGovernedStats,
} from './attributeGovernedStats.js';

const DEFAULTS = systemsConfig.attributeDefaults;
const IDS = DEFAULTS.codeSectionIds;
const CALC_KEYS = DEFAULTS.codeChecks.calcKeys;
const FIRST_INDEX = 0;

function attributeIdsOf(state)
{
    return state.attributes.map(attribute => attribute.id);
}

function rulesOf(state)
{
    return state.derivedStatRules?.rules ?? {};
}

// Runs the check; on a problem returns its message, else writes the value as one undo step.
function checked(problem, write)
{
    if (problem)
    {
        return problem;
    }
    write();
    return null;
}

function listSpec(context)
{
    const { state } = context;
    return {
        read: () => state.attributes,
        apply: value => checked(
            CheckAttributeList(value, {
                path: [IDS.list],
                minCount: attributeMigrationConfig.minMappingRows,
            }),
            () =>
            {
                context.pushUndo();
                state.attributes = value;
                state.selectedId = value.some(entry => entry.id === state.selectedId)
                    ? state.selectedId
                    : value[FIRST_INDEX].id;
                state.openId = null;
                context.afterChange();
                context.render();
            },
        ),
    };
}

function editorSpec(context, attribute)
{
    const { state } = context;
    return {
        read: () => attribute,
        apply: value => checked(
            CheckAttribute(value, {
                path: [IDS.editor],
                currentId: attribute.id,
            }),
            () =>
            {
                context.pushUndo();
                state.attributes[state.attributes.indexOf(attribute)] = value;
                context.render();
            },
        ),
    };
}

function formulasSpec(context)
{
    const { state } = context;
    return {
        read: () => rulesOf(state),
        apply: value => checked(
            CheckFormulaRules(value, {
                path: [IDS.formulas],
                attributeIds: attributeIdsOf(state),
                roundingModes: DEFAULTS.roundingModes,
            }),
            () =>
            {
                context.pushUndo();
                state.derivedStatRules = {
                    ...state.derivedStatRules,
                    rules: value,
                };
                context.render();
            },
        ),
    };
}

function triggersSpec(context, attribute)
{
    return {
        read: () => attribute.triggeredRules ?? [],
        apply: value => checked(
            CheckTriggerRules(value, {
                path: [IDS.triggers],
                events: ATTRIBUTE_TRIGGER_EVENTS,
                ops: ATTRIBUTE_TRIGGER_OPS,
            }),
            () =>
            {
                context.pushUndo();
                attribute.triggeredRules = value;
                context.render(refreshConfig.bundles.triggerEdit);
            },
        ),
    };
}

// The calculator's inputs are not saved data, so they are written without an undo step.
function calculatorSpec(context)
{
    const { state } = context;
    return {
        read: () => (
            {
                [CALC_KEYS.class]: state.calcClass,
                [CALC_KEYS.level]: state.calcLevel,
                [CALC_KEYS.attributes]: state.calcAttrs,
            }
        ),
        apply: value => checked(
            CheckCalculator(value, {
                path: [IDS.calculator],
                classIds: systemsConfig.classIds,
                attributeIds: attributeIdsOf(state),
            }),
            () =>
            {
                state.calcClass = value[CALC_KEYS.class];
                state.calcLevel = value[CALC_KEYS.level];
                state.calcAttrs = value[CALC_KEYS.attributes];
                context.afterChange();
                context.render();
            },
        ),
    };
}

function weightsOf(rules, attributeId)
{
    return Object.fromEntries(
        GovernedStats(rules, attributeId).map(statId => [statId, rules[statId][attributeId]]),
    );
}

function withWeights(rules, attributeId, weights)
{
    const governed = SetGovernedStats(
        rules,
        attributeId,
        Object.keys(weights),
        attributeMigrationConfig.defaultWeight,
    );
    return Object.fromEntries(Object.entries(governed).map(([statId, row]) => [
        statId,
        Object.hasOwn(weights, statId)
            ? {
                ...row,
                [attributeId]: weights[statId],
            }
            : row,
    ]));
}

function governsSpec(context, attribute)
{
    const { state } = context;
    return {
        read: () => weightsOf(rulesOf(state), attribute.id),
        apply: value => checked(
            CheckGoverned(value, {
                path: [IDS.governs],
                statIds: Object.keys(rulesOf(state)),
            }),
            () =>
            {
                context.pushUndo();
                state.derivedStatRules = {
                    ...state.derivedStatRules,
                    rules: withWeights(rulesOf(state), attribute.id, value),
                };
                context.render();
            },
        ),
    };
}

function specsFor(context)
{
    const { state } = context;
    const selected = state.attributes.find(attribute => attribute.id === state.selectedId);
    const opened = state.attributes.find(attribute => attribute.id === state.openId);
    return {
        [IDS.list]: listSpec(context),
        [IDS.formulas]: formulasSpec(context),
        [IDS.calculator]: calculatorSpec(context),
        ...(selected && { [IDS.triggers]: triggersSpec(context, selected) }),
        ...(opened && {
            [IDS.editor]: editorSpec(context, opened),
            [IDS.governs]: governsSpec(context, opened),
        }),
    };
}

/**
 * Mounts the code view of every section that is on screen.
 * context: state, pushUndo, render, afterChange.
 */
export function MountAttributeCode(root, context)
{
    MountSectionCode({
        root,
        sections: DEFAULTS.codeSections,
        specs: specsFor(context),
    });
}

/** Checks a section's JSON and writes it as one undo step; returns the problem, or null. */
export function ApplySectionJson(context, sectionId, value)
{
    return specsFor(context)[sectionId]?.apply(value) ?? null;
}

/** The data a section edits, as its code view reads it; undefined for a section not on screen. */
export function ReadSectionJson(context, sectionId)
{
    return specsFor(context)[sectionId]?.read();
}
