// The small amber chip beside an effect or keyword Studio's audit says the engine cannot play;
// its title is the reason. Authoring is never blocked.
import inspector from '../config/inspector.json' with { type: 'json' };
import featureBlocks from '../../featureBlocks.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';

const { warningChip } = inspector;
const { chip } = featureBlocks;

/** The chip for a blocked feature; reason is the audit's words. */
export function WarningChip(reason)
{
    const node = El(DomTag.Span, warningChip.classes, StudioText(chip.badgeKey));
    node.title = StudioText(chip.titleKey, { reason });
    node.style.color = warningChip.color;
    return node;
}
