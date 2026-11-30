// A fixture screen for textKeysResolve: keys held in same-file constants have rows.
import { t } from '../../../../../src/ui/strings.js';

const COPY_ID = 'common.copy';
const TEXT_IDS = {
    copy: 'common.copy',
};

export function ConstantLabels()
{
    return [
        t(COPY_ID),
        t(TEXT_IDS.copy, {}),
    ];
}
