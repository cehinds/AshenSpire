// tools/serve-conditional.mjs — validators for the dev server's static answers, so a reload
// revalidates (304) instead of refetching. The policy lives in serve-cache.json.

import { createHash } from 'node:crypto';
import policy from './serve-cache.json' with { type: 'json' };

export function EntityTag(body)
{
  const hash = createHash(policy.etagAlgorithm).update(body);
  const digest = hash.digest(policy.digestEncoding).slice(0, policy.etagLength);
  return `${policy.weakPrefix}${digest}${policy.tagClose}`;
}

/** The validator headers for a JSON body and whether the request already holds it. */
export function Validators(req, body)
{
  const tag = EntityTag(body);
  return {
    unchanged: Matches(req.headers[policy.ifNoneMatchHeader], tag),
    headers: {
      [policy.headers.cacheControl]: policy.cacheControl,
      [policy.headers.etag]: tag,
    },
  };
}

function Matches(header, tag)
{
  if (!header)
  {
    return false;
  }
  const tags = header.split(policy.separator).map((part) => part.trim());
  return tags.includes(tag);
}

/** Sends the file, or an empty 304 when the request's validator still matches. */
export function SendConditional(req, res, type, body, lastModified, path = '')
{
  const tag = EntityTag(body);
  const headers = {
    [policy.headers.contentType]: type,
    [policy.headers.cacheControl]: policy.cacheControl,
    [policy.headers.etag]: tag,
    ...policy.extraHeaders[path],
  };
  if (lastModified)
  {
    headers[policy.headers.lastModified] = new Date(lastModified).toUTCString();
  }
  if (Matches(req.headers[policy.ifNoneMatchHeader], tag))
  {
    res.writeHead(policy.notModifiedStatus, headers);
    res.end();
    return;
  }
  res.writeHead(policy.okStatus, headers);
  res.end(
    req.method === policy.headMethod
      ? undefined
      : body,
  );
}
