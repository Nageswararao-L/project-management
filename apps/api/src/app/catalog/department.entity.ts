import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../common/base.entity';

/** A client department a project is done for (e.g. Merchandising). */
@Entity('departments')
export class DepartmentEntity extends BaseEntity {
  /** Unique ignoring upper/lower case (the database collation is case-insensitive). */
  @Index({ unique: true })
  @Column({ type: 'nvarchar', length: 150 })
  name!: string;
}
