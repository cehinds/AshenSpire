// Window > Layouts: the built-in and saved layouts as menu rows, then save and reset. What each
// row does is in layoutActions.js; the pure layout model is panels/panelsLayoutsModel.js.
import layoutManager from '../config/layoutManager.json' with { type: 'json' };
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    BuiltInLayouts,
    LayoutTip,
    SavedLayoutHint,
} from '../panels/panelsLayoutsModel.js';
import { LayoutConfig } from '../panels/panelsShared.js';
import {
    GetLayoutName,
    GetSavedLayouts,
} from '../panels/panelsStore.js';
import {
    ApplyWindowLayout,
    DeleteLayoutNamed,
    LayoutText,
    LayoutWords,
    ResetLayout,
    SaveLayoutAs,
} from './layoutActions.js';

const { glyphs } = topbar;

function isCurrent(layout)
{
    const name = GetLayoutName();
    return name === layout.name || (name === null && layout.id === LayoutConfig.defaultLayoutId);
}

function layoutRow(layout, extra)
{
    return {
        icon: isCurrent(layout)
            ? glyphs.selected
            : '',
        label: layout.name,
        tip: LayoutTip(layout),
        run: () => ApplyWindowLayout(layout),
        ...extra,
    };
}

function savedRows()
{
    const saved = GetSavedLayouts();
    if (saved.length === 0)
    {
        return [];
    }
    return [
        '-',
        ...saved.map((layout, index) => layoutRow(layout, {
            hint: SavedLayoutHint(index),
            remove: () => DeleteLayoutNamed(layout.name),
        })),
    ];
}

/** The Layouts section of the Window menu. */
export function LayoutRows()
{
    return [
        { head: StudioText(layoutManager.layoutsHeadKey) },
        ...BuiltInLayouts().map((layout) => layoutRow(layout)),
        ...savedRows(),
        {
            icon: glyphs.save,
            label: LayoutText(LayoutWords.saveLayout),
            tip: LayoutText(LayoutWords.saveLayoutTip),
            run: SaveLayoutAs,
        },
        {
            icon: glyphs.reset,
            label: LayoutText(LayoutWords.resetLayout),
            run: ResetLayout,
        },
    ];
}
