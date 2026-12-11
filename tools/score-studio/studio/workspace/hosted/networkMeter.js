// The network meter: how many requests really went over the network (the rest came from cache), how many the last action caused, and which
// addresses were asked for most. It reads the browser's resource timing, so it sees every request.
import meterConfig from './networkMeter.json' with { type: 'json' };

const NO_COUNT = 0;
const FIRST_COUNT = 1;
const listeners = new Set();
const installedTargets = new WeakSet();
const byAddress = new Map();
const state = {
    total: NO_COUNT,
    cached: NO_COUNT,
    bytes: NO_COUNT,
    actionRequests: NO_COUNT,
    actionBytes: NO_COUNT,
    actionStart: NO_COUNT,
};

function addressOf(name)
{
    return name.split(meterConfig.queryMark)[NO_COUNT];
}

function inActionWindow(now)
{
    return now - state.actionStart < meterConfig.actionWindowSeconds * meterConfig.millisecondsPerSecond;
}

function record(entry, now)
{
    const bytes = entry.transferSize || NO_COUNT;
    if (bytes === NO_COUNT)
    {
        state.cached += FIRST_COUNT;
        return;
    }
    state.total += FIRST_COUNT;
    state.bytes += bytes;
    const address = addressOf(entry.name);
    byAddress.set(address, (byAddress.get(address) ?? NO_COUNT) + FIRST_COUNT);
    if (inActionWindow(now))
    {
        state.actionRequests += FIRST_COUNT;
        state.actionBytes += bytes;
    }
}

function startAction(now)
{
    state.actionStart = now;
    state.actionRequests = NO_COUNT;
    state.actionBytes = NO_COUNT;
}

function tell()
{
    listeners.forEach((listener) => listener(NetworkMeterStats()));
}

/** The counts so far: all requests, the last action's, and the most asked addresses. */
export function NetworkMeterStats()
{
    const top = [...byAddress.entries()]
        .sort((first, second) => second[FIRST_COUNT] - first[FIRST_COUNT])
        .slice(NO_COUNT, meterConfig.topUrls);
    return {
        total: state.total,
        cached: state.cached,
        bytes: state.bytes,
        actionRequests: state.actionRequests,
        actionBytes: state.actionBytes,
        top,
    };
}

/** Kilobytes with the configured decimals. */
export function KilobytesText(bytes)
{
    return (bytes / meterConfig.bytesPerKilobyte).toFixed(meterConfig.decimals);
}

/** Calls `listener(stats)` whenever the counts change; returns the way to stop. */
export function OnNetworkMeter(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Starts counting from page load. Safe to call twice; returns false when already running. */
export function InstallNetworkMeter(target = globalThis)
{
    if (!target.PerformanceObserver || installedTargets.has(target))
    {
        return false;
    }
    installedTargets.add(target);
    meterConfig.actionEvents.forEach((name) =>
    {
        target.addEventListener(name, () => startAction(Date.now()), true);
    });
    const observer = new target.PerformanceObserver((list) =>
    {
        const now = Date.now();
        list.getEntries().forEach((entry) => record(entry, now));
        tell();
    });
    observer.observe({
        type: meterConfig.entryType,
        buffered: true,
    });
    return true;
}
