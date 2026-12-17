// Card upgrade tunables from games/ashenspire/content/settings/cards.json#balanceCardUpgrades.
import { balance } from '../content/balance.js';

// A configured bundle's copy wins over the authored one.
export function CardUpgradeRules(registries)
{
  return registries?.balance?.cardUpgrades ?? balance.cardUpgrades;
}
