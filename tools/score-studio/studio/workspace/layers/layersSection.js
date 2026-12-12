// The Layers section at the top of the Inspector: shows the shown card face's parts as layers.
import inspector from '../config/inspector.json' with { type: 'json' };
import config from './layers.json' with { type: 'json' };
import { EmptyLine } from '../inspector/inspectorUi.js';
import { DecorateSectionLabel } from '../inspector/sectionChrome.js';
import { MountLayers } from './layersController.js';

/** Fills the E1 section: the panel for the inspected card, or a line saying there is none. */
export function FillLayersSection(rows, label, card)
{
    if (!card)
    {
        rows.append(EmptyLine(config.words.noCard));
        return;
    }
    DecorateSectionLabel(label, inspector.ids.layers, card);
    rows.append(MountLayers(card, config.places.inspector));
}
