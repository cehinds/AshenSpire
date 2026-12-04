// A branch switch, asked and checked first. No Studio imports: the caller hands in what Studio does
// (the confirm modal, Save, the server request, dropping the draft, the reload).
import table from './branchSwitch.json' with { type: 'json' };

const CHOICE = table.choices;
const STATUS = table.statuses;
const WORDS = table.text;

function askRequest(branch, isDirty, text)
{
    const saveChoice = {
        value: CHOICE.save,
        text: text(WORDS.saveFirst),
        primary: true,
    };
    const switchChoice = {
        value: CHOICE.switch,
        text: isDirty
            ? text(WORDS.switchAnyway)
            : text(WORDS.switchOnly),
        primary: !isDirty,
    };
    const cancelChoice = {
        value: CHOICE.cancel,
        text: text(WORDS.cancel),
    };
    return {
        heading: text(WORDS.heading, { branch }),
        noteKey: isDirty
            ? WORDS.dirtyNote
            : WORDS.note,
        note: text(isDirty
            ? WORDS.dirtyNote
            : WORDS.note, { branch }),
        choices: isDirty
            ? [saveChoice, switchChoice, cancelChoice]
            : [switchChoice, cancelChoice],
    };
}

/**
 * Asks, saves first if asked, switches, then (for Switch anyway) drops the draft and reloads.
 * deps: { isDirty(), ask(request), save(), switchRequest(branch), discardDraft(), reload(),
 * notifyError(message), text(key, tokens) }. Returns { status }.
 */
export async function SwitchBranch({ branch, current, deps })
{
    if (branch === current)
    {
        return { status: STATUS.same };
    }
    const isDirty = deps.isDirty();
    const answer = await deps.ask(askRequest(branch, isDirty, deps.text));
    if (answer !== CHOICE.save && answer !== CHOICE.switch)
    {
        return { status: STATUS.cancelled };
    }
    if (answer === CHOICE.save && !(await deps.save()))
    {
        deps.notifyError(deps.text(WORDS.saveFailed));
        return { status: STATUS.saveFailed };
    }
    const outcome = await deps.switchRequest(branch);
    if (!outcome.ok)
    {
        deps.notifyError(deps.text(WORDS.failed, { error: outcome.error }));
        return { status: STATUS.failed };
    }
    if (isDirty && answer === CHOICE.switch)
    {
        deps.discardDraft();
    }
    deps.reload();
    return { status: STATUS.switched };
}
