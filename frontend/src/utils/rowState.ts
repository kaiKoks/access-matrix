import type { DynamicMatrixRow, ParsedNetworkMeta } from '../types/matrix';

export function ruleKey(meta: ParsedNetworkMeta) {
  return JSON.stringify([meta.isTestable, meta.sources, meta.destinations,
    meta.ports.map(({ protocol, list }) => [protocol, list])]);
}

export function resetCheck(row: DynamicMatrixRow): DynamicMatrixRow {
  return {
    ...row, checkStatus: row.meta.isTestable ? 'idle' : 'untestable',
    socketResults: undefined, checkLog: undefined, lastCheckedAt: undefined,
    errorMessage: undefined, checkRequest: undefined, checkMode: undefined,
  };
}

export function withMeta(row: DynamicMatrixRow, meta: ParsedNetworkMeta): DynamicMatrixRow {
  const next = { ...row, meta };
  return ruleKey(row.meta) === ruleKey(meta) ? next : resetCheck(next);
}
