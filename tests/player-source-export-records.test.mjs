import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/player-source-export-records.json' with { type: 'json' };
import { PlayerSourceExportRecords } from '../tools/lib/player-source-export-records.mjs';

for (const recordCase of fixture.cases)
{
    test(recordCase.title, () =>
    {
        const options =
        {
            manifest: recordCase.manifest,
            path: fixture.path,
            calibration: fixture.calibration,
        };
        const before = structuredClone(options);

        assert.equal(PlayerSourceExportRecords[recordCase.query](options), recordCase.expected);
        assert.deepEqual(options, before);
    });
}
