// The entries of the formula list's two menus, built from the shared menu parts: the header menu
// (a check per column, expand or collapse every group, reset columns) and a group's menu.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import { SystemsText } from './kit/systemsText.js';
import {
    RenderMenuCheck,
    RenderMenuHead,
    RenderMenuItem,
    RenderMenuSeparator,
} from './kit/vsMenuParts.js';
import { CloseDeployPopover } from './deployPopover.js';

const VIEW = systemsConfig.attributeDefaults.formulaView;
const WORDS = VIEW.menuText;

function menuText(name)
{
    return SystemsText([VIEW.textKey, name].join(VIEW.textPathJoin));
}

function pickAndClose(run)
{
    return () =>
    {
        CloseDeployPopover();
        run();
    };
}

function menuItem(wordName, run)
{
    return RenderMenuItem({
        label: menuText(wordName),
        onPick: pickAndClose(run),
    });
}

/** The header menu's entries; columns are the hideable ones with their current shown state. */
export function BuildHeaderMenu({
    columns,
    isShown,
    onToggle,
    onExpandAll,
    onCollapseAll,
    onReset,
    onAddStat,
})
{
    const checks = columns
        .filter(column => column.hideable)
        .map(column => RenderMenuCheck({
            label: menuText(column.textName),
            checked: isShown(column),
            onChange: () => pickAndClose(() => onToggle(column))(),
        }));
    return [
        menuItem(WORDS.addStat, onAddStat),
        RenderMenuSeparator(),
        RenderMenuHead(menuText(WORDS.columnsHead)),
        ...checks,
        RenderMenuSeparator(),
        menuItem(WORDS.expandAll, onExpandAll),
        menuItem(WORDS.collapseAll, onCollapseAll),
        RenderMenuSeparator(),
        menuItem(WORDS.resetColumns, onReset),
    ];
}

/** A group's menu entries. */
export function BuildGroupMenu({
    onCollapseOthers,
    onExpandAll,
    onAddStat = null,
})
{
    const add = onAddStat
        ? [
            menuItem(WORDS.addStat, onAddStat),
            RenderMenuSeparator(),
        ]
        : [];
    return [
        ...add,
        menuItem(WORDS.collapseOthers, onCollapseOthers),
        menuItem(WORDS.expandGroups, onExpandAll),
    ];
}
