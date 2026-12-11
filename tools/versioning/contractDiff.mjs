// tools/versioning/contractDiff.mjs - finds breaking changes between two versions of a contract.
import config from './versioningConfig.json' with { type: 'json' };
import { FillText } from './versionText.mjs';

const ID_PATTERN = new RegExp(config.contracts.idPattern);
const KEYS = config.contracts.keys;

function isSchema(value)
{
    return Object(value) === value && !Array.isArray(value);
}

function childPath(path, ...parts)
{
    return [path, ...parts].join(config.contracts.pathSeparator);
}

// No type means any type, so adding one narrows; dropping one of a list narrows too.
function typeNarrowed(base, head)
{
    const headTypes = [head[KEYS.type]].flat().filter(Boolean);
    if (headTypes.length === 0)
    {
        return false;
    }
    const baseTypes = [base[KEYS.type]].flat().filter(Boolean);
    return baseTypes.length === 0 || baseTypes.some((type) => !headTypes.includes(type));
}

function localChanges(
    base,
    head,
    path,
)
{
    const baseProperties = base[KEYS.properties] ?? {};
    const headProperties = head[KEYS.properties] ?? {};
    const baseRequired = base[KEYS.required] ?? [];
    const removed = Object.keys(baseProperties)
        .filter((name) => !Object.hasOwn(headProperties, name))
        .map((name) =>
        {
            return { kind: config.message.removedProperty, path: childPath(path, name) };
        });
    const required = (head[KEYS.required] ?? [])
        .filter((name) => !baseRequired.includes(name))
        .map((name) =>
        {
            return { kind: config.message.newRequired, path: childPath(path, name) };
        });
    const narrowed = typeNarrowed(base, head)
        ? [{
            kind: config.message.narrowedType,
            path,
        }]
        : [];
    return [
        ...removed,
        ...required,
        ...narrowed,
    ];
}

function nestedPairs(
    base,
    head,
    path,
)
{
    const named = config.contracts.definitionKeys.flatMap((key) =>
    {
        const baseMap = base[key] ?? {};
        const headMap = head[key] ?? {};
        return Object.keys(baseMap)
            .filter((name) => Object.hasOwn(headMap, name))
            .map((name) => [
                baseMap[name],
                headMap[name],
                childPath(
                    path,
                    key,
                    name,
                ),
            ]);
    });
    const single = config.contracts.childKeys.map((key) =>
    {
        return [
            base[key],
            head[key],
            childPath(path, key),
        ];
    });
    return [...named, ...single];
}

/**
 * Lists the breaking changes from a base schema to a head schema: a removed property,
 * a newly required property, or a narrowed type, at any depth.
 * @param {object} base The base schema.
 * @param {object} head The head schema.
 * @param {string} [path] The JSON path of the schemas.
 * @returns {Array<{kind: string, path: string}>} The changes; kind is the message template.
 */
export function BreakingChanges(
    base,
    head,
    path = config.contracts.rootPath,
)
{
    if (!isSchema(base) || !isSchema(head))
    {
        return [];
    }
    const nested = nestedPairs(
        base,
        head,
        path,
    ).flatMap(([
        baseChild,
        headChild,
        childAt,
    ]) =>
    {
        return BreakingChanges(
            baseChild,
            headChild,
            childAt,
        );
    });
    return [
        ...localChanges(
            base,
            head,
            path,
        ),
        ...nested,
    ];
}

/**
 * The major version in a contract's $id (id@major), or null when it has none.
 * @param {object} schema The schema.
 * @returns {number|null} The major.
 */
export function ContractMajor(schema)
{
    const match = String(schema?.[config.contracts.idKey] ?? '').match(ID_PATTERN);
    return match
        ? Number(match.groups.major)
        : null;
}

/**
 * The problems with one contract: an $id without a major, or a breaking change against
 * its base without a higher major.
 * @param {string} file The contract's path, for messages.
 * @param {object|null} base The base schema, or null when the contract is new.
 * @param {object} head The head schema.
 * @returns {string[]} The problem messages.
 */
export function ContractProblems(
    file,
    base,
    head,
)
{
    const headMajor = ContractMajor(head);
    if (headMajor === null)
    {
        return [FillText(config.message.idMissingMajor, { [config.token.file]: file })];
    }
    if (!base || headMajor > (ContractMajor(base) ?? 0))
    {
        return [];
    }
    return BreakingChanges(base, head).map((change) =>
    {
        return FillText(change.kind, {
            [config.token.file]: file,
            [config.token.path]: change.path,
            [config.token.major]: headMajor,
        });
    });
}
