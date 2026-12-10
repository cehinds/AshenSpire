// The reward door's heading, picked by the source that opened the door.
// The words live in games/ashenspire/content/uiStrings.csv; this file only maps a source to its row.
import { t } from './strings.js';
import { CARD_COPY_SOURCE } from '../model/cardCopyService.js';

const VICTORY_TITLE_ID = 'reward.title.victory';
const DEFAULT_DOOR_TITLE_ID = 'reward.door.title.default';
const DOOR_TITLE_IDS = Object.freeze(
  {
    level: 'reward.door.title.level',
    elite: 'reward.door.title.elite',
    armament: 'reward.door.title.armament',
    treasure: 'reward.door.title.treasure',
    [CARD_COPY_SOURCE]: 'cardCopy.door.title',
  });

/** The door title: a won fight's receipt heads it first, else the opening source's own row. */
export function RewardDoorTitle(source, receipt = null)
{
  if (receipt)
  {
    return receipt.title || t(VICTORY_TITLE_ID);
  }
  const titleId = DOOR_TITLE_IDS[source] ?? DEFAULT_DOOR_TITLE_ID;
  return t(titleId);
}
