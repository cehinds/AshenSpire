import surfaces from '../documents/documents.json' with { type: 'json' };
import { Documents } from '../documents/host.js';
import routes from '../../../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../../../contentEditor/contentApi.js';
import { ReadWorkingContext } from '../../../workingContext.js';
import { downloadJsonFile } from '../../../studioToolsModal.js';
import {
    HasValidScoring,
    ProjectFileExtension,
    ProjectMaxBytes,
} from '../../../projects/projectFormat.js';
import { CurrentVersion, RepairActions } from './healthChanges.js';
import { SameVersion } from './repairPlan.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import diagnostics from './diagnostics.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { DRAFT_STORAGE_KEY, DraftSnapshot } from '../../draft.js';
import { state, StudioUi } from '../../studioState.js';
import { CustomModal } from '../kit/modal.js';
import { El } from '../kit/el.js';
import { Feedback, Report } from '../authorControls.js';
import { ProblemItems } from '../hosted/problemItems.js';
import { OpenProblem } from '../hosted/problemOpen.js';
import { OpenSettings } from '../systems/settingsEditor.js';
import { CheckProject, RecoveryRecord } from './healthReport.js';
import { Action, ShowHealth } from './healthView.js';
import author from '../authoring.json' with { type: 'json' };
import config from './projectHealth.json' with { type: 'json' };
import systems from '../systems/systems.json' with { type: 'json' };

const { ids, words } = config;
const { words: labels } = diagnostics;

function contextOf()
{
    try
    {
        return ReadWorkingContext(localStorage);
    }
    catch
    {
        return null;
    }
}

function sourceOf(session)
{
    const api = new ContentApi(routes);
    return {
        version: CurrentVersion(),
        id: session.Id,
        name: session.Name,
        savedAt: session.SavedAt,
        dirty: session.HasUnsaved(),
        store: session.store,
        snapshot: DraftSnapshot(),
        cards: state.cards.map(card => ({ id: card?.id, name: card?.name })),
        context: contextOf(),
        failed: state.draftStorageFailed,
        autosave: state.autosave,
        pending: StudioUi.draftPending,
        readProblems: ProblemItems,
        readDraft: () => localStorage.getItem(DRAFT_STORAGE_KEY),
        readSystems: () => api.ReadFile(systems.path),
    };
}

function exportSize(record)
{
    return new Blob([
        JSON.stringify(
            record,
            null,
            author.indent,
        ) + author.line,
    ]).size;
}

function download({
    status,
    name,
    snapshot,
    context,
})
{
    try
    {
        const record = RecoveryRecord(
            name,
            snapshot,
            context,
        );
        const valid = HasValidScoring(snapshot);
        const separator = valid
            ? words.file
            : words.rawFile;
        const file = record.id + separator + Date.now() + ProjectFileExtension;
        const size = exportSize(record);
        downloadJsonFile(file, record);
        const warning = valid
            ? size > ProjectMaxBytes && words.large
            : words.raw;
        Report(
            status,
            warning || [words.download, file].join(author.separator),
            Boolean(warning),
        );
    }
    catch (error)
    {
        Report(
            status,
            error.message,
            true,
        );
    }
}

function mutations({
    context,
    source,
    view,
    active,
})
{
    const { status } = context;
    return RepairActions({
        source,
        view,
        previous: context.previous,
        version: () =>
            active()
                ? CurrentVersion()
                : null,
        changed(receipt, message)
        {
            context.previous = receipt;
            return refresh(context, message);
        },
        failed(error)
        {
            if (active())
            {
                Report(
                    status,
                    error.message,
                    true,
                );
            }
        },
    });
}

function navigation({
    context,
    source,
    active,
})
{
    const { check, status } = context;
    return {
        export: (snapshot, shared) =>
            download({
                status,
                name: source.name,
                snapshot,
                context: shared,
            }),
        open(target)
        {
            if (
                !active() || !SameVersion(source.version, CurrentVersion())
                || !OpenProblem(target, () => Documents().Hide())
            )
            {
                Report(
                    status,
                    labels.missing,
                    true,
                );
            }
        },
        settings: async () =>
        {
            await OpenSettings();
            if (!context.closed)
            {
                await refresh(context);
                check.focus();
            }
        },
    };
}

function noProject(context)
{
    context.host.replaceChildren();
    Report(
        context.status,
        words.missing,
        true,
    );
}

async function checkProject(
    context,
    ticket,
    notice,
)
{
    const active = () => ticket === context.ticket && !context.closed;
    if (!StudioUi.projectSession)
    {
        return noProject(context);
    }
    const source = sourceOf(StudioUi.projectSession);
    const view = await CheckProject(source);
    if (!active())
    {
        return;
    }
    if (!SameVersion(source.version, CurrentVersion()))
    {
        schedule(context);
        return;
    }
    context.version = source.version;
    context.pending = source.pending;
    context.failed = source.failed;
    const options = {
        context,
        view,
        source,
        active,
    };
    ShowHealth(
        context.host,
        view,
        source,
        { ...mutations(options), ...navigation(options) },
    );
    const message = notice || [words.checked, new Date().toLocaleTimeString()].join(author.space);
    Report(context.status, message);
}

async function refresh(context, notice)
{
    const { check, status } = context;
    clearTimeout(context.timer);
    const ticket = ++context.ticket;
    check.disabled = true;
    Report(status, words.checking);
    try
    {
        await checkProject(
            context,
            ticket,
            notice,
        );
    }
    catch (error)
    {
        if (ticket === context.ticket)
        {
            Report(
                status,
                [words.failedCheck, error.message].join(author.space),
                true,
            );
        }
    }
    finally
    {
        if (ticket === context.ticket)
        {
            check.disabled = false;
        }
    }
}

function schedule(context)
{
    clearTimeout(context.timer);
    context.timer = setTimeout(() =>
    {
        if (context.closed)
        {
            return;
        }
        if (
            !context.version || context.pending !== StudioUi.draftPending
            || context.failed !== state.draftStorageFailed
            || !SameVersion(context.version, CurrentVersion())
        )
        {
            refresh(context);
        }
    }, diagnostics.refreshDelay);
}

function subscribe(context)
{
    const watches = [StudioEventNames.content, StudioEventNames.draft];
    const off = watches.map(name => OnStudioEvent(name, () => schedule(context)));
    function dispose()
    {
        if (context.closed)
        {
            return;
        }
        context.closed = true;
        context.ticket++;
        clearTimeout(context.timer);
        off.forEach(stop => stop());
    }
    return dispose;
}

function fill(box)
{
    const host = El(DomTag.Div, author.classes.body);
    const status = Feedback();
    status.id = ids.result;
    const context = {
        host,
        status,
        ticket: 0,
    };
    const check = Action(
        ids.check,
        words.check,
        () => refresh(context),
    );
    context.check = check;
    box.classList.add(author.classes.shell, config.shell);
    box.append(host);
    const dispose = subscribe(context);
    return {
        read: () => null,
        feedback: status,
        actions: check,
        dispose,
        canClose()
        {
            dispose();
            return true;
        },
        focus(close)
        {
            close.focus();
            refresh(context);
        },
    };
}

/**
 * Open or restore the project diagnostics document.
 * @returns {Promise<null>} Resolves when the author closes the document.
 */
export async function OpenProjectHealth()
{
    return CustomModal({
        documentKey: surfaces.ids.diagnostics,
        title: words.title,
        text: words.intro,
        confirm: author.words.close,
        cancelLabel: '',
        fill,
    });
}
