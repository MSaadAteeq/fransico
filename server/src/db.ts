import { mkdir, rm } from 'fs/promises'
import path from 'path'
import { MongoClient, type Db } from 'mongodb'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { dataDir } from './paths'

let client: MongoClient | null = null
let memory: MongoMemoryServer | null = null
let database: Db | null = null

export function getDb(): Db {
  if (!database) throw new Error('Database is not ready')
  return database
}

export async function connectDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI?.trim()
  let connectionUri = uri && uri !== 'memory' ? uri : ''

  if (!connectionUri) {
    await mkdir(dataDir, { recursive: true })
    await rm(path.join(dataDir, 'mongod.lock'), { force: true })
    memory = await MongoMemoryServer.create({
      instance: {
        dbPath: dataDir,
        storageEngine: 'wiredTiger',
      },
    })
    connectionUri = memory.getUri()
    console.log('MongoDB is running on this computer. Orders stay in server/data.')
    console.log('Set MONGODB_URI to an Atlas address when phones should share one cloud database.')
  }

  client = new MongoClient(connectionUri)
  await client.connect()
  database = client.db('fransico')
  await database.collection('orders').createIndex({ createdAt: -1 })
  await database.collection('orders').createIndex({ status: 1, createdAt: -1 })
  await database.collection('orders').createIndex({ payment: 1, paidAt: -1 })
  await database.collection('items').createIndex({ createdAt: 1 })
  return database
}

export async function stopDb(): Promise<void> {
  await client?.close()
  client = null
  database = null
  if (memory) await memory.stop()
  memory = null
}
