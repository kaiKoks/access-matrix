import { vi } from 'vitest';
import { CheckerService, summarize } from './checker.service.js';
import { ZabbixApiService } from './zabbix-api.service.js';
import type { SocketCheckItem } from '../../common/dto/check-rule.dto.js';

const item = (status: SocketCheckItem['status']) =>
  ({ status }) as SocketCheckItem;
const open = item('accessible'),
  closed = item('blocked'),
  unknown = item('untestable');
const host = {
  hostid: '1',
  interfaceid: '1',
  host: 'test',
  available: '1',
  interfaceError: '',
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('различает частичные, неполные и полные результаты', () => {
  expect(summarize([open, closed])).toBe('partial');
  expect(summarize([open, unknown])).toBe('incomplete');
  expect(summarize([open], true)).toBe('incomplete');
  expect(summarize([unknown])).toBe('untestable');
  expect(summarize([closed])).toBe('blocked');
  expect(summarize([open])).toBe('accessible');
});

it('не включает демонстрационный режим автоматически или в production', () => {
  const checker = new CheckerService(new ZabbixApiService());
  vi.stubEnv('CHECKER_MODE', 'typo');
  expect(() => checker.mode).toThrow();
  vi.stubEnv('CHECKER_MODE', 'mock');
  vi.stubEnv('NODE_ENV', 'production');
  expect(() => checker.mode).toThrow();
});

it('отклоняет неверный порт до обращения к API', async () => {
  vi.stubEnv('CHECKER_MODE', 'mock');
  const checker = new CheckerService(new ZabbixApiService());
  await expect(
    checker.checkRule({
      sources: ['a'],
      destinations: ['b'],
      ports: [{ list: ['65536'], protocol: 'TCP' }],
    }),
  ).rejects.toMatchObject({ status: 400 });
});

it('не использует старое значение после запроса обновления', async () => {
  vi.useFakeTimers();
  const api = new ZabbixApiService();
  const old = {
    itemid: '1',
    key_: 'test',
    lastvalue: '1',
    lastclock: '100',
    state: '0',
  };
  vi.spyOn(api, 'rpcCall').mockResolvedValue([old]);
  const result = api.ensureAndPollItems(host, [{ key: 'test', type: 0 }]);
  await vi.runAllTimersAsync();
  expect((await result).get('test')).toMatchObject({
    lastclock: '0',
    lastvalue: '',
  });
});

it.each(['Unknown metric net.udp.port', 'Unsupported item key.'])(
  'объясняет недоступность UDP при ошибке %s', async (error) => {
  vi.stubEnv('CHECKER_MODE', 'zabbix');
  const api = new ZabbixApiService();
  vi.spyOn(api, 'resolveSourceTarget').mockResolvedValue({
    hostInfo: host,
    reason: '',
  });
  vi.spyOn(api, 'ensureAndPollItems').mockImplementation(
    async (_, specs) =>
      new Map([
        [
          specs[0].key,
          {
            itemid: '1',
            key_: specs[0].key,
            state: '1',
            error,
            lastvalue: '1',
            lastclock: '100',
          },
        ],
      ]),
  );
  const result = await new CheckerService(api).checkRule({
    sources: ['a'],
    destinations: ['b'],
    ports: [{ list: ['53'], protocol: 'UDP' }],
  });
  expect(result.status).toBe('untestable');
  expect(result.socketResults[0]).toMatchObject({
    skipReason: 'На агенте недоступен ключ UDP net.udp.port',
    diagnostic: error,
    executor: { host: host.host },
  });
});

it.each(['192.0.2.0/24', '192.0.2.1-192.0.2.254'])(
  'выбирает доступный интерфейс внутри %s',
  async (source) => {
    const api = new ZabbixApiService();
    const outside = { type: 1, main: 1, available: '1', ip: '198.51.100.1', interfaceid: '1' };
    const inside = { ...outside, main: 0, ip: '192.0.2.5', interfaceid: '2' };
    vi.spyOn(api, 'rpcCall').mockResolvedValue([
      { host: 'first', interfaces: [outside, { ...inside, available: '2' }] },
      { host: 'second', interfaces: [outside, inside] },
    ]);
    const result = await api.resolveSourceTarget(source);
    expect(result.hostInfo).toMatchObject({ host: 'second', interfaceid: '2' });
  },
);

it('объясняет пропуск узлов в подсети', async () => {
  const api = new ZabbixApiService();
  vi.spyOn(api, 'rpcCall').mockResolvedValue(['0', '2'].map(available => ({
    host: 'test', interfaces: [{ ip: '192.0.2.1', type: 1, available }],
  })));
  const result = await api.resolveSourceTarget('192.0.2.0/24');
  expect(result.hostInfo).toBeNull();
  expect(result.reason).toContain('Недоступны: 1, статус неизвестен: 1');
});
