// Score Studio links and paths for the GitHub Pages site; every name and word is in pages-studio.json.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CONFIG_PATH = fileURLToPath(new URL('./pages-studio.json', import.meta.url));
const CHANNEL_TOKEN = '{channel}';

export const StudioPages = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));

function fillChannel(template, channel)
{
  return template.replaceAll(CHANNEL_TOKEN, channel);
}

/** Channels in `branches` that publish their own Studio, in config order. */
export function StudioChannelsIn(branches)
{
  const published = new Set(branches);
  return StudioPages.channels.filter((channel) => published.has(channel));
}

/** Folder of a channel's Studio, relative to the site root. */
export function StudioFolder(channel)
{
  return `${channel}/${StudioPages.folder}`;
}

/** Link to a channel's Studio from a page `prefix` deep (`''` at the root). */
export function StudioHref(prefix, channel)
{
  return `${prefix}${StudioFolder(channel)}/${StudioPages.entry}`;
}

export function StudioLinkText(channel)
{
  return fillChannel(StudioPages.text.link, channel);
}

export function StudioMissingText(channel)
{
  return fillChannel(StudioPages.text.missing, channel);
}

/** Windows installer download for `channel`, or null when it has none. */
export function StudioInstallerHref(channel)
{
  const { channels, url } = StudioPages.installer;
  return channels.includes(channel)
    ? fillChannel(url, channel)
    : null;
}

export function StudioInstallerText(channel)
{
  return fillChannel(StudioPages.text.installer, channel);
}

/** A page that opens `target` at once; `escape` is the site's HTML escaper. */
export function StudioRedirectPage(channel, target, escape)
{
  const href = escape(target);
  const title = escape(fillChannel(StudioPages.text.pageTitle, channel));
  const opening = escape(fillChannel(StudioPages.text.opening, channel));
  const head = [
    '<meta charset="utf-8">',
    `<meta http-equiv="refresh" content="0; url=${href}">`,
    `<title>${title}</title>`,
  ].join('');
  const body = `<p><a href="${href}">${opening}</a></p>`
    + `<script>location.replace(${JSON.stringify(target)});</script>`;
  return `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>\n`;
}
