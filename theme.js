const scheme = matchMedia("(prefers-color-scheme: dark)");
let themeVersion = 0;
let studioStyle = {};
let studioPort;
const studioId = "theme-studio@bradcookit.com";

function color(value) {
  if (Array.isArray(value)) value = "rgba(" + [...value.slice(0,3), value[3] ?? 1].join(",") + ")";
  return value && CSS.supports("color",value) ? value : null;
}

function brightness(value) {
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.fillStyle = value;
  ctx.fillRect(0,0,1,1);
  const [r,g,b,a] = ctx.getImageData(0,0,1,1).data;
  return a ? (r*299+g*587+b*114)/1000 : scheme.matches ? 0 : 255;
}

function contrast(bg, preferred) {
  const level = brightness(bg);
  return preferred && Math.abs(level-brightness(preferred)) >= 100 ?
    preferred : level < 130 ? "#fff" : "#15171b";
}

function applyPalette(colors) {
  const pick = (...keys) => keys.map(k => color(colors[k])).find(Boolean);
  const background = pick("sidebar","frame","toolbar") || (scheme.matches ? "#191b21" : "#eef1f5");
  const dark = brightness(background) < 130;
  const toolbar = pick("toolbar","frame") || background;
  const card = pick("popup","toolbar_field","toolbar") || (dark ? "#2b2e36" : "#fff");
  const heading = pick("tab_selected","toolbar") || card;
  const text = contrast(background, pick("sidebar_text","tab_background_text","toolbar_text"));
  const cardText = contrast(card,pick("popup_text","toolbar_field_text","toolbar_text") || text);
  const accent = pick("sidebar_highlight","toolbar_field_highlight","tab_line") || (dark ? "#9ddac6" : "#196957");
  const border = pick("sidebar_border","toolbar_field_border","popup_border") || (dark ? "#505561" : "#cbd1da");
  const button = pick("toolbar_field","popup") || card;
  const palette = {
    "board-bg":background, "toolbar-bg":toolbar, "toolbar-text":contrast(toolbar,pick("toolbar_text")),
    "column-bg":"color-mix(in srgb, var(--ab-text) 4%, var(--ab-board-bg))",
    "column-header-bg":heading, "column-header-text":contrast(heading,pick("tab_text","toolbar_text")),
    "card-bg":card, "card-text":cardText, "card-border":pick("popup_border") || border,
    "card-hover-bg":"color-mix(in srgb, var(--ab-accent) 9%, var(--ab-card-bg))",
    text, "text-muted":"color-mix(in srgb, var(--ab-card-text) 78%, var(--ab-card-bg))",
    border,
    "complete-border":pick("popup_border","toolbar_field_border") || border,
    "field-border":pick("toolbar_field_border","popup_border") || border,
    "nav-border":pick("toolbar_vertical_separator","toolbar_field_border","popup_border") || border,
    "button-bg":button, "button-text":contrast(button,pick("toolbar_field_text") || cardText),
    "button-hover-bg":pick("button_background_hover") || "color-mix(in srgb, var(--ab-accent) 14%, var(--ab-button-bg))",
    accent, "accent-text":contrast(accent,pick("sidebar_highlight_text","toolbar_field_highlight_text")),
    focus:pick("toolbar_field_border_focus") || accent
  };
  const style = document.documentElement.style;
  applyStudio(palette, style);
  // Thunderbird uses sidebar_border for the separator beside the Spaces bar.
  // Keep this separate from Studio's general ActionBoard border override.
  style.setProperty("--ab-sidebar-divider", pick("sidebar_border") || border);
  style.colorScheme = brightness(palette["board-bg"]) < 130 ? "dark" : "light";
  for (const [key,value] of Object.entries(palette)) style.setProperty("--ab-"+key, value);
  document.getElementById("boardIcon").href = brightness(palette["column-header-bg"])<130 ? "checkList-dark.svg" : "checkList-light.svg";
}

async function themeChanged() {
  const version = ++themeVersion;
  let palette = {};
  try {
    const win = await browser.windows.getCurrent();
    palette = (await browser.theme.getCurrent(win.id)).colors || {};
  } catch (err) { console.warn(err); }
  if (version === themeVersion) applyPalette(palette);
}
applyPalette({});
scheme.addEventListener("change", themeChanged);
browser.theme?.onUpdated?.addListener(themeChanged);
themeChanged();

function applyStudio(palette, style) {
  const colors = studioStyle.colors || {};
  const custom = new Set();
  for (const key of Object.keys(palette)) {
    if (typeof colors[key] === "string" && /^#[0-9a-f]{6}$/i.test(colors[key])) {
      palette[key] = colors[key];
      custom.add(key);
    }
  }
  for (const [bg,fg] of [["board-bg","text"],["toolbar-bg","toolbar-text"],
    ["column-header-bg","column-header-text"],["card-bg","card-text"],
    ["button-bg","button-text"],["accent","accent-text"]]) {
    if (custom.has(bg) && !custom.has(fg)) palette[fg] = contrast(palette[bg],palette[fg]);
  }
  const {family,size} = studioStyle.font || {};
  style.removeProperty("--ab-font-family");
  style.removeProperty("--ab-font-size");
  if (typeof family === "string" && /^[\p{L}\p{M}\p{N} ._-]{1,100}$/u.test(family)) {
    style.setProperty("--ab-font-family", JSON.stringify(family));
  }
  if (Number.isInteger(size) && size >= 8 && size <= 48) style.setProperty("--ab-font-size", size+"px");
}

function connectStudio() {
  if (studioPort) return;
  try {
    const port = browser.runtime.connect(studioId, {name:"actionboard-style-v1"});
    studioPort = port;
    port.onMessage.addListener(message => {
      if (port !== studioPort) return;
      studioStyle = message || {};
      themeChanged();
    });
    port.onDisconnect.addListener(() => {
      if (port !== studioPort) return;
      studioPort = null;
      studioStyle = {};
      themeChanged();
    });
  } catch {
    studioPort = null;
    studioStyle = {};
    themeChanged();
  }
}

browser.runtime.onMessageExternal?.addListener((message,sender) => {
  if (sender.id === studioId && message?.type === "studio-ready") connectStudio();
});
window.addEventListener("focus",connectStudio);
connectStudio();
