function htmlPreviewText(html) {
  // Nur Text aus einem separaten Dokument lesen; niemals geparste HTML-Knoten
  // in die Erweiterungsoberfläche übernehmen (dort ausschließlich textContent).
  const parsed = new DOMParser().parseFromString(html, "text/html");
  for (const node of parsed.querySelectorAll("script, style, iframe, object, template, head")) node.remove();
  for (const node of parsed.body.querySelectorAll("br")) node.replaceWith(parsed.createTextNode("\n"));
  for (const node of parsed.body.querySelectorAll("p, div, li, tr, h1, h2, h3, h4, h5, h6")) {
    node.appendChild(parsed.createTextNode("\n"));
  }
  return parsed.body.textContent.trim();
}

function messagePreviewText(part, isRoot = true) {
  if (!part) return "";
  const disposition = part.headers && part.headers["content-disposition"];
  if (part.name || (disposition && disposition.some(value => /^attachment\b/i.test(value)))) return "";
  const type = (part.contentType || "").split(";")[0].trim().toLowerCase();
  // getFull() kann die gesamte Nachricht in eine message/rfc822-Hülle legen.
  // Nur verschachtelte Nachrichten sind Anhänge und dürfen übersprungen werden.
  if (type === "message/rfc822" && !isRoot) return "";
  if (type === "text/plain" && typeof part.body === "string") return part.body.trim();
  if (type === "text/html" && typeof part.body === "string") return htmlPreviewText(part.body);
  const parts = part.parts || [];
  if (type === "multipart/alternative") {
    const plain = parts.find(child => (child.contentType || "").split(";")[0].trim().toLowerCase() === "text/plain" && !child.name);
    const text = plain && messagePreviewText(plain, false);
    if (text) return text;
    for (const child of parts) {
      const alternative = messagePreviewText(child, false);
      if (alternative) return alternative;
    }
    return "";
  }
  return parts.map(child => messagePreviewText(child, false)).filter(Boolean).join("\n\n");
}

