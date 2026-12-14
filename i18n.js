const UI_LOCALE = browser.i18n.getUILanguage().toLowerCase().startsWith("de") ? "de-DE" : "en-US";

function t(key, substitutions = []) {
  return browser.i18n.getMessage(key, substitutions);
}

function localizeDocument() {
  document.documentElement.lang = UI_LOCALE;
  for (const element of document.querySelectorAll("[data-i18n]")) {
    element.textContent = t(element.dataset.i18n);
  }
  for (const attribute of ["title", "placeholder", "aria-label"]) {
    for (const element of document.querySelectorAll(`[data-i18n-${attribute}]`)) {
      element.setAttribute(attribute, t(element.getAttribute(`data-i18n-${attribute}`)));
    }
  }
}

if (typeof document !== "undefined") localizeDocument();