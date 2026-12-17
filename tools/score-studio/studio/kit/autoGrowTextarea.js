// A textarea that grows with its text up to a cap and scrolls beyond it; the user can still drag
// it taller or shorter (CSS `resize: vertical`), and the next edit fits it to the text again.
import config from './autoGrowTextarea.json' with { type: 'json' };
import { DomEvent } from './dom.js';

/** Sets the height to the text's height, no taller than `maxHeightPx`. */
export function FitTextareaHeight(textarea, maxHeightPx)
{
    textarea.style.maxHeight = maxHeightPx + config.pixelUnit;
    textarea.style.height = config.measureHeight;
    const fitted = Math.min(textarea.scrollHeight, maxHeightPx);
    textarea.style.height = fitted + config.pixelUnit;
}

/** Fits the textarea now and after every edit. */
export function BindAutoGrowTextarea(textarea, maxHeightPx)
{
    FitTextareaHeight(textarea, maxHeightPx);
    textarea.addEventListener(
        DomEvent.Input,
        () => FitTextareaHeight(textarea, maxHeightPx),
    );
}
