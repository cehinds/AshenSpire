import { CustomModal } from '../kit/modal.js';

// The adapter owns its data and the Unity file boundary. Never write the web game's draft.
export function OpenImpact(entry)
{
    return CustomModal({
        documentKey: entry.action,
        title: entry.label,
        confirm: entry.close,
        cancelLabel: '',
        text: entry.hint,
        fill(box)
        {
            const frame = document.createElement('iframe');
            frame.title = entry.label;
            frame.src = entry.url;
            frame.style.cssText = 'width:100%;height:min(70vh,690px);min-height:300px;border:0;flex:auto';
            box.append(frame);
            return { read: () => null, focus: () => frame.focus() };
        },
    });
}
