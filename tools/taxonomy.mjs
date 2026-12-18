import { readFileSync, writeFileSync } from 'node:fs'
const source = readFileSync(new URL('../content/taxonomy/taxonomy.md', import.meta.url), 'utf8')
const groups = {}
for (const line of source.split(/\r?\n/)) {
  const title = line.match(/^## ([a-z]{2}) (.+)$/)
  if (title) groups[title[1]] = { name: title[2], tags: {} }
  const tag = line.match(/^- ([a-z]{2})\.([a-z_]+) ([^｜]+)/)
  if (tag && !tag[3].startsWith('已废弃')) groups[tag[1]].tags[tag[1] + '.' + tag[2]] = tag[3].trim()
}
writeFileSync(
  new URL('../content/taxonomy/training-tags.json', import.meta.url),
  JSON.stringify(groups, null, 2) + '\n',
)
