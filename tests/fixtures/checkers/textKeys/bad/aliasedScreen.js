// A fixture screen for textKeysResolve: a key looked up through an import alias has no row.
import { t as translate } from '../../../../../src/ui/strings.js';

export function AliasedLabels()
{
  return [
    translate('common.copy'),
    translate('fixture.noSuchAliasedKey'),
  ];
}
