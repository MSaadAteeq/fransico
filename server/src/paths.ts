import path from 'path'
import { fileURLToPath } from 'url'

export const serverRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
export const uploadDir = path.join(serverRoot, 'uploads')
export const dataDir = path.join(serverRoot, 'data')
export const webDir = path.resolve(serverRoot, '../website/dist')
