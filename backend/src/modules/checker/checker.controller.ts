import { Access } from '../../auth.js';
import { Body, Controller, Get, Post } from '@nestjs/common';
import { CheckerService } from './checker.service.js';
import {
  CheckRuleRequestDto,
  CheckRuleResponseDto,
} from '../../common/dto/check-rule.dto.js';

@Controller('api/checker')
export class CheckerController {
  constructor(private readonly checkerService: CheckerService) {}

  // Для проверки в браузере по адресу http://localhost:3000/api/checker/test-rule
  @Get('test-rule')
  @Access('operator')
  healthCheck() {
    return {
      ok: true,
      mode: this.checkerService.mode,
      message: 'Эндпоинт /api/checker/test-rule работает',
    };
  }

  @Post('test-rule')
  @Access('operator')
  async testRule(
    @Body() dto: CheckRuleRequestDto,
  ): Promise<CheckRuleResponseDto> {
    return this.checkerService.checkRule(dto);
  }
}
