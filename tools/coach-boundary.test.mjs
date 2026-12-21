import assert from 'node:assert/strict'
import { once } from 'node:events'
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { isMainThread, Worker, workerData } from 'node:worker_threads'

if (isMainThread) {
  test('the coach can reconstruct public drills without the frontend or installed packages', async (t) => {
    const root = join(import.meta.dirname, '..')
    const cwd = mkdtempSync(join(realpathSync(tmpdir()), 'afterswing-coach-'))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    const copy = (file) => cpSync(join(root, file), join(cwd, file))
    for (const file of ['backend/coach/server.mjs', 'backend/coach/access.mjs', 'content/wiki/wiki.json']) copy(file)
    for (const file of ['api.ts', 'beta.ts', 'library.ts', 'homeLessons.ts', 'questions.ts', 'prompt.ts', 'nextSet.ts', 'grounding.ts'])
      copy(`core/coaching/${file}`)
    for (const file of ['context.mjs', 'intent.mjs', 'speech.mjs', 'subjects.ts', 'wording.ts', 'results.ts', 'trials.ts']) copy(`core/feedback/${file}`)

    const worker = new Worker(import.meta.filename, { env: {}, workerData: pathToFileURL(cwd + sep).href })
    const [code] = await once(worker, 'exit')
    assert.equal(code, 0)
  })
} else {
  // A temp directory inside a checkout must not silently resolve parent node_modules.
  registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context)
      assert.ok(result.url.startsWith('node:') || result.url.startsWith(workerData), result.url)
      return result
    },
  })
  globalThis.fetch = () => assert.fail('Unexpected network request')
  const { coachServer } = await import(new URL('backend/coach/server.mjs', workerData))
  assert.equal(typeof coachServer, 'function')
  const { cardContext, publicCards, publicCandidate, shortlist } = await import(new URL('core/coaching/library.ts', workerData))
  const { default: wiki } = await import(new URL('content/wiki/wiki.json', workerData), { with: { type: 'json' } })
  const catalog = Object.values(wiki.categories).flat()
  for (const [question, id, backhand] of [
    ['正手截击手腕不稳', 'vo-03', false], ['反手截击手腕不稳', 'vo-03', true],
    ['正手放小球时怎样稳住拍面？', 'dr-02', false], ['反手放小球时怎样稳住拍面？', 'dr-02', true],
    ['网前截击放短总是太深', 'vo-06', false], ['半截击总打到拍框', 'vo-07', false],
  ]) {
    const [selected] = shortlist(publicCards, [], question)
    const card = catalog.find((c) => c.id === id)
    const { input, single } = cardContext([], question)
    const rebuilt = publicCandidate(card, input, undefined, single)
    assert.equal(rebuilt.backhandDemo, backhand, question)
    assert.equal(rebuilt.localCue, backhand ? wiki.media[id].alternate.cue : card.closeup?.caption, question)
    assert.ok(rebuilt.practice, question)
    assert.deepEqual(rebuilt, selected, question)
  }
}
