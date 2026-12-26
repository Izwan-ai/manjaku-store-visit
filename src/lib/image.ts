import { db } from './db'
import type { Photo } from './types'
import { localDate, uid } from './util'

const MAX_SIDE = 1920

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return { source: bmp, width: bmp.width, height: bmp.height, done: () => bmp.close() }
  } catch {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      URL.revokeObjectURL(url)
      throw new Error('This picture format could not be opened. Please use a JPEG or PNG photo.')
    }
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) }
  }
}

export async function compressImage(file: Blob): Promise<Blob> {
  const { source, width, height, done } = await decode(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  done()
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82))
  canvas.width = canvas.height = 0 // release memory on iPhone
  if (!blob) throw new Error('The photo could not be processed.')
  return blob
}

export async function preparePhoto(
  file: File,
  link: Pick<Photo, 'visitId' | 'observationId' | 'actionId'>,
): Promise<Photo> {
  const blob = await compressImage(file)
  const id = uid()
  return {
    ...link,
    id,
    blob,
    fileName: `photo-${localDate()}-${id.slice(0, 8)}.jpg`,
    type: 'image/jpeg',
    capturedAt: new Date().toISOString(),
  }
}

export async function addPhoto(photo: Photo) {
  await db.photos.add(photo)
}
