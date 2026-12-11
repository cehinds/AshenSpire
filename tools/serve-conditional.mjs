// tools/serve-conditional.mjs — validators for the dev server's static answers, so a reload
// revalidates (304) instead of refetching. The policy lives in serve-cache.json.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const policy = JSON.parse(readFileSync(new URL('./serve-cache.json', import.meta.url), 'utf8'));

export function EntityTag(body)
{
  const digest = createHash(policy.etagAlgorithm).update(body).digest('base64').slice(0, policy.etagLength);
  return `${policy.weakPrefix}${digest}"`;
}

function Matches(header, tag)
{
  if (!header)
  {
    return false;
  }
  return header.split(',').map((part) => part.trim()).includes(tag);
}

/** Sends the file, or an empty 304 when the request's validator still matches. */
export function SendConditional(req, res, type, body, lastModified)
{
  const tag = EntityTag(body);
  const headers = {
    'Content-Type': type,
    'Cache-Control': policy.cacheControl,
    ETag: tag,
  };
  if (lastModified)
  {
    headers['Last-Modified'] = new Date(lastModified).toUTCString();
  }
  if (Matches(req.headers[policy.ifNoneMatchHeader], tag))
  {
    res.writeHead(policy.notModifiedStatus, headers);
    res.end();
    return;
  }
  res.writeHead(policy.okStatus, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}
