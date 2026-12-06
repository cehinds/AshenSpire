// The Git pane's History view: recent commits on the current branch from /studio/git/log.
import config from './gitChangesPane.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { GetGitLog } from '../deployClient.js';
import { DomEvent } from '../kit/dom.js';

const { tags, types, classes, text, zero } = config;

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
    const row = el(tags.div, classes.commitRow);
    row.append(
        el(tags.span, classes.hash, commit.hash),
        el(tags.span, classes.subject, commit.subject),
        el(tags.span, classes.grow),
        el(tags.span, classes.meta, commit.relativeDate),
    );
    row.title = StudioText(text.commitTip, commit);
    return row;
}

/** Creates the Git History tab body showing recent commits and a Refresh button. */
export function CreateGitHistoryPane()
{
    const root = el(tags.div, classes.root);
    const load = async () =>
    {
        root.replaceChildren(el(tags.div, classes.note, StudioText(text.loading)));
        const res = await GetGitLog();
        root.replaceChildren();
        const head = el(tags.div, classes.head);
        const refresh = el(tags.button, classes.button, StudioText(text.refresh));
        refresh.type = types.button;
        refresh.addEventListener(DomEvent.Click, load);
        head.append(el(tags.span, classes.grow), refresh);
        root.append(head);
        if (!res.ok)
        {
            root.append(el(tags.div, classes.note, StudioText(text.unavailable)));
            return;
        }
        const commits = res.data.commits || [];
        if (commits.length === zero)
        {
            root.append(el(tags.div, classes.note, StudioText(text.noHistory)));
            return;
        }
        const list = el(tags.div, classes.historyList);
        commits.forEach((commit) => list.append(buildCommitRow(commit)));
        root.append(list);
    };
    root.RefreshGitHistory = load;
    load();
    return root;
}
