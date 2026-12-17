// The breakpoint rules of this Studio: kept in the browser per project, changed here, and told to
// whoever draws them. A hit adds to a rule's count and nothing else.
import config from './playWatch.json' with { type: 'json' };
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../studioEnv.js';
import {
    CreateRule,
    ReserveRuleIds,
} from './breakpointRules.js';
import { ScopedKey } from './playWatchScope.js';

const STORAGE_KEY = ScopedKey(config.storage.breakpoints);
const NO_RULES = [];
const ONE_HIT = 1;
const listeners = new Set();
let rules = null;

function loaded()
{
    if (rules === null)
    {
        const stored = ReadStoredJson(STORAGE_KEY, NO_RULES);
        rules = Array.isArray(stored)
            ? stored
            : [...NO_RULES];
        ReserveRuleIds(rules);
    }
    return rules;
}

function changed()
{
    WriteStoredJson(STORAGE_KEY, loaded());
    listeners.forEach((listener) => listener(loaded()));
}

/** The rules, in the order they were added. */
export function BreakpointRules()
{
    return loaded();
}

/** Calls the listener with the rules whenever they change; returns the remover. */
export function SubscribeBreakpoints(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Adds a rule of this kind from the form's inputs and returns it. */
export function AddBreakpoint(kindId, inputs)
{
    const rule = CreateRule(kindId, inputs);
    loaded().push(rule);
    changed();
    return rule;
}

/** Removes the rule with this id. */
export function RemoveBreakpoint(id)
{
    rules = loaded().filter((rule) => rule.id !== id);
    changed();
}

/** Turns the rule with this id on or off. */
export function SetBreakpointEnabled(id, enabled)
{
    const rule = loaded().find((candidate) => candidate.id === id);
    if (rule)
    {
        rule.enabled = enabled;
        changed();
    }
}

/** Counts one hit on the rule with this id. */
export function CountBreakpointHit(id)
{
    const rule = loaded().find((candidate) => candidate.id === id);
    if (rule)
    {
        rule.hits += ONE_HIT;
        changed();
    }
}

/** Sets every rule's hit count back to none. */
export function ResetBreakpointHits()
{
    loaded().forEach((rule) =>
    {
        rule.hits = 0;
    });
    changed();
}
