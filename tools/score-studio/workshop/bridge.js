// The embedded editor owns an isolated document. Only explicit host actions cross this boundary.
import { CreateProjectRegistry } from '../../../engine/core/projects/registry.js';
import { packages } from './packages/ashen/index.js';
import { DomTag, DomEvent } from '../studio/kit/dom.js';
import { ReadStoredJson } from '../studio/studioEnv.js';
import config from './workshop.json' with { type: 'json' };
import catalog from './catalog.json' with { type: 'json' };

const { native } = catalog;
const tools = CreateProjectRegistry(packages);
export const WorkshopLabel = config.title;

export function StudioTool(id, row)
{
    const saved = ReadStoredJson(config.storage + native.id, null);
    // A damaged local profile must never hide working Studio commands.
    if (saved?.id === native.id && !tools.issues(saved).length)
    {
        if (!saved.modules.some(item => item?.id === id && item.enabled === true))
        {
            return null;
        }
    }
    return row;
}

export function OpenWorkshop(
    actions,
    template,
    closed,
    component,
)
{
    const opener = document.activeElement;
    const dialog = document.createElement(DomTag.Dialog);
    const frame = document.createElement(config.selectors.frame);
    dialog.setAttribute(config.attrs.label, config.title);
    dialog.style.cssText = config.style.dialog;
    frame.style.cssText = config.style.frame;
    frame.setAttribute(config.attrs.label, config.title);
    function close()
    {
        if (frame.workshop.canClose && !frame.workshop.canClose())
        {
            return false;
        }
        dialog.close();
        dialog.remove();
        closed?.();
        opener?.focus();
        return true;
    }
    frame.workshop = {
        template,
        component,
        close,
        open(id)
        {
            if (native.modules.includes(id) && close())
            {
                actions?.[id]?.({ action: id })?.run();
            }
        },
    };
    dialog.addEventListener(DomEvent.Cancel, event =>
    {
        event.preventDefault();
        close();
    });
    frame.src = import.meta.resolve(config.file);
    dialog.append(frame);
    document.body.append(dialog);
    dialog.showModal();
}
