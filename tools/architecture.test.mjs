import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { test } from 'node:test'
import ts from 'typescript'

const root = resolve(import.meta.dirname, '..')
const sources = {
  frontend: ['frontend/index.js', 'frontend/{app,src,journal}/**/*.{js,mjs,ts,tsx}'],
  backend: ['backend/coach/**/*.{js,mjs,ts}'],
  core: ['core/**/*.{js,mjs,ts,tsx}'],
}

// Keep the dependency direction in docs/architecture.md without freezing feature names.
for (const [layer, patterns] of Object.entries(sources)) {
  test(`${layer} source imports stay in its own layer, core or content`, () => {
    const files = globSync(patterns, { cwd: root, exclude: ['**/node_modules/**', '**/dist/**'] })
    assert.ok(files.length, `Missing source for ${layer}`)
    for (const file of files) {
      const code = readFileSync(resolve(root, file), 'utf8')
      for (const { fileName: spec } of ts.preProcessFile(code, true, true).importedFiles) {
        if (!spec.startsWith('.') && !spec.startsWith('@afterswing/')) continue
        const target = spec.startsWith('.')
          ? relative(root, resolve(root, dirname(file), spec)).split(sep)[0]
          : spec.split('/')[1]
        assert.ok([layer, 'core', 'content'].includes(target), `${file} imports ${spec}`)
      }
    }
  })
}
