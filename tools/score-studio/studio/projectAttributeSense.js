// An attribute's description under the open project: its flavour plus what the project's rules
// and switched-off features really give.
import { AttributeSenseLine } from '../engineAdapter.js';
import { ProjectPreviewRegistries } from './projectItemPreview.js';
import { studioRegistries } from './studioCore.js';
import { state } from './studioState.js';

/**
 * @param {object} attribute The attribute row (its `sense` is the flavour).
 * @returns {string} The description with the live per-point effects.
 */
export function ProjectAttributeSense(attribute)
{
    const registries = ProjectPreviewRegistries(studioRegistries, state.gameContent);

    return AttributeSenseLine(attribute, registries);
}
