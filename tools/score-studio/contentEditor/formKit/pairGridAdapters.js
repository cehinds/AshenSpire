// The pair grid's adapters: each names the rows of a grid and how one cell (row against
// column) is read and written, so a new pair table is one entry here and no renderer change.
import {
    ApplyMatchupCell,
    GridStances,
    MatchupPairKey,
    ReadMatchupCell,
} from '../../../../src/model/stanceMatchupGrid.js';
import { OutcomeSideKeys } from '../../../../src/model/stanceTriangle.js';

const ADAPTERS = Object.freeze({
    stanceMatchups: Object.freeze({
        Rows: GridStances,
        PairKey: MatchupPairKey,
        ReadCell: ReadMatchupCell,
        ApplyCell: ApplyMatchupCell,
        PartKey: (side, part) => OutcomeSideKeys(side)[part],
    }),
});

/** The adapter registered under `name`, or null when none is. */
export function ResolvePairGridAdapter(name)
{
    return Object.hasOwn(ADAPTERS, name)
        ? ADAPTERS[name]
        : null;
}
