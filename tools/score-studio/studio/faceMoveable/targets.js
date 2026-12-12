// The parts Moveable holds for the current selection: each selected part that has a driver, or,
// for an in-flow text line while its drag switch is off, the part it sits in (the Rules box).
import {
    FaceElementOf,
    ParentPartOf,
    SelectedFaceParts,
} from '../faceSelection.js';
import { DriverFor } from '../faceHandles/drivers.js';
import handles from '../faceHandles.json' with { type: 'json' };

/** True when the drag switch is off and the part is an in-flow line (keyword, effect, reminder). */
export function IsLocked(driver, entry)
{
    const switchKey = driver.DragSwitch;
    return Boolean(switchKey) && !handles[switchKey] && Boolean(driver.IsLine?.(entry));
}

function usableDriver(entry)
{
    const driver = entry && DriverFor(entry);
    return driver && !IsLocked(driver, entry)
        ? driver
        : null;
}

function targetOf(selected)
{
    const entry = usableDriver(selected)
        ? selected
        : ParentPartOf(selected);
    const driver = usableDriver(entry);
    const element = driver && FaceElementOf(entry);
    if (!element)
    {
        return null;
    }
    return {
        entry,
        driver,
        element: driver.HandleElement?.(element, entry) ?? element,
    };
}

function firstPerElement(items)
{
    const seen = new Set();
    return items.filter((item) =>
    {
        const fresh = !seen.has(item.element);
        seen.add(item.element);
        return fresh;
    });
}

/** The targets on the face of the first selected part, each with its entry, driver and element. */
export function MoveTargets()
{
    const items = firstPerElement(SelectedFaceParts().map(targetOf).filter(Boolean));
    const faceKey = items[0]?.entry.faceKey;
    return items.filter((item) => item.entry.faceKey === faceKey);
}
