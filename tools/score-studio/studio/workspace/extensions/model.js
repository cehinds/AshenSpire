import { Compile, GameTransfer, ProjectHost } from '../../../workshop/projects.js';
import config from './designer.json' with { type: 'json' };

const { words } = config;

/**
 * Compiles against the installed catalog and resolves declared dependencies and defaults.
 * @param {object} data Declarative component document.
 * @param {object} installed Trusted Workshop host, with no user-selected module sources.
 * @returns {object} Isolated Workshop host, example project, and compiled state.
 */
export function CompileComponent(data, installed)
{
    const components = [structuredClone(data)];
    const host = ProjectHost(installed, { components });
    const { id, label } = data.manifest;
    const entry = host.packages.get(id);
    const draft = host.registry.create(
        config.package.projectPrefix + id,
        label,
        [id],
    );
    draft.components = components;
    const compiled = Compile(host, draft);
    if (!GameTransfer(draft).portable)
    {
        throw new Error(words.oversize);
    }
    return {
        host,
        draft,
        compiled,
        entry,
    };
}

/**
 * Generates an inspector field with a unique ID and label, optionally cloning an existing field.
 * @param {Array} fields Existing inspector controls.
 * @param {string} type Built-in Workshop control type.
 * @param {object} [original] Field to duplicate.
 * @returns {object} A fresh, independent inspector control.
 */
export function NewField(
    fields,
    type,
    original = null,
)
{
    const source = original ?? config.templates[type];
    const prefix = original?.id ?? type;
    let id = prefix;
    let label = source.label;
    let index = 1;
    while (
        fields.some(field => field.id === id || field.label.toLowerCase() === label.toLowerCase())
    )
    {
        index++;
        id = prefix + index;
        label = [source.label, index].join(config.spacing);
    }
    return {
        ...structuredClone(source),
        type,
        id,
        label,
    };
}
