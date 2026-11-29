import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../common/validation';
import { SavingsActionDto } from './savings-action.dto';

export class RejectSavingsDto extends SavingsActionDto {
  @ApiProperty({ example: 'Hours look too high', maxLength: 1000 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}
