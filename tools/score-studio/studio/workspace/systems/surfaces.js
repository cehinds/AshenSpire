import { ActiveProvider } from './preferences.js';
import settings from '../../config/studioSettings.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };
import config from './systems.json' with { type: 'json' };
import { StudioProviders, RegisterProviders } from './registry.js';

const { attributes, classes, defaults, slots } = config;
export const policySelectors = config.selectors;
export const SurfaceProviders = StudioProviders;

RegisterProviders(SurfaceProviders, {
    surfaces: {
        dialog: () => {},
        drawer: ({ box, backdrop }) =>
        {
            box.classList.add(classes.surface);
            backdrop.classList.add(classes.backdrop);
        },
    },
});

/** Apply presentation independently of the content, its draft and its close guard. */
export function ConfigureSurface(shell, title)
{
    const { box } = shell;
    box.setAttribute(attributes.heading, title);
    box.setAttribute(attributes.modal, attributes.truth);
    if (!box.classList.contains(author.classes.shell))
    {
        return { dismiss: true };
    }
    const choices = settings.workbench?.choices ?? defaults;
    const layout = ActiveProvider(slots.surfaces);
    SurfaceProviders.resolve(slots.surfaces, layout)(shell);
    return { dismiss: (choices.backdrop ?? defaults.backdrop) === defaults.backdrop };
}
