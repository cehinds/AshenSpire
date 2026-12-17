// The shared card-face selection layer: which part a pointer target is, and the selection
// state the handles and the text components read.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import FIXTURE from './fixtures/face-selection.json' with { type: 'json' };

globalThis.requestAnimationFrame = () => 0;
globalThis.CustomEvent = class
{
    constructor(type, init)
    {
        this.type = type;
        this.detail = init?.detail;
    }
};
globalThis.window = { dispatchEvent: () => true };
globalThis.document = {
    body: { append: () => undefined },
    querySelectorAll: () => [],
    createElement: () => ({
        style: { setProperty: () => undefined },
        append: () => undefined,
        replaceChildren: () => undefined,
    }),
};

const {
    ClearFaceSelection,
    PartOfElement,
    RegisterFaceParts,
    SelectedFaceParts,
    SetFaceSelection,
    FacePartById,
} = await import('../tools/score-studio/studio/faceSelection.js');

// A selector list (a, b) matches when any one of its selectors does.
function matches(node, selector)
{
    return selector.split(FIXTURE.selectorSeparator)
        .some((one) => node.selectors.includes(one.trim()));
}

function fakeFace(selectors = FIXTURE.hostSelectors, visible = true)
{
    const host = {
        selectors,
        dataset: { faceKey: FIXTURE.faceKey },
        closest: (selector) => (matches(host, selector)
            ? host
            : null),
    };
    const face = {
        selectors: [FIXTURE.faceSelector],
        parent: host,
        dataset: {},
        children: [],
        contains: (node) => face.children.includes(node),
        checkVisibility: () => visible,
        closest: (selector) => (matches(face, selector)
            ? face
            : host.closest(selector)),
    };
    const band = elementIn(face, FIXTURE.band, null);
    const mark = elementIn(face, FIXTURE.mark, FIXTURE.mark.sigilId);
    const text = elementIn(face, FIXTURE.textElement, null);
    return { face, band, mark, text };
}

function elementIn(face, spec, sigilId)
{
    const node = {
        selectors: spec.selectors,
        getAttribute: () => sigilId,
        querySelector: () => (sigilId
            ? { getAttribute: () => sigilId }
            : null),
        closest: (selector) => (matches(node, selector)
            ? node
            : face.closest(selector)),
    };
    face.children.push(node);
    return node;
}

test(FIXTURE.title, () =>
{
    const { mark, band } = fakeFace();
    const markEntry = PartOfElement(mark);
    assert.equal(markEntry.partId, FIXTURE.expected.markPart);
    assert.equal(markEntry.markId, FIXTURE.mark.sigilId);
    assert.equal(markEntry.faceKey, FIXTURE.faceKey);
    const groupEntry = PartOfElement(band);
    assert.equal(groupEntry.partId, FIXTURE.expected.groupPart);
    assert.equal(groupEntry.markId, FIXTURE.expected.blankMarkId);
    SetFaceSelection([markEntry]);
    SetFaceSelection([...SelectedFaceParts(), groupEntry]);
    assert.equal(SelectedFaceParts().length, FIXTURE.expected.selectedCount);
    ClearFaceSelection();
    assert.equal(SelectedFaceParts().length, 0);
});

test(FIXTURE.inactiveTitle, () =>
{
    const frozen = fakeFace(FIXTURE.frozenHostSelectors);
    const hidden = fakeFace(FIXTURE.hostSelectors, false);
    assert.equal(PartOfElement(frozen.mark), null);
    assert.equal(PartOfElement(hidden.band), null);
});

test(FIXTURE.registerTitle, () =>
{
    RegisterFaceParts([FIXTURE.extraPart]);
    RegisterFaceParts([{ ...FIXTURE.extraPart, label: FIXTURE.changedLabel }]);
    assert.equal(FacePartById(FIXTURE.extraPart.id).label, FIXTURE.extraPart.label);
    const { text } = fakeFace();
    assert.equal(PartOfElement(text).partId, FIXTURE.extraPart.id);
});
