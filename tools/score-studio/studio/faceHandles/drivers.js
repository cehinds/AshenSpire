// Which hand-handle driver edits which selected part. A driver says whether it handles a part,
// whether it offers corner and edge handles, and begins a session: an object with Move(delta),
// Scale(factor) and, for a box, Resize(handle, delta); deltas are in cqw, options carry snapOff.
import { BoxDriver } from './boxDriver.js';
import { ComponentDriver } from './componentDriver.js';
import { MarkDriver } from './markDriver.js';
import { TextDriver } from './textDriver.js';

const drivers = [
    BoxDriver,
    MarkDriver,
    ComponentDriver,
    TextDriver,
];

/** The driver for a selected entry, or null when the part has no hand handles. */
export function DriverFor(entry)
{
    return drivers.find((driver) => driver.Handles(entry)) ?? null;
}

/** True when the entry's corner handles can resize it (a text part that cannot be scaled only moves). */
export function CanResize(entry, driver)
{
    return driver.Corners && (driver.CanScale?.(entry) ?? true);
}
