type Listener = (entry: IntersectionObserverEntry) => void;

interface Viewport {
  observer: IntersectionObserver;
  listeners: Map<Element, Listener>;
}

const viewports = new WeakMap<Element, Viewport>();

export function observeBlock(root: Element, body: Element, listener: Listener) {
  let viewport = viewports.get(root);
  if (!viewport) {
    const listeners = new Map<Element, Listener>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) listeners.get(entry.target)?.(entry);
      },
      { root, rootMargin: '700px 0px' }
    );
    viewport = { observer, listeners };
    viewports.set(root, viewport);
  }

  const { observer, listeners } = viewport;
  listeners.set(body, listener);
  observer.observe(body);
  return () => {
    if (listeners.get(body) !== listener) return;
    listeners.delete(body);
    observer.unobserve(body);
    if (!listeners.size) {
      observer.disconnect();
      viewports.delete(root);
    }
  };
}
