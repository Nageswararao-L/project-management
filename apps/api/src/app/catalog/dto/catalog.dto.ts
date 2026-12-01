import { ApiProperty } from '@nestjs/swagger';
import { CatalogInput } from '@pm/shared';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../common/validation';

/** Body of POST and PATCH for departments and brands. */
export class CatalogDto implements CatalogInput {
  @ApiProperty({ example: 'Merchandising', maxLength: 150 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;
}
