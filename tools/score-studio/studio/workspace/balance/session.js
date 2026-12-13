import { ScoringDiffKeys } from '../../../weightsStaging.js';
import { DraftDocument } from '../systems/document.js';
import { ImpactRows, ImpactTotals, MeasureRoster } from './impact.js';
import table from './balance.json' with { type: 'json' };

const equal = (before, after) => ScoringDiffKeys(before, after).length === 0;

function compare(source, current)
{
    const paths = ScoringDiffKeys(source.applied, source.proposal);
    const after = paths.length
        ? MeasureRoster(source, source.proposal)
        : current;
    const rows = ImpactRows(current, after);
    return {
        rows,
        paths,
        totals: {
            edits: paths.length,
            ...ImpactTotals(rows),
        },
    };
}

function sameSource(first, second)
{
    return first && first.revision === second.revision
        && first.cards === second.cards && first.items === second.items
        && first.itemRules === second.itemRules && equal(first.applied, second.applied)
        && equal(first.proposal, second.proposal);
}

/**
 * Coordinates pending commands with Studio's one-step apply and history stack.
 * @param {object} host Studio adapters, also injectable for headless verification.
 * @returns {object} The current preview and transactional edit commands.
 */
export function BalanceSession(host)
{
    const session = { host };
    initialize(session, host.read());
    session.refresh = () => refresh(session);
    session.edit = next => edit(session, next);
    session.undo = () => step(session, false);
    session.redo = () => step(session, true);
    session.apply = () => apply(session);
    session.discard = () =>
    {
        requireFresh(session);
        host.discard();
        initialize(session, host.read());
    };
    return session;
}

function initialize(session, source)
{
    const current = MeasureRoster(source, source.applied);
    const preview = compare(source, current);
    Object.assign(
        session,
        preview,
        {
            source,
            current,
            draft: new DraftDocument(source.proposal),
            appliedUndo: false,
            appliedRedo: false,
        },
    );
}

function refresh(session)
{
    const next = session.host.read();
    if (sameSource(session.source, next))
    {
        return false;
    }
    initialize(session, next);
    return true;
}

function requireFresh(session)
{
    if (refresh(session))
    {
        throw new Error(table.words.stale);
    }
}

function edit(session, proposal)
{
    requireFresh(session);
    const source = { ...session.source, proposal };
    const preview = compare(source, session.current);
    if (session.draft.replace(proposal))
    {
        session.host.stage(proposal);
        Object.assign(
            session,
            preview,
            { source },
        );
    }
}

function liveStep(session, redo)
{
    const allowed = redo
        ? session.appliedRedo
        : session.appliedUndo;
    if (!allowed || session.totals.edits)
    {
        return;
    }
    const move = redo
        ? session.host.redo
        : session.host.undo;
    move();
    initialize(session, session.host.read());
    session.appliedUndo = redo;
    session.appliedRedo = !redo;
}

function step(session, redo)
{
    requireFresh(session);
    const moved = redo
        ? session.draft.redo()
        : session.draft.undo();
    if (!moved)
    {
        return liveStep(session, redo);
    }
    const proposal = session.draft.read();
    const source = { ...session.source, proposal };
    const preview = compare(source, session.current);
    session.host.stage(proposal);
    Object.assign(
        session,
        preview,
        { source },
    );
}

function apply(session)
{
    requireFresh(session);
    if (!session.totals.edits)
    {
        return;
    }
    const revision = session.source.revision;
    session.host.apply();
    const source = session.host.read();
    if (source.revision === revision || !equal(source.applied, session.source.proposal))
    {
        initialize(session, source);
        throw new Error(table.words.stale);
    }
    initialize(session, source);
    session.appliedUndo = true;
}
