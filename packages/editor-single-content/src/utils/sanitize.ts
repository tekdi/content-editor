/**
 * Allow-list HTML sanitizer for the rich-text description. Content read from the API is
 * inserted into a live contentEditable, where e.g. `<img onerror>` would run — so anything
 * outside this list (tags, attributes, non-http links) is dropped before insertion.
 */
const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'P', 'BR', 'DIV', 'SPAN', 'A']);
const SAFE_HREF = /^(https?:|mailto:)/i;

function cleanNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.textContent ?? '');
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const el = node as Element;
  const children = Array.from(el.childNodes)
    .map((c) => cleanNode(c, doc))
    .filter((c): c is Node => c !== null);

  if (!ALLOWED_TAGS.has(el.tagName)) {
    // Drop the tag but keep its text (e.g. <font>, <h1>) — except script-like containers.
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE'].includes(el.tagName)) return null;
    const frag = doc.createDocumentFragment();
    children.forEach((c) => frag.appendChild(c));
    return frag;
  }

  const out = doc.createElement(el.tagName.toLowerCase());
  if (el.tagName === 'A') {
    const href = el.getAttribute('href') ?? '';
    if (SAFE_HREF.test(href.trim())) {
      out.setAttribute('href', href.trim());
      out.setAttribute('target', '_blank');
      out.setAttribute('rel', 'noopener noreferrer');
    }
  }
  children.forEach((c) => out.appendChild(c));
  return out;
}

export function sanitizeHtml(html: string): string {
  if (!html) return '';
  // DOMParser documents are inert: nothing in them loads or executes.
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const container = document.createElement('div');
  Array.from(parsed.body.childNodes).forEach((n) => {
    const cleaned = cleanNode(n, document);
    if (cleaned) container.appendChild(cleaned);
  });
  return container.innerHTML;
}

/** Plain text of an HTML string — used for "is it empty?" checks. */
export function htmlToText(html: string): string {
  if (!html) return '';
  return new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? '';
}
