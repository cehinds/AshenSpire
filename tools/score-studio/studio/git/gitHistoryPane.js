// The Git pane's History view: recent commits on the current branch from /studio/git/log.
import config from './gitChangesPane.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { GetGitLog } from '../deployClient.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from '../kit/dom.js';

const {
    classes,
    text,
    zero,
} = config;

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

function buildCommitRow(commit)
{
    const row = el(DomTag.Div, classes.commitRow);
    row.append(
        el(DomTag.Span, classes.hash, commit.hash),
        el(DomTag.Span, classes.subject, commit.subject),
        el(DomTag.Span, classes.grow),
        el(DomTag.Span, classes.meta, commit.relativeDate),
    );
    row.title = StudioText(text.commitTip, commit);
    return row;
}

/** Creates the Git History tab body showing recent commits and a Refresh button. */
export function CreateGitHistoryPane()
{
    const root = el(DomTag.Div, classes.root);
    const load = async () =>
    {
        root.replaceChildren(el(DomTag.Div, classes.note, StudioText(text.loading)));
        const res = await GetGitLog();
        root.replaceChildren();
        const head = el(DomTag.Div, classes.head);
        const refresh = el(DomTag.Button, classes.button, StudioText(text.refresh));
        refresh.type = InputType.button;
        refresh.addEventListener(DomEvent.Click, load);
        head.append(el(DomTag.Span, classes.grow), refresh);
        root.append(head);
        if (!res.ok)
        {
            root.append(el(DomTag.Div, classes.note, StudioText(text.unavailable)));
            return;
        }
        const commits = res.data.commits || [];
        if (commits.length === zero)
        {
            root.append(el(DomTag.Div, classes.note, StudioText(text.noHistory)));
            return;
        }
        const list = el(DomTag.Div, classes.historyList);
        commits.forEach((commit) => list.append(buildCommitRow(commit)));
        root.append(list);
    };
    root.RefreshGitHistory = load;
    load();
    return root;
}
