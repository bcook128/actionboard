const working = new Set();
const completedKeys = new Set();
let followUp;
let historyView = false;
let rows = [];
let generation = 0;
let timer;

function node(type, text, className = "") {
  const element = document.createElement(type);
  element.textContent = text;
  element.className = className;
  return element;
}

function report(message) {
  el("error").hidden = !message;
  el("error").textContent = message;
}

function warning(failure) {
  el("warning").hidden = !failure;
  el("warning").firstElementChild.textContent = failure ? t("moveError") + " " + failure.subject : "";
}

async function finish(msg, button) {
  if (working.has(actionKey(msg))) return;
  working.add(actionKey(msg));
  generation++;
  clearTimeout(timer);
  button.disabled = true;
  hideMessagePreview();
  report("");
  try {
    const result = await browser.runtime.sendMessage({type:"complete", id:msg.id, subject:msg.subject, settings});
    if (!result.done) report(t(result.error));
    else {
      completedKeys.add(actionKey(msg));
      if (!historyView) {
        rows = rows.filter(m => actionKey(m) !== actionKey(msg));
        render();
      }
    }
  } catch (err) {
    report(err.message);
  } finally {
    working.delete(actionKey(msg));
    button.disabled = false;
    // Refresh immediately after the write resolves, even without mail events.
    clearTimeout(timer);
    clearTimeout(followUp);
    followUp = setTimeout(refresh, 1800);
    await refresh();
  }
}

function render() {
  hideMessagePreview();
  board.className = historyView ? "history" : "queue";
  rangeEl.value = allDates || historyView ? "" : dateKey(weekStart);
  el("allDates").setAttribute("aria-pressed",String(!historyView && allDates));
  el("today").setAttribute("aria-pressed",String(!historyView && !allDates && weekStart.getTime()===getMonday(new Date()).getTime()));
  el("weekFilterReset").hidden = !weekFilterEl.value;
  if (!historyView) {
    renderBoard(queueDays(rows));
    if (!settings.tag || (!rows.length && allDates)) {
      board.replaceChildren(node("p", t(settings.tag ? "empty" : "configure"), "empty"));
    }
    return;
  }
  const fragment = document.createDocumentFragment();
  const query = weekFilterEl.value.trim().toLocaleLowerCase(UI_LOCALE);
  for (const m of rows) {
    const fields = weekFilterFieldEl.value==="from" ? [m.sender] :
      weekFilterFieldEl.value==="subject" ? [m.subject] : [m.subject,m.sender,m.body];
    if (query && !fields.some(s => s?.toLocaleLowerCase(UI_LOCALE).includes(query))) continue;
    const entry = node("details", "");
    const summary = node("summary", "");
    summary.append(node("small",new Date(m.completedAt).toLocaleString(UI_LOCALE)),
      node("span",m.sender),node("b",m.subject || t("noSubject")));
    entry.append(summary,node("div",m.body,"body"));
    fragment.append(entry);
  }
  statusEl.textContent = t("finishedCount",[String(fragment.childNodes.length),String(rows.length)]);
  if (!fragment.childNodes.length) fragment.append(node("p",t(query ? "noMatching" : "emptyHistory"),"empty"));
  board.replaceChildren(fragment);
}

async function refresh() {
  if (!settings || (working.size && !historyView)) return;
  const current = ++generation;
  try {
    const result = historyView ? (await records.completed()).sort((a,b) => b.completedAt - a.completedAt)
                               : await actions(settings, completedKeys);
    if (current !== generation) return;
    rows = result;
    render();
  } catch (err) {
    if (current === generation) report(err.message);
  }
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(refresh, 220);
}

function switchView(completed) {
  historyView = completed;
  el("active").setAttribute("aria-pressed", String(!completed));
  el("completed").setAttribute("aria-pressed", String(completed));
  weekFilterEl.value = "";
  rows = [];
  hideMessagePreview();
  el("board").replaceChildren();
  refresh();
}

el("active").onclick = () => switchView(false);
el("completed").onclick = () => switchView(true);

el("settings").onclick = () => editSettings().catch(err => report(err.message));
el("dismiss").onclick = () => browser.storage.local.remove("moveFailure");

async function start() {
  const {tags} = await catalog();
  const saved = await browser.storage.local.get(["settings","moveFailure","columnState"]);
  restoreColumns(saved.columnState);
  warning(saved.moveFailure);
  settings = saved.settings || {tag:tags.find(tag => tag.tag.toUpperCase() === "ACTION")?.key || "",
    limitAccounts:false, accounts:[], limitFolders:false, folders:[], move:false, destination:""};
  if (!tags.some(tag => tag.key === settings.tag)) settings.tag = "";
  el("settings").disabled = false;
  for (const name of ["onNewMailReceived","onUpdated","onMoved","onCopied","onDeleted"]) {
    browser.messages[name]?.addListener(schedule);
  }
  browser.storage.onChanged.addListener(changes => {
    if (changes.moveFailure) warning(changes.moveFailure.newValue);
    if (changes.settings?.newValue) {
      settings = changes.settings.newValue;
      schedule();
    }
  });
  window.addEventListener("focus", schedule);
  await refresh();
}
start().catch(err => report(err.message));
