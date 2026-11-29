import { ApiPropertyOptional } from '@nestjs/swagger';
import { SavingsApprovalStage } from '@pm/shared';
import { IsEnum, IsOptional } from 'class-validator';

/** Body of send and approve; reject adds a reason. */
export class SavingsActionDto {
  @ApiPropertyOptional({
    enum: SavingsApprovalStage,
    description:
      'The stage the client displayed. When the savings have moved on since, the request gets 409.',
  })
  @IsOptional()
  @IsEnum(SavingsApprovalStage)
  stage?: SavingsApprovalStage;
}
