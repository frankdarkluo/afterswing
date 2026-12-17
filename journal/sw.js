const version = 'as-journal-2'
const assets = [
  './',
  './index.html',
  './app.mjs',
  './coach.mjs',
  './db.mjs',
  './style.css',
  '/content/wiki.json',
  ...['type.css', 'm1-zh.svg', 'm1-digits.woff2', 'smiley-oblique.woff2', 'noto-sc-reading.woff2'].map(
    (file) => '/docs/design/v3/type/' + file,
  ),
  ...[
    'fh.topspin-backswing',
    'fh.topspin-forward',
    'fh.topspin-contact',
    'fh.topspin-unit_turn',
    'fh.flat-contact',
    'sv.flat-toss',
    'sv.kick-follow',
    'bh.two_handed-contact',
    'bh.two_handed-unit_turn',
  ].flatMap((phase) =>
    ['light', 'dark'].map((theme) => '/docs/design/v3/flat/' + phase + '-' + theme + '.png'),
  ),
]
self.oninstall = (event) => event.waitUntil(caches.open(version).then((cache) => cache.addAll(assets)))
self.onactivate = (event) => event.waitUntil(Promise.all([self.clients.claim(), caches.delete('as-journal-1')]))
self.onfetch = (event) => {
  const url = new URL(event.request.url)
  url.hash = ''
  if (
    url.origin !== location.origin ||
    !assets.some((path) => new URL(path, location.href).href === url.href)
  )
    return
  event.respondWith(
    fetch(event.request).catch(async () => {
      const cache = await caches.open(version)
      return (await cache.match(url.href)) || Response.error()
    }),
  )
}
