import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Разрешаем запросы с фронтенда
  app.enableCors({
    origin:
      process.env.CORS_ORIGINS?.split(',').map((value) => value.trim()) ??
      (process.env.NODE_ENV === 'production'
        ? false
        : ['http://localhost:5173', 'http://127.0.0.1:5173']),
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
  });

  // Увеличиваем встроенный лимит тела запроса NestJS до 50 МБ
  app.useBodyParser('json', { limit: '50mb' });
  app.useBodyParser('urlencoded', { limit: '50mb', extended: true });

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`=== Бэкенд успешно запущен на http://localhost:${port} ===`);
}

void bootstrap();
