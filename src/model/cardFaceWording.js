import { QUALIFIERS, statusApplied, statusNamed } from './cardFaceProjection.js';

const TOKEN = /\{([\w.]+)\}/g;

/** Lists facts a custom face must retain from its authored description. */
export function MissingFaceWording(definition, registries = null)
{
    if (definition?.faceWording?.mode !== 'custom')
    {
        return [];
    }
    const original = definition.textTemplate || '';
    const custom = definition.faceWording.text || '';
    const missing = [];
    if (!custom.trim())
    {
        missing.push('text');
    }
    const tokens = new Set([...custom.matchAll(TOKEN)].map(match => match[1]));
    for (const match of original.matchAll(TOKEN))
    {
        if (!tokens.has(match[1]))
        {
            missing.push(`{${match[1]}}`);
        }
    }
    for (const [name, full, face = full] of QUALIFIERS)
    {
        if (full.test(original) && !face.test(custom))
        {
            missing.push(name);
        }
    }
    for (const status of registries?.statuses?.all?.() || [])
    {
        if (statusApplied(original, status) && !statusNamed(status, custom))
        {
            missing.push(status.name || status.id);
        }
    }
    for (const keyword of definition.keywords || [])
    {
        if (['exhaust', 'ethereal'].includes(keyword)
            && !custom.toLowerCase().includes(keyword))
        {
            missing.push(keyword);
        }
    }
    return [...new Set(missing)];
}
