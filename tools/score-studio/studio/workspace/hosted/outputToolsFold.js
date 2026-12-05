// Output's tool row at a narrow width: the action buttons fold into one ⋮ menu so no label is
// cut or overlaps another. The width below which they fold is output.fold.belowPx.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { BindMenu } from '../kit/menu.js';
import { MenuButton } from '../kit/components.js';

const { output } = hosted;
const TEXT_ROOT = 'workspaceHosted.output';
const NO_ICON = '';

function menuEntry(action)
{
    return {
        icon: action.on
            ? output.glyphs.checked
            : NO_ICON,
        label: action.label,
        tip: action.tip,
        run: () => action.run(action.button),
    };
}

function foldButton(actions)
{
    const button = MenuButton();
    button.title = StudioText(`${TEXT_ROOT}.moreTip`);
    button.hidden = true;
    BindMenu(button, () => actions().map(menuEntry));
    return button;
}

/**
 * Adds the ⋮ button to the tool row and folds the action buttons into it below the width.
 * `actions()` gives { button, label, tip, run, on? } for each action, in menu order.
 */
export function FoldToolActions(custom, buttons, actions)
{
    const more = foldButton(actions);
    custom.append(more);
    const fit = () =>
    {
        const folded = custom.clientWidth < output.fold.belowPx;
        more.hidden = !folded;
        buttons.forEach((button) =>
        {
            button.hidden = folded;
        });
    };
    new ResizeObserver(fit).observe(custom);
    fit();
}
