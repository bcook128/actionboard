const busy = new Set();

async function complete(id, settings) {
  let lock;
  const mail = browser.messages;
  let phase = "readError";
  try {
    const first = await mail.get(id);
    if (!inScope(first, settings)) return {error:"changed"};
    const key = actionKey(first);
    if (busy.has(key)) return {error:"busy"};
    busy.add(key);
    lock = key;
    // Refresh the group in case a folder changed since the card was drawn.
    const group = first.headerMessageId?.trim()
      ? (await actions(settings)).find(msg => actionKey(msg) === key)
      : {listingIds:[id]};
    if (!group?.listingIds.includes(id)) return {error:"changed"};
    const full = await mail.getFull(id);
    if (!full || ["fail","skipped"].includes(full.decryptionStatus)) return {error:phase};
    const body = messagePreviewText(full);
    if (!body) return {error:phase};
    const entry = {
      id:crypto.randomUUID(), status:"pending",
      sender:first.author, subject:first.subject, body
    };
    phase = "saveError";
    await records.put(entry);
    phase = "tagError";
    const attempted = [];
    try {
      for (const listing of group.listingIds) {
        const current = await mail.get(listing);
        if (actionKey(current) !== key) throw new Error("Message changed");
        // Clearing a Gmail label may already have updated another listing.
        if (!current.tags.includes(settings.tag)) continue;
        if (!inScope(current, settings)) throw new Error("Scope changed");
        attempted.push(listing);
        await mail.update(listing, {tags:current.tags.filter(tag => tag !== settings.tag)});
      }
      if (!attempted.length) {
        await records.discard(entry.id);
        return {error:"changed"};
      }
      for (const listing of group.listingIds) {
        if ((await mail.get(listing)).tags.includes(settings.tag)) throw new Error("Tag still present");
      }
      phase = "saveError";
      await records.put({...entry, status:"completed", completedAt:Date.now()});
    } catch (error) {
      // Try every affected listing even if a previous rollback failed.
      for (const listing of attempted) {
        try {
          const current = await mail.get(listing);
          if (actionKey(current) !== key) throw new Error("Message changed");
          if (!current.tags.includes(settings.tag)) {
            await mail.update(listing, {tags:[...current.tags, settings.tag]});
            if (!(await mail.get(listing)).tags.includes(settings.tag)) throw error;
          }
        } catch (restoreError) {
          console.error(restoreError);
          phase = "restoreError";
        }
      }
      await records.discard(entry.id).catch(console.error);
      throw error;
    }
    return {done:true};
  } catch (error) {
    console.error(error);
    return {error:phase};
  } finally {
    if (lock) busy.delete(lock);
  }
}

async function moveAfterCompletion(id, destination) {
  const folders = flatten(await browser.accounts.list(true));
  const target = folders.get(destination);
  if (!target) throw new Error("Destination unavailable");
  if (folderKey((await browser.messages.get(id)).folder) !== destination) {
    await browser.messages.move([id], target);
  }
}


