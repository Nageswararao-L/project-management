import { Priority, ProjectStatus, SavingsApprovalStage } from '@pm/shared';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import { BrandEntity } from '../catalog/brand.entity';
import { DepartmentEntity } from '../catalog/department.entity';
import { BaseEntity } from '../common/base.entity';
import { dateTransformer, decimalTransformer } from '../common/transformers';
import { MemberEntity } from '../members/member.entity';
import { TaskEntity } from '../tasks/task.entity';

@Entity('projects')
export class ProjectEntity extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'nvarchar', length: 20 })
  code!: string;

  @Column({ type: 'nvarchar', length: 150 })
  name!: string;

  @Column({ type: 'nvarchar', length: 'MAX', nullable: true })
  description!: string | null;

  @Index()
  @Column({ type: 'int', nullable: true })
  departmentId!: number | null;

  // NO ACTION: a department in use cannot be deleted (DepartmentsService
  // refuses with a message first).
  @ManyToOne(() => DepartmentEntity, { nullable: true, onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'departmentId' })
  department!: DepartmentEntity | null;

  // The migration makes links go with their project (CASCADE) but not with a
  // brand: a brand in use cannot be deleted. ProjectsService replaces the set.
  @ManyToMany(() => BrandEntity)
  @JoinTable({
    name: 'project_brands',
    joinColumn: { name: 'projectId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'brandId', referencedColumnName: 'id' },
  })
  brands!: BrandEntity[];

  @Index()
  @Column({
    type: 'simple-enum',
    length: 20,
    enum: ProjectStatus,
    default: ProjectStatus.NotStarted,
  })
  status!: ProjectStatus;

  @Column({
    type: 'simple-enum',
    length: 20,
    enum: Priority,
    default: Priority.Medium,
  })
  priority!: Priority;

  @Column({ type: 'date', transformer: dateTransformer })
  startDate!: string;

  @Column({ type: 'date', transformer: dateTransformer })
  endDate!: string;

  @Column({ type: 'int', nullable: true })
  managerId!: number | null;

  // NO ACTION: SQL Server rejects multiple cascade paths (members -> projects -> tasks
  // and members -> tasks), so MembersService clears references before deleting.
  @ManyToOne(() => MemberEntity, { nullable: true, onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'managerId' })
  manager!: MemberEntity | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, transformer: decimalTransformer })
  manualHoursPerMonth!: number | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, transformer: decimalTransformer })
  systemHoursPerMonth!: number | null;

  @Column({ type: 'decimal', precision: 14, scale: 2, nullable: true, transformer: decimalTransformer })
  costPerHour!: number | null;

  @Column({ type: 'decimal', precision: 14, scale: 2, nullable: true, transformer: decimalTransformer })
  systemCostPerMonth!: number | null;

  @Column({
    type: 'simple-enum',
    length: 20,
    enum: SavingsApprovalStage,
    default: SavingsApprovalStage.NotSent,
  })
  savingsStage!: SavingsApprovalStage;

  // No FK: the member who sent the savings for approval may later be deleted.
  @Column({ type: 'int', nullable: true })
  savingsSentById!: number | null;

  @Column({ type: 'datetime2', nullable: true })
  savingsSentAt!: Date | null;

  @OneToMany(() => TaskEntity, (task) => task.project)
  tasks!: TaskEntity[];
}
