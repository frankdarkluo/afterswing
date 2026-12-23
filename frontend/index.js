// The shareable web page is a single document, including when hosted below a project path.
if (process.env.EXPO_OS === 'web') {
  const { registerRootComponent } = require('expo')
  const { SafeAreaProvider } = require('react-native-safe-area-context')
  require('./src/profile/InstallApp').startWebApp()
  const Home = require('./app/index').default
  registerRootComponent(() => (
    <SafeAreaProvider>
      <Home />
    </SafeAreaProvider>
  ))
} else {
  require('expo-router/entry')
}
