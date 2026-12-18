import { observeBlock } from './rowVisibility';
import { useEffect, useRef, useState, type ReactNode } from 'react';

// Измеряем блок целиком, включая заголовки секций и многострочные ячейки.
function RowBlock({
  start,
  end,
  columns,
  render,
}: {
  start: number;
  end: number;
  columns: number;
  render: (index: number) => ReactNode;
}) {
  const ref = useRef<HTMLTableSectionElement>(null);
  const [shown, setShown] = useState(
    start === 0 || (typeof window !== 'undefined' && !('IntersectionObserver' in window))
  );
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const body = ref.current;
    if (!body || !('IntersectionObserver' in window)) return;
    const viewport = body.closest('table')?.parentElement;
    if (!viewport) return;
    const hide = (measuredHeight?: number) => {
      if (!body.isConnected || body.contains(document.activeElement)) return;
      body.removeEventListener('focusout', afterBlur);
      setHeight(measuredHeight ?? body.getBoundingClientRect().height);
      setShown(false);
    };
    let visible = false;
    const afterBlur = () =>
      queueMicrotask(() => {
        if (!visible) hide();
      });
    const stop = observeBlock(viewport, body, (entry) => {
      visible = entry.isIntersecting;
      if (visible) {
        body.removeEventListener('focusout', afterBlur);
        setShown(true);
      } else if (body.contains(document.activeElement)) {
        body.addEventListener('focusout', afterBlur);
      } else if (!body.firstElementChild?.hasAttribute('aria-hidden')) {
        hide(entry.boundingClientRect.height);
      }
    });
    return () => {
      body.removeEventListener('focusout', afterBlur);
      stop();
    };
  }, []);
  return (
    <tbody ref={ref} className="divide-y divide-rao-grey/15 text-cool-gray-1">
      {shown ? (
        Array.from({ length: end - start }, (_, i) => render(start + i))
      ) : (
        <tr aria-hidden="true">
          <td colSpan={columns} style={{ height: height || (end - start) * 50, padding: 0 }} />
        </tr>
      )}
    </tbody>
  );
}

export function VirtualRows({
  count,
  columns,
  children,
}: {
  count: number;
  columns: number;
  children: (index: number) => ReactNode;
}) {
  const size = 32;
  return Array.from({ length: Math.ceil(count / size) }, (_, i) => (
    <RowBlock
      key={i}
      start={i * size}
      end={Math.min(count, (i + 1) * size)}
      columns={columns}
      render={children}
    />
  ));
}
