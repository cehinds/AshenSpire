// Live Game rules settings, the game's half: Studio sends each changed section (file#key and its
// new value) and it is applied in place on balance, then the screen and the modules that read
// the section are told. A debug option (Tune in place, Pin a hand card) is set by name.
import { balance } from '../content/balance.js';
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import { studioDebugConfig as config } from '../content/generated/studioDebugConfig.js';
import { SetActionSigilPreview } from '../content/combatSigils.js';
import { SetFooterMarkPreview } from '../model/footerMarks.js';
import { SetRailMarkBoxPreview } from '../model/cardIconRailConfig.js';
import { SetRulesTextBoxPreview } from '../ui/components/rulesTextBox.js';
import { ApplyCardViews } from '../ui/components/cardViews.js';
import { SetTextRulesPreview } from '../ui/components/textRules.js';
import { SetHandPin } from '../ui/components/handFeel.js';
import { SetHandTune } from '../ui/components/handTune.js';

const { liveConfig } = protocol;
const FIRST = 0;
const NOT_FOUND = -1;
const ONE = 1;
const OBJECT_TYPE = 'object';

const setters = {
    rulesTextBox: SetRulesTextBoxPreview,
    textRules: SetTextRulesPreview,
    actionSigils: SetActionSigilPreview,
    footerMarks: (footer) => SetFooterMarkPreview({ footer }),
    railMarkBox: SetRailMarkBoxPreview,
    cardViews: ApplyCardViews,
};

function optionsFor(send)
{
    return {
        [liveConfig.options.handTune]: (value) => SetHandTune(Boolean(value), send),
        [liveConfig.options.handPin]: (value) => SetHandPin(value?.mode, value?.index),
    };
}

/** The balance entry a settings key names: balanceHandFeel under file#key is `handFeel`. */
export function BalanceNameOf(key)
{
    const at = String(key).lastIndexOf(liveConfig.keySeparator);
    const name = String(key).slice(at + ONE);
    if (at === NOT_FOUND || !name.startsWith(liveConfig.keyPrefix))
    {
        return null;
    }
    const bare = name.slice(liveConfig.keyPrefix.length);
    return bare.charAt(FIRST).toLowerCase() + bare.slice(ONE);
}

/** Replaces what a balance entry holds with the section's new value, keeping the same object. */
export function ReplaceBalanceEntry(entry, value)
{
    Object.keys(entry).forEach((name) =>
    {
        delete entry[name];
    });
    Object.entries(value)
        .filter(([name]) => name !== config.noteKey)
        .forEach(([name, part]) =>
        {
            entry[name] = part;
        });
}

function valueAt(value, path)
{
    return path.reduce((node, key) => node?.[key], value);
}

function runAppliers(name, value)
{
    (config.appliers[name] ?? []).forEach(({ path, apply }) =>
    {
        const part = valueAt(value, path);
        if (part !== undefined)
        {
            setters[apply](part);
        }
    });
}

/**
 * Applies one changed section; returns false when no balance entry holds it. `announce` tells
 * the readers of the section (the hand, a face cache) to read it again.
 */
export function ApplyConfigChange(change, announce = () => null)
{
    const name = BalanceNameOf(change?.key);
    const entry = name
        ? balance[name]
        : null;
    if (!entry || !change.value || typeof change.value !== OBJECT_TYPE)
    {
        return false;
    }
    ReplaceBalanceEntry(entry, change.value);
    runAppliers(name, change.value);
    announce(name);
    return true;
}

/** The messages that change a setting in a running game; `screen()` is the screen showing it. */
export function CreateConfigPatcher({ win, post = () => null, screen = () => null })
{
    const options = optionsFor((edit) => post(liveConfig.toStudio.edit, edit));
    const announce = () =>
    {
        win.dispatchEvent(new win.CustomEvent(liveConfig.refreshEvent));
        screen()?.Refresh?.();
    };
    return {
        handlers: {
            [liveConfig.toGame.changed]: (payload) =>
            {
                const changes = Array.isArray(payload?.changes)
                    ? payload.changes
                    : [];
                const applied = changes.filter((change) => ApplyConfigChange(change));
                if (applied.length > FIRST)
                {
                    announce();
                }
            },
            [liveConfig.toGame.option]: (payload) => options[payload?.name]?.(payload.value),
        },
    };
}
