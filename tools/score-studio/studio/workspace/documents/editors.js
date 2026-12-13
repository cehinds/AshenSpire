import config from './documents.json' with { type: 'json' };
import { CustomModal } from '../kit/modal.js';
import { El } from '../kit/el.js';
import { KitFrame } from '../kit/kitHost.js';
import { Documents } from './host.js';
import { EditPreferences } from './controls.js';

const {
    ids,
    words,
    types,
    classes,
} = config;

/**
 * Edit the workspace layout independently of game appearance.
 * @returns {Promise} Editor completion.
 */
export function OpenPreferences()
{
    return CustomModal({
        documentKey: ids.preferences,
        title: words.preferences,
        confirm: words.done,
        fill: box =>
            EditPreferences(
                KitFrame(),
                box,
                prefs => Documents().Change(prefs),
            ),
    });
}

/**
 * Open the scoring spreadsheet on demand.
 * @returns {Promise} Editor completion.
 */
export async function OpenBalance()
{
    const { MountBalance } = await import('../balance/index.js');
    return mount(
        ids.balance,
        words.balance,
        MountBalance,
    );
}

/**
 * Start a record or open its specialist editor.
 * @returns {Promise} Editor completion.
 */
export async function OpenCreation()
{
    const { MountCreation } = await import('../creation/index.js');
    return mount(
        ids.creation,
        words.creation,
        MountCreation,
    );
}

/**
 * Load the Workshop designer on demand.
 * @returns {Promise} Editor completion.
 */
export async function OpenExtensions()
{
    const { MountExtensions } = await import('../extensions/index.js');
    return mount(
        ids.extensions,
        words.extensions,
        MountExtensions,
    );
}

function mount(
    documentKey,
    title,
    build,
)
{
    return CustomModal({
        documentKey,
        title,
        confirm: words.close,
        cancelLabel: '',
        fill(box)
        {
            const root = El(types.div, classes.settings);
            box.append(root);
            const editor = build(root);
            return {
                read: () => null,
                canClose: () => editor.canClose?.() ?? true,
                dispose: () => editor.dispose?.(),
                focus: button => button.focus(),
            };
        },
    });
}
