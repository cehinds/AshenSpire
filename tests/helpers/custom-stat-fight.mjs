// A Core fight whose derived-stat table carries one custom row
// (tests/fixtures/derived-stat-live.json).
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../../src/model/gameProfile.js';
import live from '../fixtures/derived-stat-live.json' with { type: 'json' };
import { POISE_ON_MODULES } from './poise-on.mjs';
import { fight } from '../elementFixture.mjs';

const PROFILE = resolveGameProfile({
    formatVersion: 1,
    core: live.coreId,
    modules: POISE_ON_MODULES,
});

/**
 * The shipped table at the custom ruleset with one extra row.
 * @param {object} spec The fixture: tableVersion, customId, customRow, customPresentation.
 * @param {object} [extraRow] Fields merged into the custom row.
 * @returns {object} A derived-stat rules table.
 */
export function CustomStatTable(spec, extraRow = {})
{
    const table = structuredClone(contentBundle.derivedStatRules);
    table.rulesetVersion = spec.tableVersion;
    table.rules[spec.customId] = {
        ...structuredClone(spec.customRow),
        ...extraRow,
    };
    table.presentation[spec.customId] = structuredClone(spec.customPresentation);
    return table;
}

/**
 * Registries bound to the Core profile under a table with a custom row.
 * @param {object} spec The fixture.
 * @param {object} [extraRow] Fields merged into the custom row.
 * @returns {object} Registries.
 */
export function CustomStatRegistries(spec, extraRow = {})
{
    const content = {
        ...contentBundle,
        derivedStatRules: CustomStatTable(spec, extraRow),
    };
    return bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(content, PROFILE)),
        PROFILE,
    );
}

/**
 * A fight under a table with a custom row.
 * @param {object} spec The fixture.
 * @param {object} [extraRow] Fields merged into the custom row.
 * @returns {object} The fight() result: combat, player, enemies, enemy.
 */
export function CustomStatFight(spec, extraRow = {})
{
    return fight({
        registries: CustomStatRegistries(spec, extraRow),
        classId: spec.classId,
        seed: spec.seed,
    });
}
