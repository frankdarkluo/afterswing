// Each update reads the current row in the same write transaction, including across tabs.
const database = new Promise((resolve, reject) => {
  const open = indexedDB.open('afterswing-journal', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('events', { keyPath: 'id', autoIncrement: true })
  open.onsuccess = () => resolve(open.result)
  open.onerror = () => reject(open.error)
})
export async function transact(operation) {
  const db = await database
  return new Promise((resolve, reject) => {
    const tx = db.transaction('events', operation ? 'readwrite' : 'readonly')
    const store = tx.objectStore('events')
    if (operation) operation(store)
    tx.onabort = () => reject(tx.error)
    tx.oncomplete = () => resolve(rows?.result)
    const rows = operation ? null : store.getAll()
  })
}
export function patch(id, fields) {
  return transact((store) => {
    const read = store.get(id)
    read.onsuccess = () => {
      if (!read.result) return store.transaction.abort()
      store.put({ ...read.result, ...fields })
    }
  })
}
