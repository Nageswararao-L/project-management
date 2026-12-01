import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../common/base.entity';

/** A brand a project serves (e.g. Adidas); projects link to brands through `project_brands`. */
@Entity('brands')
export class BrandEntity extends BaseEntity {
  /** Unique ignoring upper/lower case (the database collation is case-insensitive). */
  @Index({ unique: true })
  @Column({ type: 'nvarchar', length: 150 })
  name!: string;
}
