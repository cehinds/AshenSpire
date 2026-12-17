// The one table-wiring loop: each binding row ties an element's event to an action named in the
// module's actions object. Rows bind in table order, so each element keeps its listener order.
import {
    ById,
    Delegate,
    MaybeById,
    On,
    Query,
    QueryAll,
} from './dom.js';
import { ValueAtPath } from '../../../../src/model/valuePath.js';
import binderTable from './controlBinder.json' with { type: 'json' };

const BinderError = binderTable.errors;
const UNKNOWN_ACTION_PREFIX = BinderError.unknownAction;
const MISSING_TARGET_PREFIX = BinderError.missingTarget;
const MISSING_EVENT_PREFIX = BinderError.missingEvent;
const UNKNOWN_ID_PATH_PREFIX = BinderError.unknownIdPath;
const UNKNOWN_ID_LIST_PREFIX = BinderError.unknownIdList;
const NO_MATCH_PREFIX = BinderError.noMatch;
const UNKNOWN_GLOBAL_PREFIX = BinderError.unknownGlobal;
const UNKNOWN_FIELD_PATH_PREFIX = BinderError.unknownFieldPath;
const DELEGATE_FLAGS_PREFIX = BinderError.delegateFlags;
const PATHED_FIELDS = Object.freeze(binderTable.pathedFields);
const PATH_SUFFIX = binderTable.pathSuffix;
const NO_ARGS = Object.freeze([]);
// An element a selectorAll row found, kept off the JSON-shaped row fields.
const FOUND_ELEMENT = Symbol('foundElement');

function bindingName(binding)
{
    return binding.id
        || binding.idPath
        || binding.target
        || binding.global
        || binding.selector
        || binding.selectorAll
        || binding.action;
}

// global names a page-wide object (document or window); optional does not excuse a wrong name.
function globalTarget(binding)
{
    const found = globalThis[binding.global];
    if (!found?.addEventListener)
    {
        throw new Error(UNKNOWN_GLOBAL_PREFIX + binding.global);
    }
    return found;
}

// idPath is a dot path into options.ids, so an id the module also reads lives in one place.
function bindingId(binding, options)
{
    if (!binding.idPath)
    {
        return binding.id;
    }
    const id = ValueAtPath(options.ids, binding.idPath);
    if (!id)
    {
        throw new Error(UNKNOWN_ID_PATH_PREFIX + binding.idPath);
    }
    return id;
}

// Each <field>Path is a dot path into options.ids, so a value the module also reads lives once.
function resolvePaths(binding, options)
{
    const resolved = { ...binding };
    for (const field of PATHED_FIELDS)
    {
        const path = binding[field + PATH_SUFFIX];
        if (!path)
        {
            continue;
        }
        const value = ValueAtPath(options.ids, path);
        if (!value)
        {
            throw new Error(UNKNOWN_FIELD_PATH_PREFIX + path);
        }
        resolved[field] = value;
    }
    return resolved;
}

// Checked before a row expands, so a row that matches no element still names a real action.
function checkRow(
    binding,
    actions,
    options,
)
{
    actionFor(binding, actions);
    const resolved = resolvePaths(binding, options);
    if (!resolved.event)
    {
        throw new Error(MISSING_EVENT_PREFIX + bindingName(binding));
    }
    if (resolved.delegate && (resolved.key || resolved.capture))
    {
        throw new Error(DELEGATE_FLAGS_PREFIX + bindingName(binding));
    }
    return resolved;
}

// selectorAll binds the row to every match inside options.root, in document order.
function expandSelectorAll(binding, options)
{
    const { selectorAll, ...row } = binding;
    const found = QueryAll(selectorAll, options.root ?? document);
    if (!found.length && !binding.optional)
    {
        throw new Error(NO_MATCH_PREFIX + selectorAll);
    }
    return found.map(element => ({
        ...row,
        [FOUND_ELEMENT]: element,
    }));
}

// idListPath is a dot path to a list of ids in options.ids; the row binds once per id, in order.
function expandRow(binding, options)
{
    if (binding.selectorAll)
    {
        return expandSelectorAll(binding, options);
    }
    const { idListPath, ...row } = binding;
    if (!idListPath)
    {
        return [binding];
    }
    const ids = ValueAtPath(options.ids, idListPath);
    if (!Array.isArray(ids))
    {
        throw new Error(UNKNOWN_ID_LIST_PREFIX + idListPath);
    }
    return ids.map(id => ({
        ...row,
        id,
    }));
}

function actionFor(binding, actions)
{
    const action = actions[binding.action];
    if (typeof action !== 'function')
    {
        throw new Error(UNKNOWN_ACTION_PREFIX + binding.action);
    }
    return action;
}

// A row names its element by id or idPath, by a global, by a named target the caller passes, by a
// selector (or selectorAll) inside options.root, or, with none of those, it is options.root itself.
function findTarget(binding, options)
{
    if (binding[FOUND_ELEMENT])
    {
        return binding[FOUND_ELEMENT];
    }
    if (binding.global)
    {
        return globalTarget(binding);
    }
    const id = bindingId(binding, options);
    if (id)
    {
        return binding.optional
            ? MaybeById(id)
            : ById(id);
    }
    if (binding.target)
    {
        return options.targets?.[binding.target] ?? null;
    }
    const root = options.root ?? document;
    return binding.selector
        ? Query(binding.selector, root)
        : options.root ?? null;
}

function requiredTarget(binding, options)
{
    const target = findTarget(binding, options);
    if (!target && !binding.optional)
    {
        throw new Error(MISSING_TARGET_PREFIX + bindingName(binding));
    }
    return target;
}

// key runs the action only for that KeyboardEvent.key; with no args and no key the action itself is
// the listener, exactly as a hand-wired addEventListener.
function plainListener(binding, action)
{
    const args = binding.args ?? NO_ARGS;
    if (!binding.key)
    {
        return args.length
            ? event => action(event, ...args)
            : action;
    }
    return event =>
    {
        if (event.key === binding.key)
        {
            action(event, ...args);
        }
    };
}

function listenTo(
    target,
    binding,
    action,
)
{
    const args = binding.args ?? NO_ARGS;
    if (binding.delegate)
    {
        const onMatch = (event, match) =>
        {
            action(
                event,
                match,
                ...args,
            );
        };
        return Delegate(
            target,
            binding.event,
            binding.delegate,
            onMatch,
        );
    }
    return On(
        target,
        binding.event,
        plainListener(binding, action),
        binding.capture,
    );
}

function bindOne(
    binding,
    actions,
    options,
)
{
    const action = actionFor(binding, actions);
    const target = requiredTarget(binding, options);
    if (!target)
    {
        return null;
    }
    return listenTo(
        target,
        binding,
        action,
    );
}

/**
 * Binds every row of `bindings` in order to `actions[row.action]`; returns a function that
 * removes them all. Throws on an unknown action or a missing element unless the row is optional.
 */
export function BindControls(
    bindings,
    actions,
    options = {},
)
{
    const removers = bindings
        .map(binding => checkRow(
            binding,
            actions,
            options,
        ))
        .flatMap(binding => expandRow(binding, options))
        .map(binding => bindOne(
            binding,
            actions,
            options,
        ))
        .filter(Boolean);
    return () =>
    {
        removers.forEach(remove => remove());
    };
}
