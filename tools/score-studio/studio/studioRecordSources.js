// The Studio records the Game rules option sources may list (`{ "records": name }`).
import stancesSectionConfig from '../contentEditor/sections/stances.json' with { type: 'json' };
import { RegisterStudioTagChips } from './tagChipsControl.js';
import { RegisterRecordSource } from '../contentEditor/formKit/recordSources.js';
import { ApprovedStanceList } from './stanceTags.js';
import { ProjectOwnClasses } from './projectOwnClasses.js';
import { state } from './studioState.js';
import names from './studioRecordSources.json' with { type: 'json' };

const DECKS_SOURCE = names.decks;
const CUSTOM_CARDS_SOURCE = names.customCards;
const PROJECT_CLASSES_SOURCE = names.projectClasses;
const PROJECT_PLAYERS_SOURCE = names.projectPlayers;
const STANCES_SOURCE = stancesSectionConfig.id;
const NO_DECKS = [];

// The player characters the project authored: not stock, not enemies.
function projectPlayers()
{
    return (state.characterOverrides || NO_DECKS).filter((record) => !record.builtin
        && !record.enemy
        && (record.tags || NO_DECKS).includes(names.playerTag));
}

/** Registers the readers of Studio's own records; safe to call more than once. */
export function RegisterStudioRecordSources()
{
    RegisterStudioTagChips();
    RegisterRecordSource(DECKS_SOURCE, () => state.customDecks || NO_DECKS);
    RegisterRecordSource(PROJECT_CLASSES_SOURCE, ProjectOwnClasses);
    RegisterRecordSource(PROJECT_PLAYERS_SOURCE, projectPlayers);
    RegisterRecordSource(CUSTOM_CARDS_SOURCE, () => (state.cards || NO_DECKS).filter((card) => card._custom));
    RegisterRecordSource(STANCES_SOURCE, () => ApprovedStanceList());
}
