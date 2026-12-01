import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CanManage, CurrentUser, PortfolioOnly } from '../auth/decorators';
import { MemberEntity } from '../members/member.entity';
import { RejectSavingsDto } from './dto/reject-savings.dto';
import { SavingsActionDto } from './dto/savings-action.dto';
import { SavingsService } from './savings.service';

@ApiTags('Savings')
@ApiBearerAuth()
@Controller('projects/:id/savings')
export class SavingsController {
  constructor(private readonly service: SavingsService) {}

  @CanManage()
  @Post('send')
  @HttpCode(200)
  send(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SavingsActionDto,
    @CurrentUser() user: MemberEntity,
  ) {
    return this.service.send(id, user, dto.stage);
  }

  @PortfolioOnly()
  @Post('approve')
  @HttpCode(200)
  approve(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SavingsActionDto,
    @CurrentUser() user: MemberEntity,
  ) {
    return this.service.approve(id, user, dto.stage);
  }

  @PortfolioOnly()
  @Post('reject')
  @HttpCode(200)
  reject(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectSavingsDto,
    @CurrentUser() user: MemberEntity,
  ) {
    return this.service.reject(id, dto.reason, user, dto.stage);
  }

  @PortfolioOnly()
  @Get('history')
  history(@Param('id', ParseIntPipe) id: number) {
    return this.service.history(id);
  }
}
