import { APP_GUARD } from '@nestjs/core';
import { AccessGuard, AuthController, Identity } from './auth.js';
import { initializing } from './modules/catalog/catalog-storage.js';
import { CatalogIntegrity1797200000000 } from './modules/catalog/catalog.migration.js';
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
        host: config.get<string>('DB_HOST', 'localhost'),
        port: Number(config.get<number>('DB_PORT', 5432)),
        username: config.get<string>('DB_USERNAME', 'matrix_lan'),
        password: config.get<string>('DB_PASSWORD'),
        database: config.get<string>('DB_NAME', 'it'),
        entities: [MatrixSystemEntity, MatrixFolderEntity],
        synchronize: false,
        migrations: [CatalogIntegrity1797200000000],
        migrationsRun: true,
        migrationsTableName: 'matrix_migrations',
        manualInitialization: true,
        connectTimeoutMS: 3000,
        ssl:
          config.get('DB_SSL') === 'true'
            ? { rejectUnauthorized: true }
            : false,
      }),
      dataSourceFactory: async (options) => {
        const logger = new Logger('Database');
        const source = new DataSource(options!);
        initializing.add(source);
        const connect = async () => {
          try {
            await source.initialize();
            initializing.delete(source);
            logger.log('Каталог PostgreSQL готов');
          } catch (error) {
            logger.warn(
              `Каталог недоступен. Повтор через 10 секунд. ${error instanceof Error ? error.message : ''}`,
            );
            setTimeout(() => void connect(), 10000).unref();
          }
        };
        await connect();
        return source;
      },
    }),
    CheckerModule,
    CatalogModule,
  ],
  controllers: [AppController, AuthController],
  providers: [AppService, Identity, { provide: APP_GUARD, useClass: AccessGuard }],
})
export class AppModule {}
