import config from './review.json' with { type: 'json' };
import { ReviewCheckpoint } from './checkpoint.js';
import { ReviewGroups } from './changes.js';
import { Button, Feedback, Group, Input, Report } from '../authorControls.js';
import { El } from '../kit/el.js';
import { CustomModal, Modal } from '../kit/modal.js';
import { Documents } from '../documents/host.js';
import { PanelSession } from '../instances/storage.js';
import { state, StudioUi } from '../../studioState.js';
import { PushHistory, RestoreSnapshot, SnapshotState } from '../../history.js';
import { PendingWeightCount, ShownScoring } from '../../weightStaging.js';
import { StudioSaveResult } from '../../../studioSave.js';
import { SaveStudioFiles } from '../../menuBuilder.js';
import { StudioBalance } from '../balance/host.js';
import { ImpactRows, ImpactTotals, MeasureRoster } from '../balance/impact.js';
import { Caption } from '../settingsLibrary/document.js';
import { ReferencesTo } from '../nav/navData.js';
import { Kinds } from '../kinds/kindRegistry.js';
import { RecordsOf } from '../kinds/kindRecords.js';
import { EditEntry, OpenEntry } from '../gallery/galleryActions.js';
import { EntriesSourceRows } from '../gallery/galleryFilterState.js';

const {
    classes,
    tags,
    words,
} = config;
const join = (...parts) => parts.filter(Boolean).join(config.separator);
const hint = value =>
    El(
        tags.block,
        classes.muted,
        value,
    );

function open(entry, edit)
{
    const row = EntriesSourceRows().find(item => item.kind === entry.kind && item.id === entry.id);
    if (row)
    {
        Documents().Hide();
        edit(row);
    }
}

function links(group)
{
    const references = ReferencesTo(
        group.kind,
        group.id,
        Kinds(),
        RecordsOf,
    );
    const line = Group(Button(words.open, () => open(group, EditEntry)));
    if (references.length)
    {
        line.append(hint(words.refs));
    }
    for (const item of references)
    {
        const link = Button(item.name, () => open(item, OpenEntry));
        link.title = join(Caption(item.kind), item.path);
        line.append(link);
    }
    return line;
}

function valueCell(value)
{
    const valueText = value === undefined
        ? config.empty
        : JSON.stringify(value);
    if (valueText.length <= config.limit)
    {
        return El(
            tags.value,
            '',
            valueText,
        );
    }
    const detail = El(tags.detail);
    detail.append(
        El(
            tags.heading,
            '',
            valueText.slice(0, config.limit),
        ),
        El(
            tags.value,
            '',
            valueText,
        ),
    );
    return detail;
}

function addFields(
    body,
    changes,
    status,
)
{
    const labels = El(tags.block, classes.label);
    labels.append(...config.columns.map(name =>
        El(
            tags.small,
            '',
            name,
        )
    ));
    body.append(labels);
    for (const change of changes)
    {
        const line = El(tags.block, classes.change);
        line.append(
            El(
                tags.small,
                '',
                change.path.map(Caption).join(config.path) || status,
            ),
            valueCell(change.before),
            valueCell(change.after),
        );
        body.append(line);
    }
}

function renderGroup(group, query)
{
    const title = join(config.labels[group.key] ?? Caption(group.key), group.label);
    const matches = group.changes.filter(change =>
        join(title, ...change.path.map(Caption)).toLowerCase().includes(query)
    );
    if (!matches.length)
    {
        return null;
    }
    const row = El(tags.detail, classes.row);
    const heading = El(
        tags.heading,
        '',
        title,
    );
    heading.append(El(
        tags.small,
        classes.badge,
        matches.length,
    ));
    row.append(heading);
    row.ontoggle = () =>
    {
        if (!row.open || row.childElementCount !== 1)
        {
            return;
        }
        if (group.kind && group.exists)
        {
            row.append(links(group));
        }
        addFields(
            row,
            matches,
            group.status || title,
        );
    };
    return row;
}

function drawList(view)
{
    const query = view.search.value.trim().toLowerCase();
    const rows = view.groups.map(group => renderGroup(group, query)).filter(Boolean);
    view.list.replaceChildren(...rows);
    if (rows.length === 1 || query)
    {
        for (const row of rows)
        {
            row.open = true;
        }
    }
    if (!rows.length)
    {
        view.list.append(hint(
            query
                ? words.blank
                : words.empty,
        ));
    }
}

function impact(before)
{
    try
    {
        const source = StudioBalance.read();
        const rows = ImpactRows(
            MeasureRoster(source, before),
            MeasureRoster(source, source.proposal),
        );
        const totals = ImpactTotals(rows);
        const detail = El(tags.detail, classes.target);
        detail.append(El(
            tags.heading,
            '',
            join(
                words.weights,
                [totals.cards, words.cards].join(config.space),
                [totals.items, words.items].join(config.space),
                [totals.ranks, words.ranks].join(config.space),
            ),
        ));
        for (const row of rows.filter(item => item.changed))
        {
            detail.append(hint(join(row.name, [row.before.cp, row.after.cp].join(config.arrow))));
        }
        return detail;
    }
    catch (error)
    {
        return hint(join(words.impactError, error.message));
    }
}

function update(view)
{
    const baseline = ReviewCheckpoint();
    if (!baseline || view.closed)
    {
        return;
    }
    const before = JSON.parse(baseline.snapshot);
    const current = JSON.parse(SnapshotState());
    const staged = PendingWeightCount();
    updateActions(
        view,
        staged,
        before,
        current,
    );
    updateSummary(
        view,
        baseline,
        staged,
        before,
    );
}

function updateActions(
    view,
    staged,
    before,
    current,
)
{
    view.groups = ReviewGroups(before, current);
    view.reset.disabled = !view.groups.length || Boolean(staged) || view.busy;
    view.apply.hidden = !staged;
    view.save.disabled = Boolean(staged) || view.busy;
    view.undo.disabled = !state.undoStack.length || view.busy;
    view.redo.disabled = !state.redoStack.length || view.busy;
    if (staged)
    {
        view.groups.push(...ReviewGroups(
            { staged: current.scoring },
            { staged: ShownScoring() },
        ));
    }
}

function updateSummary(
    view,
    baseline,
    staged,
    before,
)
{
    const count = view.groups.reduce((total, group) => total + group.changes.length, 0);
    const start = StudioUi.draftRestored
        ? words.restored
        : words.start;
    view.summary.textContent = join(
        baseline.saved
            ? words.saved
            : start,
        words.summary,
        String(count),
    );
    view.impact.replaceChildren();
    if (staged || view.groups.some(group => group.key === config.scoring))
    {
        view.impact.append(impact(before.scoring));
    }
    view.pending.hidden = !staged;
    drawList(view);
}

async function revert(view)
{
    const baseline = ReviewCheckpoint();
    const current = SnapshotState();
    const answer = await Modal({
        title: words.confirm,
        text: words.explain,
        confirm: words.revert,
        cancelLabel: words.cancel,
        danger: true,
    });
    if (!answer)
    {
        return;
    }
    if (baseline !== ReviewCheckpoint() || current !== SnapshotState() || PendingWeightCount())
    {
        update(view);
        Report(
            view.notice,
            words.stale,
            true,
        );
        return;
    }
    PushHistory();
    RestoreSnapshot(baseline.snapshot);
    Report(view.notice, words.reset);
}

async function save(view)
{
    if (view.busy || PendingWeightCount())
    {
        return;
    }
    view.busy = true;
    update(view);
    Report(view.notice, words.busy);
    try
    {
        const result = await SaveStudioFiles();
        const success = result?.result === StudioSaveResult.Saved;
        Report(
            view.notice,
            success
                ? words.success
                : words.failed,
            !success,
        );
    }
    catch (error)
    {
        Report(
            view.notice,
            error.message,
            true,
        );
    }
    finally
    {
        view.busy = false;
        update(view);
    }
}

function controls(game)
{
    const view = {
        search: Input(''),
        list: El(tags.block, classes.list),
        summary: El(tags.title),
        impact: El(tags.block, classes.scope),
        notice: Feedback(),
        pending: hint(words.pending),
        save: Button(
            game
                ? words.write
                : words.save,
            () => save(view),
            classes.primary,
        ),
        apply: Button(words.apply, StudioBalance.apply),
        undo: Button(words.undo, StudioBalance.undo),
        redo: Button(words.redo, StudioBalance.redo),
        reset: Button(words.revert, () => revert(view)),
    };
    return view;
}

function fill(box)
{
    const project = StudioUi.projectSession;
    const game = project.IsDefault();
    const view = controls(game);
    const compare = Button(words.game, () => StudioUi.projectUi.OpenChangesVsGame());
    view.search.placeholder = words.filter;
    view.search.setAttribute(config.aria, words.filter);
    view.search.oninput = () => drawList(view);
    box.classList.add(classes.page);
    box.append(
        hint(join(
            project.Name,
            game
                ? words.gameHint
                : words.projectHint,
            words.excluded,
        )),
        Group(view.search, view.summary),
        view.pending,
        view.impact,
        view.list,
        Group(
            view.undo,
            view.redo,
            view.reset,
            compare,
            view.apply,
            view.save,
        ),
    );
    return lifecycle(view, box);
}

function lifecycle(view, box)
{
    const observer = new MutationObserver(() =>
    {
        if (!view.list.closest(config.hidden))
        {
            update(view);
        }
    });
    const stop = StudioBalance.subscribe(() =>
    {
        if (!view.closed && !view.list.closest(config.hidden))
        {
            update(view);
        }
    });
    return {
        read: () => true,
        feedback: view.notice,
        focus()
        {
            update(view);
            const options = { attributes: true, attributeFilter: [config.visibility] };
            observer.observe(box, options);
            observer.observe(box.closest(config.workspace), options);
            view.search.focus();
        },
        dispose()
        {
            view.closed = true;
            observer.disconnect();
            stop();
        },
        canClose: () => !view.busy,
    };
}

/**
 * Open the review without losing editor drafts, filters or history.
 * @returns {Promise|undefined} Review lifecycle when available.
 */
export function OpenReview()
{
    if (PanelSession || !ReviewCheckpoint())
    {
        return;
    }
    return CustomModal({
        documentKey: config.id,
        title: words.title,
        confirm: words.close,
        cancelLabel: '',
        fill,
    });
}
