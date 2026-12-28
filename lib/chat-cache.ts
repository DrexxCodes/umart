// lib/chat-cache.ts — chats kept on this device in IndexedDB, keyed per user.
// Every function fails quietly: without storage (private mode, quota) chat
// simply loads from the database as normal.

export interface CachedMessage {
  id: string
  senderId: string
  senderName: string
  text: string
  /** Milliseconds since epoch */
  createdAt: number
  /** null = the message has no read receipt (system messages) */
  seen: boolean | null
  [extra: string]: any
}

export interface CachedThread {
  messages: CachedMessage[]
  lastMessageAt: number
  cachedAt: number
}

const DB_NAME = 'umart-chat'
const THREADS = 'threads'
const LISTS = 'lists'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(THREADS)
      request.result.createObjectStore(LISTS)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(
  store: string,
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore) => IDBRequest | void,
): Promise<T | undefined> {
  try {
    const db = await open()
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(store, mode)
      const request = work(tx.objectStore(store))
      tx.oncomplete = () => { db.close(); resolve(request ? (request.result as T) : undefined) }
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error) }
    })
  } catch {
    return undefined
  }
}

const threadKey = (uid: string, chatId: string) => `${uid}:${chatId}`

export function mergeMessages(old: CachedMessage[], incoming: CachedMessage[]): CachedMessage[] {
  const byId = new Map(old.map((m) => [m.id, m]))
  incoming.forEach((m) => byId.set(m.id, m))
  return Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt)
}

/**
 * Where to resume reading from the database: the oldest message still waiting
 * for a read receipt (it can still change), otherwise the newest message.
 */
export function syncCursor(messages: CachedMessage[]): number | null {
  if (!messages.length) return null
  return (messages.find((m) => m.seen === false) ?? messages[messages.length - 1]).createdAt
}

export function getThread(uid: string, chatId: string) {
  return run<CachedThread>(THREADS, 'readonly', (s) => s.get(threadKey(uid, chatId)))
}

/** Merges inside one transaction, so two writers can't drop each other's messages. */
export async function saveMessages(uid: string, chatId: string, incoming: CachedMessage[]): Promise<void> {
  if (!incoming.length) return
  const key = threadKey(uid, chatId)
  await run(THREADS, 'readwrite', (s) => {
    const read = s.get(key)
    read.onsuccess = () => {
      const messages = mergeMessages((read.result as CachedThread | undefined)?.messages ?? [], incoming)
      s.put({ messages, lastMessageAt: messages[messages.length - 1].createdAt, cachedAt: Date.now() }, key)
    }
  })
}

export async function getChatList<T>(uid: string): Promise<T[] | undefined> {
  return (await run<{ chats: T[] }>(LISTS, 'readonly', (s) => s.get(uid)))?.chats
}

export async function saveChatList<T>(uid: string, chats: T[]): Promise<void> {
  await run(LISTS, 'readwrite', (s) => s.put({ chats, cachedAt: Date.now() }, uid))
}

/** Called on sign-out so the next person on this device finds nothing. */
export async function clearChatCache(): Promise<void> {
  await Promise.all([
    run(THREADS, 'readwrite', (s) => s.clear()),
    run(LISTS, 'readwrite', (s) => s.clear()),
  ])
}
