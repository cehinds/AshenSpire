import test from 'node:test';
import assert from 'node:assert/strict';
import { PlaceParts } from '../src/ui/components/partPlacement.js';
import fixture from './fixtures/part-placement.json' with { type: 'json' };

const [spreadTitle, centredTitle, flowTitle, swappedTitle, restackTitle] = fixture.titles;
const { placement } = fixture;

function fakeText()
{
    const attributes = {};

    return {
        attributes,
        setAttribute: (name, value) =>
        {
            attributes[name] = value;
        },
        removeAttribute: (name) =>
        {
            delete attributes[name];
        },
    };
}

function fakeParts(specs)
{
    return specs.map((spec, index) => ({
        anchor: spec.anchor,
        section: spec.name,
        element: {
            name: spec.name,
            index,
            DOCUMENT_POSITION_FOLLOWING: fixture.followingFlag,
            compareDocumentPosition: (other) =>
            {
                return other.index > index
                    ? fixture.followingFlag
                    : 0;
            },
        },
    }));
}

function place(specs, flow)
{
    const written = {};
    const text = fakeText();
    const setStyles = (element, styles) =>
    {
        written[element.name] = {
            ...written[element.name],
            ...styles,
        };
    };
    PlaceParts(text, fakeParts(specs), placement, setStyles, flow);

    return { text, written };
}

test(spreadTitle, () =>
{
    const { text, written } = place(fixture.spread);

    assert.equal(text.attributes[placement.textAttribute], placement.attributeValue);
    assert.deepEqual(written, fixture.spreadExpected);
});

test(centredTitle, () =>
{
    assert.deepEqual(place(fixture.centred).written, fixture.centredExpected);
});

test(flowTitle, () =>
{
    const { text, written } = place(fixture.flowOnly);

    assert.deepEqual(text.attributes, {});
    assert.deepEqual(written, {});
});

test(swappedTitle, () =>
{
    assert.deepEqual(place(fixture.swapped).written, fixture.swappedExpected);
});

test(restackTitle, () =>
{
    assert.deepEqual(place(fixture.flowCase, fixture.flowSetting).written, fixture.flowExpected);
});
