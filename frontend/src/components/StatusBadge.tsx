import React from 'react';
import type { NetworkCheckStatus, SocketCheckItem } from '@/types/matrix';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  Clock,
  Ban,
  AlertTriangle,
} from 'lucide-react';

interface StatusBadgeProps {
  status: NetworkCheckStatus;
  reason?: string;
  errorMessage?: string;
  socketResults?: SocketCheckItem[];
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  reason,
  errorMessage,
  socketResults,
}) => {
  const total = socketResults?.length ?? 0;
  const open = socketResults?.filter((s) => s.status === 'accessible').length ?? 0;
  const closed = socketResults?.filter((s) => s.status === 'blocked').length ?? 0;
  const label = `Доступно ${open}/${total}`;
  let displayStatus = status;
  if (status !== 'checking' && status !== 'error') {
    if (!total || open + closed === 0) displayStatus = 'untestable';
    else if (status === 'incomplete') displayStatus = 'incomplete';
    else if (open === total) displayStatus = 'accessible';
    else if (closed === total) displayStatus = 'blocked';
    else displayStatus = 'partial';
  }

  switch (displayStatus) {
    case 'checking':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap bg-brand-cyan/20 text-brand-sky border border-brand-cyan/40">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Проверка...
        </span>
      );

    case 'incomplete':
    case 'partial':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-yellow/20 px-2.5 py-1 text-xs text-brand-yellow">
          <AlertTriangle className="w-3.5 h-3.5" />
          {label}
        </span>
      );
    case 'accessible':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap bg-brand-green/20 text-brand-lightgreen border border-brand-green/40">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {label}
        </span>
      );

    case 'blocked':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap bg-brand-red/20 text-brand-red border border-brand-red/40">
          <XCircle className="w-3.5 h-3.5" />
          {label}
        </span>
      );

    case 'error':
      return (
        <span
          title={errorMessage || 'Ошибка запроса к Zabbix API'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap bg-brand-yellow/20 text-brand-yellow border border-brand-yellow/40 cursor-help"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Ошибка API
        </span>
      );

    case 'untestable':
      return (
        <span
          title={reason || 'Автоматическая проверка недоступна'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap bg-cool-gray-10/50 text-rao-grey border border-rao-grey/20 cursor-help"
        >
          <Ban className="w-3.5 h-3.5" />
          Нет данных
        </span>
      );

    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap bg-cool-gray-10/30 text-cool-gray-4 border border-rao-grey/20">
          <Clock className="w-3.5 h-3.5" />
          Нет данных
        </span>
      );
  }
};
