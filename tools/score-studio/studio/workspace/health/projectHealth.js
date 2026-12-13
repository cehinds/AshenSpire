import routes from '../../../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../../../contentEditor/contentApi.js';
import { ReadWorkingContext } from '../../../workingContext.js';
import { downloadJsonFile } from '../../../studioToolsModal.js';
import {
    HasValidScoring,
    ProjectFileExtension,
    ProjectMaxBytes,
} from '../../../projects/projectFormat.js';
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

function download(status, name, snapshot, context)
{
    try
    {
        const record = RecoveryRecord(name, snapshot, context);
        const valid = HasValidScoring(snapshot);
        const separator = valid ? words.file : words.rawFile;
        const file = record.id + separator + Date.now() + ProjectFileExtension;
        const size = new Blob([JSON.stringify(record, null, author.indent) + author.line]).size;
        downloadJsonFile(file, record);
        const warning = valid ? size > ProjectMaxBytes && words.large : words.raw;
        Report(status, warning || [words.download, file].join(author.separator), Boolean(warning));
    }
    catch (error)
    {
        Report(status, error.message, true);
    }
}

function fill(box)
{
    let target;
    let dismiss;
    const host = El(DomTag.Div, author.classes.body);
    const status = Feedback();
    status.id = ids.result;
    const check = Action(ids.check, words.check, refresh);
    box.classList.add(author.classes.shell, config.shell);
    box.append(host);

    async function refresh()
    {
        check.disabled = true;
        host.replaceChildren();
        Report(status, words.checking);
        try
        {
            if (!StudioUi.projectSession)
            {
                Report(status, words.missing, true);
                return;
            }
            const source = sourceOf(StudioUi.projectSession);
            const view = await CheckProject(source);
            ShowHealth(host, view, source, {
                export: (snapshot, context) => download(status, source.name, snapshot, context),
                open(problem)
                {
                    target = problem;
                    dismiss.click();
                },
                settings: async () =>
                {
                    await OpenSettings();
                    await refresh();
                    check.focus();
                },
            });
            Report(status, [words.checked, new Date().toLocaleTimeString()].join(author.separator));
        }
        catch (error)
        {
            Report(status, [words.failedCheck, error.message].join(author.space), true);
        }
        finally
        {
            check.disabled = false;
        }
    }

    return {
        read: () => target,
        feedback: status,
        actions: check,
        focus(close)
        {
            dismiss = close;
            close.focus();
            refresh();
        },
    };
}

export async function OpenProjectHealth()
{
    const target = await CustomModal({
        title: words.title,
        text: words.intro,
        confirm: author.words.close,
        cancelLabel: '',
        fill,
    });
    if (target)
    {
        OpenProblem(target);
    }
}
