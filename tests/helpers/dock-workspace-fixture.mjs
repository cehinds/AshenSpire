// A small fake Studio page and the helpers that start the dock workspace on it.
import { readFileSync } from 'node:fs';
import { REGISTRY } from './dock-registry.mjs';
import { InitDockWorkspace } from '../../tools/score-studio/studio/dock/dockWorkspace.js';

const DOCK_DIR = '../../tools/score-studio/studio/dock/';
export { REGISTRY };
export const echo = (key) => key;

export const NARROW_QUERY = '(max-width: 900px)';

// A media query that tests flip: setNarrow(true) fires the change listeners.
export function fakeMedia(isNarrow = false)
{
  const listeners = [];
  const media = {
    matches: isNarrow,
    addEventListener: (type, listener) => listeners.push(listener),
  };
  return {
    matchMedia: () => media,
    setNarrow(value)
    {
      media.matches = value;
      listeners.forEach((listener) => listener({ matches: value }));
    },
  };
}

export const startWorkspace = (storage, media = fakeMedia()) => InitDockWorkspace({
  search: '?workspace=dock',
  narrowQuery: NARROW_QUERY,
  matchMedia: media.matchMedia,
  storage,
  text: echo,
});


export function fakeStudioPage(dom)
{
  const body = dom.document.body;
  const main = dom.document.createElement('main');
  main.className = 'studio-main';
  body.append(main);
  const tabClicks = [];
  for (const [paneId, entry] of Object.entries(REGISTRY.panes))
  {
    if (entry.tab)
    {
      const panel = dom.document.createElement('section');
      panel.id = entry.mount.slice(1);
      main.append(panel);
      const button = dom.document.createElement('button');
      button.className = 'studio-tab';
      button.setAttribute('data-tab', entry.tab);
      button.classList.toggle('is-active', entry.tab === 'cards');
      button.addEventListener('click', () => tabClicks.push(entry.tab));
      body.append(button);
    }
  }
  addFakeSections(dom, main);
  const windowHost = dom.document.createElement('div');
  windowHost.setAttribute('data-dock-panes', '');
  windowHost.hidden = true;
  body.append(windowHost);
  const layoutsHost = dom.document.createElement('div');
  layoutsHost.setAttribute('data-dock-layouts', '');
  layoutsHost.hidden = true;
  body.append(layoutsHost);
  return { main, tabClicks, windowHost, layoutsHost };
}


// Storage with nothing saved: the dock starts on the real Default layout.
export function emptyStorage()
{
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    values,
  };
}

// Storage holding the layout the dock used to start with (five centre tabs, Deploy left,
// Properties right). Most tests of the dock's behaviour were written against that arrangement,
// so memoryStorage() is this; a test of the real Default uses emptyStorage().
export function memoryStorage()
{
  const storage = emptyStorage();
  storage.setItem(
    'scoreStudio.dock.layout',
    readFileSync(new URL('../fixtures/dock-legacy-layout.json', import.meta.url), 'utf8'),
  );
  return storage;
}

export const legacyStorage = memoryStorage;

// Two Properties sections in #card-inspector and two Sandbox sections in #tab-sandbox, as in Studio.
function sectionElement(dom, key, title)
{
  const section = dom.document.createElement('details');
  section.setAttribute('data-section', key);
  const head = dom.document.createElement('summary');
  head.className = 'section-head';
  const heading = dom.document.createElement('h3');
  heading.textContent = title;
  head.append(heading);
  section.append(head);
  return section;
}

function addFakeSections(dom, main)
{
  const inspector = dom.document.createElement('div');
  inspector.id = 'card-inspector';
  inspector.append(
    sectionElement(dom, 'basics', 'Basics'),
    sectionElement(dom, 'features', 'Features'),
    sectionElement(dom, 'upgrade', 'Upgrade'),
  );
  main.append(inspector);
  const sandbox = dom.document.getElementById('tab-sandbox');
  sandbox.append(
    sectionElement(dom, 'sandbox-hand', 'Hand'),
    sectionElement(dom, 'sandbox-log', 'Log'),
  );
}
