// Score Studio links on the Pages site, one for each channel in tools/pages-studio.json.
// A channel without a published Studio says why instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { branchIndex, rootIndex } from '../tools/pages-site.mjs';
import { DraftScope } from '../tools/score-studio/studio/draftScope.js';
import draftConfig from '../tools/score-studio/studio/draft.json' with { type: 'json' };
import {
  StudioFolder,
  StudioHref,
  StudioInstallerHref,
  StudioInstallerText,
  StudioLinkText,
  StudioMissingText,
  StudioPages,
  StudioRedirectPage,
} from '../tools/pages-studio.mjs';

const GENERATED_AT = 'now';

function emptyChannel(branch)
{
  return {
    branch,
    builds: [],
    headTracksBuild: false,
    headOrdinal: null,
  };
}

function plainEscape(text)
{
  return String(text);
}

test('the root index links each published channel Studio and names the missing ones', () =>
{
  const [published, ...missing] = StudioPages.channels;
  const data = StudioPages.channels.map(emptyChannel);
  const html = rootIndex(data, GENERATED_AT, [], null, [published]);
  assert.ok(html.includes(`href="${StudioHref('', published)}"`));
  assert.ok(html.includes(StudioLinkText(published)));
  for (const channel of missing)
  {
    assert.ok(!html.includes(`href="${StudioHref('', channel)}"`));
    assert.ok(html.includes(StudioMissingText(channel)));
  }
});

test('a channel page links its own Studio from one folder down', () =>
{
  const channel = StudioPages.channels[0];
  const html = branchIndex(channel, [], 'a1b2c3d4e5f6', GENERATED_AT, true, false, [channel]);
  assert.ok(html.includes(`href="${StudioHref('../', channel)}"`));
});

test('the Studio redirect page opens its target', () =>
{
  const channel = StudioPages.channels[0];
  const target = StudioPages.entry;
  const page = StudioRedirectPage(channel, target, plainEscape);
  assert.ok(page.includes(`url=${target}`));
  assert.ok(page.includes(`location.replace(${JSON.stringify(target)})`));
});

test('each channel Studio keeps its own draft, and the root Studio keeps the bare key', () =>
{
  const entry = draftConfig.entryPath;
  const dev = DraftScope(`/AshenSpire/${StudioFolder('dev')}/${entry}`, entry);
  const main = DraftScope(`/AshenSpire/${StudioFolder('main')}/${entry}`, entry);
  assert.notEqual(dev, main);
  assert.equal(DraftScope(`/${entry}`, entry), '');
  assert.equal(DraftScope(`/${entry}index.html`, entry), '');
});

test('a channel with an installer links it beside its online Studio', () =>
{
  const [withInstaller] = StudioPages.installer.channels;
  const html = rootIndex([emptyChannel(withInstaller)], GENERATED_AT, [], null, [withInstaller]);
  assert.ok(html.includes(`href="${StudioInstallerHref(withInstaller)}"`));
  assert.ok(html.includes(StudioInstallerText(withInstaller)));
  const installerChannels = StudioPages.installer.channels;
  const without = StudioPages.channels.find((channel) => !installerChannels.includes(channel));
  assert.equal(StudioInstallerHref(without), null);
});

test('the builds page links the top channel Studio and its installer above the channel cards', () =>
{
  const channel = StudioPages.topChannel;
  const html = rootIndex([emptyChannel(channel)], GENERATED_AT, [], null, [channel]);
  const topAt = html.indexOf('id="score-studio"');
  const firstCardAt = html.indexOf('class="card"');
  assert.ok(topAt > 0 && topAt < firstCardAt);
  const installer = StudioInstallerHref(channel);
  assert.ok(installer === null || html.slice(topAt, firstCardAt).includes(installer));
});
