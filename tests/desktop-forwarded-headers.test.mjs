// The desktop proxy must hand the server an Origin for the Studio's own writes, or every Save is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { ForwardedHeaders } = require('../desktop/studio/lib/forwardedHeaders.js');
const FIXTURE_PATH = fileURLToPath(
    new URL('./fixtures/desktop-forwarded-headers.json', import.meta.url),
);
const ORIGIN_HEADER = 'origin';
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

test('the stable-origin proxy forwards the Origin the server expects', () =>
{
    for (const row of fixture.cases)
    {
        const request = {
            method: row.method,
            headers: row.headers,
        };
        const headers = ForwardedHeaders(
            request,
            fixture.stableOrigin,
            fixture.serverOrigin,
        );
        assert.equal(headers.get(ORIGIN_HEADER), row.origin, row.label);
    }
});
