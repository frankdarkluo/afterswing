export { storage as avatarStorage } from '../training/data/storage'

export async function choosePhoto(file?: File) {
  if (!file) return
  if (file.size > 20 * 1024 * 1024) throw new RangeError()
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw Error()
  const image = await createImageBitmap(file)
  try {
    // Only a square thumbnail is saved, never the selected file or its metadata.
    const side = Math.min(image.width, image.height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = Math.min(side, 320)
    const ctx = canvas.getContext('2d')
    if (!ctx || !side) throw Error()
    ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/webp', 0.9)
  } finally {
    image.close()
  }
}
