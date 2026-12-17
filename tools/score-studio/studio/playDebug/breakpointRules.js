// Breakpoint rules: making one, testing it against the game's events and the fight's snapshot,
// and its words. The kinds are data (breakpointKinds.json); this draws nothing and keeps no state
// except what the caller passes in, so the stream handler and the tests share it.
import config from './breakpointKinds.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';

const TEXT_ROOT = 'workspaceWatch.breakpoints';
const PATH_SEPARATOR = '.';
const NO_TEXT = '';
const NO_HITS = 0;
const NO_ITEMS = [];
const NUMBER_INPUT = 'number';
const CHOICE_INPUT = 'choice';
const NOT_FOUND = -1;
const STATE_MODE = 'state';
const EVENT_MODE = 'event';
const Operations = Object.freeze({
    below: (value, limit) => value < limit,
    atLeast: (value, limit) => value >= limit,
});
const kindsById = new Map(config.kinds.map((kind) => [kind.id, kind]));
let nextRuleNumber = 1;

/** Every breakpoint kind, in the order the pane lists them. */
export function BreakpointKinds()
{
    return config.kinds;
}

/** The kind with this id, or null. */
export function BreakpointKind(id)
{
    return kindsById.get(id) ?? null;
}

/** The sides an HP rule can watch. */
export function BreakpointSides()
{
    return config.sides;
}

/** A word of the Breakpoints pane. */
export function BreakpointWords(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

/** The label of a kind's input, or of one of its choices. */
export function InputWords(kindId, inputKey)
{
    return BreakpointWords(`kinds.${kindId}.${inputKey}`);
}

function inputOf(kind, key)
{
    return kind.inputs.find((input) => input.key === key);
}

function isSameRule(rule, kindId, inputs)
{
    const kind = BreakpointKind(kindId);
    return rule.kind === kindId
        && rule.value === cleanValue(kind, inputs)
        && rule.side === inputs?.side;
}

/**
 * The problem word key of these inputs for this kind, or null when the rule can be made. With the
 * rules already made, a copy of one is a problem too.
 */
export function RuleProblem(kindId, inputs, rules = NO_ITEMS)
{
    const kind = BreakpointKind(kindId);
    if (!kind)
    {
        return 'noKind';
    }
    const bad = kind.inputs.find((input) =>
    {
        const value = inputs?.[input.key];
        if (input.input === NUMBER_INPUT)
        {
            return !Number.isFinite(Number(value)) || value === NO_TEXT;
        }
        if (input.input === CHOICE_INPUT)
        {
            return !config.sides.includes(value);
        }
        return !input.optional && String(value ?? NO_TEXT).trim() === NO_TEXT;
    });
    if (bad)
    {
        return `needs.${bad.input}`;
    }
    return rules.some((rule) => isSameRule(rule, kindId, inputs))
        ? 'duplicate'
        : null;
}

function cleanValue(kind, inputs)
{
    const input = inputOf(kind, 'value');
    if (input?.input === NUMBER_INPUT)
    {
        return Number(inputs.value);
    }
    return String(inputs?.value ?? NO_TEXT).trim();
}

/** A new rule: { id, kind, value, side, enabled, hits }. */
export function CreateRule(kindId, inputs)
{
    const kind = BreakpointKind(kindId);
    const rule = {
        id: `bp-${nextRuleNumber}`,
        kind: kindId,
        value: cleanValue(kind, inputs),
        enabled: true,
        hits: NO_HITS,
    };
    nextRuleNumber += 1;
    if (inputOf(kind, 'side'))
    {
        rule.side = inputs.side;
    }
    return rule;
}

/** Makes sure new rule ids never repeat the ids of rules loaded from storage. */
export function ReserveRuleIds(rules)
{
    rules.forEach((rule) =>
    {
        const number = Number(String(rule.id).split('-').at(NOT_FOUND));
        if (Number.isFinite(number) && number >= nextRuleNumber)
        {
            nextRuleNumber = number + 1;
        }
    });
}

/** The words of a rule: "card played: strike". */
export function RuleText(rule)
{
    return BreakpointWords(`kinds.${rule.kind}.text`, {
        value: rule.value === NO_TEXT
            ? BreakpointWords('anyValue')
            : rule.value,
        side: rule.side
            ? BreakpointWords(`sides.${rule.side}`)
            : NO_TEXT,
    });
}

/** The value at a dotted path, or undefined. */
export function ValueAtPath(source, path)
{
    return path
        .split(PATH_SEPARATOR)
        .reduce((current, key) => current?.[key], source);
}

function candidatesOf(event, match)
{
    const single = (match.fields ?? NO_ITEMS)
        .map((path) => ValueAtPath(event, path))
        .filter((value) => value !== undefined && value !== null)
        .map(String);
    const listed = (match.listFields ?? NO_ITEMS)
        .flatMap((path) => ValueAtPath(event, path) ?? NO_ITEMS)
        .map(String);
    return [...single, ...listed];
}

function qualifies(match, event)
{
    const hasGate = match.types || match.typeSuffixes || match.presentFields;
    if (!hasGate)
    {
        return true;
    }
    const type = String(event?.type ?? NO_TEXT);
    return Boolean(match.types?.includes(type))
        || Boolean(match.typeSuffixes?.some((suffix) => type.endsWith(suffix)))
        || Boolean(match.presentFields?.some(
            (path) => ValueAtPath(event, path) !== undefined,
        ));
}

/** True when this event is one the rule waits for. */
export function EventMatches(rule, event)
{
    const kind = BreakpointKind(rule.kind);
    if (!rule.enabled || kind?.match.mode !== EVENT_MODE || !qualifies(kind.match, event))
    {
        return false;
    }
    return rule.value === NO_TEXT
        || candidatesOf(event, kind.match).includes(String(rule.value));
}

/** The { rule, event } pairs of the events that hit an enabled rule, in event order. */
export function EventHits(rules, events)
{
    return events.flatMap((event) => rules
        .filter((rule) => EventMatches(rule, event))
        .map((rule) => (
            {
                rule,
                event,
            }
        )));
}

function stateValues(rule, match, snapshot)
{
    if (match.metric === 'turn')
    {
        return [snapshot.turn];
    }
    return (snapshot.sides ?? NO_ITEMS)
        .filter((fighter) => fighter.role === rule.side && fighter.alive !== false)
        .map((fighter) => fighter[match.metric]);
}

/** True when the fight's state satisfies the rule now. */
export function StateMatches(rule, snapshot)
{
    const kind = BreakpointKind(rule.kind);
    if (kind?.match.mode !== STATE_MODE)
    {
        return false;
    }
    const test = Operations[kind.match.op];
    return stateValues(rule, kind.match, snapshot)
        .some((value) => Number.isFinite(value) && test(value, rule.value));
}

/**
 * The enabled state rules that became true with this snapshot. `armed` remembers each rule's last
 * answer: the first snapshot only sets the baseline, so a rule that is already true waits.
 */
export function StateHits(rules, snapshot, armed)
{
    return rules
        .filter((rule) => BreakpointKind(rule.kind)?.match.mode === STATE_MODE)
        .filter((rule) =>
        {
            const now = StateMatches({ ...rule, enabled: true }, snapshot);
            const before = armed.get(rule.id);
            armed.set(rule.id, now);
            return rule.enabled && before === false && now;
        });
}
