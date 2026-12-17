// The seat encounter rule reads its pools and its unused-seat switch from balance.endless.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/validate-seats-config.json' with { type: 'json' };
import { seatProblems } from '../src/model/validate/seats.js';

function problemPaths(endless)
{
    const found = [];
    const content = {
        seats: fixture.seats,
        encounters: fixture.encounters,
        balance: { endless },
    };
    seatProblems(content, (path) => found.push(path), {});
    return found.filter((path) => path.startsWith(fixture.seatPath));
}

test(fixture.names.required, () =>
{
    const found = problemPaths({ seatEncounterPools: fixture.pools, skipUnusedSeats: true });
    const used = found.filter((path) => path.endsWith(fixture.usedSeat));
    assert.equal(used.length, fixture.usedSeatMissing);
});

test(fixture.names.skipped, () =>
{
    const found = problemPaths({ seatEncounterPools: fixture.pools, skipUnusedSeats: true });
    assert.equal(found.some((path) => path.endsWith(fixture.unusedSeat)), false);
});

test(fixture.names.noPools, () =>
{
    assert.deepEqual(problemPaths({ seatEncounterPools: [], skipUnusedSeats: false }), []);
});

test(fixture.names.default, () =>
{
    const found = problemPaths({ seatEncounterPools: fixture.pools, skipUnusedSeats: false });
    assert.equal(found.some((path) => path.endsWith(fixture.unusedSeat)), true);
});
