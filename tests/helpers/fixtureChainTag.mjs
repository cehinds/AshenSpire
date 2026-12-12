import { nodes } from '../../src/model/effectConfig.js';
import chainTag from '../fixtures/chain-tag-node.json' with { type: 'json' };

if (!nodes.some((node) => node.id === chainTag.id))
{
    nodes.push({ ...chainTag });
}

export const FIXTURE_CHAIN_TAG = chainTag;
