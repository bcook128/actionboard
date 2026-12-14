const previewEl = document.getElementById("messagePreview");
const previewSubjectEl = document.getElementById("previewSubject");
const previewFromEl = document.getElementById("previewFrom");
const previewBodyEl = document.getElementById("previewBody");
let previewTimer;
let previewCloseTimer;
let previewRequest = 0;
let previewCard = null;

function hideMessagePreview() {
  clearTimeout(previewTimer);
  clearTimeout(previewCloseTimer);
  previewRequest++;
  previewCard = null;
  previewEl.hidden = true;
  previewBodyEl.textContent = "";
}

function schedulePreviewClose() {
  clearTimeout(previewTimer);
  clearTimeout(previewCloseTimer);
  previewCloseTimer = setTimeout(hideMessagePreview, 200);
}

function positionMessagePreview(card) {
  const rect = card.getBoundingClientRect();
  const width = previewEl.offsetWidth;
  const height = previewEl.offsetHeight;
  const right = rect.right + 8;
  const left = right + width <= window.innerWidth - 12 ? right : rect.left - width - 8;
  previewEl.style.left = `${Math.max(12, Math.min(left, window.innerWidth - width - 12))}px`;
  previewEl.style.top = `${Math.max(12, Math.min(rect.top, window.innerHeight - height - 12))}px`;
}

async function showMessagePreview(card, msg) {
  const request = ++previewRequest;
  previewSubjectEl.textContent = msg.subject || t("noSubject");
  previewFromEl.textContent = t("fromPrefix") + (msg.author || t("unknown"));
  previewBodyEl.textContent = t("loadingMessage");
  previewEl.hidden = false;
  positionMessagePreview(card);
  try {
    const full = await browser.messages.getFull(msg.id);
    if (request !== previewRequest || previewCard !== card) return;
    const text = messagePreviewText(full);
    previewBodyEl.textContent = text || (full.decryptionStatus === "fail"
      ? t("decryptionError")
      : t("noBody"));
    positionMessagePreview(card);
  } catch (err) {
    if (request !== previewRequest || previewCard !== card) return;
    console.error("Nachrichtenvorschau konnte nicht geladen werden:", err);
    previewBodyEl.textContent = t("previewError") + err.message;
  }
}

function attachMessagePreview(card, msg) {
  function startPreview() {
    hideMessagePreview();
    previewCard = card;
    previewTimer = setTimeout(() => showMessagePreview(card, msg), 1000);
  }
  function isAttachment(target) {
    return Boolean(target && target.closest && target.closest(".attachment-marker"));
  }
  card.addEventListener("mouseenter", startPreview);
  // mouseenter der Karte feuert auch beim direkten Eintritt auf die Büroklammer.
  // Deshalb zusätzlich die tatsächlichen Ziele der übergeleiteten Hover-Events prüfen.
  card.addEventListener("mouseover", event => {
    if (isAttachment(event.target)) hideMessagePreview();
  });
  card.addEventListener("mouseout", event => {
    if (isAttachment(event.target) && event.relatedTarget &&
        card.contains(event.relatedTarget) && !isAttachment(event.relatedTarget)) {
      startPreview();
    }
  });
  card.addEventListener("mouseleave", event => {
    if (event.relatedTarget && previewEl.contains(event.relatedTarget)) {
      clearTimeout(previewTimer);
      return;
    }
    schedulePreviewClose();
  });
}

previewEl.addEventListener("mouseenter", () => clearTimeout(previewCloseTimer));
previewEl.addEventListener("mouseleave", schedulePreviewClose);
document.getElementById("previewClose").addEventListener("click", hideMessagePreview);
document.addEventListener("keydown", event => {
  if (event.key === "Escape") hideMessagePreview();
});
window.addEventListener("resize", hideMessagePreview);
window.addEventListener("blur", hideMessagePreview);
document.getElementById("board").addEventListener("scroll", hideMessagePreview, true);