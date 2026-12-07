import { Module, Logger } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { CheckerModule } from './modules/checker/checker.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { MatrixSystemEntity } from './modules/catalog/entities/matrix-system.entity.js';
import { MatrixFolderEntity } from './modules/catalog/entities/matrix-folder.entity.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService): TypeOrmModuleOptions => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', '10.194.222.31'),
        port: Number(config.get<number>('DB_PORT', 5432)),
        username: config.get<string>('DB_USERNAME', 'matrix_lan'),
        password: config.get<string>('DB_PASSWORD'),
        database: config.get<string>('DB_NAME', 'it'),
        entities: [MatrixSystemEntity, MatrixFolderEntity],
        synchronize: true,
        connectTimeoutMS: 3000,
        retryAttempts: 0, // Отключаем блокирующие ретраи NestJS
        ssl:
          config.get<string>('DB_SSL', 'false') === 'true'
            ? { rejectUnauthorized: false }
            : false,
      }),
      dataSourceFactory: async (options) => {
        const logger = new Logger('Database');
        const dataSource = new DataSource(options!);

        // Фоновая функция с бесконечными ретраями
        const connectWithRetry = async () => {
          while (!dataSource.isInitialized) {
            try {
              await dataSource.driver?.disconnect().catch(() => {});
              await dataSource.initialize();
              logger.log(
                'Успешное подключение к PostgreSQL! Автономный режим отключен.',
              );
              break;
            } catch (error) {
              const msg =
                error instanceof Error ? error.message : String(error);
              logger.warn(
                `БД недоступна (${msg}). Повторная попытка через 10 сек...`,
              );
              await new Promise((resolve) => setTimeout(resolve, 10000));
            }
          }
        };

        // Пробуем подключиться первый раз при старте (не дольше connectTimeoutMS)
        try {
          await dataSource.initialize();
          logger.log('Успешное подключение к PostgreSQL при старте');
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          logger.warn(
            `БД недоступна при старте (${msg}). Запуск в автономном режиме с фоновым переподключением.`,
          );
          // Запускаем бесконечный цикл в фоне (БЕЗ await, чтобы не тормозить старт приложения)
          void connectWithRetry();
        }

        return dataSource;
      },
    }),
    CheckerModule,
    CatalogModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
