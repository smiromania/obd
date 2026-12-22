const SHELL = 'shell-__VERSION__'
const DATA = 'data-v1'
const FILES = ['__SHELL__'].flat()
const LATER = ['__LATER__'].flat()

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)))
})

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL && k !== DATA) await caches.delete(k)
    await self.clients.claim()
  })())
})

// Trouble code details follow in the background, unless the browser is asked to save data.
self.addEventListener('message', (e) => {
  if (e.data !== 'fill') return
  e.waitUntil((async () => {
    const c = await caches.open(DATA)
    for (const u of LATER) if (!(await c.match(u))) await c.add(u).catch(() => {})
  })())
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        return await fetch(e.request)
      } catch {
        return (await caches.match(url.pathname.replace(/(.)\/$/, '$1'))) ?? (await caches.match('/')) ?? Response.error()
      }
    })())
    return
  }
  if (url.pathname.startsWith('/data/')) {
    e.respondWith((async () => {
      const c = await caches.open(DATA)
      const hit = (await c.match(e.request)) ?? (await caches.match(e.request))
      const fresh = fetch(e.request).then((r) => {
        if (r.ok) void c.put(e.request, r.clone())
        return r
      })
      if (!hit) return fresh
      e.waitUntil(fresh.catch(() => {}))
      return hit
    })())
    return
  }
  if (FILES.includes(url.pathname)) e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request)))
})
