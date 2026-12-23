// Client coordinates include CSS zoom. CSS offsets and element layout sizes don't.
export function pageZoom() {
  if (typeof document === 'undefined' || !document.body) return 1;
  return document.body.currentCSSZoom || Number(getComputedStyle(document.body).zoom) || 1;
}

export function pageRect(element: Element) {
  const rect = element.getBoundingClientRect();
  const zoom = pageZoom();
  return zoom === 1 ? rect : new DOMRect(rect.x / zoom, rect.y / zoom, rect.width / zoom, rect.height / zoom);
}

export function pageViewport() {
  const zoom = pageZoom();
  return { width: window.innerWidth / zoom, height: window.innerHeight / zoom };
}
