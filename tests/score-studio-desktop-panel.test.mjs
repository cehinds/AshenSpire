// The Score Studio Desktop panel's logic: what each bridge answer shows, and the bridge adapter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    CopyButtonState,
    CopySummary,
    ChannelOptions,
    KeptSummary,
    RepoFolderLabel,
    UpdateConfirmText,
    UpdateRowState,
    VersionHover,
    VersionLabel,
} from '../tools/score-studio/desktopPanelModel.js';
import { CreateDesktopAdapter, FindDesktopBridge } from '../tools/score-studio/desktopBridge.js';

const CASES_FILE = fileURLToPath(new URL('./fixtures/desktop-panel-cases.json', import.meta.url));
const cases = JSON.parse(readFileSync(CASES_FILE, 'utf8'));
const { info } = cases;

test('update row: status text, button and next step for each check result', () =>
{
    for (const row of cases.updateRows)
    {
        const state = UpdateRowState(row.check, info.channel);
        assert.equal(state.text, row.text, row.name);
        assert.equal(state.step, row.step, row.name);
        assert.equal(state.buttonLabel, row.buttonLabel, row.name);
        assert.equal(state.tone, row.tone, row.name);
    }
});

test('copy summary: counts on the line, conflicted paths on hover', () =>
{
    for (const row of cases.copySummaries)
    {
        const summary = CopySummary(row.result);
        assert.equal(summary.text, row.text, row.name);
        assert.equal(summary.hover, row.hover, row.name);
        assert.equal(summary.tone, row.tone, row.name);
    }
});

test('kept summary: nothing kept shows nothing, else count and paths on hover', () =>
{
    for (const row of cases.keptSummaries)
    {
        const summary = KeptSummary(row.kept);
        assert.equal(summary?.text ?? null, row.text, row.name);
        assert.equal(summary?.hover, row.hover, row.name);
    }
});

test('version, channel, repo folder and copy button come from getInfo', () =>
{
    assert.equal(VersionLabel(info), '0.7.5.315 · dev');
    const reselected = { ...info, channel: 'test', installedChannel: 'dev' };
    assert.equal(VersionLabel(reselected), '0.7.5.315 · dev', 'label shows the installed channel');
    assert.equal(ChannelOptions(reselected).find((option) => option.selected)?.value, 'test');
    assert.equal(VersionHover(info), 'Commit abc1234');
    assert.deepEqual(
        ChannelOptions(info),
        [
            { value: 'dev', label: 'Dev', selected: true },
            { value: 'test', label: 'Test', selected: false },
        ],
    );
    assert.equal(RepoFolderLabel(info), 'Not linked');
    assert.equal(RepoFolderLabel({ ...info, repoFolder: 'C:\\repo' }), 'C:\\repo');
    const unlinked = CopyButtonState(info);
    assert.equal(unlinked.disabled, true);
    assert.equal(unlinked.title, 'Link a repo folder first.');
    assert.deepEqual(
        CopyButtonState({ ...info, repoFolder: 'C:\\repo' }),
        { disabled: false, title: '' },
    );
});

test('update confirm names the channel and the new version', () =>
{
    const check = { status: 'available', latest: { version: '0.7.5.320' } };
    assert.equal(UpdateConfirmText(check, 'dev'), 'Update to dev 0.7.5.320?');
});

test('bridge adapter: absent in the browser, promise-returning over a fake bridge', async () =>
{
    assert.equal(FindDesktopBridge({}), null);
    const fake = {
        getInfo: () => info,
        checkForUpdate: (channel) =>
        {
            throw new Error(`offline ${channel}`);
        },
    };
    assert.equal(FindDesktopBridge({ scoreStudioDesktop: fake }), fake);
    const adapter = CreateDesktopAdapter(fake);
    assert.deepEqual(await adapter.getInfo(), info);
    await assert.rejects(adapter.checkForUpdate('dev'), /offline dev/);
});
