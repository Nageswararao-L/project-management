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
import { CanManage } from '../auth/decorators';
import {
  BrandsService,
  CatalogService,
  DepartmentsService,
} from './catalog.service';
import { CatalogDto } from './dto/catalog.dto';

/**
 * Every signed-in member can read the list (projects show the names);
 * only Admins and Managers change it.
 */
abstract class CatalogController {
  protected constructor(private readonly service: CatalogService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @CanManage()
  @Post()
  create(@Body() dto: CatalogDto) {
    return this.service.create(dto);
  }

  @CanManage()
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: CatalogDto) {
    return this.service.update(id, dto);
  }

  @CanManage()
  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}

@ApiTags('Departments')
@ApiBearerAuth()
@Controller('departments')
export class DepartmentsController extends CatalogController {
  constructor(service: DepartmentsService) {
    super(service);
  }
}

@ApiTags('Brands')
@ApiBearerAuth()
@Controller('brands')
export class BrandsController extends CatalogController {
  constructor(service: BrandsService) {
    super(service);
  }
}
