// Structured event triggers field renderer reusing the card Triggers editor (triggersEditor.js).
import { El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { DomTag } from '../../studio/kit/dom.js';

const HOST_CLASS = 'ct-triggers rows ce-triggers-field';
const INTERACTIVE_SELECTOR = 'input, select, textarea, button';
let editorModulesPromise = null;

function loadTriggerModules()
{
    if (!editorModulesPromise)
    {
        editorModulesPromise = Promise.all([
            import('../../studio/workspace/inspector/triggerTagChoices.js'),
            import('../../studio/workspace/inspector/triggersEditor.js'),
        ]).catch((error) =>
        {
            editorModulesPromise = null;
            throw error;
        });
    }
    return editorModulesPromise;
}

function lockHostControls(host)
{
    host.querySelectorAll(INTERACTIVE_SELECTOR).forEach((control) =>
    {
        control.disabled = true;
    });
}

/** Renders a list of combat triggers using the same structured picker rows as cards. */
export class TriggersFieldRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const draft = {
            triggers: Array.isArray(value) ? structuredClone(value) : [],
        };
        const host = El(DomTag.Div, { className: HOST_CLASS });
        const emit = () =>
        {
            const list = Array.isArray(draft.triggers) ? draft.triggers : [];
            const next = list.length
                ? structuredClone(list)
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
                        if (field.readOnly)
                        {
                            return;
                        }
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
                if (field.readOnly)
                {
                    lockHostControls(host);
                }
            };
            render();
        }).catch(() => undefined);
        return host;
    }
}
