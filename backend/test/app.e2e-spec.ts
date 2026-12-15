import { FoldersService } from '../src/modules/catalog/folders.service.js';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppController } from '../src/app.controller.js';
import { DataSource } from 'typeorm';
import { CatalogController } from '../src/modules/catalog/catalog.controller.js';
import { CatalogService } from '../src/modules/catalog/catalog.service.js';
import { AppService } from '../src/app.service.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AppController, CatalogController],
      providers: [
        FoldersService,
        AppService,
        CatalogService,
        { provide: DataSource, useValue: { isInitialized: false } },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('distinguishes process health from an unavailable catalog', async () => {
    await request(app.getHttpServer())
      .get('/api/health')
      .expect(200, { status: 'ok' });
    await request(app.getHttpServer()).get('/api/catalog').expect(503);
    await request(app.getHttpServer()).get('/api/catalog/folders').expect(503);
  });

  it('rejects invalid matrix data before storage', async () => {
    await request(app.getHttpServer())
      .post('/api/catalog')
      .send([])
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/catalog')
      .send({ name: 'test', sheets: [] })
      .expect(400);
  });

  afterEach(async () => {
    await app.close();
  });
});
