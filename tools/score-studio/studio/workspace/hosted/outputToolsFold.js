// Output's tool row at a narrow width: the action buttons fold into one ⋮ menu so no label is
// cut or overlaps another. The width below which they fold is output.fold.belowPx.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { BindMenu } from '../kit/menu.js';
import { MenuButton } from '../kit/components.js';

const { output } = hosted;
const { fold } = output;
const NO_ICON = '';
const NO_ORDER = '';

function menuEntries(handles)
{
    return fold.actions.map((action) =>
    {
        const handle = handles()[action.id];
        return {
            icon: handle.on
                ? output.glyphs.checked
                : NO_ICON,
            label: StudioText(action.label),
            tip: StudioText(action.tip),
            run: () => handle.run(handle.button),
        };
    });
}

function foldButton(handles)
{
    const button = MenuButton();
    button.title = StudioText(fold.moreTip);
    button.hidden = true;
    BindMenu(button, () => menuEntries(handles));
    return button;
}

/**
 * Adds the ⋮ button to the tool row and folds the action buttons into it below the width.
 * `handles()` gives { button, run, on? } for each action id of output.fold.actions.
 */
export function FoldToolActions(custom, buttons, handles)
{
    const more = foldButton(handles);
    custom.append(more);
    const fit = () =>
    {
        const folded = custom.clientWidth < fold.belowPx;
        more.hidden = !folded;
        more.style.order = custom.clientWidth < fold.leadBelowPx
            ? fold.leadOrder
            : NO_ORDER;
        buttons.forEach((button) =>
        {
            button.hidden = folded;
        });
    };
    new ResizeObserver(fit).observe(custom);
    fit();
}
