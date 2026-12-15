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
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && body.contains(document.activeElement)) return;
        if (!entry.isIntersecting) setHeight(entry.boundingClientRect.height);
        setShown(entry.isIntersecting);
      },
      { root: viewport, rootMargin: '700px 0px' }
    );
    observer.observe(body);
    return () => observer.disconnect();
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
