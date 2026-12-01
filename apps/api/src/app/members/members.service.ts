import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  canAssignRole,
  canEditMember,
  Member,
  MemberWithWorkload,
  TaskStatus,
  toIsoDate,
  USER_ROLE_LABELS,
  UserRole,
} from '@pm/shared';
import { DataSource, Not, Repository } from 'typeorm';
import { hashPassword } from '../auth/password';
import { ProjectEntity } from '../projects/project.entity';
import { SavingsApprovalEventEntity } from '../savings/savings-approval-event.entity';
import { TaskEntity } from '../tasks/task.entity';
import { CreateMemberDto, UpdateMemberDto } from './dto/member.dto';
import { MemberEntity } from './member.entity';

/** Savings approvals get stuck without an active member in each of these roles. */
const ROLES_THAT_MUST_STAY_FILLED: UserRole[] = [
  UserRole.FinanceManager,
  UserRole.Ceo,
];

/** Public JSON shape of a member (never includes the password hash). */
export function toMemberJson(m: MemberEntity): Member {
  return {
    id: m.id,
    name: m.name,
    email: m.email,
    jobTitle: m.jobTitle,
    role: m.role,
    isActive: m.isActive,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

@Injectable()
export class MembersService {
  constructor(
    @InjectRepository(MemberEntity)
    private readonly members: Repository<MemberEntity>,
    private readonly dataSource: DataSource,
  ) {}

  /** Members with workload; pass `memberId` to get only that member. */
  async findAll(memberId?: number): Promise<MemberWithWorkload[]> {
    const today = toIsoDate(new Date());
    const qb = this.members
      .createQueryBuilder('m')
      .select('m.id', 'id')
      .addSelect(
        'CASE WHEN m.passwordHash IS NULL THEN 0 ELSE 1 END',
        'hasLogin',
      )
      .addSelect(
        (sub) =>
          sub
            .select('COUNT(*)')
            .from(TaskEntity, 't')
            .where('t.assigneeId = m.id')
            .andWhere('t.status <> :done'),
        'openTasks',
      )
      .addSelect(
        (sub) =>
          sub
            .select('COUNT(*)')
            .from(TaskEntity, 't')
            .where('t.assigneeId = m.id')
            .andWhere('t.status <> :done')
            .andWhere('t.dueDate < :today'),
        'overdueTasks',
      )
      .addSelect(
        (sub) =>
          sub
            .select('COUNT(*)')
            .from(ProjectEntity, 'p')
            .where('p.managerId = m.id'),
        'managedProjects',
      )
      .setParameters({ done: TaskStatus.Done, today });
    if (memberId) qb.where('m.id = :memberId', { memberId });
    const rows = await qb.getRawMany<{
      id: number;
      hasLogin: number;
      openTasks: number;
      overdueTasks: number;
      managedProjects: number;
    }>();
    const stats = new Map(rows.map((r) => [r.id, r]));
    const members = await this.members.find({
      where: memberId ? { id: memberId } : {},
      order: { name: 'ASC' },
    });
    return members.map((m) => ({
      ...toMemberJson(m),
      hasLogin: Number(stats.get(m.id)?.hasLogin ?? 0) === 1,
      openTasks: Number(stats.get(m.id)?.openTasks ?? 0),
      overdueTasks: Number(stats.get(m.id)?.overdueTasks ?? 0),
      managedProjects: Number(stats.get(m.id)?.managedProjects ?? 0),
    }));
  }

  async findOne(id: number): Promise<MemberEntity> {
    const member = await this.members.findOneBy({ id });
    if (!member) throw new NotFoundException(`Team member #${id} not found`);
    return member;
  }

  async create(dto: CreateMemberDto, actor: MemberEntity): Promise<Member> {
    const role = dto.role ?? UserRole.User;
    this.assertCanAssign(actor, role);
    await this.assertEmailFree(dto.email);
    const { password, ...fields } = dto;
    const member = this.members.create({
      ...fields,
      jobTitle: fields.jobTitle || null,
      role,
      passwordHash: password ? await hashPassword(password) : null,
    });
    return toMemberJson(await this.members.save(member));
  }

  async update(
    id: number,
    dto: UpdateMemberDto,
    actor: MemberEntity,
  ): Promise<Member> {
    const member = await this.findOne(id);
    this.assertCanEdit(actor, member);
    if (dto.role) this.assertCanAssign(actor, dto.role);
    const roleChanges = !!dto.role && dto.role !== member.role;
    if (id === actor.id) {
      if (roleChanges) {
        throw new BadRequestException('You cannot change your own role.');
      }
      if (dto.isActive === false) {
        throw new BadRequestException('You cannot deactivate your own account');
      }
    }
    if (roleChanges || dto.isActive === false) {
      await this.assertNotLastActiveInRole(member);
    }
    if (dto.email && dto.email !== member.email) {
      await this.assertEmailFree(dto.email);
    }
    const { password, ...fields } = dto;
    Object.assign(member, fields);
    if (password) member.passwordHash = await hashPassword(password);
    return toMemberJson(await this.members.save(member));
  }

  async remove(id: number, actor: MemberEntity): Promise<void> {
    if (id === actor.id) {
      throw new BadRequestException('You cannot delete your own account');
    }
    const member = await this.findOne(id);
    this.assertCanEdit(actor, member);
    await this.assertNotLastActiveInRole(member);
    await this.dataSource.transaction(async (em) => {
      await em.update(TaskEntity, { assigneeId: id }, { assigneeId: null });
      await em.update(ProjectEntity, { managerId: id }, { managerId: null });
      // No foreign keys on these two: clear them so no id points at a deleted member.
      await em.update(
        ProjectEntity,
        { savingsSentById: id },
        { savingsSentById: null },
      );
      await em.update(
        SavingsApprovalEventEntity,
        { memberId: id },
        { memberId: null },
      );
      await em.delete(MemberEntity, { id });
    });
  }

  private assertCanAssign(actor: MemberEntity, role: UserRole) {
    if (!canAssignRole(actor.role, role)) {
      throw new ForbiddenException(
        'Only an Admin can give the Admin, Finance Manager or CEO role.',
      );
    }
  }

  private assertCanEdit(actor: MemberEntity, member: MemberEntity) {
    if (!canEditMember(actor.role, member.role)) {
      throw new ForbiddenException(
        'Only an Admin can change Admin, Finance Manager or CEO accounts.',
      );
    }
  }

  /** Call before deactivating, deleting or changing the role of `member`. */
  private async assertNotLastActiveInRole(member: MemberEntity) {
    if (
      !member.isActive ||
      !ROLES_THAT_MUST_STAY_FILLED.includes(member.role)
    ) {
      return;
    }
    const othersInRole = await this.members.existsBy({
      role: member.role,
      isActive: true,
      id: Not(member.id),
    });
    if (!othersInRole) {
      throw new BadRequestException(
        `This is the only active ${USER_ROLE_LABELS[member.role]}. Add another one first.`,
      );
    }
  }

  private async assertEmailFree(email: string) {
    if (await this.members.existsBy({ email })) {
      throw new ConflictException(
        `A team member with email ${email} already exists`,
      );
    }
  }
}
