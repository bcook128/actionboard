async function loadCardAttachments(jobs, renderId) {
  let next = 0;
  async function worker() {
    while (next < jobs.length && renderId === attachmentRenderId) {
      const { msg, meta } = jobs[next++];
      try {
        const attachments = await browser.messages.listAttachments(msg.id);
        if (renderId !== attachmentRenderId || !attachments.length) continue;
        const marker = document.createElement("span");
        marker.className = "attachment-marker";
        marker.textContent = `📎 ${attachments.length}`;
        marker.title = attachments.map(attachment => attachment.name || t("unnamedFile")).join("\n");
        marker.setAttribute("aria-label", t("attachmentsLabel", [String(attachments.length), marker.title]));
        marker.tabIndex = 0;
        meta.appendChild(marker);
      } catch (err) {
        if (renderId !== attachmentRenderId) continue;
        console.error("Anhänge konnten nicht geladen werden:", err);
        const marker = document.createElement("span");
        marker.className = "attachment-marker";
        marker.textContent = "📎 ?";
        marker.title = t("attachmentError") + err.message;
        meta.appendChild(marker);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, () => worker()));
}

const DAY_NAMES = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map(key => t(key));
function getMonday(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

function fmtDate(d) {
  return d.toLocaleDateString(UI_LOCALE, { day: "2-digit", month: "2-digit" });
}

function fmtTime(d) {
  return d.toLocaleTimeString(UI_LOCALE, { hour: "2-digit", minute: "2-digit" });
}

// Adresse aus "Name <mail@host>" extrahieren
function extractAddress(str) {
  const m = /<([^>]+)>/.exec(str || "");
  return (m ? m[1] : str || "").trim().toLowerCase();
}

// Anzeigename aus "Name <mail@host>"
function displayName(str) {
  if (!str) return t("unknown");
  const m = /^\s*"?([^"<]+?)"?\s*<[^>]+>/.exec(str);
  return m ? m[1].trim() : str.trim();
}


const board = el("board");
const statusEl = el("status");
const weekFilterEl = el("weekFilter");
const weekFilterFieldEl = el("weekFilterField");
const rangeEl = el("range");
let weekStart = getMonday(new Date());
let allDates = true;
let columnFilters = [];
let attachmentRenderId = 0;
const dayFilters = {};
const daySortOrders = {};
const folderSortOrders = new Map();
const collapsedFolderGroups = new Set();

function dateKey(date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
}

function messageFolderInfo(folder) {
  return {key:folderKey(folder),label:folderName(folder)};
}

function saveSettings() {
  const columnState = {dayFilters,daySortOrders,folderSortOrders:[...folderSortOrders],collapsedFolderGroups:[...collapsedFolderGroups]};
  return browser.storage.local.set({columnState}).catch(err=>report(err.message));
}

function restoreColumns(state) {
  if (!state) return;
  Object.assign(dayFilters,state.dayFilters);
  Object.assign(daySortOrders,state.daySortOrders);
  for (const [key,value] of state.folderSortOrders || []) folderSortOrders.set(key,value);
  for (const key of state.collapsedFolderGroups || []) collapsedFolderGroups.add(key);
}

function updateCount() {
  const count = columnFilters.reduce((sum,column)=>sum+column.visible,0);
  statusEl.textContent = t("remaining",[String(count),String(rows.length)]);
}

function queueDays(messages) {
  const days = new Map();
  if (!allDates) {
    for (let i=0;i<7;i++) {
      if (settings.weekdays && !settings.weekdays.includes(String(i))) continue;
      const date = new Date(weekStart);
      date.setDate(date.getDate()+i);
      days.set(dateKey(date),{date,items:[]});
    }
  }
  for (const msg of messages) {
    const date = new Date(msg.date);
    const key = dateKey(date);
    if (!days.has(key)) {
      if (!allDates) continue;
      days.set(key,{date,items:[]});
    }
    const outgoing = msg.folder.type==="sent" || msg.folder.specialUse?.includes("sent") ||
      ownAddresses.has(extractAddress(msg.author));
    days.get(key).items.push({msg,date,outgoing});
  }
  return days;
}

function renderBoard(days) {
  let building = true;
  const scroll = new Map(Array.from(board.querySelectorAll(".column"), c=>[c.dataset.date,c.lastChild.scrollTop]));
  const left = board.scrollLeft;
  const focused = document.activeElement;
  const focusedDay = focused?.classList.contains("column-filter") && focused.closest(".column").dataset.date;
  const renderId = ++attachmentRenderId;
  const attachmentJobs = [];
  board.replaceChildren();
  columnFilters = [];
  const todayStr = new Date().toDateString();
  board.style.setProperty("--visible-day-count", String(days.size || 1));
  board.classList.toggle("all-dates",allDates);
  days.forEach(({items,date:dayDate}, i) => {
    const dayName = DAY_NAMES[(dayDate.getDay()+6)%7];
    daySortOrders[i] ||= "ascending";
    const col = document.createElement("section");
    col.dataset.date = i;
    col.className = "column" + (dayDate.toDateString() === todayStr ? " today" : "");

    const head = document.createElement("div");
    head.className = "column-head";
    const heading = document.createElement("div");
    heading.className = "column-title";
    const title = document.createElement("span");
    title.textContent = `${dayName} ${fmtDate(dayDate)}`;
    const count = document.createElement("span");
    count.className = "count";
    heading.append(title, count);

    const filter = document.createElement("input");
    filter.type = "search";
    filter.className = "column-filter";
    filter.placeholder = t("filterPlaceholder");
    filter.setAttribute("aria-label", t("filterDay", [dayName]));
    filter.title = t("filterHint");
    filter.value = dayFilters[i] || "";
    head.append(heading, filter);
    const sortButton = document.createElement("button");
    sortButton.type = "button";
    sortButton.className = "column-sort";
    head.appendChild(sortButton);
    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.className = "column-reset";
    resetButton.textContent = "×";
    resetButton.title = t("clearDay");
    resetButton.setAttribute("aria-label", t("clearDayLabel", [dayName]));
    head.appendChild(resetButton);
    col.appendChild(head);

    const cards = document.createElement("div");
    cards.className = "cards";
    const searchableCards = [];
    const groups = new Map();
    const grouped = settings.folderView === "groups";
    let toggleFoldersButton;
    if (grouped) {
      head.className += " column-head-grouped";
      toggleFoldersButton = document.createElement("button");
      toggleFoldersButton.type = "button";
      toggleFoldersButton.className = "column-folders-toggle";
      head.appendChild(toggleFoldersButton);
      toggleFoldersButton.addEventListener("click", () => {
        const collapse = [...groups.values()].some(group => !group.body.hidden);
        for (const group of groups.values()) {
          group.body.hidden = collapse;
          if (collapse) collapsedFolderGroups.add(group.stateKey);
          else collapsedFolderGroups.delete(group.stateKey);
        }
        applyFilter();
        return saveSettings();
      });
    }

    for (const { msg, date, outgoing } of items) {
      const card = document.createElement("div");
      card.className = "card" + (outgoing ? " out" : "") + (msg.read === false ? " unread" : "");

      const meta = document.createElement("div");
      meta.className = "meta";
      const time = document.createElement("span");
      time.textContent = fmtTime(date);
      const dir = document.createElement("span");
      dir.textContent = outgoing ? "↑" : "↓";
      dir.title = outgoing ? t("sent") : t("received");
      dir.setAttribute("aria-label", dir.title);
      meta.append(time, dir);
      if (msg.read === false) {
        const unread = document.createElement("span");
        unread.className = "unread-marker";
        unread.textContent = "●";
        unread.title = t("unread");
        unread.setAttribute("aria-label", t("unread"));
        meta.appendChild(unread);
      }
      if (msg.flagged) {
        const star = document.createElement("span");
        star.className = "star-marker";
        star.textContent = "★";
        star.title = t("starred");
        star.setAttribute("aria-label", t("starred"));
        meta.appendChild(star);
      }

      const who = document.createElement("div");
      who.className = "who";
      const person = outgoing
        ? t("toPrefix") + ((msg.recipients && msg.recipients[0]) ? displayName(msg.recipients[0]) : t("unknown"))
        : displayName(msg.author);
      who.textContent = person;
      who.title = person;

      const subject = document.createElement("div");
      subject.className = "subject";
      subject.textContent = msg.subject || t("noSubject");
      subject.title = msg.subject || "";

      card.append(who, subject, meta);
      const folderInfo = messageFolderInfo(msg.folder);
      const done = node("button", "✓ " + t("complete"), "complete");
      done.type = "button";
      done.title = t("complete");
      done.setAttribute("aria-label", t("complete") + " · " + subject.textContent);
      done.disabled = working.has(actionKey(msg));
      done.addEventListener("click", event => {
        event.stopPropagation();
        finish(msg, done);
      });
      done.addEventListener("dblclick", event => event.stopPropagation());
      done.addEventListener("mouseenter", hideMessagePreview);
      meta.insertBefore(done, dir);
      card.tabIndex = 0;
      card.addEventListener("keydown", event => {
        if (event.target === card && event.key === "Enter") card.dispatchEvent(new Event("dblclick"));
      });
      attachmentJobs.push({ msg, meta });
      card.addEventListener("dblclick", async () => {
        hideMessagePreview();
        try {
          await browser.messageDisplay.open({ messageId: msg.id, location: "window" });
        } catch (err) {
          console.error("Mail konnte nicht geöffnet werden:", err);
          statusEl.textContent = t("openError") + err.message;
        }
      });
      attachMessagePreview(card, msg);
      let group;
      if (grouped) {
        group = groups.get(folderInfo.key);
        if (!group) {
          const stateKey = JSON.stringify([i,folderInfo.key]);
          const section = document.createElement("section");
          section.className = "mail-folder-group";
          const groupHead = document.createElement("div");
          groupHead.className = "mail-folder-head";
          const toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = "mail-folder-toggle";
          toggle.title = folderInfo.label;
          const sort = document.createElement("button");
          sort.type = "button";
          sort.className = "mail-folder-sort";
          const body = document.createElement("div");
          body.className = "mail-folder-cards";
          body.id = `folder-cards-${renderId}-${i}-${groups.size}`;
          toggle.setAttribute("aria-controls", body.id);
          body.hidden = collapsedFolderGroups.has(stateKey);
          group = { ...folderInfo, stateKey, section, toggle, sort, body, entries: [] };
          groups.set(folderInfo.key, group);
          toggle.addEventListener("click", () => {
            body.hidden = !body.hidden;
            if (body.hidden) collapsedFolderGroups.add(stateKey);
            else collapsedFolderGroups.delete(stateKey);
            hideMessagePreview();
            applyFilter();
            return saveSettings();
          });
          sort.addEventListener("click", () => {
            const current = folderSortOrders.get(stateKey) || daySortOrders[i];
            folderSortOrders.set(stateKey, current === "ascending" ? "descending" : "ascending");
            applySort();
            return saveSettings();
          });
          groupHead.append(toggle, sort);
          section.append(groupHead, body);
        }
        group.body.appendChild(card);
      } else cards.appendChild(card);
      const entry = {
        card,
        date,
        from: (msg.author || "").toLocaleLowerCase(UI_LOCALE),
        subject: (msg.subject || t("noSubject")).toLocaleLowerCase(UI_LOCALE),
        text: [msg.subject || t("noSubject"), msg.author || "", ...(msg.recipients || [])]
          .join("\n").toLocaleLowerCase(UI_LOCALE)
      };
      searchableCards.push(entry);
      if (group) group.entries.push(entry);
    }

    const empty = document.createElement("p");
    empty.className = "column-empty";
    cards.appendChild(empty);

    function applySort() {
      const descending = daySortOrders[i] === "descending";
      searchableCards.sort((a, b) => descending ? b.date - a.date : a.date - b.date);
      if (grouped) {
        for (const group of [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, UI_LOCALE) || a.key.localeCompare(b.key))) {
          const order = folderSortOrders.get(group.stateKey) || daySortOrders[i];
          group.entries.sort((a, b) => order === "descending" ? b.date - a.date : a.date - b.date);
          for (const { card } of group.entries) group.body.appendChild(card);
          group.sort.textContent = order === "descending" ? "↓" : "↑";
          const current = order === "descending" ? t("newest") : t("oldest");
          const next = order === "descending" ? t("oldest") : t("newest");
          group.sort.title = t("sortTitle", [current, next]);
          group.sort.setAttribute("aria-label", t("sortLabel", [`${dayName}: ${group.label}`, current, next]));
          cards.appendChild(group.section);
        }
      } else {
        for (const { card } of searchableCards) cards.appendChild(card);
      }
      cards.appendChild(empty);
      sortButton.textContent = descending ? "↓" : "↑";
      const current = descending ? t("newest") : t("oldest");
      const next = descending ? t("oldest") : t("newest");
      sortButton.title = t("sortTitle", [current, next]);
      sortButton.setAttribute("aria-label", t("sortLabel", [dayName, current, next]));
    }

    sortButton.addEventListener("click", () => {
      daySortOrders[i] = daySortOrders[i] === "ascending" ? "descending" : "ascending";
      if (grouped) {
        for (const group of groups.values()) folderSortOrders.set(group.stateKey, daySortOrders[i]);
      }
      applySort();
      return saveSettings();
    });
    applySort();

    function applyFilter() {
      resetButton.hidden = !filter.value;
      hideMessagePreview();
      dayFilters[i] = filter.value;
      const query = filter.value.trim().toLocaleLowerCase(UI_LOCALE);
      const weekQuery = weekFilterEl.value.trim().toLocaleLowerCase(UI_LOCALE);
      const field = weekFilterFieldEl.value;
      let visible = 0;
      for (const entry of searchableCards) {
        const { card, text } = entry;
        const weekText = field === "from" ? entry.from : field === "subject" ? entry.subject : text;
        card.hidden = !text.includes(query) || !weekText.includes(weekQuery);
        if (!card.hidden) visible++;
      }
      applyFilter.visible = visible;
      if (!building) updateCount();
      count.textContent = query || weekQuery ? `${visible} / ${items.length}` : String(items.length);
      for (const group of groups.values()) {
        const matches = group.entries.filter(entry => !entry.card.hidden).length;
        group.section.hidden = matches === 0;
        group.toggle.textContent = `${group.body.hidden ? "▸" : "▾"} ${group.label} (${query || weekQuery ? `${matches} / ${group.entries.length}` : matches})`;
        group.toggle.setAttribute("aria-expanded", String(!group.body.hidden));
      }
      if (toggleFoldersButton) {
        const anyOpen = [...groups.values()].some(group => !group.body.hidden);
        toggleFoldersButton.textContent = anyOpen ? "⌄\n⌃" : "⌃\n⌄";
        toggleFoldersButton.setAttribute("data-action", anyOpen ? "collapse" : "expand");
        toggleFoldersButton.title = anyOpen ? t("collapseDayFolders") : t("expandDayFolders");
        toggleFoldersButton.setAttribute("aria-label", `${dayName}: ${toggleFoldersButton.title}`);
        toggleFoldersButton.disabled = groups.size === 0;
      }
      empty.textContent = query || weekQuery ? t("noMatching") : t("noMessages");
      empty.hidden = visible > 0;
    }

    filter.addEventListener("input", () => {
      applyFilter();
      return saveSettings();
    });
    columnFilters.push(applyFilter);
    resetButton.addEventListener("click", () => {
      filter.value = "";
      applyFilter();
      filter.focus();
      return saveSettings();
    });
    applyFilter();

    col.appendChild(cards);
    board.appendChild(col);
    cards.scrollTop = scroll.get(i) || 0;
    if (focusedDay === i) {
      filter.focus({preventScroll:true});
      filter.setSelectionRange(focused.selectionStart,focused.selectionEnd);
    }
  });
  board.scrollLeft = left;
  building = false;
  updateCount();
  if (browser.messages.listAttachments) loadCardAttachments(attachmentJobs, renderId);
}


function showWeek(offset, base=weekStart) {
  weekStart = getMonday(base);
  weekStart.setDate(weekStart.getDate() + offset*7);
  allDates = false;
  board.scrollLeft = 0;
  if (historyView) switchView(false);
  else render();
}

el("prev").onclick = () => showWeek(-1);
el("today").onclick = () => showWeek(0,new Date());
el("next").onclick = () => showWeek(1);
rangeEl.onchange = () => {
  if (rangeEl.value) showWeek(0,new Date(rangeEl.value+"T12:00:00"));
};
el("allDates").onclick = () => {
  allDates = true;
  if (historyView) switchView(false);
  else render();
};
function filterRows() {
  el("weekFilterReset").hidden = !weekFilterEl.value;
  if (historyView) render();
  else for (const filter of columnFilters) filter();
}
weekFilterEl.oninput = weekFilterFieldEl.onchange = filterRows;
el("weekFilterReset").onclick = () => {
  weekFilterEl.value = "";
  filterRows();
  weekFilterEl.focus();
};
