import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BrandEntity } from './brand.entity';
import { BrandsController, DepartmentsController } from './catalog.controller';
import { BrandsService, DepartmentsService } from './catalog.service';
import { DepartmentEntity } from './department.entity';

/** The department and brand lists that projects refer to. */
@Module({
  imports: [TypeOrmModule.forFeature([DepartmentEntity, BrandEntity])],
  controllers: [DepartmentsController, BrandsController],
  providers: [DepartmentsService, BrandsService],
})
export class CatalogModule {}
