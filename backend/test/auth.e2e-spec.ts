import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import request from 'supertest';
import { vi } from 'vitest';
import { AccessGuard, AuthController, Identity } from '../src/auth.js';
import { CatalogController } from '../src/modules/catalog/catalog.controller.js';
import { CatalogService } from '../src/modules/catalog/catalog.service.js';
import { FoldersService } from '../src/modules/catalog/folders.service.js';
import { CheckerController } from '../src/modules/checker/checker.controller.js';
import { CheckerService } from '../src/modules/checker/checker.service.js';

describe('Доступ по токену Keycloak', () => {
  let app: INestApplication;
  let issuer: string;
  const keys = createServer();
  const pair = generateKeyPair('RS256');

  beforeAll(async () => {
    const jwk = await exportJWK((await pair).publicKey);
    keys.on('request', (_, res) => res.end(JSON.stringify({ keys: [jwk] })));
    await new Promise<void>(resolve => keys.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + (keys.address() as AddressInfo).port;
    issuer = url + '/realms/test';
    vi.stubEnv('KEYCLOAK_URL', url);
    vi.stubEnv('KEYCLOAK_REALM', 'test');
    const module = await Test.createTestingModule({
      controllers: [AuthController, CatalogController, CheckerController],
      providers: [
        Identity, { provide: APP_GUARD, useClass: AccessGuard },
        { provide: CatalogService, useValue: { getAllSystems: () => [], saveSystem: () => ({}) } },
        { provide: FoldersService, useValue: {} },
        { provide: CheckerService, useValue: { checkRule: () => ({}) } },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    keys.close();
    vi.unstubAllEnvs();
  });

  async function bearer(role: string, extra = {}) {
    const token = await new SignJWT({
      sub: '1', iss: issuer, aud: 'access-matrix-backend', azp: 'access-matrix-frontend',
      typ: 'Bearer', resource_access: { 'access-matrix-backend': { roles: [role] } },
      exp: Math.floor(Date.now() / 1000) + 60, ...extra,
    }).setProtectedHeader({ alg: 'RS256' }).setIssuedAt().sign((await pair).privateKey);
    return 'Bearer ' + token;
  }

  it('публикует только настройки входа без токена', async () => {
    const api = request(app.getHttpServer());
    await api.get('/api/auth/config').expect(200);
    await api.get('/api/catalog').expect(401);
    await api.post('/api/checker/test-rule').expect(401);
    await api.get('/api/auth/me').set('Authorization', 'Bearer bad').expect(401);
  });

  it.each([{ aud: 'other' }, { iss: 'other' }, { azp: 'other' }, { exp: 1 }, { typ: 'ID' }])(
    'отклоняет неверные поля %j', async extra => {
      await request(app.getHttpServer()).get('/api/auth/me')
        .set('Authorization', await bearer('admin', extra)).expect(401);
    },
  );

  it.each([
    ['viewer', 200, 403, 403], ['operator', 200, 201, 403],
    ['admin', 200, 201, 201], ['unknown', 403, 403, 403],
  ] as const)('проверяет права %s', async (role, read, check, write) => {
    const api = request(app.getHttpServer());
    const auth = await bearer(role);
    await api.get('/api/catalog').set('Authorization', auth).expect(read);
    await api.post('/api/checker/test-rule').set('Authorization', auth).send({}).expect(check);
    await api.post('/api/catalog').set('Authorization', auth).send({}).expect(write);
  });
});
