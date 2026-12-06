// Keeps the registry current: scans the frame once, then again (debounced) whenever it changes.
// Builders can also mark an element with LabelNode instead of waiting to be matched by a rule.
import rules from '../../config/labelRules.json' with { type: 'json' };
import { LabelRegistry } from './labelRuntime.js';
import { ScanLabels } from './labelScan.js';

const { keys, scan } = rules;
let timer = null;
let watching = null;
let observer = null;

function isOwnChange(record)
{
    const target = record.target.nodeType === Node.ELEMENT_NODE
        ? record.target
        : record.target.parentElement;
    return Boolean(target?.closest(scan.ignore));
}

function queueScan(frame)
{
    clearTimeout(timer);
    timer = setTimeout(() => ScanLabels(frame, LabelRegistry), rules.registry.scanDebounceMs);
}

/** Marks an element as a label of its own: key and name are read from the marks. */
export function LabelNode(node, { key, name })
{
    node.setAttribute(keys.explicitAttribute, key);
    if (name)
    {
        node.setAttribute(keys.explicitNameAttribute, name);
    }
}

/** Stops watching: no scan runs, and a queued one is dropped. */
export function StopLabelScanner()
{
    clearTimeout(timer);
    observer?.disconnect();
    observer = null;
    watching = null;
}

/** Starts watching the frame (once); the registry is filled now and follows every change. */
export function StartLabelScanner(frame)
{
    if (watching === frame)
    {
        return;
    }
    ScanLabels(frame, LabelRegistry);
    watching = frame;
    observer = new MutationObserver((records) =>
    {
        if (!records.every(isOwnChange))
        {
            queueScan(frame);
        }
    });
    observer.observe(frame, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: scan.attributes,
    });
}
