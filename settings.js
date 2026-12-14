const el = id => document.getElementById(id);
let settings;
let names = new Map();
let ownAddresses = new Set();

function folderName(folder) {
  const path = folder.path.split("/").filter(Boolean);
  const name = folder.name || path.at(-1) || t("unknownFolder");
  return /^inbox$/i.test(name) ? t("inbox") : name;
}

async function catalog() {
  const [accounts, tags] = await Promise.all([
    browser.accounts.list(true),
    browser.messages.tags?.list ? browser.messages.tags.list() : browser.messages.listTags()
  ]);
  ownAddresses = new Set(accounts.flatMap(a => (a.identities || []).map(i => i.email?.toLowerCase())));
  names = new Map(accounts.map(a => [a.id, a.name]));
  return {accounts, tags};
}

function choice(container, value, label, selections, account) {
  const row = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.value = value;
  box.dataset.account = account;
  box.checked = selections.includes(value);
  row.append(box, label);
  el(container).append(row);
}

function checked(container) {
  return Array.from(el(container).querySelectorAll("input:checked"), box => box.value);
}

function adjust() {
  const limited = el("limitAccounts").checked;
  const accounts = checked("accountList");
  el("accountList").hidden = !limited;
  el("folderList").hidden = !el("limitFolders").checked;
  for (const box of el("folderList").querySelectorAll("input")) {
    box.parentElement.hidden = limited && !accounts.includes(box.dataset.account);
  }
  el("destination").disabled = !el("move").checked;
}

async function editSettings() {
  const {accounts, tags} = await catalog();
  el("problem").textContent = "";
  el("folderView").value = settings.folderView || "list";
  el("dayPicker").replaceChildren();
  DAY_NAMES.forEach((name,i) => choice("dayPicker", String(i), name, settings.weekdays || DAY_NAMES.map((_,n)=>String(n)), ""));
  el("tag").replaceChildren(new Option(t("chooseTag"), ""));
  for (const tag of tags) el("tag").add(new Option(tag.tag, tag.key));
  el("tag").value = settings.tag;
  if (!el("tag").value) el("tag").selectedIndex = 0;
  el("limitAccounts").checked = settings.limitAccounts;
  el("anyAccount").checked = !settings.limitAccounts;
  el("limitFolders").checked = settings.limitFolders;
  el("anyFolder").checked = !settings.limitFolders;
  el("move").checked = settings.move;
  el("accountList").replaceChildren();
  el("folderList").replaceChildren();
  el("destination").replaceChildren(new Option(t("destination"), ""));
  for (const a of accounts) choice("accountList", a.id, a.name, settings.accounts, a.id);
  for (const [key,f] of flatten(accounts)) {
    const parents = f.path.split("/").filter(Boolean).slice(0,-1);
    const label = [names.get(f.accountId), ...parents, folderName(f)].join(" › ");
    choice("folderList", key, label, settings.folders, f.accountId);
    el("destination").add(new Option(label, key));
  }
  el("destination").value = settings.destination;
  adjust();
  el("dialog").showModal();
}

el("preferences").onchange = adjust;
el("cancel").onclick = () => el("dialog").close();
el("preferences").onsubmit = async event => {
  event.preventDefault();
  const next = {
    weekdays:checked("dayPicker"), folderView:el("folderView").value,
    tag:el("tag").value, limitAccounts:el("limitAccounts").checked,
    accounts:checked("accountList"), limitFolders:el("limitFolders").checked,
    folders:checked("folderList"), move:el("move").checked, destination:el("destination").value
  };
  if (!next.weekdays.length || (next.limitAccounts && !next.accounts.length) ||
      (next.limitFolders && !next.folders.some(key => !next.limitAccounts || next.accounts.includes(JSON.parse(key)[0])))) {
    el("problem").textContent = t("scopeError");
    return;
  }
  try {
    await browser.storage.local.set({settings:next});
    settings = next;
    el("dialog").close();
    refresh();
  } catch (err) {
    el("problem").textContent = err.message;
  }
};
