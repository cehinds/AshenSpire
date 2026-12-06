// What a replay sends the game: its commands in order, with each live edit put back at the place
// it was made. An edit made after k commands comes right after the kth. Pure.
const NONE = 0;
const NO_ITEMS = [];

/**
 * The steps for the commands from `from` up to `count` of a replay: commands and { patch } edits.
 * An edit made at the point a replay starts from is included, since it may be after the snapshot.
 */
export function ReplaySteps(record, count, from = NONE)
{
    const patches = record.patches ?? NO_ITEMS;
    const steps = [];
    const editsAt = (at) =>
        patches
            .filter((entry) => entry.at === at)
            .forEach((entry) => steps.push({ patch: entry.changes }));
    for (let index = from; index < count; index += 1)
    {
        editsAt(index);
        steps.push(record.commands[index]);
    }
    editsAt(count);
    return steps;
}

/**
 * A replay to store: the recording with the journal of live edits and the records they edit as the
 * fight began them, so playing it later starts from those and makes the edits again.
 */
export function ReplayRecordOf(
    details,
    recording,
    journal,
    baselines,
    keptActions = NO_ITEMS,
    revertedActions = NO_ITEMS,
)
{
    return {
        ...details,
        ...recording,
        patches: journal,
        baselines,
        keptActions,
        revertedActions,
    };
}
