// Drop targets, the game's half: where in the game something dragged from Studio can land. Studio
// asks when a drag starts and draws the drop areas itself, so the game only reports rects.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import { studioDebugTargets as config } from '../content/generated/studioDebugTargets.js';

const { toGame, toStudio } = protocol.act;
const { zones } = config.drops;

function rectOf(element)
{
    const { left, top, width, height } = element.getBoundingClientRect();
    return {
        left,
        top,
        width,
        height,
    };
}

function instanceOf(element, zone)
{
    return zone.instance
        ? element.getAttribute(zone.instance.attribute)
        : null;
}

function targetsOf(win)
{
    return zones.flatMap((zone) => [...win.document.querySelectorAll(zone.selector)]
        .map((element) => (
            {
                zone: zone.zone,
                pile: zone.pile ?? null,
                instance: instanceOf(element, zone),
                rect: rectOf(element),
            }
        )));
}

/** Sets drop targets up on `win`. */
export function CreateDrops({ win, post })
{
    return {
        handlers: {
            [toGame.dropTargets]: () => post(toStudio.dropTargets, {
                targets: targetsOf(win),
                viewport: {
                    width: win.innerWidth,
                    height: win.innerHeight,
                },
            }),
        },
    };
}
