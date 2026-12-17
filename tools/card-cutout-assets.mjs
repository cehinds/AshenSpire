// Branch-owned PNGs use the same verified common-pack path as alternative art.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { artPath, addDisplayRecord } from './art-source.mjs';
import effectComponents from '../src/content/cardEffectComponents.json' with { type: 'json' };
import cutoutConfig from './card-cutout-assets.json' with { type: 'json' };
const effectBundleConfig = effectComponents.bundleConfig;
export function cardCutoutAssets(root, opts = {}) {
  const file = resolve(root, 'asset-data/card-art/layered-runtime.json');
  if (!existsSync(file)) return [];
  const catalog = JSON.parse(readFileSync(file, 'utf8'));
  const reviewedFile = resolve(root, 'asset-data/card-art/reviewed-assets.json');
  if (existsSync(reviewedFile)) Object.assign(catalog.assets, JSON.parse(readFileSync(reviewedFile, 'utf8')).assets);
  const existing = Object.values(catalog.assets).map(asset => {
    if (!/^assets-display\/card-cutouts\/[A-Za-z0-9.]+\.png$/.test(asset.path)) throw Error(`Invalid cutout path: ${asset.path}`);
    const bytes = readFileSync(artPath(asset.path, { ...opts, root }));
    if (createHash(effectBundleConfig.digest).update(bytes).digest(effectBundleConfig.encoding) !== asset.sha256 || bytes.length !== asset.bytes) throw Error(`Card cutout changed: ${asset.path}; export its catalog`);
    return {id:asset.path, sha256:asset.sha256, bytes};
  });
  const road = resolve(root, cutoutConfig.rogueTrailCatalog);
  if (existsSync(road))
  {
    const roadCatalog = JSON.parse(readFileSync(road, cutoutConfig.textEncoding)).art.catalog;
    for (const entry of Object.values(roadCatalog))
    {
      if (!/^asset-data\/card-art\/bell-road\/[a-z]+\.png$/.test(entry.path))
      {
        throw Error(entry.path);
      }
      const bytes = readFileSync(resolve(root, entry.path));
      const sha256 = createHash(effectBundleConfig.digest)
        .update(bytes)
        .digest(effectBundleConfig.encoding);
      existing.push({
        id: entry.path,
        sha256,
        bytes,
      });
    }
  }
  const cfg = effectBundleConfig;
  const componentsFile = resolve(root, cfg.catalog);
  if (!existsSync(componentsFile)) return existing;
  const components = JSON.parse(readFileSync(componentsFile, 'utf8'));
  const added = Object.values(components.assets).map(asset => {
    if (!new RegExp(cfg.pathPattern).test(asset.path)) throw Error(cfg.invalidPath + asset.path);
    const bytes = readFileSync(artPath(asset.path, { ...opts, root }));
    if (createHash(cfg.digest).update(bytes).digest(cfg.encoding) !== asset.sha256 || bytes.length !== asset.bytes) throw Error(cfg.changed + asset.path);
    return {id:asset.path, sha256:asset.sha256, bytes};
  });
  return [...existing, ...added];
}
export function withCardCutouts(manifest, root, opts = {}) {
  const assets = {...manifest.assets};
  for (const asset of cardCutoutAssets(root, opts)) {
    addDisplayRecord(assets, asset.id, {path:asset.id, sha256:asset.sha256, bytes:asset.bytes.length});
  }
  return {...manifest, assets};
}
