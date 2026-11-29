// The shape balance.saveUpgrades must have: rule group ids, onLoad choices and problem codes.
// The words for each problem live in the policy file's problemWords.
import { FillTemplate } from './textTemplate.js';

export const REPIN_TODAY = 'today';
export const REPIN_KEEP = 'keep';
export const REPIN_CHOICES = Object.freeze([
    REPIN_TODAY,
    REPIN_KEEP,
]);
/** The rule group ids balance.saveUpgrades.ruleGroups must name, in the order they re-pin. */
export const REPIN_RULE_GROUP_IDS = Object.freeze([
    'rangePolicy',
    'reactionRules',
    'combatExpansionRules',
    'derivedStats',
    'equipmentProfiles',
    'progression',
    'levelRewards',
]);
export const SAVE_UPGRADE_PROBLEMS = Object.freeze({
    switchNotBoolean: 'switchNotBoolean',
    groupMissing: 'groupMissing',
    groupUnknown: 'groupUnknown',
    onLoadUnknown: 'onLoadUnknown',
    choiceMissing: 'choiceMissing',
    choiceUnknown: 'choiceUnknown',
});

const SWITCH_PATH = 'repinOldRuns';
const GROUPS_PATH = 'ruleGroups';
const CHOICES_PATH = 'choices';
const ON_LOAD_KEY = 'onLoad';
const LIST_SEPARATOR = ', ';
// Keys such as $note describe the file; they are never groups or choices.
const METADATA_PREFIX = '$';

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownKeys(value)
{
    return isPlainObject(value)
        ? Object.keys(value).filter((key) => !key.startsWith(METADATA_PREFIX))
        : [];
}

function problem(
    path,
    code,
    words = {},
)
{
    return {
        path,
        code,
        words,
    };
}

function keySetProblems({
    path,
    keys,
    expected,
    codes,
})
{
    const missing = expected.filter((key) => !keys.includes(key));
    const unknown = keys.filter((key) => !expected.includes(key));
    const named = (code) => (key) =>
    {
        return problem(
            `${path}.${key}`,
            code,
            { name: key },
        );
    };
    return [
        ...missing.map(named(codes.missing)),
        ...unknown.map(named(codes.unknown)),
    ];
}

function onLoadProblems(policy)
{
    const groups = policy.ruleGroups;
    return ownKeys(groups)
        .filter((groupId) => !REPIN_CHOICES.includes(groups[groupId]?.[ON_LOAD_KEY]))
        .map((groupId) =>
        {
            const words = {
                name: groupId,
                value: String(groups[groupId]?.[ON_LOAD_KEY]),
                choices: REPIN_CHOICES.join(LIST_SEPARATOR),
            };
            const path = `${GROUPS_PATH}.${groupId}.${ON_LOAD_KEY}`;
            return problem(
                path,
                SAVE_UPGRADE_PROBLEMS.onLoadUnknown,
                words,
            );
        });
}

/** Every problem in a balance.saveUpgrades policy, as { path, code, words }; [] when sound. */
export function SaveUpgradeProblems(policy)
{
    const source = isPlainObject(policy)
        ? policy
        : {};
    const switchProblems = typeof source.repinOldRuns === 'boolean'
        ? []
        : [problem(SWITCH_PATH, SAVE_UPGRADE_PROBLEMS.switchNotBoolean)];
    const groupCodes = {
        missing: SAVE_UPGRADE_PROBLEMS.groupMissing,
        unknown: SAVE_UPGRADE_PROBLEMS.groupUnknown,
    };
    const choiceCodes = {
        missing: SAVE_UPGRADE_PROBLEMS.choiceMissing,
        unknown: SAVE_UPGRADE_PROBLEMS.choiceUnknown,
    };
    const groupProblems = keySetProblems({
        path: GROUPS_PATH,
        keys: ownKeys(source.ruleGroups),
        expected: REPIN_RULE_GROUP_IDS,
        codes: groupCodes,
    });
    const choiceProblems = keySetProblems({
        path: CHOICES_PATH,
        keys: ownKeys(source.choices),
        expected: REPIN_CHOICES,
        codes: choiceCodes,
    });
    return [
        ...switchProblems,
        ...groupProblems,
        ...onLoadProblems(source),
        ...choiceProblems,
    ];
}

/** A problem in the policy file's own words (problemWords), or its code when the file lacks one. */
export function SaveUpgradeProblemText(policy, found)
{
    const template = policy?.problemWords?.[found.code];
    return typeof template === 'string'
        ? FillTemplate(template, found.words)
        : found.code;
}
