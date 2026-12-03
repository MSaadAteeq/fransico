import { api } from './api'

export type Item = {
  id: string
  name: string
  imagePath: string
  price: number
  createdAt: string
}

export function loadItems(): Promise<Item[]> {
  return api<Item[]>('/api/items')
}

export function createItem(name: string, price: string, photo: File): Promise<Item> {
  const body = new FormData()
  body.set('name', name)
  body.set('price', price)
  body.set('photo', photo)
  return api<Item>('/api/items', { method: 'POST', body })
}

export function updatePrice(id: string, price: string): Promise<Item> {
  return api<Item>(`/api/items/${id}`, { method: 'PATCH', body: JSON.stringify({ price }) })
}

export function removeItem(id: string): Promise<void> {
  return api<void>(`/api/items/${id}`, { method: 'DELETE' })
}

export async function shrinkPhoto(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const max = 1200
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) return file
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  }
}
