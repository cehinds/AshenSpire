// Structured event triggers field renderer reusing the card Triggers editor (triggersEditor.js).
import { El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';

const HOST_CLASS = 'ct-triggers rows ce-triggers-field';
let editorModulesPromise = null;

function loadTriggerModules()
{
    editorModulesPromise ||= Promise.all([
        import('../../studio/workspace/inspector/triggerTagChoices.js'),
        import('../../studio/workspace/inspector/triggersEditor.js'),
    ]);
    return editorModulesPromise;
}

/** Renders a list of combat triggers using the same structured picker rows as cards. */
export class TriggersFieldRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const draft = {
            triggers: Array.isArray(value) ? structuredClone(value) : [],
        };
        const host = El('div', { className: HOST_CLASS });
        const emit = () =>
        {
            const next = draft.triggers.length
                ? structuredClone(draft.triggers)
                : (field.omitEmpty ? undefined : []);
            context.onChange(next);
        };
        loadTriggerModules().then(([tagMod, triggersMod]) =>
        {
            const render = () =>
            {
                const binding = {
                    record: draft,
                    edit: (mutate) =>
                    {
                        mutate(draft);
                        render();
                        emit();
                    },
                    announce: () => undefined,
                    tagChoices: tagMod.TagChoices,
                };
                host.replaceChildren(
                    triggersMod.TriggersAddLink(binding),
                    ...triggersMod.TriggerRowNodes(binding),
                );
            };
            render();
        });
        return host;
    }
}
