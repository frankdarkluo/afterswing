const version = 'as-journal-16'
const assets = [
  './',
  './index.html',
  './app.mjs',
  './wheels.mjs',
  '../../core/training/time.mjs',
  '../../core/coaching/notebook.mjs',
  '../../core/feedback/intent.mjs',
  '../../core/feedback/context.mjs',
  '../../core/feedback/speech.mjs',
  './db.mjs',
  './style.css',
  '../../content/wiki/wiki.json',
  ...['type.css', 'm1-zh.svg', 'm1-digits.woff2', 'smiley-oblique.woff2', 'noto-sc-reading.woff2'].map(
    (file) => '../../frontend/assets/type/' + file,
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
    ['light', 'dark'].map((theme) => '../../content/media/flat/' + phase + '-' + theme + '.png'),
  ),
]
self.oninstall = (event) => event.waitUntil(caches.open(version).then((cache) => cache.addAll(assets)))
self.onactivate = (event) => event.waitUntil(Promise.all([
  self.clients.claim(), ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => caches.delete('as-journal-' + n)),
]))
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
