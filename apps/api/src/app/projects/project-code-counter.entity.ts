import { Column, Entity, PrimaryColumn } from 'typeorm';

/** The last project number handed out in a year (`PRJ-<year>-<number>`). */
@Entity('project_code_counters')
export class ProjectCodeCounterEntity {
  @PrimaryColumn({ type: 'int' })
  year!: number;

  @Column({ type: 'int' })
  lastNumber!: number;
}
