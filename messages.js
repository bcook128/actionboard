function folderKey(folder) {
  return JSON.stringify([folder.accountId, folder.path]);
}

function inScope(message, settings) {
  const folder = message.folder;
  return Boolean(folder && settings.tag && message.tags.includes(settings.tag) &&
    (!settings.limitAccounts || settings.accounts.includes(folder.accountId)) &&
    (!settings.limitFolders || settings.folders.includes(folderKey(folder))));
}

function actionKey(msg) {
  const header = msg.headerMessageId?.trim();
  return header ? "header:" + header : "local:" + msg.id;
}

function isInbox(msg) {
  return msg.folder.type === "inbox" || msg.folder.specialUse?.includes("inbox") ||
    msg.folder.path.toUpperCase() === "/INBOX";
}

async function actions(settings, completedKeys) {
  if (!settings.tag) return [];
  const found = new Map();
  let page = await browser.messages.query({tags:{mode:"all", tags:{[settings.tag]:true}}});
  while (page) {
    for (const candidate of page.messages) {
      if (!inScope(candidate, settings)) continue;
      const key = actionKey(candidate);
      let msg = candidate;
      // A search snapshot may still report a removed tag in another folder.
      // Never hide a real re-tag based solely on completion history.
      if (completedKeys?.has(key)) {
        msg = await browser.messages.get(candidate.id);
        if (actionKey(msg) !== key || !inScope(msg, settings)) continue;
      }
      const previous = found.get(key);
      if (!previous) {
        found.set(key, {...msg, listingIds:[msg.id]});
      } else if (!previous.listingIds.includes(msg.id)) {
        previous.listingIds.push(msg.id);
        if (isInbox(msg) && !isInbox(previous)) {
          found.set(key, {...msg, listingIds:previous.listingIds});
        }
      }
    }
    page = page.id ? await browser.messages.continueList(page.id) : null;
  }
  return Array.from(found.values()).sort((a,b) => a.date - b.date);
}

function flatten(accounts) {
  const all = new Map();
  function visit(folder) {
    all.set(folderKey(folder), folder);
    for (const child of folder.subFolders || []) visit(child);
  }
  for (const account of accounts) {
    for (const folder of account.rootFolder?.subFolders || account.folders || []) visit(folder);
  }
  return all;
}


