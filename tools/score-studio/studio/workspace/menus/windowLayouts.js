// Window > Layouts: every layout as one list of menu rows (built-in, then saved), then save,
// manage and reset. What each row does is in layoutActions.js and layoutManager.js.
import layoutManager from '../config/layoutManager.json' with { type: 'json' };
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { IsDefaultLayout } from '../panels/panelsLayoutLibrary.js';
import {
    BuiltInLayouts,
    LayoutTip,
    SavedLayoutHint,
} from '../panels/panelsLayoutsModel.js';
import {
    GetDefaultLayoutKey,
    GetLayoutName,
    GetSavedLayouts,
} from '../panels/panelsStore.js';
import {
    ApplyWindowLayout,
    LayoutText,
    LayoutWords,
    ResetLayout,
    SaveLayoutAs,
    SaveLayoutAsDefault,
} from './layoutActions.js';
import { OpenLayoutManager } from './layoutManager.js';

const { glyphs } = topbar;

function isDefault(layout)
{
    return IsDefaultLayout(GetSavedLayouts(), GetDefaultLayoutKey(), layout);
}

function isCurrent(layout)
{
    const name = GetLayoutName();
    return name === layout.name || (name === null && isDefault(layout));
}

function rowHint(layout, shortcut)
{
    const marks = [
        isDefault(layout)
            ? LayoutText(LayoutWords.defaultMark)
            : '',
        shortcut,
    ];
    return marks.filter(Boolean).join(LayoutText(LayoutWords.hintSeparator));
}

function layoutRow(layout, shortcut)
{
    return {
        icon: isCurrent(layout)
            ? glyphs.selected
            : '',
        label: layout.name,
        toolId: layout.id ?? layout.name,
        tip: LayoutTip(layout),
        hint: rowHint(layout, shortcut),
        run: () => ApplyWindowLayout(layout),
    };
}

function savedRows()
{
    return GetSavedLayouts().map((layout, index) => layoutRow(layout, SavedLayoutHint(index)));
}

/** The Layouts section of the Window menu. */
export function LayoutRows()
{
    return [
        { head: StudioText(layoutManager.layoutsHeadKey) },
        ...BuiltInLayouts().map((layout) => layoutRow(layout, '')),
        ...savedRows(),
        {
            icon: glyphs.save,
            label: LayoutText(LayoutWords.saveLayout),
            tip: LayoutText(LayoutWords.saveLayoutTip),
            run: SaveLayoutAs,
        },
        {
            icon: glyphs.save,
            label: LayoutText(LayoutWords.saveDefault),
            tip: LayoutText(LayoutWords.saveDefaultTip),
            run: SaveLayoutAsDefault,
        },
        {
            icon: glyphs.manage,
            label: LayoutText(LayoutWords.manageLayouts),
            tip: LayoutText(LayoutWords.manageLayoutsTip),
            run: OpenLayoutManager,
        },
        {
            icon: glyphs.reset,
            label: LayoutText(LayoutWords.resetLayout),
            tip: LayoutText(LayoutWords.resetLayoutTip),
            run: ResetLayout,
        },
    ];
}
