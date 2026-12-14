// Thunderbird übernimmt das Öffnen und Aktivieren des Board-Tabs im eigenen Space.
const spaceColorScheme = typeof window !== "undefined"
  ? window.matchMedia("(prefers-color-scheme: dark)")
  : null;
let spaceIconRequest = 0;

function spaceColorBrightness(color) {
  if (!color) return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = Array.isArray(color)
    ? `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${color.length > 3 ? color[3] : 1})`
    : color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
  return alpha ? (red * 299 + green * 587 + blue * 114) / 1000 : null;
}

async function boardSpaceIcons() {
  let dark = Boolean(spaceColorScheme && spaceColorScheme.matches);
  try {
    if (browser.theme && browser.theme.getCurrent) {
      const theme = await browser.theme.getCurrent();
      const colors = theme.colors || {};
      const background = spaceColorBrightness(colors.sidebar || colors.frame || colors.toolbar);
      const foreground = spaceColorBrightness(colors.sidebar_text || colors.tab_background_text || colors.toolbar_text);
      if (background !== null) dark = background < 128;
      else if (foreground !== null) dark = foreground >= 128;
    }
  } catch (err) {
    console.error("Spaces-Icon: Theme konnte nicht gelesen werden:", err);
  }
  const icon = dark ? "checkList-dark.svg" : "checkList-light.svg";
  // Alle Slots explizit setzen: Die CSS-Auswahl der Spaces-Leiste kann sich
  // vom Farbschema der Erweiterungsseite bzw. des Tabs unterscheiden.
  return {
    defaultIcons: icon,
    themeIcons: [
      { light: icon, dark: icon, size: 16 },
      { light: icon, dark: icon, size: 32 }
    ]
  };
}

async function updateBoardSpaceIcon() {
  const request = ++spaceIconRequest;
  const icons = await boardSpaceIcons();
  if (request !== spaceIconRequest) return;
  try {
    await browser.spacesToolbar.updateButton("actionboard", icons);
  } catch (err) {
    console.error("Spaces-Icon konnte nicht aktualisiert werden:", err);
  }
}

async function registerBoardSpace() {
  try {
    await browser.spacesToolbar.addButton("actionboard", {
      title: t("spaceTitle"),
      ...await boardSpaceIcons(),
      url: browser.runtime.getURL("board.html")
    });
    if (spaceColorScheme) spaceColorScheme.addEventListener("change", updateBoardSpaceIcon);
    if (browser.theme && browser.theme.onUpdated) {
      browser.theme.onUpdated.addListener(updateBoardSpaceIcon);
    }
  } catch (err) {
    console.error(t("spaceError"), err);
  }
}

registerBoardSpace();
browser.runtime.onMessage.addListener(request => {
  if (request.type !== "complete") return;
  return complete(request.id, request.settings).then(result => {
    if (result.done && request.settings.move) {
      // Return the committed result to the UI without waiting for filing.
      setTimeout(async () => {
        try {
          await moveAfterCompletion(request.id, request.settings.destination);
        } catch (error) {
          console.error(error);
          await browser.storage.local.set({moveFailure:{subject:request.subject, time:Date.now()}});
        }
      }, 0);
    }
    return result;
  });
});
