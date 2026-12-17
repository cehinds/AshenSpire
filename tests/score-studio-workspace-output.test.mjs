// The Output pane's log (hosted/outputLog.js): capture, repeat folding, filtering, the copy text
// and the cap. The collector and the pane are checked in the browser (docs/design/studio-mockup-port.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FailureGroup } from '../tools/score-studio/studio/workspace/hosted/outputCollector.js';
import hostedConfig from '../tools/score-studio/studio/workspace/config/hosted.json' with { type: 'json' };
import {
  InstallOutputCollector,
} from '../tools/score-studio/studio/workspace/hosted/outputCollector.js';
import {
  RecordConsoleLine,
} from '../tools/score-studio/studio/workspace/hosted/toastLog.js';
import {
  DescribeValue,
} from '../tools/score-studio/studio/workspace/hosted/describeValue.js';
import {
  CreateOutputLog,
  LineText,
  LinesText,
} from '../tools/score-studio/studio/workspace/hosted/outputLog.js';

const STUDIO_URL = '../tools/score-studio/';
const readJson = (path) => JSON.parse(
  readFileSync(fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)), 'utf8'),
);
const hosted = readJson('studio/workspace/config/hosted.json');
const words = readJson('studioText/workspaceHosted.json');
const FIXED_TIME = new Date(2026, 11, 4, 9, 8, 7).getTime();
const ALL_LEVELS = hosted.output.levels;

function entry(level, message, extra = {})
{
  return {
    level,
    source: 'console',
    message,
    time: FIXED_TIME,
    ...extra,
  };
}

test('the config names words for every level, source and copy name', () =>
{
  hosted.output.levels.forEach((level) =>
  {
    assert.ok(words.output.levels[level], `chip word for ${level}`);
    assert.ok(words.output.copyFormat.levelNames[level], `copy name for ${level}`);
  });
  Object.values(hosted.output.sources).forEach((source) =>
  {
    assert.ok(words.output.sources[source], `source word for ${source}`);
  });
});

test('a line is kept with a time, level, source, message and a count of one', () =>
{
  const log = CreateOutputLog();
  const line = log.Add(entry('error', 'boom', { stack: 'at a\nat b' }));
  assert.equal(line.count, 1);
  assert.equal(log.Lines().length, 1);
  assert.equal(log.Lines()[0].stack, 'at a\nat b');
});

test('repeats of a network line fold into one line with a count, even apart', () =>
{
  const log = CreateOutputLog();
  log.Add(entry('network', '404 GET a.png', { source: 'fetch' }));
  log.Add(entry('log', 'between'));
  log.Add(entry('network', '404 GET a.png', { source: 'fetch' }));
  log.Add(entry('network', '404 GET b.png', { source: 'fetch' }));
  const lines = log.Lines();
  assert.equal(lines.length, 3);
  assert.equal(lines[0].count, 2);
  assert.equal(log.Counts().network, 3);
});

test('other levels fold only when the line before is the same', () =>
{
  const log = CreateOutputLog();
  log.Add(entry('warn', 'same'));
  log.Add(entry('warn', 'same'));
  log.Add(entry('info', 'other'));
  log.Add(entry('warn', 'same'));
  assert.deepEqual(log.Lines().map((line) => line.count), [2, 1, 1]);
});

test('the filter keeps chosen levels and lines holding the text', () =>
{
  const log = CreateOutputLog();
  log.Add(entry('error', 'Disk Full'));
  log.Add(entry('warn', 'low disk'));
  log.Add(entry('log', 'hello', { stack: 'at disk.js:1' }));
  const filter = (levels, text) => log.Lines({ levels, text }).map((line) => line.message);
  assert.deepEqual(filter(ALL_LEVELS, ''), ['Disk Full', 'low disk', 'hello']);
  assert.deepEqual(filter(['error'], ''), ['Disk Full']);
  assert.deepEqual(filter(ALL_LEVELS, 'DISK'), ['Disk Full', 'low disk', 'hello']);
  assert.deepEqual(filter(['warn', 'log'], 'hello'), ['hello']);
  assert.deepEqual(filter([], ''), []);
});

test('copy text has time, level, source, message, the repeat count and the stack', () =>
{
  const log = CreateOutputLog();
  log.Add(entry('error', 'boom', { stack: 'at a\nat b' }));
  log.Add(entry('network', '404 GET a.png', { source: 'fetch' }));
  log.Add(entry('network', '404 GET a.png', { source: 'fetch' }));
  const [error, network] = log.Lines();
  assert.equal(LineText(error), '[09:08:07] ERROR console: boom\n  at a\n  at b');
  assert.equal(LineText(network), '[09:08:07] NETWORK fetch: 404 GET a.png (x2)');
  assert.equal(LinesText([error, network]), `${LineText(error)}\n${LineText(network)}`);
});

test('the log keeps only its newest lines past the cap', () =>
{
  const log = CreateOutputLog(3);
  ['one', 'two', 'three', 'four'].forEach((message, at) => log.Add(entry('log', `${message}${at}`)));
  assert.deepEqual(log.Lines().map((line) => line.message), ['two1', 'three2', 'four3']);
});

test('the shipped cap is in config and clear empties the log and tells listeners', () =>
{
  assert.ok(hosted.output.maxLines > 0);
  const log = CreateOutputLog();
  const heard = [];
  const stop = log.Subscribe((line) => heard.push(line));
  log.Add(entry('log', 'x'));
  log.Clear();
  stop();
  log.Add(entry('log', 'y'));
  assert.equal(heard.length, 2);
  assert.equal(heard[1], null);
  assert.equal(log.Lines().length, 1);
});

// The collector against a stand-in window: it still calls what it wraps and writes the lines.
function fakeWindow(fetchResult)
{
  const calls = [];
  const listeners = new Map();
  const target = {
    console: {
      error: (...args) => calls.push(['error', ...args]),
      warn: (...args) => calls.push(['warn', ...args]),
      info: (...args) => calls.push(['info', ...args]),
      log: (...args) => calls.push(['log', ...args]),
    },
    fetch: async () =>
    {
      if (fetchResult instanceof Error)
      {
        throw fetchResult;
      }
      return fetchResult;
    },
    addEventListener: (name, handler) => listeners.set(name, handler),
  };
  return { target, calls, listeners };
}

test('the collector keeps console lines, with a stack for errors, and still calls the original', () =>
{
  const log = CreateOutputLog();
  const { target, calls } = fakeWindow({ status: 200 });
  assert.equal(InstallOutputCollector(target, log), true);
  assert.equal(InstallOutputCollector(target, log), false);
  target.console.error('forced', { a: 1 });
  target.console.log('plain');
  assert.deepEqual(calls[0], ['error', 'forced', { a: 1 }]);
  const [error, plain] = log.Lines();
  assert.equal(error.level, 'error');
  assert.equal(error.message, 'forced {"a":1}');
  assert.ok(error.stack.includes('at '), 'a stack is kept');
  assert.equal(plain.stack, '');
});

test('the collector keeps uncaught errors, rejections and failed images with their stacks', () =>
{
  const log = CreateOutputLog();
  const { target, listeners } = fakeWindow({ status: 200 });
  InstallOutputCollector(target, log);
  const thrown = new Error('thrown');
  listeners.get('error')({
    target,
    message: 'thrown',
    filename: 'a.js',
    lineno: 3,
    colno: 4,
    error: thrown,
  });
  listeners.get('unhandledrejection')({ reason: new Error('late') });
  const image = { tagName: 'IMG', src: 'http://x/art.png' };
  listeners.get('error')({ target: image });
  listeners.get('error')({ target: image });
  const [uncaught, rejection, resource] = log.Lines();
  assert.equal(uncaught.message, 'thrown (a.js:3:4)');
  assert.equal(uncaught.stack, thrown.stack);
  assert.ok(rejection.message.includes('late'));
  assert.equal(resource.level, 'network');
  assert.equal(resource.count, 2);
});

test('the collector keeps fetch failures and rejections, not successes or aborts', async () =>
{
  const failing = fakeWindow({ status: 404 });
  const log = CreateOutputLog();
  InstallOutputCollector(failing.target, log);
  await failing.target.fetch('/missing.png');
  await failing.target.fetch('/missing.png');
  assert.deepEqual(
    log.Lines().map((line) => [line.message, line.count]),
    [['404 GET /missing.png', 2]],
  );

  const rejected = fakeWindow(new TypeError('offline'));
  const rejectedLog = CreateOutputLog();
  InstallOutputCollector(rejected.target, rejectedLog);
  await assert.rejects(rejected.target.fetch('/x', { method: 'POST' }), TypeError);
  assert.equal(rejectedLog.Lines()[0].message, 'Request failed: POST /x: offline');

  const aborted = fakeWindow(Object.assign(new Error('stop'), { name: 'AbortError' }));
  const abortedLog = CreateOutputLog();
  InstallOutputCollector(aborted.target, abortedLog);
  await assert.rejects(aborted.target.fetch('/y'));
  assert.equal(abortedLog.Lines().length, 0);
});

test('the collector copies Studio toasts as toast lines', () =>
{
  const log = CreateOutputLog();
  InstallOutputCollector(fakeWindow({ status: 200 }).target, log);
  RecordConsoleLine('Saved the deck');
  assert.deepEqual(
    log.Lines().map((line) => [line.level, line.message]),
    [['toast', 'Saved the deck']],
  );
});

test('a console argument is described within the configured size', () =>
{
  const limits = hosted.output.describe;
  assert.equal(DescribeValue('plain'), 'plain');
  assert.equal(DescribeValue({ a: 1, b: [true, null] }), '{"a":1,"b":[true,null]}');
  assert.equal(DescribeValue(new Error('boom')), 'Error: boom');
  const loop = { name: 'loop' };
  loop.self = loop;
  assert.ok(DescribeValue(loop).includes(limits.circularMark));
  const deep = { l1: { l2: { l3: { l4: 1 } } } };
  assert.ok(DescribeValue(deep).includes(limits.depthMark));
  const huge = Array.from({ length: 1000000 }, (_, index) => ({ index }));
  const started = Date.now();
  const text = DescribeValue(huge);
  assert.ok(Date.now() - started < 200, 'a huge list is cheap');
  assert.ok(text.length <= limits.maxChars + limits.ellipsis.length);
});


test('failures of one folder group into one line that lists its files', () =>
{
  const log = CreateOutputLog();
  const group = (file) => ({
    key: 'Failed to load http://x/art/*',
    member: `http://x/art/${file}`,
    label: 'Failed to load http://x/art/*',
  });
  const failure = (file) => entry('network', `Failed to load http://x/art/${file}`, {
    source: 'resource',
    group: group(file),
  });
  log.Add(failure('a.png'));
  log.Add(failure('a.png'));
  assert.equal(log.Lines().length, 1);
  assert.equal(log.Lines()[0].message, 'Failed to load http://x/art/a.png');
  log.Add(failure('b.png'));
  const [line] = log.Lines();
  assert.equal(log.Lines().length, 1);
  assert.equal(line.count, 3);
  assert.equal(line.message, 'Failed to load http://x/art/* (2 files)');
  assert.deepEqual(line.members.map((member) => member.count), [2, 1]);
  assert.ok(LineText(line).includes('http://x/art/a.png (x2)'));
  assert.equal(log.Counts().network, 3);
});


const FAILED_REQUEST_WORD = hostedConfig.output.group.words.failedRequest;

test('two failed requests that differ only in their query stay two files', () =>
{
  const first = FailureGroup(FAILED_REQUEST_WORD, '/__content/file?path=a.json', {});
  const second = FailureGroup(FAILED_REQUEST_WORD, '/__content/file?path=b.json', {});
  assert.equal(first.key, second.key);
  assert.notEqual(first.member, second.member);
});
