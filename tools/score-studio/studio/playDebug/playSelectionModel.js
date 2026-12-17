// What selection sync sends: the game objects that show the records Studio has selected. Pure:
// the records come in as arguments, and which game kind shows which Studio kind is data.
import config from './playDebugInspect.json' with { type: 'json' };

const { kinds } = config;

function shownKinds()
{
    return Object.entries(kinds)
        .filter(([, spec]) => Boolean(spec?.studioKind))
        .map(([gameKind, spec]) => (
            {
                gameKind,
                studioKind: spec.studioKind,
            }
        ));
}

/** The game objects to outline for the selected records: [{ kind, id }], a kind per record. */
export function HighlightTargets(records)
{
    return shownKinds().flatMap((shown) => records
        .filter((record) => record.kind === shown.studioKind)
        .map((record) => (
            {
                kind: shown.gameKind,
                id: record.ref,
            }
        )));
}
