import { apiFetch } from './auth';
import { API_BASE, handleApiResponse } from './http';
import type { DynamicMatrixRow, SocketCheckItem } from '@/types/matrix';
export interface CheckRuleApiResponse {
  mode: 'mock' | 'zabbix';
  status: 'partial' | 'incomplete' | 'accessible' | 'blocked' | 'untestable';
  socketResults: SocketCheckItem[];
  log: string;
  checkedAt: string;
}

export async function checkRuleOnBackend(row: DynamicMatrixRow): Promise<CheckRuleApiResponse> {
  const res = await apiFetch(`${API_BASE}/checker/test-rule`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sources: row.meta.sources,
      destinations: row.meta.destinations,
      ports: row.meta.ports,
    }),
  });
  return await handleApiResponse<CheckRuleApiResponse>(res);
}

function extractCleanHostPreview(rawEndpoint: string): string {
  let cleaned = rawEndpoint.trim();

  if (/^https?:\/\//i.test(cleaned)) {
    try {
      cleaned = new URL(cleaned).hostname;
    } catch {
      // ignore
    }
  }

  const cidrMatch = cleaned.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.(\d{1,3})\/\d{1,2}$/);
  if (cidrMatch) {
    const lastOctet = parseInt(cidrMatch[2], 10);
    return `${cidrMatch[1]}.${lastOctet === 0 ? 1 : lastOctet}`;
  }

  if (cleaned.includes('/')) {
    cleaned = cleaned.split('/')[0].trim();
  }

  if (cleaned.includes('-')) {
    const firstIp = cleaned.split('-')[0].trim();
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(firstIp)) {
      return firstIp;
    }
  }

  return cleaned.replace(/\.$/, '');
}

function expandPortTokenPreview(token: string): string[] {
  const clean = token.replace(/^(tcp|udp)\//i, '').trim();
  const rangeMatch = clean.match(/^(\d+)\s*[–-]\s*(\d+)$/);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    if (start > end || start < 1 || end > 65535) return [];

    const diff = end - start;
    if (diff <= 20) {
      return Array.from({ length: diff + 1 }, (_, i) => String(start + i));
    }

    const mid = Math.floor((start + end) / 2);
    return Array.from(new Set([String(start), String(mid), String(end)]));
  }
  return /^\d+$/.test(clean) ? [clean] : [];
}

export function buildAllSocketCombinations(row: DynamicMatrixRow): SocketCheckItem[] {
  const sources = row.meta.sources?.length ? row.meta.sources : ['LocalHost'];
  const destinations = row.meta.destinations?.length ? row.meta.destinations : ['Unknown'];
  const items: SocketCheckItem[] = [];

  for (const src of sources) {
    for (const dst of destinations) {
      const cleanDest = extractCleanHostPreview(dst);

      for (const portGroup of row.meta.ports || []) {
        for (const rawPort of portGroup.list || []) {
          const expandedPorts = expandPortTokenPreview(rawPort);

          for (const port of expandedPorts) {
            const zabbixKey =
              portGroup.protocol === 'UDP'
                ? `net.udp.port[${cleanDest},${port}]`
                : `net.tcp.port[${cleanDest},${port}]`;

            if (items.length >= 1000) return items;
            items.push({
              id: `${src}->${dst}:${port}/${portGroup.protocol}`,
              source: src,
              destination: dst,
              port,
              protocol: portGroup.protocol,
              zabbixKey,
              lastvalue: '0',
              lastclock: 0,
              status: 'untestable',
            });
          }
        }
      }
    }
  }

  return items;
}
