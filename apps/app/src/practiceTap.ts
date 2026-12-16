import { Platform } from 'react-native'
import { selectionAsync } from 'expo-haptics'

// Always pair this with visible pressed feedback. Some browsers and devices ignore vibration.
export function practiceTap() {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(10)
  } else {
    void selectionAsync().catch(() => {})
  }
}
