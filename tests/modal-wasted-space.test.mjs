import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function readText(relativePath)
{
    return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

test('shared modal head/foot and modal screens tighten spacing', () =>
{
    const kitCss = readText('../styles/kit.css');
    const uiCss = readText('../styles/ui.css');
    const polishCss = readText('../styles/player-polish.css');

    const barPad = String.raw`padding:\s*var\(--modal-bar-pad-block\) var\(--modal-inset\)`;
    const headPattern = new RegExp(String.raw`\.modal-head,\s*\.as-head[\s\S]{0,200}` + barPad);
    const footPattern = new RegExp(String.raw`\.modal-foot,\s*\.as-foot[\s\S]{0,200}` + barPad);
    assert.match(kitCss, headPattern);
    assert.match(kitCss, footPattern);
    const tokens = JSON.parse(readText('../content/config/ui/tokens.json'));
    const barToken = tokens.touch.modalBarPadBlockPx;
    const tokensCss = readText('../styles/tokens.generated.css');
    assert.equal(barToken.css, '--modal-bar-pad-block');
    assert.ok(barToken.$note);
    assert.ok(tokensCss.includes(`${barToken.css}: ${barToken.px}px;`));
    assert.doesNotMatch(kitCss, /--modal-bar-pad-block\s*:/);
    assert.match(kitCss, /\.armoury-position-card \.r-trail[\s\S]{0,80}flex-direction:\s*row/);
    assert.match(kitCss, /\.deck-view-modal \.modal-foot[\s\S]{0,40}display:\s*none/);
    assert.match(kitCss, /\.deck-view-modal \.pile-body \.as-cardgrid[\s\S]{0,80}row-gap:\s*8px/);

    assert.match(uiCss, /\.set-row-reset\[hidden\][\s\S]{0,40}display:\s*none !important/);
    assert.match(uiCss, /\.set-preview\s*\{[\s\S]{0,40}display:\s*none/);

    assert.match(polishCss, /\.merchant-category-dock[\s\S]{0,120}flex-wrap:\s*nowrap/);
    assert.match(polishCss, /\.class-pick > \.glyph[\s\S]{0,40}display:\s*none/);
});

test('desktop density does not pad the shared modal head and foot back out', () =>
{
    const densityCss = readText('../styles/density.css');
    assert.doesNotMatch(densityCss, /\.modal-(head|foot)\s*\{\s*padding-block/);
});

// The inline confirmation lives in rewardInlineConfirm.js behind the rewardConfirmStyle design choice.
test('card reward confirms in a modal unless the inline design choice is set', () =>
{
    const offersSrc = readText('../src/ui/components/gameProfileOffers.js');
    const modalCall = String.raw`OpenConfirmationModal\(\{\s*`;
    const pickTitle = String.raw`title:\s*translate\(PICKS_CONFIRM_TITLE_KEY\)`;
    assert.match(offersSrc, new RegExp(modalCall + pickTitle));
    assert.doesNotMatch(offersSrc, /reward-inline-confirm/);
    assert.match(offersSrc, /if \(inlineConfirm\)\s*\{\s*showInlineConfirm/);
});
