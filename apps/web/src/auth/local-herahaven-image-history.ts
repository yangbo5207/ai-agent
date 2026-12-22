"use client"

import type { ExportedMessageRepository } from "@assistant-ui/react"

const databaseName = "web-herahaven-image-history"
const storeName = "conversations"
const artworkStoreName = "artworks"
const artworkReferencePrefix = "herahaven-artwork:"
const deletedArtworkStoreName = "deletedArtworks"
const artworkOrderIndex = "ownerCreatedId"
const galleryPageSize = 36

export type HeraHavenImageConversation = {
  id: string
  ownerId: string
  title: string
  titleEdited?: boolean
  companionId?: string
  companionName?: string
  createdAtMs: number
  updatedAtMs: number
  repository: ExportedMessageRepository
}

export type HeraHavenImageArtwork = {
  id: string
  ownerId: string
  createdAtMs: number
  image: string
  prompt: string
  filename: string
  durationMs?: number
  width?: number
  height?: number
  operationId?: string
  companionId?: string
  companionName?: string
}

export type HeraHavenGalleryCursor = [string, number, string]

export type HeraHavenGalleryPage = {
  images: HeraHavenImageArtwork[]
  cursor?: HeraHavenGalleryCursor
  hasMore: boolean
  total: number
}

export function getHeraHavenConversationArtworks(conversation: HeraHavenImageConversation): HeraHavenImageArtwork[] {
  return conversation.repository.messages.flatMap(({ message }) => {
    if (message.role !== "assistant") return []
    const custom = message.metadata.custom
    return message.content.flatMap((part, index) => part.type === "image" ? [{
      id: `${conversation.ownerId}:${message.id}:${index}`,
      ownerId: conversation.ownerId,
      createdAtMs: new Date(message.createdAt).getTime(),
      image: part.image,
      prompt: typeof custom.prompt === "string" ? custom.prompt : conversation.title,
      filename: part.filename ?? `herahaven-${message.id}.webp`,
      durationMs: typeof custom.durationMs === "number" ? custom.durationMs : undefined,
      width: typeof custom.imageWidth === "number" ? custom.imageWidth : undefined,
      height: typeof custom.imageHeight === "number" ? custom.imageHeight : undefined,
      operationId: typeof custom.operationId === "string" ? custom.operationId : undefined,
      companionId: typeof custom.companionId === "string" ? custom.companionId : conversation.companionId,
      companionName: typeof custom.companionName === "string" ? custom.companionName : conversation.companionName,
    }] : [])
  })
}

function storeConversationImages(conversation: HeraHavenImageConversation): HeraHavenImageConversation {
  return { ...conversation, repository: { ...conversation.repository, messages: conversation.repository.messages.map((item) => ({
    ...item,
    message: item.message.role !== "assistant" ? item.message : { ...item.message, content: item.message.content.map((part, index) =>
      part.type === "image" ? { ...part, image: `${artworkReferencePrefix}${conversation.ownerId}:${item.message.id}:${index}` } : part,
    ) },
  })) } }
}

export function createHeraHavenImageConversation(ownerId: string): HeraHavenImageConversation {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    ownerId,
    title: "新建创作",
    createdAtMs: now,
    updatedAtMs: now,
    repository: { messages: [] },
  }
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    // Keep version 4 so existing galleries do not fail with an IndexedDB downgrade error.
    const request = indexedDB.open(databaseName, 4)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(storeName)) {
        const store = database.createObjectStore(storeName, { keyPath: "id" })
        store.createIndex("ownerId", "ownerId")
      }
      if (!database.objectStoreNames.contains(artworkStoreName)) {
        const artworks = database.createObjectStore(artworkStoreName, { keyPath: "id" })
        artworks.createIndex("ownerId", "ownerId")
        // Images survive conversation deletion, including existing v1 history.
        const cursor = request.transaction!.objectStore(storeName).openCursor()
        cursor.onsuccess = () => {
          if (!cursor.result) return
          for (const artwork of getHeraHavenConversationArtworks(cursor.result.value)) artworks.put(artwork)
          cursor.result.update(storeConversationImages(cursor.result.value))
          cursor.result.continue()
        }
      }
      const artworks = request.transaction!.objectStore(artworkStoreName)
      if (!artworks.indexNames.contains(artworkOrderIndex)) artworks.createIndex(artworkOrderIndex, ["ownerId", "createdAtMs", "id"])
      if (!database.objectStoreNames.contains(deletedArtworkStoreName)) database.createObjectStore(deletedArtworkStoreName, { keyPath: "id" })
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => reject(request.error ?? new Error("无法打开创作历史。"))
  })
}

async function withStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>, name = storeName) {
  const database = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(name, mode)
      const request = operation(transaction.objectStore(name))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error ?? new Error("创作历史操作失败。"))
      transaction.onabort = () => reject(transaction.error ?? new Error("创作历史操作已取消。"))
    })
  } finally {
    database.close()
  }
}

export async function listHeraHavenImageConversations(ownerId: string): Promise<HeraHavenImageConversation[]> {
  const records = await withStore("readonly", (store) =>
    store.index("ownerId").getAll(ownerId) as IDBRequest<HeraHavenImageConversation[]>,
  )
  const artworks = new Map((await listHeraHavenImageArtworks(ownerId)).map((artwork) => [artwork.id, artwork]))
  return records.map((record) => ({ ...record, repository: { ...record.repository, messages: record.repository.messages.map((item) => ({
    ...item,
    message: item.message.role !== "assistant" ? item.message : { ...item.message, content: item.message.content.map((part) =>
      part.type === "image" && part.image.startsWith(artworkReferencePrefix)
        ? artworks.has(part.image.slice(artworkReferencePrefix.length))
          ? { ...part, image: artworks.get(part.image.slice(artworkReferencePrefix.length))!.image }
          : { type: "text" as const, text: "这张图片已从本地图集中删除。" }
        : part,
    ) },
  })) } })).sort((a, b) => b.updatedAtMs - a.updatedAtMs)
}

export async function saveHeraHavenImageConversation(record: HeraHavenImageConversation) {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction([storeName, artworkStoreName, deletedArtworkStoreName], "readwrite")
      transaction.objectStore(storeName).put(storeConversationImages(record))
      for (const artwork of getHeraHavenConversationArtworks(record)) {
        const deleted = transaction.objectStore(deletedArtworkStoreName).get(artwork.id)
        deleted.onsuccess = () => {
          if (!deleted.result) transaction.objectStore(artworkStoreName).put(artwork)
        }
      }
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error("创作历史保存失败。"))
      transaction.onabort = () => reject(transaction.error ?? new Error("创作历史保存已取消。"))
    })
  } finally {
    database.close()
  }
}

export async function listHeraHavenImageArtworks(ownerId: string) {
  const records = await withStore("readonly", (store) =>
    store.index("ownerId").getAll(ownerId) as IDBRequest<HeraHavenImageArtwork[]>, artworkStoreName,
  )
  return records.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id))
}

export async function listCompanionArtworks(ownerId: string, companionId: string) {
  const database = await openDatabase()
  try {
    return await new Promise<HeraHavenImageArtwork[]>((resolve, reject) => {
      const transaction = database.transaction(artworkStoreName, "readonly")
      const range = IDBKeyRange.bound([ownerId, 0, ""], [ownerId, Number.MAX_SAFE_INTEGER, "\uffff"])
      const cursor = transaction.objectStore(artworkStoreName).index(artworkOrderIndex).openCursor(range, "prev")
      const images: HeraHavenImageArtwork[] = []
      cursor.onsuccess = () => {
        const item = cursor.result
        if (!item) return
        const artwork = item.value as HeraHavenImageArtwork
        if (artwork.companionId === companionId) images.push(artwork)
        if (images.length < 3) item.continue()
      }
      transaction.oncomplete = () => resolve(images)
      transaction.onerror = () => reject(transaction.error ?? new Error("无法读取关联作品。"))
      transaction.onabort = () => reject(transaction.error ?? new Error("作品读取已取消。"))
    })
  } finally { database.close() }
}

export async function deleteHeraHavenImageConversation(id: string) {
  await withStore("readwrite", (store) => store.delete(id))
}

export async function loadHeraHavenGalleryPage(ownerId: string, cursor?: HeraHavenGalleryCursor): Promise<HeraHavenGalleryPage> {
  const database = await openDatabase()
  try {
    return await new Promise<HeraHavenGalleryPage>((resolve, reject) => {
      const transaction = database.transaction(artworkStoreName, "readonly")
      const store = transaction.objectStore(artworkStoreName)
      const lower: HeraHavenGalleryCursor = [ownerId, 0, ""]
      const upper: HeraHavenGalleryCursor = cursor ?? [ownerId, Number.MAX_SAFE_INTEGER, "\uffff"]
      const range = IDBKeyRange.bound(lower, upper, false, Boolean(cursor))
      const request = store.index(artworkOrderIndex).openCursor(range, "prev")
      const count = store.index("ownerId").count(ownerId)
      const records: HeraHavenImageArtwork[] = []
      request.onsuccess = () => {
        const item = request.result
        if (!item || records.length > galleryPageSize) return
        records.push(item.value)
        if (records.length <= galleryPageSize) item.continue()
      }
      transaction.oncomplete = () => {
        const images = records.slice(0, galleryPageSize)
        const last = images.at(-1)
        resolve({ images, cursor: last ? [ownerId, last.createdAtMs, last.id] : undefined, hasMore: records.length > galleryPageSize, total: count.result })
      }
      transaction.onerror = () => reject(transaction.error ?? new Error("无法读取本地图集。"))
      transaction.onabort = () => reject(transaction.error ?? new Error("图集读取已取消。"))
    })
  } finally { database.close() }
}

export async function loadHeraHavenGalleryStorageBytes(ownerId: string) {
  const database = await openDatabase()
  try {
    return await new Promise<number>((resolve, reject) => {
      const transaction = database.transaction(artworkStoreName, "readonly")
      const request = transaction.objectStore(artworkStoreName).index("ownerId").openCursor(IDBKeyRange.only(ownerId))
      let bytes = 0
      request.onsuccess = () => {
        const item = request.result
        if (!item) return
        const artwork = item.value as HeraHavenImageArtwork
        bytes += (artwork.image.length + artwork.prompt.length + artwork.filename.length + artwork.id.length + artwork.ownerId.length) * 2 + 64
        item.continue()
      }
      transaction.oncomplete = () => resolve(bytes)
      transaction.onerror = () => reject(transaction.error ?? new Error("无法统计本地图集占用空间。"))
      transaction.onabort = () => reject(transaction.error ?? new Error("图集空间统计已取消。"))
    })
  } finally { database.close() }
}

export async function deleteHeraHavenGalleryImages(ownerId: string, ids: readonly string[]) {
  if (!ids.length) return
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction([artworkStoreName, deletedArtworkStoreName, storeName], "readwrite")
      const artworks = transaction.objectStore(artworkStoreName)
      const deleted = transaction.objectStore(deletedArtworkStoreName)
      const targets = new Set(ids)
      for (const id of targets) {
        const request = artworks.get(id)
        request.onsuccess = () => {
          if (request.result?.ownerId !== ownerId) return
          artworks.delete(id)
          // Prevent a still-open conversation in another tab from restoring a deleted image.
          deleted.put({ id, ownerId, deletedAtMs: Date.now() })
        }
      }
      const conversations = transaction.objectStore(storeName).index("ownerId").openCursor(IDBKeyRange.only(ownerId))
      conversations.onsuccess = () => {
        const item = conversations.result
        if (!item) return
        const conversation = item.value as HeraHavenImageConversation
        let changed = false
        const messages = conversation.repository.messages.map((entry) => {
          if (entry.message.role !== "assistant") return entry
          const content = entry.message.content.map((part, index) => {
            if (part.type !== "image" || !targets.has(`${ownerId}:${entry.message.id}:${index}`)) return part
            changed = true
            return { type: "text" as const, text: "这张图片已从本地图集中删除。" }
          })
          return { ...entry, message: { ...entry.message, content } }
        })
        if (changed) item.update({ ...conversation, repository: { ...conversation.repository, messages } })
        item.continue()
      }
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error("本地图片删除失败。"))
      transaction.onabort = () => reject(transaction.error ?? new Error("本地图片删除已取消。"))
    })
  } finally { database.close() }
}
