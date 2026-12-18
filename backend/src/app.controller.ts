import { Access } from './auth.js';
import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('api/health')
  @Access('public')
  health() {
    return { status: 'ok' };
  }

  @Get()
  @Access('public')
  getHello(): string {
    return this.appService.getHello();
  }
}
