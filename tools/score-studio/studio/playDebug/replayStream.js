// What a replay sends the game: its commands in order, with each live edit put back at the place
// it was made. An edit made after k commands comes right after the kth. Pure.
const NONE = 0;
const NO_ITEMS = [];

/** The steps for the first `count` commands of a replay: commands and { patch } edits. */
export function ReplaySteps(record, count)
{
    const patches = record.patches ?? NO_ITEMS;
    const steps = [];
    const editsAt = (at) => patches
        .filter((entry) => entry.at === at)
        .forEach((entry) => steps.push({ patch: entry.changes }));
    for (let index = NONE; index < count; index += 1)
    {
        editsAt(index);
        steps.push(record.commands[index]);
    }
    editsAt(count);
    return steps;
}
