// Scrolls Output to one of its rows and lights it for a moment.
import hosted from '../config/hosted.json' with { type: 'json' };

const { output } = hosted;

/** True when the Output list is on screen, so the pane need not be revealed. */
export function OutputIsShown()
{
    const list = document.getElementById(output.ids.list);
    return Boolean(list?.offsetParent);
}

/** Shows the row with this line id; does nothing when it is not on screen. */
export function RevealOutputLine(lineId)
{
    const row = document.querySelector(`[data-${output.dataLineAttribute}="${lineId}"]`);
    if (!row)
    {
        return;
    }
    row.scrollIntoView({ block: output.flash.block });
    row.classList.add(output.flash.className);
    setTimeout(() => row.classList.remove(output.flash.className), output.flash.ms);
}
