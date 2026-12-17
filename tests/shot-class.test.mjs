// The quick fight opens with a class the project has open, not the stock class.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/shot-class-cases.json' with { type: 'json' };
import { ResolveShotClass } from '../src/dev/shotClass.js';
import { ReportLaunchRefused } from '../src/dev/studioDebugLaunch.js';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };

const FIRST = 0;

function resolve(requested, gameProfile, meta)
{
    return ResolveShotClass({
        requested,
        classIds: cases.classIds,
        gameProfile,
        meta,
    });
}

test('a project where the stock class is locked opens with its starting class', () =>
{
    const [stock] = cases.classIds;
    assert.equal(resolve(stock, cases.lockedProfile, cases.freshMeta), 'ashen-knight');
    assert.equal(resolve(undefined, cases.lockedProfile, cases.freshMeta), 'ashen-knight');
});

test('a class the address names is used when the profile has it open', () =>
{
    const rogue = cases.classIds.at(-1);
    assert.equal(resolve(rogue, cases.lockedProfile, cases.unlockedMeta), rogue);
});

test('a project with no class open gives none, so Studio can say so', () =>
{
    assert.equal(resolve(undefined, cases.noneOpenProfile, cases.freshMeta), null);
});

test('a run with no profile keeps the stock class', () =>
{
    assert.equal(resolve(undefined, undefined, cases.freshMeta), cases.stockClassId);
});

test('the refusal reaches the host page as a launch message', () =>
{
    const sent = [];
    const win = {
        location: { origin: 'http://host' },
        parent: { postMessage: (message, origin) => sent.push([message, origin]) },
    };
    assert.equal(ReportLaunchRefused(win, protocol.launch.reasons.noStartingClass), true);
    assert.equal(sent[FIRST][0].kind, protocol.launch.toStudio.refused);
    assert.equal(sent[FIRST][0].payload.reason, protocol.launch.reasons.noStartingClass);
    const alone = { location: {} };
    alone.parent = alone;
    assert.equal(ReportLaunchRefused(alone, 'x'), false);
});
