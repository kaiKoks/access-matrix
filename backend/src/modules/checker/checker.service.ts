import {
  Injectable,
  BadGatewayException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import {
  ZabbixApiService,
  ItemSpec,
  ResolvedSourceTarget,
  ZabbixItemResult,
} from './zabbix-api.service.js';
import {
  CheckRuleRequestDto,
  CheckRuleResponseDto,
  SocketCheckItem,
} from '../../common/dto/check-rule.dto.js';

interface ExpandedPort {
  port: string;
  rangeNote?: string;
}

interface RawCombination {
  id: string;
  source: string;
  destination: string;
  cleanDestHost: string;
  port: string;
  rangeNote?: string;
  protocol: 'TCP' | 'UDP';
  zabbixKey: string;
  zabbixItemType: number;
}

const checkTime = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Barnaul',
  timeStyle: 'medium',
});

@Injectable()
export class CheckerService {
  private readonly logger = new Logger(CheckerService.name);

  constructor(private readonly zabbixApi: ZabbixApiService) {}

  private failGateway(message: string): never {
    this.logger.error(message);
    throw new BadGatewayException(message);
  }

  private failBadRequest(message: string): never {
    this.logger.error(message);
    throw new BadRequestException(message);
  }

  private extractCleanHost(rawEndpoint: string): string {
    let cleaned = rawEndpoint.trim();

    if (/^https?:\/\//i.test(cleaned)) {
      try {
        cleaned = new URL(cleaned).hostname;
      } catch {
        // ignore
      }
    }

    const cidrMatch = cleaned.match(
      /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.(\d{1,3})\/\d{1,2}$/,
    );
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

  private expandPortToken(token: string): ExpandedPort[] {
    const clean = token.replace(/^(tcp|udp)\//i, '').trim();
    const rangeMatch = clean.match(/^(\d+)\s*[–-]\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (start > end || start < 1 || end > 65535) {
        return [];
      }

      const diff = end - start;
      if (diff <= 20) {
        return Array.from({ length: diff + 1 }, (_, i) => ({
          port: String(start + i),
        }));
      }

      const mid = Math.floor((start + end) / 2);
      const boundaryPorts = Array.from(new Set([start, mid, end]));
      return boundaryPorts.map((p) => ({
        port: String(p),
        rangeNote: `контрольная точка диапазона ${start}-${end}`,
      }));
    }

    return /^\d+$/.test(clean) && Number(clean) >= 1 && Number(clean) <= 65535
      ? [{ port: clean }]
      : [];
  }

  private buildCombinations(dto: CheckRuleRequestDto): RawCombination[] {
    const sources = dto.sources?.length ? dto.sources : ['LocalHost'];
    const destinations = dto.destinations?.length
      ? dto.destinations
      : ['Unknown'];
    const defaultAgentType = Number(process.env.ZABBIX_ITEM_TYPE || 0);
    const combinations: RawCombination[] = [];

    for (const src of sources) {
      for (const dst of destinations) {
        const cleanDestHost = this.extractCleanHost(dst);

        for (const portGroup of dto.ports || []) {
          for (const rawPort of portGroup.list || []) {
            const expanded = this.expandPortToken(rawPort);

            for (const { port, rangeNote } of expanded) {
              const zabbixKey =
                portGroup.protocol === 'UDP'
                  ? `net.udp.port[${cleanDestHost},${port}]`
                  : `net.tcp.port[${cleanDestHost},${port}]`;

              combinations.push({
                id: `${src}->${dst}:${port}/${portGroup.protocol}`,
                source: src,
                destination: dst,
                cleanDestHost,
                port,
                rangeNote,
                protocol: portGroup.protocol,
                zabbixKey,
                zabbixItemType: defaultAgentType,
              });
            }
          }
        }
      }
    }

    return combinations;
  }

  get mode(): 'mock' | 'zabbix' {
    const mode = process.env.CHECKER_MODE?.trim().toLowerCase();
    if (
      mode === 'zabbix' ||
      (mode === 'mock' && process.env.NODE_ENV !== 'production')
    )
      return mode;
    throw new Error(
      'Необходимо явно задать CHECKER_MODE. В production разрешён только zabbix',
    );
  }

  onModuleInit() {
    if (
      this.mode === 'zabbix' &&
      (!process.env.ZABBIX_API_TOKEN?.trim() ||
        !process.env.ZABBIX_API_URL?.trim())
    ) {
      throw new Error('Не заданы параметры подключения Zabbix');
    }
  }

  async checkRule(dto: CheckRuleRequestDto): Promise<CheckRuleResponseDto> {
    try {
      const mode = this.mode;
      const validEndpoints = (list: unknown) =>
        Array.isArray(list) &&
        list.length > 0 &&
        list.length <= 256 &&
        list.every(
          (v) =>
            typeof v === 'string' &&
            v.trim() &&
            v.length <= 512 &&
            !/[[\],\r\n]/.test(v),
        );
      if (
        !validEndpoints(dto?.sources) ||
        !validEndpoints(dto?.destinations) ||
        !Array.isArray(dto.ports) ||
        !dto.ports.length ||
        dto.ports.length > 256
      ) {
        this.failBadRequest('Некорректные адреса или порты');
      }
      let count = 0;
      for (const group of dto.ports) {
        if (
          !group ||
          !['TCP', 'UDP'].includes(group.protocol) ||
          !Array.isArray(group.list) ||
          !group.list.length
        )
          this.failBadRequest('Некорректный протокол или список портов');
        for (const token of group.list) {
          const size =
            typeof token === 'string' && token.length <= 32
              ? this.expandPortToken(token).length
              : 0;
          if (!size)
            this.failBadRequest('Порт должен быть в диапазоне от 1 до 65535');
          count += size;
          if (count * dto.sources.length * dto.destinations.length > 1000)
            this.failBadRequest('Слишком много сочетаний в одном правиле');
        }
      }
      const combinations = this.buildCombinations(dto);

      if (combinations.length === 0) {
        this.failBadRequest(
          'В правиле не найдено корректных IP и портов для проверки',
        );
      }

      if (mode === 'zabbix') {
        return await this.checkViaZabbixApi(combinations);
      }

      return await this.checkViaMock(combinations);
    } catch (err: any) {
      if (!(
        err instanceof BadGatewayException || err instanceof BadRequestException
      )) {
        this.logger.error(
          `Непредвиденная ошибка при проверке правила: ${err?.message || err}`,
        );
      }
      throw err;
    }
  }

  private async checkViaZabbixApi(
    combinations: RawCombination[],
  ): Promise<CheckRuleResponseDto> {
    const sourceTargets = new Map<string, ResolvedSourceTarget>();
    for (const combo of combinations) {
      if (!sourceTargets.has(combo.source)) {
        const resolved = await this.zabbixApi.resolveSourceTarget(combo.source);
        sourceTargets.set(combo.source, resolved);
      }
    }

    const specsByHostId = new Map<
      string,
      { target: ResolvedSourceTarget; specs: ItemSpec[] }
    >();
    for (const combo of combinations) {
      const target = sourceTargets.get(combo.source)!;
      if (!target.hostInfo) continue;

      const entry = specsByHostId.get(target.hostInfo.hostid) || {
        target,
        specs: [],
      };
      entry.specs.push({ key: combo.zabbixKey, type: combo.zabbixItemType });
      specsByHostId.set(target.hostInfo.hostid, entry);
    }

    const polledByHostId = new Map<string, Map<string, ZabbixItemResult>>();
    for (const [hostId, { target, specs }] of specsByHostId.entries()) {
      const itemsMap = await this.zabbixApi.ensureAndPollItems(
        target.hostInfo!,
        specs,
      );
      polledByHostId.set(hostId, itemsMap);
    }

    const socketResults: SocketCheckItem[] = [];
    const logLines: string[] = [
      `[${checkTime.format()}] Zabbix API JSON-RPC 2.0 (Проверка Source -> Destination)`,
      `Всего проверяемых связок: ${combinations.length}`,
      `------------------------------------------------------------`,
    ];

    for (const combo of combinations) {
      const destWithPort = combo.destination.endsWith(`:${combo.port}`)
        ? combo.destination
        : `${combo.destination}:${combo.port}`;
      const rangeSuffix = combo.rangeNote ? ` [${combo.rangeNote}]` : '';
      const target = sourceTargets.get(combo.source)!;

      if (!target.hostInfo) {
        socketResults.push({
          id: combo.id,
          source: combo.source,
          destination: combo.destination,
          port: combo.port,
          protocol: combo.protocol,
          zabbixKey: combo.zabbixKey,
          lastvalue: '0',
          lastclock: 0,
          status: 'untestable',
          diagnostic: target.reason,
          skipReason: 'Не найден доступный агент Zabbix для источника',
        });

        logLines.push(
          `[${combo.protocol}] ${combo.source} -> ${destWithPort}${rangeSuffix}\n` +
            `  НЕПРОВЕРЯЕМО: ${target.reason}`,
        );
        continue;
      }

      const itemsMap = polledByHostId.get(target.hostInfo.hostid)!;
      const normalizedLookupKey = combo.zabbixKey.replace(/\s+/g, '');
      const foundItem = itemsMap.get(normalizedLookupKey);

      if (!foundItem) {
        this.failGateway(
          `Элемент данных "${combo.zabbixKey}" не найден на узле "${target.hostInfo.host}"`,
        );
      }

      const isUnsupported = foundItem.state === '1';

      const lastclockNum = parseInt(foundItem.lastclock, 10) || 0;
      const isPending =
        !isUnsupported &&
        (lastclockNum <= 0 || !['0', '1'].includes(foundItem.lastvalue));
      const isOpen =
        !isUnsupported && !isPending && foundItem.lastvalue === '1';
      const lastvalue: '1' | '0' = isOpen ? '1' : '0';

      socketResults.push({
        id: combo.id,
        source: combo.source,
        destination: combo.destination,
        port: combo.port,
        protocol: combo.protocol,
        zabbixKey: combo.zabbixKey,
        lastvalue,
        diagnostic: isUnsupported ? foundItem.error : undefined,
        executor: { host: target.hostInfo.host, ip: target.hostInfo.ip },
        skipReason: isUnsupported
          ? combo.protocol === 'UDP' && /unknown metric.*net\.udp\.port|unsupported item key/i.test(foundItem.error ?? '')
            ? 'На агенте недоступен ключ UDP net.udp.port'
            : 'Агент не поддерживает ключ проверки'
          : isPending
            ? 'Нет свежего результата от агента'
            : undefined,
        lastclock: isUnsupported || isPending ? 0 : lastclockNum,
        status:
          isUnsupported || isPending
            ? 'untestable'
            : isOpen
              ? 'accessible'
              : 'blocked',
      });

      const statusNote = isUnsupported
        ? `НЕ ПОДДЕРЖИВАЕТСЯ АГЕНТОМ (${foundItem.error || 'unsupported key'})`
        : isPending
          ? `Нет свежего результата для ${target.hostInfo.host}`
          : `lastvalue: "${foundItem.lastvalue || 'пусто'}" | lastclock: ${checkTime.format(lastclockNum * 1000)}`;

      logLines.push(
        `[${combo.protocol}] ${combo.source} -> ${destWithPort}${rangeSuffix}\n` +
          `  Исполнитель: ${target.reason}\n` +
          `  key_: "${combo.zabbixKey}" | ${statusNote}`,
      );
    }

    return {
      mode: 'zabbix',
      status: summarize(
        socketResults,
        combinations.some((c) => !!c.rangeNote),
      ),
      socketResults,
      log: logLines.join('\n'),
      checkedAt: checkTime.format(),
    };
  }

  private async checkViaMock(
    combinations: RawCombination[],
  ): Promise<CheckRuleResponseDto> {
    await new Promise((r) => setTimeout(r, 200 + Math.random() * 250));

    const nowUnix = Math.floor(Date.now() / 1000);
    const socketResults: SocketCheckItem[] = [];
    const logLines: string[] = [
      `[${checkTime.format()}] РЕЖИМ ЭМУЛЯЦИИ (MOCK)`,
      `Проверено связок (IP × Порт): ${combinations.length}`,
      `------------------------------------------------------------`,
    ];

    for (const combo of combinations) {
      const isOpen = Math.random() > 0.2;
      const lastvalue: '1' | '0' = isOpen ? '1' : '0';
      const lastclock = nowUnix - Math.floor(2 + Math.random() * 40);

      socketResults.push({
        id: combo.id,
        source: combo.source,
        destination: combo.destination,
        port: combo.port,
        protocol: combo.protocol,
        zabbixKey: combo.zabbixKey,
        lastvalue,
        lastclock,
        status: isOpen ? 'accessible' : 'blocked',
      });

      const destWithPort = combo.destination.endsWith(`:${combo.port}`)
        ? combo.destination
        : `${combo.destination}:${combo.port}`;

      logLines.push(
        `[${combo.protocol}] ${combo.source} -> ${destWithPort} (IP: ${combo.cleanDestHost})\n` +
          `  key_: "${combo.zabbixKey}" | lastvalue: "${lastvalue}" | lastclock: ${checkTime.format(lastclock * 1000)}`,
      );
    }

    return {
      mode: 'mock',
      status: summarize(
        socketResults,
        combinations.some((c) => !!c.rangeNote),
      ),
      socketResults,
      log: logLines.join('\n'),
      checkedAt: checkTime.format(),
    };
  }
}

export function summarize(
  items: SocketCheckItem[],
  sampled = false,
): CheckRuleResponseDto['status'] {
  if (items.every((item) => item.status === 'untestable')) return 'untestable';
  if (sampled || items.some((item) => item.status === 'untestable'))
    return 'incomplete';
  if (items.every((item) => item.status === 'accessible')) return 'accessible';
  return items.some((item) => item.status === 'accessible')
    ? 'partial'
    : 'blocked';
}
