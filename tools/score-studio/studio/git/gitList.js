// The Git pane's list: a row for each branch and a Fetch button, or a note when the server cannot
// run git. Pure DOM, no Studio imports.
import table from './gitPane.json' with { type: 'json' };

const VIEW = table.view;

function makeButton(document, className, label, onPress)
{
    const button = document.createElement(VIEW.buttonTag);
    button.setAttribute(VIEW.typeAttribute, VIEW.buttonType);
    button.className = className;
    button.textContent = label;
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

function makeRow(document, branch, state, text, onSwitch)
{
    const isCurrent = branch === state.current;
    const row = makeButton(
        document,
        VIEW.rowClass,
        text(VIEW.text.branch, { branch }),
        () => !isCurrent && onSwitch(branch),
    );
    row.classList.toggle(VIEW.currentClass, isCurrent);
    if (isCurrent)
    {
        row.setAttribute(VIEW.currentAttribute, VIEW.currentValue);
    }
    return row;
}

/** state: { branches, current, unavailable }. onSwitch(branch) and onFetch() are the actions. */
export function BuildGitList({ document, text, state, onSwitch, onFetch })
{
    const list = document.createElement(VIEW.blockTag);
    list.className = VIEW.listClass;
    if (state.unavailable)
    {
        list.append(makeNote(document, text(VIEW.text.unavailable)));
        return list;
    }
    state.branches.forEach((branch) => list.append(makeRow(document, branch, state, text, onSwitch)));
    list.append(makeButton(document, VIEW.fetchClass, text(VIEW.text.fetch), onFetch));
    return list;
}
