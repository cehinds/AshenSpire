// Turns the game's stream into breakpoint hits: an event or snapshot that satisfies an enabled
// rule counts a hit, writes a highlighted Output row, and pauses the game before its next
// command with the reason on the Paused badge. Replays never trip breakpoints.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playWatch.json' with { type: 'json' };
import debugConfig from './playDebug.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { OutputLog } from '../workspace/hosted/outputLog.js';
import {
    BreakpointRules,
    CountBreakpointHit,
} from './breakpointStore.js';
import {
    BreakpointWords,
    EventHits,
    RuleText,
    StateHits,
} from './breakpointRules.js';
import {
    ObservePlayDebug,
    PausePlayDebug,
    PlayDebugState,
    SendPlayDebug,
    SubscribePlayDebug,
} from './playDebugChannel.js';
import { LearnEvents, LearnSnapshot, ResetSuggestions } from './playSuggest.js';

const { toGame, toStudio, modes } = protocol;
const SOURCE = 'game';
const armed = new Map();
const flags = {
    replaying: false,
    pausing: false,
    customBadge: false,
};

function badgeText(reasonText)
{
    return StudioText(config.badgeKey, { rule: reasonText });
}

function defaultBadge()
{
    return StudioText(debugConfig.hello.badgeKey);
}

function hitEntry(rule, time)
{
    const message = BreakpointWords('row', { rule: RuleText(rule) });
    return {
        level: config.level,
        source: SOURCE,
        message,
        time,
        unique: true,
    };
}

function pauseFor(rule)
{
    if (flags.pausing || PlayDebugState().mode === modes.paused)
    {
        return;
    }
    flags.pausing = true;
    flags.customBadge = true;
    SendPlayDebug(toGame.hello, { badgeText: badgeText(RuleText(rule)) });
    PausePlayDebug();
}

function applyHits(rules)
{
    if (flags.replaying)
    {
        return;
    }
    rules.forEach((rule) =>
    {
        CountBreakpointHit(rule.id);
        OutputLog.Add(hitEntry(rule, Date.now()));
    });
    if (rules.length > 0)
    {
        pauseFor(rules[0]);
    }
}

function onEvents(payload)
{
    const events = payload.events ?? [];
    LearnEvents(events);
    applyHits(EventHits(BreakpointRules(), events).map((hit) => hit.rule));
}

function onSnapshot(payload)
{
    LearnSnapshot(payload.state);
    applyHits(StateHits(BreakpointRules(), payload.state, armed));
}

function onFight()
{
    armed.clear();
    ResetSuggestions();
}

// A pause for a breakpoint leaves its reason on the badge; the next pause by hand says Paused.
function onState(state)
{
    if (state.mode === modes.running)
    {
        flags.pausing = false;
    }
    if (state.mode === modes.running && flags.customBadge)
    {
        flags.customBadge = false;
        SendPlayDebug(toGame.hello, { badgeText: defaultBadge() });
    }
}

const StreamHandlers = new Map([
    [toStudio.events, onEvents],
    [protocol.watch.toStudio.snapshot, onSnapshot],
    [protocol.watch.toStudio.fight, onFight],
]);

/** True while a replay plays, so its commands do not trip breakpoints. */
export function SetBreakpointsReplaying(replaying)
{
    flags.replaying = replaying;
}

/** Reads one message of the game's stream for breakpoint hits. */
export function HandleBreakpointMessage(kind, payload)
{
    StreamHandlers.get(kind)?.(payload);
}

/** Starts reading the stream for breakpoint hits. Call once. */
export function InstallBreakpointHits()
{
    ObservePlayDebug(HandleBreakpointMessage);
    SubscribePlayDebug(onState);
}
