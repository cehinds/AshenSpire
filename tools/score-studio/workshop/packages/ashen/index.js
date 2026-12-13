import manifests from './manifest.json' with { type: 'json' };

export const packages = manifests.map(manifest => ({ manifest }));
