// Label codes from keys, by one rule in config: an alias keeps its mockup code; any other object
// gets its parent's code, a separator and a slot taken from a hash of its own key. The same keys
// and parents always give the same codes, and adding an object moves only one that shares its slot.
import rules from '../../config/labelRules.json' with { type: 'json' };

const { codes } = rules;
const ALPHABET_SIZE = codes.alphabet.length;
const SLOT_COUNT = ALPHABET_SIZE ** codes.slotLength;
const ZERO_BITS = 0;

function hashOf(text)
{
    let hash = codes.hashSeed;
    for (const character of text)
    {
        hash = Math.imul(hash ^ character.codePointAt(0), codes.hashPrime);
    }
    return hash >>> ZERO_BITS;
}

function slotText(slot)
{
    let rest = slot;
    let text = '';
    for (let place = 0; place < codes.slotLength; place += 1)
    {
        text = codes.alphabet[rest % ALPHABET_SIZE] + text;
        rest = Math.floor(rest / ALPHABET_SIZE);
    }
    return text;
}

// Plain code-unit order, so codes are the same on every machine and locale.
function byKey(left, right)
{
    if (left.key === right.key)
    {
        return 0;
    }
    return left.key < right.key
        ? -1
        : 1;
}

function groupsByParent(nodes)
{
    const groups = new Map();
    nodes.forEach((node) =>
    {
        const siblings = groups.get(node.parentKey) ?? [];
        siblings.push(node);
        groups.set(node.parentKey, siblings);
    });
    groups.forEach((siblings) => siblings.sort(byKey));
    return groups;
}

function prefixOf(node, parentCode)
{
    if (parentCode !== null)
    {
        return `${parentCode}${codes.childSeparator}`;
    }
    return node.isGroup
        ? codes.groupPrefix
        : codes.rootPrefix;
}

function freeCode(node, parentCode, used)
{
    const prefix = prefixOf(node, parentCode);
    let slot = hashOf(node.key) % SLOT_COUNT;
    while (used.has(`${prefix}${slotText(slot)}`))
    {
        slot = (slot + 1) % SLOT_COUNT;
    }
    return `${prefix}${slotText(slot)}`;
}

/**
 * The code of every node. nodes: [{ key, parentKey (null at the top), alias, isGroup }] where a
 * parent is always another node. Returns a Map of key to code.
 */
export function AssignCodes(nodes)
{
    const byParent = groupsByParent(nodes);
    const used = new Set(nodes.filter((node) => node.alias).map((node) => node.alias));
    const result = new Map();
    const queue = [null];
    while (queue.length > 0)
    {
        const parentKey = queue.shift();
        const parentCode = parentKey === null
            ? null
            : result.get(parentKey);
        for (const node of byParent.get(parentKey) ?? [])
        {
            const code = node.alias ?? freeCode(node, parentCode, used);
            used.add(code);
            result.set(node.key, code);
            queue.push(node.key);
        }
    }
    return result;
}
