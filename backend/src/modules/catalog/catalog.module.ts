import { FoldersService } from './folders.service.js';
import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

@Module({
  controllers: [CatalogController],
  providers: [FoldersService, CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
