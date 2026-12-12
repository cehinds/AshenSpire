// J, Playtest: the real game (Studio's Play host and its frame) inside the mockup's pane chrome.
// Resume, Pause and Step drive the debug bridge once the game has connected; Reload reloads it.
// The Play view of the inspector shares the same host element, so only one shows it.
import hosted from '../config/hosted.json' with { type: 'json' };
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { EnsurePlayViewLoaded, ReloadPlayView } from '../../playView.js';
import {
    BindInspectButton,
    BindLinkButton,
    BindStepBackButton,
    BindPauseButton,
    BindStepButton,
} from '../../playDebug/playDebugButtons.js';
import { RunPlayDebug } from '../../playDebug/playDebugChannel.js';
import playActions from '../../playDebug/playActions.json' with { type: 'json' };
import liveUi from '../../playDebug/liveEditUi.json' with { type: 'json' };
import { CreateLiveBar } from '../../playDebug/liveEditUi.js';
import { CreateSandboxBar } from '../../playDebug/playSandboxBar.js';
import { ExportGameContentForPlay } from '../../gameContentExport.js';
import { ValueButton } from '../inspector/inspectorUi.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { GamePlaceNow, PlaceGame } from '../topbar/runMenu.js';
import { GetPanels } from '../panels/panelsStore.js';
import { HostedElementOf, HostElement } from './hostElement.js';

const { classes, play } = hosted;
const TEXT_ROOT = 'workspaceHosted.play';
const PLACE_TEXT_ROOT = 'workspaceTopbar.run.places';

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function placeWords(placeId, part)
{
    return StudioText(`${PLACE_TEXT_ROOT}.${placeId}.${part}`);
}

function placeChoices()
{
    return topbar.runPlaces.list.map((place) => (
        {
            value: place.id,
            label: placeWords(place.id, play.parts.label),
            tip: placeWords(place.id, play.parts.tip),
        }
    ));
}

function placeTip(now)
{
    if (!now)
    {
        return words(play.wordKeys.placeOther);
    }
    return words(play.wordKeys.placeTip, {
        label: placeWords(now, play.parts.label),
        tip: placeWords(now, play.parts.tip),
    });
}

function buildPlaceButton()
{
    const now = GamePlaceNow(GetPanels());
    const label = now
        ? placeWords(now, play.parts.short)
        : words(play.wordKeys.placeOther);
    return ValueButton(label, placeTip(now), (anchor) => ValuePicker(
        anchor,
        placeChoices(),
        now,
        PlaceGame,
        { searchable: false },
    ));
}

function press(run)
{
    return (event) =>
    {
        event.stopPropagation();
        run();
    };
}

// A control that shows only its glyph, so the head fits; its name and tip are the tooltip.
function iconButton(control, run)
{
    const label = words(control.label);
    const button = El(DomTag.Button, classes.ctlGhost, play.glyphs[control.glyph]);
    button.title = words(play.wordKeys.controlTip, {
        label,
        tip: words(control.tip),
    });
    button.setAttribute(play.ariaLabelAttribute, label);
    if (!run)
    {
        button.disabled = true;
        return button;
    }
    button.addEventListener(DomEvent.Click, press(run));
    return button;
}

function toolButton(control, run)
{
    const label = words(control.label);
    const button = El(DomTag.Button, classes.ctlGhost, `${play.glyphs[control.glyph]} ${label}`);
    button.title = words(control.tip);
    button.addEventListener(DomEvent.Click, press(run));
    return button;
}

function rebuildThenReload()
{
    ExportGameContentForPlay().then(ReloadPlayView);
}

function reloadEntries()
{
    return play.reloadChoices.map((choice) => (
        {
            label: words(choice.label),
            tip: words(choice.tip),
            run: choice.rebuild
                ? rebuildThenReload
                : ReloadPlayView,
        }
    ));
}

function buildReloadMenu()
{
    const caret = El(DomTag.Button, classes.ctlGhost, play.glyphs.caret);
    caret.title = words(play.wordKeys.reloadMenuTip);
    BindMenu(caret, reloadEntries);
    return caret;
}

// One Reload: the button reloads the game, the caret offers rebuilding first.
function buildReload()
{
    const group = El(DomTag.Span, classes.toolGroup);
    group.append(toolButton(play.reloadControl, ReloadPlayView), buildReloadMenu());
    return group;
}

// Resume plays the held commands then resumes (or starts the game); Pause and Step follow the
// debugger's state once the game has connected.
function runGame()
{
    if (!RunPlayDebug())
    {
        EnsurePlayViewLoaded();
    }
}

const DebugBinders = Object.freeze({
    pause: BindPauseButton,
    step: BindStepButton,
    inspect: BindInspectButton,
    link: BindLinkButton,
    stepBack: BindStepBackButton,
});

function runControlButton(control)
{
    const button = iconButton(
        control,
        control.wired
            ? runGame
            : null,
    );
    DebugBinders[control.bind]?.(button);
    return button;
}

function buildRunControls()
{
    const group = El(DomTag.Span, classes.toolGroup);
    group.append(...play.runControls.map(runControlButton));
    return group;
}

/** Fills J's head: Resume, Pause and Step, one Reload with its menu, and where the game runs. */
export function DrawPlayTools(custom)
{
    custom.append(
        El(DomTag.Span, classes.grow),
        buildRunControls(),
        buildReload(),
        buildPlaceButton(),
    );
}

function showTaken(body, claim)
{
    const note = El(DomTag.Div, classes.empty, words('takenText'));
    const take = El(DomTag.Button, classes.ctl, words('takeBack'));
    take.addEventListener(DomEvent.Click, claim);
    body.replaceChildren(note, take);
}

/** Fills J's body: the live edit bar, and the slot the Play host is placed over. */
export function DrawPlayBody(body)
{
    const element = HostedElementOf(play.pane) ?? document.querySelector(play.selector);
    if (!element)
    {
        body.append(El(DomTag.Div, classes.empty, words('missing')));
        return;
    }
    const claim = () =>
    {
        const slot = El(DomTag.Div, liveUi.classes.slot);
        body.classList.add(liveUi.classes.body);
        const bars = El(DomTag.Div, playActions.bars.shareRow
            ? liveUi.classes.sharedBars
            : liveUi.classes.stackedBars);
        bars.append(CreateLiveBar(), CreateSandboxBar());
        body.replaceChildren(bars, slot);
        HostElement(play.pane, element, slot, {
            start: EnsurePlayViewLoaded,
            persistent: true,
            onLost: () => showTaken(body, claim),
        });
    };
    claim();
}
