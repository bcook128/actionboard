// Resolve writes only once the transaction commits, including on quota failures.
async function transaction(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("actionboard", 1);
    request.onupgradeneeded = () => {
      const entries = request.result.createObjectStore("entries", {keyPath:"id"});
      entries.createIndex("status", "status");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("entries", mode);
      tx.onabort = () => reject(tx.error || new Error("Transaction aborted"));
      const request = operation(tx.objectStore("entries"));
      tx.oncomplete = () => resolve(request.result);
    });
  } finally {
    db.close();
  }
}

const records = {
  put: entry => transaction("readwrite", store => store.put(entry)),
  discard: id => transaction("readwrite", store => store.delete(id)),
  completed: () => transaction("readonly", store => store.index("status").getAll("completed"))
};
