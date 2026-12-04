// The Git pane's list: a row for each branch, Fetch and Refresh, or a note when the server cannot
// run git. Every button is disabled while a request runs. Pure DOM, no Studio imports.
import table from './gitPane.json' with { type: 'json' };

const VIEW = table.view;

function makeButton({ document, className, label, key, isBusy, onPress })
{
    const button = document.createElement(VIEW.buttonTag);
    button.setAttribute(VIEW.typeAttribute, VIEW.buttonType);
    button.setAttribute(VIEW.keyAttribute, key);
    button.className = className;
    button.textContent = label;
    button.disabled = isBusy;
    button.addEventListener(VIEW.clickEvent, onPress);
    return button;
}

function makeNote(document, label)
{
    const note = document.createElement(VIEW.blockTag);
    note.className = VIEW.noteClass;
    note.textContent = label;
    return note;
}

function makeRow(args, branch)
{
    const { state, text, onSwitch } = args;
    const isCurrent = branch === state.current;
    const row = makeButton({
        document: args.document,
        className: VIEW.rowClass,
        label: text(VIEW.text.branch, { branch }),
        key: `${VIEW.keys.branchPrefix}${branch}`,
        isBusy: state.busy,
        onPress: () => !isCurrent && onSwitch(branch),
    });
    row.classList.toggle(VIEW.currentClass, isCurrent);
    if (isCurrent)
    {
        row.setAttribute(VIEW.currentAttribute, VIEW.currentValue);
    }
    return row;
}

/** The key of a control in the list, to find it again after a redraw. */
export function GitFocusKey(element)
{
    return element?.getAttribute?.(VIEW.keyAttribute) ?? null;
}

/** Puts focus back on the control with this key, if the new list has it. */
export function FocusGitKey(list, key)
{
    if (!key)
    {
        return;
    }
    list.querySelector(VIEW.focusSelector.replace(VIEW.keyToken, key))?.focus();
}

/**
 * state: { branches, current, unavailable, busy }. onSwitch(branch), onFetch() and onRefresh()
 * are the actions.
 */
export function BuildGitList(args)
{
    const { document, text, state, onFetch, onRefresh } = args;
    const list = document.createElement(VIEW.blockTag);
    list.className = VIEW.listClass;
    const action = (className, label, key, onPress) => makeButton({
        document,
        className,
        label,
        key,
        isBusy: state.busy,
        onPress,
    });
    list.append(action(VIEW.refreshClass, text(VIEW.text.refresh), VIEW.keys.refresh, onRefresh));
    if (state.unavailable)
    {
        list.append(makeNote(document, text(VIEW.text.unavailable)));
        return list;
    }
    state.branches.forEach((branch) => list.append(makeRow(args, branch)));
    list.append(action(VIEW.fetchClass, text(VIEW.text.fetch), VIEW.keys.fetch, onFetch));
    return list;
}
