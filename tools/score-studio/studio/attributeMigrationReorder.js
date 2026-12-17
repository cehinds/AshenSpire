// The migration wizard's mapping rows can be dragged into a new order: a grip cell leads each row,
// and a drop reorders the draft's mappings. What follows a reorder comes in through `onMoved`.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import kitConfig from './workspace/config/kit.json' with { type: 'json' };
import { SystemsText } from './kit/systemsText.js';
import {
    SpanHtml,
    TableCellHtml,
} from './kit/components/index.js';
import { MoveItem } from './kit/listOrder.js';
import { MakeReorderable } from './workspace/kit/reorder.js';

const REORDER = systemsConfig.migrationWizard.reorder;

function wizardText(name)
{
    return SystemsText([REORDER.textPath, name].join(REORDER.pathJoin));
}

/** The leading grip cell of a mapping row; its header cell is left empty. */
export function MappingGripCellHtml()
{
    return TableCellHtml({
        html: SpanHtml({
            className: REORDER.gripClass,
            title: wizardText(REORDER.gripTipName),
            content: wizardText(REORDER.gripGlyphName),
        }),
    });
}

/** Lets the rows of the table body `tbody` be dragged by their grips. */
export function BindMappingReorder(tbody, draft, onMoved)
{
    MakeReorderable(tbody, {
        itemSelector: REORDER.rowSelector,
        handle: REORDER.gripSelector,
        axis: kitConfig.reorder.verticalAxis,
        onMove: (from, to) =>
        {
            draft.mappings = MoveItem(draft.mappings, from, to);
            onMoved();
        },
    });
}
