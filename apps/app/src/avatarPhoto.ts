import { launchImageLibraryAsync } from 'expo-image-picker'

// Keep images out of SecureStore and the notebook's sync queue.
export { default as avatarStorage } from 'expo-sqlite/kv-store'

export async function choosePhoto(_file?: File) {
  const selection = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.45,
    base64: true,
  })
  if (selection.canceled) return
  const data = selection.assets[0].base64
  if (!data) throw Error()
  // Bound the cropped image, including base64 overhead, to one small SQLite row.
  if (data.length > 1_400_000) throw new RangeError()
  return `data:image/${data.startsWith('iVBOR') ? 'png' : 'jpeg'};base64,${data}`
}
