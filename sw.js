// Only the public notebook shell. Never add player requests (including logins) to the cache.
const root = self.registration.scope
const revision = new URL(self.location.href).searchParams.get('v')
const prefix = `afterswing-notebook:${root}:`
const cacheName = prefix + revision
const bundle = /^(?:docs\/design\/v3\/notebook\.js\?v=[a-f0-9]+|_expo\/static\/js\/web\/index-[a-f0-9]+\.js)$/
const files = new Set([
  'manifest.webmanifest',
  ...['app-icon-light.svg', 'app-mark-light.svg', 'app-mark-dark.svg', 'apple-touch-icon.png',
    'app-192.png', 'app-512.png', 'app-maskable-512.png'].map(file => `frontend/assets/icons/${file}`),
  ...['type.css', 'm1-en.svg', 'm1-zh.svg', 'm1-digits.woff2', 'smiley-oblique.woff2', 'noto-sc-reading.woff2']
    .map(file => `frontend/assets/type/${file}`),
  ...['rally', 'serve', 'recover', 'backhand', 'volley', 'adjust', 'toss', 'return', 'cross', 'slice',
    'spin', 'grip', 'high', 'smash', 'brush', 'low', 'around', 'drop', 'lob', 'balance', 'loop', 'start',
    'reset', 'block', 'court'].map(topic => `frontend/assets/home/${topic}.png`),
  ...['light', 'dark'].map(theme => `content/media/flat/bh.two_handed-unit_turn-${theme}.png`),
])

async function load(path) {
  const response = await fetch(new URL(path, root), { credentials: 'omit', redirect: 'error', cache: 'reload' })
  const html = /text\/html/i.test(response.headers.get('Content-Type') || '')
  if (response.status !== 200 || html !== (path === './') || /no-store|private/i.test(response.headers.get('Cache-Control') || ''))
    throw Error('Public notebook asset unavailable')
  return response
}

async function install() {
  const page = await load('./')
  const html = await page.clone().text()
  const script = html.match(/<script src="\.\/([^"]+)"/)?.[1]
  // Do not replace a working offline copy during a partial rollout or on a local coach launch.
  if (!/^[a-f0-9]{20}$/.test(revision) || !html.includes(`data-revision="${revision}"`) ||
      !bundle.test(script) || /afterswing-(?:runtime|launch)/.test(html)) throw Error('Notebook shell unavailable')
  const cache = await caches.open(cacheName)
  await Promise.all([script, ...files].map(async file => cache.put(new URL(file, root), await load(file))))
  await cache.put(root, page)
}

self.addEventListener('install', event => event.waitUntil(install()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  // Leave other projects and the separate journal worker alone.
  for (const name of await caches.keys())
    if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
  await self.clients.claim()
})()))

async function openNotebook(request) {
  let response
  try {
    response = await fetch(request)
    if (response.status < 500) return response
  } catch { /* Offline. */ }
  return (await caches.match(root, { cacheName })) || response || Response.error()
}

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(root) ||
      request.headers.has('Authorization') || request.headers.has('Range')) return
  const path = request.url.slice(root.length).split('#')[0]
  if (request.mode === 'navigate' && (path === '' || path === 'index.html')) {
    // Look for updates when online. Query strings (preview, callback, invite) never fall back to the guest shell.
    event.respondWith(openNotebook(request))
  } else if (files.has(path) || bundle.test(path)) {
    event.respondWith(caches.match(request, { cacheName }).then(hit => hit || fetch(request)))
  }
})
