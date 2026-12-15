import { BadGatewayException, Logger } from '@nestjs/common';

export class ZabbixClient {
  private readonly logger = new Logger(ZabbixClient.name);
  private get apiUrl(): string {
    return (process.env.ZABBIX_API_URL || '').trim();
  }

  private get apiToken(): string {
    return (process.env.ZABBIX_API_TOKEN || '').trim();
  }

  private fail(message: string): never {
    this.logger.error(message);
    throw new BadGatewayException(message);
  }

  async rpcCall<T>(
    method: string,
    params: Record<string, any> | any[],
    id = 1,
  ): Promise<T> {
    if (!this.apiUrl) {
      this.fail('Не задан ZABBIX_API_URL в файле backend/.env');
    }
    if (!this.apiToken) {
      this.fail('Не задан ZABBIX_API_TOKEN в файле backend/.env');
    }

    const sendRequest = async (useBearerHeader: boolean) => {
      const payload: Record<string, any> = {
        jsonrpc: '2.0',
        method,
        params,
        id,
      };

      const headers: Record<string, string> = {
        'Content-Type': 'application/json-rpc',
      };

      if (useBearerHeader) {
        headers['Authorization'] = `Bearer ${this.apiToken}`;
      } else {
        payload.auth = this.apiToken;
      }

      let response: Response;
      try {
        response = await fetch(this.apiUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        });
      } catch (err: any) {
        const cause = err.cause
          ? ` [${err.cause.code || err.cause.message || ''}]`
          : '';
        this.fail(
          `Сетевая ошибка при обращении к Zabbix API (${this.apiUrl}): ${err.message}${cause}`,
        );
      }

      if (!response.ok) {
        this.fail(
          `Zabbix веб-сервер вернул HTTP ${response.status} (${response.statusText}) по адресу ${this.apiUrl}`,
        );
      }

      try {
        return await response.json();
      } catch {
        this.fail(
          'Zabbix вернул HTML вместо JSON. Убедитесь, что ZABBIX_API_URL заканчивается на /api_jsonrpc.php',
        );
      }
    };

    let data = await sendRequest(false);

    if (
      data.error &&
      /unexpected parameter\s*["']?auth["']?/i.test(
        `${data.error.message} ${data.error.data || ''}`,
      )
    ) {
      data = await sendRequest(true);
    }

    if (data.error) {
      this.fail(
        `Ошибка Zabbix API [${method}] [${data.error.code}]: ${data.error.message} — ${data.error.data || ''}`,
      );
    }

    return data.result as T;
  }
}
