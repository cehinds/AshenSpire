// The name of the window layout in use; empty when none is chosen.
import { GetLayoutName } from '../workspace/panels/panelsStore.js';

const NO_NAME = '';

export function Create()
{
    return () => GetLayoutName() || NO_NAME;
}
