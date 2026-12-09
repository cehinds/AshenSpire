// What the Attributes list's actions do to the Studio state: select, open the editor, duplicate,
// move, copy the id and remove. Every change that edits data pushes one undo step first.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import { SystemsText } from './kit/systemsText.js';
import { Toast } from './toast.js';
import {
    DuplicateAttribute,
    MoveAttribute,
    RenumberOrder,
    WithCopiedWeights,
} from './attributeListModel.js';

const LIST = systemsConfig.attributeDefaults.listView;
const FIRST_INDEX = 0;

function listText(name, tokens)
{
    return SystemsText([LIST.textPath, name].join(LIST.pathJoin), tokens);
}

/**
 * The handlers the list view calls. `context` holds the Studio `state`, its `pushUndo`, the
 * `render` that redraws the tab, and `afterChange` for what must follow a change to the list.
 */
export function CreateListHandlers(context)
{
    const {
        state,
        pushUndo,
        render,
        afterChange,
    } = context;
    const select = (id) =>
    {
        state.selectedId = id;
        render();
    };
    const toggleEditor = (id) =>
    {
        state.selectedId = id;
        state.openId = state.openId === id
            ? null
            : id;
        render();
    };
    const closeEditor = () =>
    {
        if (state.openId === null)
        {
            return;
        }
        state.openId = null;
        render();
    };
    const duplicate = (id) =>
    {
        pushUndo();
        const result = DuplicateAttribute(state.attributes, id);
        state.attributes = result.attributes;
        if (result.newId)
        {
            state.derivedStatRules = {
                ...state.derivedStatRules,
                rules: WithCopiedWeights(state.derivedStatRules?.rules, id, result.newId),
            };
            state.selectedId = result.newId;
        }
        afterChange();
        render();
    };
    const move = (id, step) =>
    {
        const from = state.attributes.findIndex(attribute => attribute.id === id);
        const next = MoveAttribute(state.attributes, from, from + step);
        if (next === state.attributes)
        {
            return;
        }
        pushUndo();
        state.attributes = next;
        render();
    };
    const remove = (id) =>
    {
        pushUndo();
        state.attributes = RenumberOrder(state.attributes.filter(attribute => attribute.id !== id));
        state.selectedId = state.attributes[FIRST_INDEX]?.id ?? null;
        state.openId = null;
        render();
    };
    const copyId = async (id) =>
    {
        await navigator.clipboard.writeText(id);
        Toast(listText(LIST.textNames.copiedId, { id }));
    };
    return {
        onSelect: select,
        onEdit: toggleEditor,
        onCloseEditor: closeEditor,
        onDuplicate: duplicate,
        onMove: move,
        onRemove: remove,
        onCopyId: copyId,
    };
}
