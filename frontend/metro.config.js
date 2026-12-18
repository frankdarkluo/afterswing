const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')
const config = getDefaultConfig(__dirname)
// Lesson media and metadata live outside the app workspace.
config.watchFolders.push(path.resolve(__dirname, '..', 'content'))
module.exports = config
