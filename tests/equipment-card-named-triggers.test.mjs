// An item card shows the lines its triggers name, and the weapon art only while that feature is on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentCardModel } from '../src/model/equipmentCard.js';
import { possessionVariant } from '../src/ui/models/PossessionVariantModel.js';
import { core2Registries } from './helpers/core2.mjs';
import cardFixture from './fixtures/equipment-card-named-triggers.json' with { type: 'json' };

const artPattern = new RegExp(cardFixture.artLabelPattern);

function namedPiece(registries)
{
    const piece = registries.equipment.armaments.find((row) => row.id === cardFixture.pieceId);
    return {
        ...structuredClone(piece),
        triggers: structuredClone(cardFixture.triggers),
    };
}

function withoutWeaponArts(registries)
{
    const { gameProfile } = registries;
    const equipment = {
        ...gameProfile.modules[cardFixture.module],
        [cardFixture.setting]: false,
    };
    return {
        ...registries,
        gameProfile: {
            ...gameProfile,
            modules: {
                ...gameProfile.modules,
                [cardFixture.module]: equipment,
            },
        },
    };
}

function variantLabels(registries, piece)
{
    const { bonuses } = equipmentCardModel(registries, piece);
    const variant = possessionVariant(registries, piece, {
        kind: cardFixture.possessionKind,
        bonuses,
    });
    return variant.entries.map((entry) => entry.label);
}

test(cardFixture.titles.lines, () =>
{
    const registries = core2Registries();
    const model = equipmentCardModel(registries, namedPiece(registries));

    assert.deepEqual(model.bonuses.map((bonus) => bonus.label), cardFixture.lines);
});

test(cardFixture.titles.artOn, () =>
{
    const registries = core2Registries();
    const labels = variantLabels(registries, namedPiece(registries));

    assert.ok(labels.some((label) => artPattern.test(label)));
});

test(cardFixture.titles.art, () =>
{
    const registries = withoutWeaponArts(core2Registries());
    const labels = variantLabels(registries, namedPiece(registries));

    assert.deepEqual(labels, cardFixture.lines);
});
