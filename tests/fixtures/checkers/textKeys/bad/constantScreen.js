// A fixture screen for textKeysResolve: keys held in same-file constants have no row.
import { t } from '../../../../../src/ui/strings.js';

const MISSING_ID = 'fixture.noSuchConstantKey';
const TEXT_IDS = {
    copy: 'common.copy',
    missing: 'fixture.noSuchMemberKey',
};

export function ConstantLabels()
{
    return [
        t(TEXT_IDS.copy),
        t(MISSING_ID),
        t(TEXT_IDS.missing, {}),
    ];
}
