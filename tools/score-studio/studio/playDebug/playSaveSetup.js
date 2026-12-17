// Save as Fight setup: the fight on screen (class, deck, hand, pools, enemies and what they hold,
// seed and scene) becomes a Fight setup record in the Game rules file, so it is in the Fight
// setups list and the Playtest chooser. The game describes the fight; this builds the record.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playBoss.json' with { type: 'json' };
import setupConfig from '../playSetup.json' with { type: 'json' };
import { FightSetupOf } from './bossSetup.js';
import { MergeSetups } from '../../../../src/dev/fightSetup.js';
import { ContentEditorStore } from '../../contentEditor/contentEditor.js';
import { StudioText } from '../../studioText.js';
import { OpenGameRules } from '../gameRulesHost.js';
import { RefreshKnownSetups } from '../fightSetupStore.js';
import { OutputLog } from '../workspace/hosted/outputLog.js';
import { WorkspaceToast } from '../workspace/kit/toast.js';
import {
    ObservePlayDebug,
    PlayDebugState,
    SendToGame,
} from './playDebugChannel.js';
import { CurrentRecording } from './replayRecorder.js';

const { boss } = protocol;
const TEXT_ROOT = 'workspaceHosted.boss';
const NONE = 0;
const DESCRIBE_TIMEOUT_MS = 4000;
const NO_ACTION = null;

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function describeFight()
{
    return new Promise((resolve) =>
    {
        const timer = setTimeout(() => finish(null), DESCRIBE_TIMEOUT_MS);
        const forget = ObservePlayDebug((kind, payload) =>
        {
            if (kind === boss.toStudio.description)
            {
                finish(payload);
            }
        });
        function finish(answer)
        {
            clearTimeout(timer);
            forget();
            resolve(answer);
        }
        SendToGame(boss.toGame.describe);
    });
}

async function openSetups()
{
    if (!(await ContentEditorStore()))
    {
        await OpenGameRules();
    }
    return RefreshKnownSetups();
}

function say(key, tokens)
{
    OutputLog.Add({
        level: 'info',
        source: 'game',
        message: words(key, tokens),
        time: Date.now(),
    });
}

/** Saves the fight on screen as a Fight setup in the Game rules file; the setup, or null. */
export async function SaveFightAsSetup()
{
    if (!PlayDebugState().ready)
    {
        WorkspaceToast(words('notConnected'), NO_ACTION);
        return null;
    }
    const description = await describeFight();
    if (!description || description.enemies.length === NONE)
    {
        WorkspaceToast(words('nothingToSave'), NO_ACTION);
        return null;
    }
    const recording = CurrentRecording();
    const id = `${config.setup.idPrefix}${Date.now().toString(36)}`;
    const name = words('setupName', {
        enemies: description.enemies.map((own) => own.enemy).join(', '),
        count: recording?.commands.length ?? NONE,
    });
    const setup = FightSetupOf(description, recording, id, name);
    const existing = await openSetups();
    const result = MergeSetups(existing, [setup]);
    if (result.problems.length > NONE)
    {
        WorkspaceToast(words('refused', { problems: result.problems.join(' ') }), NO_ACTION);
        return null;
    }
    const store = await ContentEditorStore();
    store?.MarkChanged(setupConfig.setupsFile);
    await RefreshKnownSetups();
    say('saved', { name });
    WorkspaceToast(words('savedToast', { name }), NO_ACTION);
    return setup;
}
