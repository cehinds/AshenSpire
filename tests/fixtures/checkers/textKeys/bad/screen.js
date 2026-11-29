// A fixture screen for textKeysResolve: one key it looks up has no row in uiStrings.csv.
import { t } from '../../../../../src/ui/strings.js';

export function Labels()
{
  return [
    t('common.copy'),
    t('fixture.noSuchTextKey'),
  ];
}
