import { mkdir } from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

const here = path.dirname(fileURLToPath(import.meta.url))
const webIcons = path.resolve(here, '../website/public/icons')
const iosIcons = path.resolve(here, '../ios')

const plate = (size, inset) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  <rect width="${size}" height="${size}" rx="${Math.round(size * (inset ? 0 : 0.22))}" fill="#0C7A3E"/>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size * (inset ? 0.24 : 0.3)}" fill="#F3EEE4"/>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size * (inset ? 0.17 : 0.21)}" fill="none" stroke="#0C7A3E" stroke-width="${Math.max(8, Math.round(size * 0.03))}"/>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.055}" fill="#0C7A3E"/>
</svg>`

await mkdir(webIcons, { recursive: true })
await mkdir(iosIcons, { recursive: true })

const files = [
  [path.join(webIcons, 'icon-192.png'), plate(192, false)],
  [path.join(webIcons, 'icon-512.png'), plate(512, false)],
  [path.join(webIcons, 'icon-maskable.png'), plate(512, true)],
  [path.join(webIcons, 'apple-touch-icon.png'), plate(180, false)],
  [path.join(iosIcons, 'apple-touch-icon.png'), plate(180, false)],
  [path.join(iosIcons, 'icon-512.png'), plate(512, false)],
]

for (const [file, svg] of files) {
  await sharp(Buffer.from(svg)).png().toFile(file)
}

console.log('Icons written')
