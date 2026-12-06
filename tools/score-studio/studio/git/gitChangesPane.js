// The Git pane's Changes view: branch indicator, changed files checklist, inline unified diff
// preview, commit/push/PR/new-branch/deploy actions backed by local --editor-write routes.
import config from './gitChangesPane.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import {
    GetGitDiff,
    GetGitStatus,
    PostCreateBranch,
    PostFeatureDeploy,
    PostGitCommit,
    PostGitPr,
    PostGitPush,
} from '../deployClient.js';
import { NotifyError, NotifySuccess } from '../deployNotify.js';
import { DomEvent } from '../kit/dom.js';

const { tags, types, classes, text, diffPrefixes, prBases, defaultPrBase, zero, lineBreak } = config;

function el(tag, className = '', content = '')
{
    const node = document.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (content)
    {
        node.textContent = content;
    }
    return node;
}

function makeBtn(label, className, disabled, onClick)
{
    const btn = el(tags.button, className, label);
    btn.type = types.button;
    btn.disabled = disabled;
    btn.addEventListener(DomEvent.Click, onClick);
    return btn;
}

function diffLineClass(line)
{
    if (line.startsWith(diffPrefixes.hunk))
    {
        return classes.diffHunk;
    }
    if (line.startsWith(diffPrefixes.add) && !line.startsWith(diffPrefixes.fileNew))
    {
        return classes.diffAdd;
    }
    if (line.startsWith(diffPrefixes.del) && !line.startsWith(diffPrefixes.fileOld))
    {
        return classes.diffDel;
    }
    return '';
}

function buildDiffView(state, onClose)
{
    const box = el(tags.div, classes.diffBox);
    const head = el(tags.div, classes.diffHead);
    head.append(
        el(tags.span, classes.path, StudioText(text.diffTitle, { path: state.diffPath })),
        el(tags.span, classes.grow),
        makeBtn(StudioText(text.closeDiff), classes.button, false, onClose),
    );
    const pre = el(tags.div, classes.diffPre);
    const raw = state.diffText || '';
    if (!raw)
    {
        pre.append(el(tags.div, classes.note, StudioText(text.diffEmpty)));
    }
    else
    {
        for (const line of raw.split(lineBreak))
        {
            const tone = diffLineClass(line);
            const rowClass = tone ? `${classes.diffLine} ${tone}` : classes.diffLine;
            pre.append(el(tags.div, rowClass, line));
        }
    }
    box.append(head, pre);
    return box;
}

function buildHead(state, actions)
{
    const head = el(tags.div, classes.head);
    const branchName = state.branch || StudioText(text.detached);
    head.append(el(tags.span, classes.branch, branchName));
    if (state.ahead > zero || state.behind > zero)
    {
        const sync = StudioText(text.aheadBehind, { ahead: state.ahead, behind: state.behind });
        head.append(el(tags.span, classes.sync, sync));
    }
    head.append(
        el(tags.span, classes.grow),
        makeBtn(StudioText(text.newBranch), classes.button, state.busy, actions.toggleNewBranch),
        makeBtn(StudioText(text.refresh), classes.button, state.busy, actions.refresh),
    );
    return head;
}

function buildNewBranchBar(state, actions)
{
    const bar = el(tags.div, classes.branchBar);
    const input = el(tags.input, classes.input);
    input.type = types.text;
    input.placeholder = StudioText(text.newBranchPlaceholder);
    input.value = state.newBranchName;
    input.addEventListener(DomEvent.Input, () =>
    {
        state.newBranchName = input.value;
    });
    bar.append(
        input,
        makeBtn(StudioText(text.createBranch), classes.primary, state.busy, actions.createBranch),
    );
    return bar;
}

function buildPrBox(state, actions)
{
    const box = el(tags.div, classes.prBox);
    const titleInput = el(tags.input, classes.input);
    titleInput.type = types.text;
    titleInput.placeholder = StudioText(text.prTitlePlaceholder);
    titleInput.value = state.prTitle;
    titleInput.addEventListener(DomEvent.Input, () =>
    {
        state.prTitle = titleInput.value;
    });
    const baseSelect = el(tags.select, classes.button);
    for (const base of prBases)
    {
        const opt = el(tags.option, '', base);
        opt.value = base;
        baseSelect.append(opt);
    }
    baseSelect.value = state.prBase;
    baseSelect.addEventListener(DomEvent.Change, () =>
    {
        state.prBase = baseSelect.value;
    });
    const row = el(tags.div, classes.prRow);
    row.append(
        baseSelect,
        makeBtn(StudioText(text.prSubmit), classes.primary, state.busy, actions.submitPr),
        makeBtn(StudioText(text.prCancel), classes.button, state.busy, actions.togglePr),
    );
    box.append(titleInput, row);
    return box;
}

function buildFileRow(file, state, actions)
{
    const selected = state.diffPath === file.path;
    const row = el(tags.div, selected ? `${classes.row} ${classes.rowSelected}` : classes.row);
    const check = el(tags.input);
    check.type = types.checkbox;
    check.checked = state.selectedFiles.has(file.path);
    check.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
    check.addEventListener(DomEvent.Change, () =>
    {
        if (check.checked)
        {
            state.selectedFiles.add(file.path);
        }
        else
        {
            state.selectedFiles.delete(file.path);
        }
    });
    row.append(
        check,
        el(tags.span, classes.status, file.code),
        el(tags.span, classes.path, file.path),
    );
    row.addEventListener(DomEvent.Click, () => actions.openDiff(file.path));
    return row;
}

function buildCommitControls(state, actions)
{
    const wrap = el(tags.div, classes.root);
    const msg = el(tags.textarea, classes.message);
    msg.placeholder = StudioText(text.commitPlaceholder);
    msg.value = state.message;
    msg.addEventListener(DomEvent.Input, () =>
    {
        state.message = msg.value;
    });
    const buttons = el(tags.div, classes.actions);
    const hasFiles = state.files.length > zero;
    buttons.append(
        makeBtn(StudioText(text.commit), classes.primary, state.busy || !hasFiles, actions.commit),
        makeBtn(StudioText(text.push), classes.button, state.busy, actions.push),
        makeBtn(StudioText(text.createPr), classes.button, state.busy, actions.togglePr),
        makeBtn(StudioText(text.deployBranch), classes.button, state.busy, actions.deployBranch),
    );
    wrap.append(msg, buttons);
    return wrap;
}

function renderPane(root, state, actions)
{
    root.replaceChildren();
    if (state.unavailable)
    {
        root.append(el(tags.div, classes.note, StudioText(text.unavailable)));
        return;
    }
    root.append(buildHead(state, actions));
    if (state.showNewBranch)
    {
        root.append(buildNewBranchBar(state, actions));
    }
    if (state.showPr)
    {
        root.append(buildPrBox(state, actions));
    }
    root.append(buildCommitControls(state, actions));
    const list = el(tags.div, classes.list);
    if (!state.loaded)
    {
        list.append(el(tags.div, classes.note, StudioText(text.loading)));
    }
    else if (state.files.length === zero)
    {
        list.append(el(tags.div, classes.note, StudioText(text.noChanges)));
    }
    else
    {
        list.append(el(tags.div, classes.note, StudioText(text.changesCount, {
            count: state.files.length,
        })));
        state.files.forEach((file) => list.append(buildFileRow(file, state, actions)));
    }
    root.append(list);
    if (state.diffPath)
    {
        root.append(buildDiffView(state, actions.closeDiff));
    }
}

/** Creates the Git Changes view with status, inline diffs, commit, push, PR and branch create. */
export function CreateGitChangesPane(onCountChange)
{
    const root = el(tags.div, classes.root);
    const state = {
        loaded: false,
        unavailable: false,
        busy: false,
        branch: '',
        ahead: zero,
        behind: zero,
        files: [],
        selectedFiles: new Set(),
        message: '',
        diffPath: '',
        diffText: '',
        showNewBranch: false,
        newBranchName: '',
        showPr: false,
        prTitle: '',
        prBase: defaultPrBase,
    };
    const paint = () => renderPane(root, state, actions);
    const refresh = async () =>
    {
        state.busy = true;
        paint();
        const res = await GetGitStatus();
        state.busy = false;
        state.loaded = true;
        if (!res.ok)
        {
            state.unavailable = Boolean(res.unavailable);
            paint();
            return;
        }
        state.unavailable = false;
        state.branch = res.data.branch || '';
        state.ahead = res.data.ahead || zero;
        state.behind = res.data.behind || zero;
        state.files = res.data.files || [];
        state.selectedFiles = new Set(state.files.map((file) => file.path));
        if (state.diffPath && !state.files.some((file) => file.path === state.diffPath))
        {
            state.diffPath = '';
            state.diffText = '';
        }
        onCountChange?.(state.files.length);
        paint();
    };
    const runAction = async (task, successKey, tokensOf) =>
    {
        state.busy = true;
        paint();
        const res = await task();
        state.busy = false;
        if (!res.ok)
        {
            NotifyError(StudioText(text.failed, { error: res.error }));
            paint();
            return false;
        }
        NotifySuccess(StudioText(successKey, tokensOf ? tokensOf(res.data) : {}));
        await refresh();
        return true;
    };
    const actions = {
        refresh,
        toggleNewBranch: () =>
        {
            state.showNewBranch = !state.showNewBranch;
            paint();
        },
        togglePr: () =>
        {
            state.showPr = !state.showPr;
            paint();
        },
        createBranch: async () =>
        {
            const name = state.newBranchName.trim();
            const ok = await runAction(
                () => PostCreateBranch(name),
                text.branchCreated,
                () => ({ branch: name }),
            );
            if (ok)
            {
                state.newBranchName = '';
                state.showNewBranch = false;
                paint();
            }
        },
        commit: async () =>
        {
            const ok = await runAction(
                () => PostGitCommit({
                    message: state.message,
                    files: [...state.selectedFiles],
                }),
                text.committed,
                (data) => ({ commit: data.commit || '' }),
            );
            if (ok)
            {
                state.message = '';
                paint();
            }
        },
        push: () => runAction(PostGitPush, text.pushed, (data) => ({ branch: data.branch || '' })),
        submitPr: async () =>
        {
            const ok = await runAction(
                () => PostGitPr({
                    title: state.prTitle,
                    body: state.prTitle,
                    base: state.prBase,
                }),
                text.prCreated,
                (data) => ({ url: data.url || '' }),
            );
            if (ok)
            {
                state.prTitle = '';
                state.showPr = false;
                paint();
            }
        },
        deployBranch: () => runAction(
            PostFeatureDeploy,
            text.deployed,
            (data) => ({ branch: data.branch || '' }),
        ),
        openDiff: async (path) =>
        {
            if (state.diffPath === path)
            {
                state.diffPath = '';
                state.diffText = '';
                paint();
                return;
            }
            const res = await GetGitDiff(path);
            state.diffPath = path;
            state.diffText = res.ok ? (res.data.diff || '') : (res.error || '');
            paint();
        },
        closeDiff: () =>
        {
            state.diffPath = '';
            state.diffText = '';
            paint();
        },
    };
    root.RefreshGitChanges = refresh;
    refresh();
    return root;
}
