import policy from './displayPolicy.json' with { type: 'json' };
import wording from '../../games/ashenspire/ui/wording.json' with { type: 'json' };

// Keep identifiers and saved values unchanged. Only the final displayed text is translated.
// Only fixed literal delimiters can match user text. The data never supplies a regex.
function matchTokens(value, parts)
{
    const values = [];
    if (!value.startsWith(parts[0]) || !value.endsWith(parts.at(-1)))
    {
        return null;
    }
    let at = parts[0].length;
    for (let index = 1; index < parts.length; index++)
    {
        const delimiter = parts[index];
        const end = index === parts.length - 1
            ? value.length - delimiter.length
            : value.indexOf(delimiter, at);
        if (end < at)
        {
            return null;
        }
        values.push(value.slice(at, end));
        at = end + delimiter.length;
    }
    return values;
}

export function CompileWording(overrides)
{
    const exact = new Map();
    const templates = [];
    for (const [from, to] of Object.entries(overrides))
    {
        if (!from.trim() || typeof to !== typeof '' || from === to)
        {
            continue;
        }
        const parts = from.split(/\{\d+\}/g);
        if (parts.length === 1)
        {
            exact.set(from, to);
        }
        else if (parts.some(part => part.trim()))
        {
            templates.push({ parts, to });
        }
    }
    return value =>
    {
        if (!value || exact.has(value))
        {
            return exact.get(value) ?? value;
        }
        for (const { parts, to } of templates)
        {
            const values = matchTokens(value, parts);
            if (values)
            {
                return to.replace(/\{(\d+)\}/g, (token, index) => values[index] ?? token);
            }
        }
        return value;
    };
}

function render(node, translate, rendered)
{
    if (node.nodeType === Node.TEXT_NODE)
    {
        if (rendered.get(node) !== node.data && !node.parentElement?.closest(policy.ignore))
        {
            const next = translate(node.data);
            if (next !== node.data)
            {
                node.data = next;
                rendered.set(node, next);
            }
        }
        return;
    }
    if (!node.getAttribute || node.closest(policy.ignore))
    {
        return;
    }
    const values = rendered.get(node) ?? new Map();
    rendered.set(node, values);
    for (const name of policy.attributes)
    {
        const value = node.getAttribute(name);
        if (!value || values.get(name) === value)
        {
            continue;
        }
        const next = translate(value);
        if (next !== value)
        {
            node.setAttribute(name, next);
            values.set(name, next);
        }
    }
    node.childNodes.forEach(child => render(child, translate, rendered));
}

// Observe only when the user has authored overrides. Disconnect while writing to avoid
// translating a replacement a second time or cycling two phrases.
export function InstallWording(root, optionsFile = wording)
{
    if (!root || !Object.keys(optionsFile.overrides).length)
    {
        return () => {};
    }
    const rendered = new WeakMap();
    const translate = CompileWording(optionsFile.overrides);
    const options = {
        childList: true,
        subtree: true,
        attributeFilter: policy.attributes,
        characterData: true,
    };
    const observer = new MutationObserver(changes =>
    {
        observer.disconnect();
        const nodes = new Set(changes.flatMap(change => change.type === policy.children
            ? [...change.addedNodes]
            : [change.target]));
        for (const node of nodes)
        {
            if (root.contains(node))
            {
                render(node, translate, rendered);
            }
        }
        observer.observe(root, options);
    });
    render(root, translate, rendered);
    observer.observe(root, options);
    return () => observer.disconnect();
}
