import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  Priority,
  ProjectHealth,
  ProjectInput,
  ProjectStatus,
  SavingsApprovalStage,
} from '@pm/shared';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  IsIsoDate,
  MaxTwoDecimals,
  ToArray,
  Trim,
} from '../../common/validation';

/** Largest values the `decimal(10,2)` hours and `decimal(14,2)` money columns hold. */
const MAX_HOURS = 99999999.99;
const MAX_MONEY = 999999999999.99;

/** No `code`: the API generates it on create (`PRJ-<year>-<number>`) and it never changes. */
export class CreateProjectDto implements ProjectInput {
  @ApiProperty({ example: 'CRM Revamp' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'The department the project is done for; null clears it',
  })
  @IsOptional()
  @IsInt()
  departmentId?: number | null;

  @ApiPropertyOptional({
    type: [Number],
    description:
      'The brands the project serves. Replaces the whole set; duplicates are ignored.',
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  brandIds?: number[];

  @ApiProperty({ enum: ProjectStatus })
  @IsEnum(ProjectStatus)
  status!: ProjectStatus;

  @ApiProperty({ enum: Priority })
  @IsEnum(Priority)
  priority!: Priority;

  @ApiProperty({ example: '2026-01-05' })
  @IsIsoDate()
  startDate!: string;

  @ApiProperty({ example: '2026-03-31' })
  @IsIsoDate()
  endDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  managerId?: number | null;

  @ApiPropertyOptional({
    example: 120,
    nullable: true,
    description: 'Hours per month the work takes by hand',
  })
  @IsOptional()
  @IsNumber()
  @MaxTwoDecimals()
  @Min(0)
  @Max(MAX_HOURS)
  manualHoursPerMonth?: number | null;

  @ApiPropertyOptional({
    example: 20,
    nullable: true,
    description: 'Hours per month the work still takes with the system',
  })
  @IsOptional()
  @IsNumber()
  @MaxTwoDecimals()
  @Min(0)
  @Max(MAX_HOURS)
  systemHoursPerMonth?: number | null;

  @ApiPropertyOptional({
    example: 50,
    nullable: true,
    description: 'USD cost of one hour of staff time',
  })
  @IsOptional()
  @IsNumber()
  @MaxTwoDecimals()
  @Min(0)
  @Max(MAX_MONEY)
  costPerHour?: number | null;

  @ApiPropertyOptional({
    example: 0,
    nullable: true,
    description: 'USD running cost of the system per month (blank counts as 0)',
  })
  @IsOptional()
  @IsNumber()
  @MaxTwoDecimals()
  @Min(0)
  @Max(MAX_MONEY)
  systemCostPerMonth?: number | null;
}

export class UpdateProjectDto extends PartialType(CreateProjectDto) {}

export class ProjectQueryDto {
  @ApiPropertyOptional({
    description: 'Search code, name, department or brand',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: ProjectStatus, isArray: true })
  @IsOptional()
  @ToArray()
  @IsEnum(ProjectStatus, { each: true })
  status?: ProjectStatus[];

  @ApiPropertyOptional({ enum: Priority, isArray: true })
  @IsOptional()
  @ToArray()
  @IsEnum(Priority, { each: true })
  priority?: Priority[];

  @ApiPropertyOptional({ enum: ProjectHealth, isArray: true })
  @IsOptional()
  @ToArray()
  @IsEnum(ProjectHealth, { each: true })
  health?: ProjectHealth[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  managerId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  departmentId?: number;

  @ApiPropertyOptional({
    description: 'Projects that serve this brand (all their brands are listed)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  brandId?: number;

  @ApiPropertyOptional({
    enum: SavingsApprovalStage,
    isArray: true,
    description: 'Savings approval stages (ignored for Users)',
  })
  @IsOptional()
  @ToArray()
  @IsEnum(SavingsApprovalStage, { each: true })
  approvalStage?: SavingsApprovalStage[];

  @ApiPropertyOptional({
    description:
      'Only projects whose savings the signed-in member can approve or reject now (ignored for Users)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  waitingForMe?: boolean;
}
