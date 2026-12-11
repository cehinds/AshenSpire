// Score Studio's service worker: the Workbox stale-while-revalidate pattern, written by hand.
// A cached answer is served at once and refreshed in the background once it is older than
// `freshSeconds`; a 404 is cached as a negative entry until the Reload message clears it.
import config from './sw.json' with { type: 'json' };


function isCacheable(url)
{
    const path = url.pathname;
    const bypassed = config.bypassPrefixes.some((prefix) => path.startsWith(prefix));
    return !bypassed && config.cachedExtensions.some((extension) => path.endsWith(extension));
}

function isData(url)
{
    const path = new URL(url).pathname;
    return config.dataExtensions.some((extension) => path.endsWith(extension));
}

function isGameData(url)
{
    const path = new URL(url).pathname;
    return isData(url) && config.gameDataPrefixes.some((prefix) => path.startsWith(prefix));
}

function isMissing(response)
{
    return config.missingStatuses.includes(response.status);
}

async function stamped(response)
{
    const headers = new Headers(response.headers);
    headers.set(config.stampHeader, String(Date.now()));
    return new Response(await response.blob(), {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
}

// Workbox broadcast-update: tell the open tabs when a refreshed file differs from the cached one.
// Workbox precache revision: one version request per page load; a new version drops cached code.
async function dropCodeWhenVersionChanged()
{
  try
  {
    const origin = self.location.origin;
    const fresh = await fetch(origin + config.versionPath, { cache: config.noStoreMode });
    if (!fresh.ok)
    {
      return;
    }
    const version = await fresh.text();
    const cache = await caches.open(config.cacheName);
    const key = origin + config.versionKey;
    const seen = await cache.match(key);
    if (seen && (await seen.text()) !== version)
    {
      const keys = await cache.keys();
      const code = keys.filter((entry) => hasExtension(entry.url, config.codeExtensions));
      await Promise.all(code.map((entry) => cache.delete(entry)));
    }
    await cache.put(key, new Response(version));
  }
  catch
  {
    // No version (no git, server down): the cached code stays, and the update toast still works.
  }
}

function hasExtension(url, extensions)
{
  const path = new URL(url).pathname;
  return extensions.some((extension) => path.endsWith(extension));
}

let updatePending = false;

async function announceUpdate(request, cached, response)
{
    const path = new URL(request.url).pathname;
    const watched = config.updatedExtensions.some((extension) => path.endsWith(extension));
    const previous = cached?.headers.get(config.etagHeader);
    const current = response.headers.get(config.etagHeader);
    if (!watched || !previous || !current || previous === current)
    {
        return;
    }
    updatePending = true;
    const clients = await self.clients.matchAll();
    clients.forEach((client) => client.postMessage(config.updatedMessage));
}

async function refresh(request, mode = config.defaultCacheMode, cached = null)
{
    const response = await fetch(request, { cache: mode });
    if (response.ok)
    {
        await announceUpdate(request, cached, response);
    }
    if (response.ok || isMissing(response))
    {
        const cache = await caches.open(config.cacheName);
        await cache.put(request, await stamped(response.clone()));
    }
    return response;
}

function isFresh(cached)
{
    if (isMissing(cached))
    {
        return true;
    }
    const age = Date.now() - Number(cached.headers.get(config.stampHeader));
    return age < config.freshSeconds * config.millisecondsPerSecond;
}

async function answer(event)
{
    const cache = await caches.open(config.cacheName);
    const cached = await cache.match(event.request);
    if (!cached)
    {
        return refresh(event.request);
    }
    if (!isFresh(cached))
    {
        event.waitUntil(refresh(event.request, config.defaultCacheMode, cached).catch(() => undefined));
    }
    return cached;
}

async function forgetData()
{
    const cache = await caches.open(config.cacheName);
    const keys = await cache.keys();
    const stale = keys.filter((key) => isGameData(key.url));
    await Promise.all(stale.map((key) => cache.delete(key)));
}

// A bounded queue in the p-limit pattern, so revalidating many files does not flood the server.
async function revalidateAll()
{
    const cache = await caches.open(config.cacheName);
    const keys = await cache.keys();
    const pending = [];
    for (const key of keys)
    {
        const cached = await cache.match(key);
        if (isMissing(cached) || isGameData(key.url))
        {
            pending.push(key);
        }
    }
    const worker = async () =>
    {
        for (let key = pending.shift(); key; key = pending.shift())
        {
            const cached = await cache.match(key);
            if (isMissing(cached))
            {
                await cache.delete(key);
                continue;
            }
            await refresh(key, config.revalidateCacheMode).catch(() => undefined);
        }
    };
    await Promise.all(Array.from({ length: config.revalidateConcurrency }, worker));
}

self.addEventListener(config.events.install, (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener(config.events.activate, (event) => event.waitUntil(self.clients.claim()));
self.addEventListener(config.events.fetch, (event) =>
{
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin)
    {
        return;
    }
    if (event.request.method !== config.getMethod)
    {
        if (config.writePrefixes.some((prefix) => url.pathname.startsWith(prefix)))
        {
            event.waitUntil(forgetData());
        }
        return;
    }
    if (event.request.mode === config.navigateMode)
    {
        event.respondWith(dropCodeWhenVersionChanged().then(() => fetch(event.request)));
        return;
    }
    if (isCacheable(url))
    {
        event.respondWith(answer(event));
    }
});
self.addEventListener(config.events.message, (event) =>
{
    if (event.data === config.revalidateMessage)
    {
        event.waitUntil(revalidateAll());
    }
    if (event.data === config.helloMessage && updatePending)
    {
        event.source.postMessage(config.updatedMessage);
    }
});
