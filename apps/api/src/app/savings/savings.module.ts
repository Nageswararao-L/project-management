import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectsModule } from '../projects/projects.module';
import { SavingsApprovalEventEntity } from './savings-approval-event.entity';
import { SavingsController } from './savings.controller';
import { SavingsService } from './savings.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([SavingsApprovalEventEntity]),
    ProjectsModule,
  ],
  controllers: [SavingsController],
  providers: [SavingsService],
})
export class SavingsModule {}
