import { spawnSync } from 'child_process'
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { networkInterfaces } from 'os'
import path from 'path'
import { pipeline } from 'stream/promises'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tools = path.join(root, 'tools')
const sdk = path.join(tools, 'android-sdk')
const javaHome = path.join(tools, 'jdk')

function lanIp() {
  const found = []
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) found.push(entry.address)
    }
  }
  return found.find((ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(ip)) || found[0] || '127.0.0.1'
}

function run(command, args, extraEnv = {}, input) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: input ? ['pipe', 'inherit', 'inherit'] : 'inherit',
    input,
    env: { ...process.env, ...extraEnv },
    shell: process.platform === 'win32',
  })
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed`)
  }
}

async function download(url, dest) {
  if (existsSync(dest)) return
  mkdirSync(path.dirname(dest), { recursive: true })
  console.log(`Downloading ${url}`)
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok || !response.body) throw new Error(`Download failed: ${url}`)
  await pipeline(response.body, createWriteStream(dest))
}

function expand(zip, dest) {
  mkdirSync(dest, { recursive: true })
  run('powershell', ['-NoProfile', '-Command', `Expand-Archive -Force -LiteralPath '${zip}' -DestinationPath '${dest}'`])
}

async function ensureJdk() {
  const java = path.join(javaHome, 'bin', 'java.exe')
  if (existsSync(java)) return javaHome
  const zip = path.join(tools, 'jdk.zip')
  await download(
    'https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jdk/hotspot/normal/eclipse?project=jdk',
    zip,
  )
  const unpacked = path.join(tools, 'jdk-unpack')
  expand(zip, unpacked)
  const { readdirSync, renameSync } = await import('fs')
  const folder = readdirSync(unpacked).find((name) => name.startsWith('jdk'))
  if (!folder) throw new Error('JDK archive did not contain a jdk folder')
  if (!existsSync(javaHome)) renameSync(path.join(unpacked, folder), javaHome)
  return javaHome
}

async function ensureSdk() {
  const sdkmanager = path.join(sdk, 'cmdline-tools', 'latest', 'bin', 'sdkmanager.bat')
  if (!existsSync(sdkmanager)) {
    const zip = path.join(tools, 'commandlinetools.zip')
    await download('https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip', zip)
    const unpacked = path.join(tools, 'cmdline-unpack')
    expand(zip, unpacked)
    mkdirSync(path.join(sdk, 'cmdline-tools'), { recursive: true })
    const { renameSync, rmSync } = await import('fs')
    const latest = path.join(sdk, 'cmdline-tools', 'latest')
    if (existsSync(latest)) rmSync(latest, { recursive: true, force: true })
    renameSync(path.join(unpacked, 'cmdline-tools'), latest)
  }
  return sdkmanager
}

const jdk = await ensureJdk()
const sdkmanager = await ensureSdk()
const env = {
  JAVA_HOME: jdk,
  ANDROID_HOME: sdk,
  ANDROID_SDK_ROOT: sdk,
}

run(sdkmanager, [`--sdk_root=${sdk}`, '--licenses'], env, `${'y\n'.repeat(80)}`)
run(sdkmanager, [
  `--sdk_root=${sdk}`,
  'platform-tools',
  'platforms;android-35',
  'platforms;android-36',
  'build-tools;35.0.0',
  'build-tools;36.0.0',
], env)

if (!existsSync(path.join(root, 'node_modules', '@capacitor', 'cli'))) {
  run('npm', ['install', '--prefix', root, '@capacitor/core', '@capacitor/cli', '@capacitor/android'])
}
if (!existsSync(path.join(root, 'android', 'gradlew.bat'))) {
  run('npx', ['cap', 'add', 'android'])
}

const ip = lanIp()
const apiUrl = `http://${ip}:3000`
console.log(`Android app will call ${apiUrl}`)

let apkError = null
try {
run('npm', ['run', 'build', '--prefix', 'website'], { ...env, VITE_API_URL: apiUrl })
run('npx', ['cap', 'sync', 'android'], env)

const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml')
if (existsSync(manifestPath)) {
  const xml = readFileSync(manifestPath, 'utf8')
  if (!xml.includes('usesCleartextTraffic')) {
    writeFileSync(manifestPath, xml.replace('<application', '<application android:usesCleartextTraffic="true"'))
  }
}

const localProps = path.join(root, 'android', 'local.properties')
writeFileSync(localProps, `sdk.dir=${sdk.replace(/\\/g, '\\\\').replace(':', '\\:')}\n`)

const gradleProps = path.join(root, 'android', 'gradle.properties')
if (existsSync(gradleProps)) {
  const text = readFileSync(gradleProps, 'utf8')
  if (!text.includes('org.gradle.java.home')) {
    writeFileSync(gradleProps, `${text.trim()}\norg.gradle.java.home=${jdk.replace(/\\/g, '\\\\')}\n`)
  }
}

run(path.join(root, 'android', 'gradlew.bat'), ['assembleDebug'], env)

const apk = path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
if (!existsSync(apk)) throw new Error('APK was not produced')
const { copyFileSync } = await import('fs')
copyFileSync(apk, path.join(root, 'android', 'Orders.apk'))
console.log('Wrote android/Orders.apk')

} catch (err) {
  apkError = err
} finally {
  run('npm', ['run', 'build', '--prefix', 'website'], { VITE_API_URL: '' })
}

if (apkError) throw apkError
