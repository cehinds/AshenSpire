// The desktop bridge adapter (tools/score-studio/desktopBridge.js): absent in the browser,
// promise-returning calls and event subscriptions over a fake bridge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CreateDesktopAdapter, FindDesktopBridge } from '../tools/score-studio/desktopBridge.js';

test('the bridge is absent in the browser and found when the app exposes it', () =>
{
    assert.equal(FindDesktopBridge({}), null);
    const fake = { getInfo: () => ({}) };
    assert.equal(FindDesktopBridge({ scoreStudioDesktop: fake }), fake);
});

test('adapter calls return promises, and a throw becomes a rejection', async () =>
{
    const fake = {
        getInfo: () => ({ version: '1' }),
        checkForUpdate: (channel) =>
        {
            throw new Error(`offline ${channel}`);
        },
    };
    const adapter = CreateDesktopAdapter(fake);
    assert.deepEqual(await adapter.getInfo(), { version: '1' });
    await assert.rejects(adapter.checkForUpdate('dev'), /offline dev/);
});

test('subscriptions pass events through and return the unsubscribe function', () =>
{
    const heard = [];
    let unsubscribed = 0;
    const fake = {
        onMenuCommand: (callback) =>
        {
            callback('menu-x');
            return () =>
            {
                unsubscribed += 1;
            };
        },
    };
    const adapter = CreateDesktopAdapter(fake);
    const unsubscribe = adapter.onMenuCommand((id) => heard.push(id));
    assert.deepEqual(heard, ['menu-x']);
    unsubscribe();
    assert.equal(unsubscribed, 1);
    assert.equal(typeof adapter.onUpdateProgress(() => undefined), 'function');
});

test('every update and installer call the page makes exists on the adapter', () =>
{
    const adapter = CreateDesktopAdapter({});
    const calls = [
        'installUpdate',
        'restartStudio',
        'downloadInstaller',
        'runInstaller',
        'reportMenuState',
        'setChannel',
        'setMode',
        'chooseRepoFolder',
        'copyEditsToRepo',
        'openFolder',
    ];
    calls.forEach((name) => assert.equal(typeof adapter[name], 'function', name));
});

test('an app shell without menu events is not treated as having a native menu', async () =>
{
    const { SupportsNativeMenu } = await import('../tools/score-studio/desktopBridge.js');
    assert.equal(SupportsNativeMenu({ getInfo: () => ({}) }), false);
    assert.equal(SupportsNativeMenu({ onMenuCommand: () => undefined }), true);
    assert.equal(SupportsNativeMenu(null), false);
});
