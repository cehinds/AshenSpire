// One pass over the frame: every element a rule of labelRules.json matches becomes a registry
// record with a key from its own ids and text, and the mockup aliases are matched to them.
import rules from '../../config/labelRules.json' with { type: 'json' };
import { OpenMenuAnchor } from '../../kit/menu.js';
import { AliasList } from './labelAliases.js';
import {
    ReadKey,
    ReadName,
} from './labelResolvers.js';

const { keys, scan } = rules;
const SCAN_SOURCE = 'scan';
const FIRST_COPY = 1;

function isIgnored(node)
{
    return Boolean(node.closest(scan.ignore));
}

function uniqueKey(key, context)
{
    const copies = (context.copies.get(key) ?? 0) + 1;
    context.copies.set(key, copies);
    return copies === FIRST_COPY
        ? key
        : `${key}${keys.duplicateSuffix}${copies}`;
}

function nodesOfRule(frame, rule)
{
    const nodes = [...frame.querySelectorAll(rule.selector)].filter((node) => !isIgnored(node));
    return rule.max
        ? nodes.slice(0, rule.max)
        : nodes;
}

function scanRule(frame, rule, context)
{
    return nodesOfRule(frame, rule).flatMap((node) =>
    {
        const base = ReadKey(node, rule.keyParts, context);
        if (!base)
        {
            return [];
        }
        const key = uniqueKey(base, context);
        context.keyOf.set(node, key);
        return [{
            key,
            node,
            kind: rule.kind,
            name: ReadName(node, rule.nameParts, context) || key,
            defaultVisible: rule.defaultVisible,
        }];
    });
}

function nearestOwner(node, context)
{
    for (let at = node.parentElement; at; at = at.parentElement)
    {
        const key = context.keyOf.get(at);
        if (key)
        {
            return key;
        }
    }
    return null;
}

function aliasNode(frame, alias, context)
{
    const found = [...frame.querySelectorAll(alias.selector)].filter((node) => !isIgnored(node));
    const owned = found.find((node) => context.keyOf.has(node));
    const shown = found.find((node) => node.checkVisibility?.({ visibilityProperty: true }));
    return owned ?? shown ?? found[0] ?? null;
}

function bindAliases(frame, specs, context)
{
    const byKey = new Map(specs.map((spec) => [spec.key, spec]));
    const seeds = [];
    AliasList().forEach((alias) =>
    {
        const node = aliasNode(frame, alias, context);
        const owner = byKey.get(context.keyOf.get(node));
        const fresh = owner && !owner.alias
            ? owner
            : null;
        const target = fresh ?? {
            key: `${keys.aliasPrefix}${alias.code}`,
            node,
            kind: keys.aliasKind,
            defaultVisible: true,
        };
        Object.assign(target, {
            name: alias.name,
            alias: alias.code,
            aliasParent: alias.aliasParent,
            about: alias.about,
            options: alias.options,
            isRegion: alias.isRegion,
        });
        if (node && !fresh)
        {
            seeds.push(target);
        }
    });
    return seeds;
}

function withParents(specs, context)
{
    return specs.map((spec) => ({
        ...spec,
        parentKey: spec.isRegion
            ? null
            : nearestOwner(spec.node, context),
    }));
}

/** Registers what the frame holds now; records of the scan that are gone are removed. */
export function ScanLabels(frame, registry)
{
    const context = {
        keyOf: new Map(),
        copies: new Map(),
        openMenuAnchor: OpenMenuAnchor,
    };
    const specs = rules.sources.flatMap((rule) => scanRule(frame, rule, context));
    const seeds = bindAliases(frame, specs, context);
    seeds
        .filter((seed) => !context.keyOf.has(seed.node))
        .forEach((seed) => context.keyOf.set(seed.node, seed.key));
    registry.Sync(SCAN_SOURCE, withParents([...specs, ...seeds], context));
}
