// A Settings row's live status lines are visually hidden (styles/ui.css) and read from the
// row's hover text instead, which the tooltip machine also opens on a touch long-press.

const ROW_SELECTOR = '.set-row';
const STATUS_SELECTOR = [
  '[data-fullscreen-status]',
  '[data-art-tier-status]',
  '[data-art-status]',
].join(', ');
const HOVER_ATTRIBUTE = 'title';
const BASE_DATA_KEY = 'hintBase';
const HINT_SEPARATOR = ' ';

function adoptedTip(row)
{
  return row.dataset.tip;
}

function hintBase(row)
{
  if (row.dataset[BASE_DATA_KEY] === undefined)
  {
    const authored = row.getAttribute(HOVER_ATTRIBUTE) ?? adoptedTip(row) ?? '';
    row.dataset[BASE_DATA_KEY] = authored;
  }
  return row.dataset[BASE_DATA_KEY];
}

function statusLines(row, base)
{
  const lines = [];
  for (const node of row.querySelectorAll(STATUS_SELECTOR))
  {
    const text = node.textContent.trim();
    if (text && text !== base && !lines.includes(text))
    {
      lines.push(text);
    }
  }
  return lines;
}

function writeHint(row, hint)
{
  // The tooltip machine moves a title into data-tip on first hover; write wherever it lives now.
  if (adoptedTip(row) !== undefined)
  {
    row.dataset.tip = hint;
    return;
  }
  row.setAttribute(HOVER_ATTRIBUTE, hint);
}

function syncRow(row)
{
  const base = hintBase(row);
  const hint = [
    base,
    ...statusLines(row, base),
  ].filter(Boolean).join(HINT_SEPARATOR);
  if (hint)
  {
    writeHint(row, hint);
  }
}

/** Copies every status line under `root` into its Settings row's hover text. */
export function SyncSettingsRowHints(root)
{
  if (!root?.querySelectorAll)
  {
    return;
  }
  const rows = new Set();
  for (const node of root.querySelectorAll(STATUS_SELECTOR))
  {
    const row = node.closest(ROW_SELECTOR);
    if (row)
    {
      rows.add(row);
    }
  }
  rows.forEach(syncRow);
}

/** Keeps the hover text current while status lines change; returns the disconnect. */
export function WatchSettingsRowHints(root)
{
  SyncSettingsRowHints(root);
  if (typeof MutationObserver === 'undefined' || !root)
  {
    return () => {};
  }
  const observer = new MutationObserver(() =>
  {
    SyncSettingsRowHints(root);
  });
  observer.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  return () =>
  {
    observer.disconnect();
  };
}
