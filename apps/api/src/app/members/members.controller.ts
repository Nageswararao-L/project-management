import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CanManage, CurrentUser, PortfolioOnly } from '../auth/decorators';
import { CreateMemberDto, UpdateMemberDto } from './dto/member.dto';
import { MemberEntity } from './member.entity';
import { MembersService } from './members.service';

@ApiTags('Team members')
@ApiBearerAuth()
@CanManage()
@Controller('members')
export class MembersController {
  constructor(private readonly service: MembersService) {}

  // Finance Managers and CEOs need the list too (filters, names).
  @PortfolioOnly()
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Post()
  create(@Body() dto: CreateMemberDto, @CurrentUser() user: MemberEntity) {
    return this.service.create(dto, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateMemberDto,
    @CurrentUser() user: MemberEntity,
  ) {
    return this.service.update(id, dto, user);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: MemberEntity,
  ) {
    return this.service.remove(id, user);
  }
}
