// J, Playtest: the real game (Studio's Play host and its frame) inside the mockup's pane chrome.
// Run and Reload are wired; Pause and Step have nothing behind them and show disabled. The Play
// view of the inspector shares the same host element, so only one of them shows it at a time.
import hosted from '../config/hosted.json' with { type: 'json' };
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { EnsurePlayViewLoaded, ReloadPlayView } from '../../playView.js';
import { ValueButton } from '../inspector/inspectorUi.js';
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { GamePlaceNow, PlaceGame } from '../topbar/runMenu.js';
import { GetPanels } from '../panels/panelsStore.js';
import { HostedElementOf, HostElement, HostKeyOf } from './hostElement.js';

const { tags, classes, play } = hosted;
const TEXT_ROOT = 'workspaceHosted.play';
const PLACE_TEXT_ROOT = 'workspaceTopbar.run.places';
const NOT_WIRED_TEXT = 'workspace.notWired';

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
            label: placeWords(place.id, 'label'),
            tip: placeWords(place.id, 'tip'),
        }
    ));
}

function buildPlaceButton()
{
    const now = GamePlaceNow(GetPanels());
    const label = now
        ? placeWords(now, 'label')
        : words('placeOther');
    return ValueButton(label, words('placeTip'), (anchor) => ValuePicker(
        anchor,
        placeChoices(),
        now,
        PlaceGame,
        { searchable: false },
    ));
}

function toolButton(glyph, label, tip, run)
{
    const button = El(tags.button, classes.ctlGhost, `${glyph} ${label}`);
    button.title = tip;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        run();
    });
    return button;
}

function notWiredButton(glyph, label)
{
    const button = El(tags.button, classes.ctlGhost, `${glyph} ${label}`);
    button.title = StudioText(NOT_WIRED_TEXT);
    button.disabled = true;
    return button;
}

/** Fills J's head: Pause and Step (not wired), Run, Reload and where the game runs. */
export function DrawPlayTools(custom)
{
    custom.append(
        El(tags.span, classes.grow),
        notWiredButton(play.glyphs.pause, words('pause')),
        notWiredButton(play.glyphs.step, words('step')),
        toolButton(play.glyphs.run, words('run'), words('runTip'), EnsurePlayViewLoaded),
        toolButton(play.glyphs.reload, words('reload'), words('reloadTip'), ReloadPlayView),
        buildPlaceButton(),
    );
}

function showTaken(body, claim)
{
    const note = El(tags.div, classes.empty, words('takenText'));
    const take = El(tags.button, classes.ctl, words('takeBack'));
    take.addEventListener(DomEvent.Click, claim);
    body.replaceChildren(note, take);
}

function watchTaken(body, element, claim)
{
    const watcher = new MutationObserver(() =>
    {
        if (!body.isConnected)
        {
            watcher.disconnect();
            return;
        }
        if (element.parentNode !== body && HostKeyOf(element) === play.pane)
        {
            watcher.disconnect();
            showTaken(body, claim);
        }
    });
    watcher.observe(body, { childList: true });
}

/** Fills J's body with the Play host and starts the game frame. */
export function DrawPlayBody(body)
{
    const element = HostedElementOf(play.pane) ?? document.querySelector(play.selector);
    if (!element)
    {
        body.append(El(tags.div, classes.empty, words('missing')));
        return;
    }
    const claim = () =>
    {
        body.replaceChildren();
        HostElement(play.pane, element, body, { start: EnsurePlayViewLoaded });
        watchTaken(body, element, claim);
    };
    claim();
}
