import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { TitleMenuEntries } from '../src/ui/screens/title.js';
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

test('Exit is the final primary entry and is unique', () => {
    const entries = TitleMenuEntries(true);
    const last = entries.at(-1);
    assert.match(last.label, /^Exit$/);
    assert.match(last.attrs.dataset.titleAction, /^quit$/);
    assert.match(last.attrs.id, /^quit-game$/);
    assert.equal(entries.filter(row => row.attrs.id === last.attrs.id).length, 1);
});
// Run the actual composition-root handler with dependency doubles: a failed
// save must preserve the live run and use saveNow's existing error/retry door.
const quitBody = main.match(/function quitGame\(\) \{([\s\S]*?)\n\}/)[1];
function invoke(saved) {
  const events = [];
  const run = { slot: 1 };
  const state = { run, document: { activeElement: {} }, saveNow: () => { events.push('save'); return saved; },
    closeOverlay: () => events.push('overlay'),
    audio: { stopMusic: () => events.push('stop') }, app: {}, showCollapsedTitle() {},
    mountQuitScreen: (_, opts) => { events.push('exit'); assert.equal(opts.savedRun, true); } };
  vm.runInNewContext(`(function () { ${quitBody} })()`, state);
  return { events, state, run };
}
test('a failed exit save retains the run and does not stop music or close', () => {
  const h = invoke(false); assert.deepEqual(h.events, ['save']); assert.equal(h.state.run, h.run);
});
test('a successful exit saves before stopping and mounting the close route', () => {
  const h = invoke(1); assert.deepEqual(h.events, ['save', 'overlay', 'stop', 'exit']); assert.equal(h.state.run, null);
});
