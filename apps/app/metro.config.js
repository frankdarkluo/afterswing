const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')
const config = getDefaultConfig(__dirname)
// The pilot and the design assets live outside npm workspaces.
for (const folder of ['journal', 'content', 'docs/design/v3/flat', 'docs/design/v3/home']) {
  config.watchFolders.push(path.resolve(__dirname, '../..', folder))
}
module.exports = config
