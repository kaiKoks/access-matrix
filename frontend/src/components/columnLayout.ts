import type { DetectedColumn } from '@/types/matrix';
export function isColumnCentered(col: DetectedColumn): boolean {
  return (
    col.semanticRole === 'index' ||
    col.semanticRole === 'protocol' ||
    col.semanticRole === 'term' ||
    col.semanticRole === 'port' ||
    col.semanticRole === 'port_tcp' ||
    col.semanticRole === 'port_udp'
  );
}
