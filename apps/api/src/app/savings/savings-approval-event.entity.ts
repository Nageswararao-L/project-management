import { SavingsApprovalAction } from '@pm/shared';
import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../common/base.entity';
import { decimalTransformer } from '../common/transformers';
import { ProjectEntity } from '../projects/project.entity';

/** One row of a project's savings approval history. */
@Entity('savings_approval_events')
export class SavingsApprovalEventEntity extends BaseEntity {
  @Index()
  @Column({ type: 'int' })
  projectId!: number;

  @ManyToOne(() => ProjectEntity, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project!: ProjectEntity;

  @Column({ type: 'simple-enum', length: 20, enum: SavingsApprovalAction })
  action!: SavingsApprovalAction;

  @Column({ type: 'int', nullable: true })
  step!: number | null;

  // No FK: history keeps the name after a member is deleted, the id is cleared.
  @Column({ type: 'int', nullable: true })
  memberId!: number | null;

  @Column({ type: 'nvarchar', length: 150 })
  memberName!: string;

  @Column({ type: 'nvarchar', length: 1000, nullable: true })
  comment!: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, transformer: decimalTransformer })
  manualHoursPerMonth!: number | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true, transformer: decimalTransformer })
  systemHoursPerMonth!: number | null;

  @Column({ type: 'decimal', precision: 14, scale: 2, nullable: true, transformer: decimalTransformer })
  costPerHour!: number | null;

  @Column({ type: 'decimal', precision: 14, scale: 2, nullable: true, transformer: decimalTransformer })
  systemCostPerMonth!: number | null;
}
