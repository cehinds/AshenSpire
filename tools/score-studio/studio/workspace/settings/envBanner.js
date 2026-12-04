// The environment banner: a strip inside the frame's layout (the frame makes room, nothing is
// covered) that names the environment. Whether it shows, what it says, its colour and place come
// from appsettings.
import debug from '../config/debug.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { KitFrame } from '../kit/kitHost.js';
import { AppSetting } from './appSettings.js';

const { banner } = debug;
const { classes } = banner;
const DISMISS_KEY = 'workspaceDebug.banner';

function frameClass(position)
{
    return position === banner.positions.bottom
        ? classes.frameBottom
        : classes.frameTop;
}

function removeBanner(frame, node, position)
{
    node.remove();
    frame.classList.remove(frameClass(position));
}

function dismissButton(onDismiss)
{
    const button = El(
        banner.buttonTag,
        classes.dismiss,
        StudioText(`${DISMISS_KEY}.dismissGlyph`),
    );
    button.title = StudioText(`${DISMISS_KEY}.dismiss`);
    button.addEventListener(DomEvent.Click, onDismiss);
    return button;
}

function buildBanner(frame, position)
{
    const node = El(banner.tag, classes.banner);
    node.id = banner.id;
    node.style.setProperty(
        banner.toneProperty,
        `var(${banner.tonePrefix}${AppSetting('banner.tone', '')})`,
    );
    node.append(El(banner.textTag, classes.text, AppSetting('banner.text', '')));
    if (AppSetting('banner.dismissible', false))
    {
        node.append(dismissButton(() => removeBanner(frame, node, position)));
    }
    return node;
}

/** Shows the banner when this environment's settings ask for one. */
export function InstallEnvBanner()
{
    const frame = KitFrame();
    if (!frame || !AppSetting('banner.enabled', false) || document.getElementById(banner.id))
    {
        return;
    }
    const position = AppSetting('banner.position', banner.positions.top);
    const node = buildBanner(frame, position);
    frame.classList.add(frameClass(position));
    if (position === banner.positions.bottom)
    {
        frame.append(node);
        return;
    }
    frame.prepend(node);
}
