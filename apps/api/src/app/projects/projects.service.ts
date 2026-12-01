import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ApprovalActor,
  canSeeSavings,
  canViewPortfolio,
  computeProjectHealth,
  computeSavings,
  formatProjectCode,
  parseProjectCode,
  Project,
  ProjectSavingsInfo,
  ProjectStats,
  ProjectStatus,
  SAVINGS_FIGURE_KEYS,
  SavingsApprovalAction,
  SavingsApprovalStage,
  SavingsFigures,
  savingsFiguresEqual,
  TaskStatus,
  toIsoDate,
  whyCannotDecide,
  whyCannotDeleteProject,
} from '@pm/shared';
import { Brackets, DataSource, EntityManager, In, Repository } from 'typeorm';
import { BrandEntity } from '../catalog/brand.entity';
import { DepartmentEntity } from '../catalog/department.entity';
import { assertDateRange } from '../common/validation';
import { MemberEntity } from '../members/member.entity';
import { toMemberJson } from '../members/members.service';
import { SavingsApprovalEventEntity } from '../savings/savings-approval-event.entity';
import { TaskEntity } from '../tasks/task.entity';
import {
  CreateProjectDto,
  ProjectQueryDto,
  UpdateProjectDto,
} from './dto/project.dto';
import { ProjectCodeCounterEntity } from './project-code-counter.entity';
import { ProjectEntity } from './project.entity';

type RawTaskStats = {
  projectId: number;
  taskCount: number;
  completedTaskCount: number;
  overdueTaskCount: number;
  progress: number | null;
};

export const SAVINGS_CONFLICT_MESSAGE =
  'Someone else just acted on these savings — reload the page.';

/** A move of a project's savings to another stage, and the history row that records it. */
export interface SavingsStageChange {
  to: SavingsApprovalStage;
  action: SavingsApprovalAction;
  step?: number | null;
  comment?: string | null;
  /** The figures to record; the project's current figures when left out. */
  figures?: SavingsFigures;
}

/** The four savings figures of a project, DTO or history row. */
export function savingsFigures(source: SavingsFigures): SavingsFigures {
  return {
    manualHoursPerMonth: source.manualHoursPerMonth,
    systemHoursPerMonth: source.systemHoursPerMonth,
    costPerHour: source.costPerHour,
    systemCostPerMonth: source.systemCostPerMonth,
  };
}

/** A figure left out of the DTO keeps its value; null clears it. */
function mergeFigures(
  current: SavingsFigures,
  dto: Partial<SavingsFigures>,
): SavingsFigures {
  const merged = { ...current };
  for (const key of SAVINGS_FIGURE_KEYS) {
    const value = dto[key];
    if (value !== undefined) merged[key] = value;
  }
  return merged;
}

export function toSavingsJson(
  p: ProjectEntity,
  hasHistory: boolean,
): ProjectSavingsInfo {
  const figures = savingsFigures(p);
  return {
    ...figures,
    stage: p.savingsStage,
    sentById: p.savingsSentById,
    sentAt: p.savingsSentAt ? p.savingsSentAt.toISOString() : null,
    hasHistory,
    calc: computeSavings(figures),
  };
}

/**
 * Whether the project's savings wait for the viewer's decision ("waiting for me").
 * Cancelled projects never count, as in the savings totals, though they can
 * still be approved or rejected.
 */
export function isWaitingFor(viewer: ApprovalActor, project: Project): boolean {
  const { managerId, savings } = project;
  return (
    project.status !== ProjectStatus.Cancelled &&
    !!savings &&
    whyCannotDecide(viewer, { managerId, savings }) === null
  );
}

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(ProjectEntity)
    private readonly projects: Repository<ProjectEntity>,
    @InjectRepository(TaskEntity)
    private readonly tasks: Repository<TaskEntity>,
    @InjectRepository(MemberEntity)
    private readonly members: Repository<MemberEntity>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Users (no portfolio view) only see projects that have a task assigned to them,
   * never get savings, and the savings filters don't apply to them.
   */
  async findAll(
    query: ProjectQueryDto = {},
    viewer?: MemberEntity,
  ): Promise<Project[]> {
    const seesSavings = !viewer || canSeeSavings(viewer.role);
    const qb = this.projects
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.manager', 'manager')
      .leftJoinAndSelect('p.department', 'department')
      .leftJoinAndSelect('p.brands', 'brand')
      .orderBy('p.endDate', 'ASC')
      .addOrderBy('p.name', 'ASC');

    if (viewer && !canViewPortfolio(viewer.role)) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM tasks vt WHERE vt.projectId = p.id AND vt.assigneeId = :viewerId)',
        { viewerId: viewer.id },
      );
    }

    // Brand conditions use EXISTS, not the joined `brand` rows, so a matching
    // project still comes back with all of its brands.
    if (query.search?.trim()) {
      qb.andWhere(
        new Brackets((w) =>
          w
            .where('p.code LIKE :search')
            .orWhere('p.name LIKE :search')
            .orWhere('department.name LIKE :search')
            .orWhere(
              'EXISTS (SELECT 1 FROM project_brands sb JOIN brands sbn ON sbn.id = sb.brandId WHERE sb.projectId = p.id AND sbn.name LIKE :search)',
            ),
        ),
        { search: `%${escapeLike(query.search.trim())}%` },
      );
    }
    if (query.departmentId) {
      qb.andWhere('p.departmentId = :departmentId', {
        departmentId: query.departmentId,
      });
    }
    if (query.brandId) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM project_brands fb WHERE fb.projectId = p.id AND fb.brandId = :brandId)',
        { brandId: query.brandId },
      );
    }
    if (query.status?.length) {
      qb.andWhere('p.status IN (:...status)', { status: query.status });
    }
    if (query.priority?.length) {
      qb.andWhere('p.priority IN (:...priority)', { priority: query.priority });
    }
    if (query.managerId) {
      qb.andWhere('p.managerId = :managerId', { managerId: query.managerId });
    }
    if (seesSavings && query.approvalStage?.length) {
      qb.andWhere('p.savingsStage IN (:...approvalStage)', {
        approvalStage: query.approvalStage,
      });
    }

    const entities = await qb.getMany();
    const [stats, withHistory] = await Promise.all([
      this.statsFor(entities),
      seesSavings ? this.withHistory(entities) : new Set<number>(),
    ]);
    let projects = entities.map((p) =>
      this.toJson(p, stats.get(p.id), withHistory.has(p.id), viewer),
    );
    if (query.health?.length) {
      projects = projects.filter((p) => query.health?.includes(p.health));
    }
    if (query.waitingForMe && viewer && seesSavings) {
      projects = projects.filter((p) => isWaitingFor(viewer, p));
    }
    return projects;
  }

  async findOne(id: number, viewer?: MemberEntity): Promise<Project> {
    const project = await this.getEntity(id);
    if (
      viewer &&
      !canViewPortfolio(viewer.role) &&
      !(await this.tasks.existsBy({ projectId: id, assigneeId: viewer.id }))
    ) {
      throw new NotFoundException(`Project #${id} not found`);
    }
    const [stats, withHistory] = await Promise.all([
      this.statsFor([project]),
      !viewer || canSeeSavings(viewer.role)
        ? this.withHistory([project])
        : new Set<number>(),
    ]);
    return this.toJson(project, stats.get(id), withHistory.has(id), viewer);
  }

  async getEntity(id: number): Promise<ProjectEntity> {
    const project = await this.projects.findOne({
      where: { id },
      relations: { manager: true, department: true, brands: true },
    });
    if (!project) throw new NotFoundException(`Project #${id} not found`);
    return project;
  }

  /**
   * Reads the project inside `em`'s transaction and locks its row until the
   * transaction ends (UPDLOCK), so edits, sends and approvals of one project
   * run one after another and each sees the others' result.
   */
  async lockEntity(em: EntityManager, id: number): Promise<ProjectEntity> {
    const project = await em.findOne(ProjectEntity, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!project) throw new NotFoundException(`Project #${id} not found`);
    return project;
  }

  async create(dto: CreateProjectDto): Promise<Project> {
    assertDateRange(dto.startDate, dto.endDate, 'Start date', 'End date');
    await this.assertManager(dto.managerId);
    const { brandIds, ...fields } = dto;
    // The code is taken in the same transaction as the insert: the counter row
    // stays locked until commit, and a failed insert doesn't use up a number.
    const id = await this.dataSource.transaction(async (em) => {
      await this.assertDepartment(em, fields.departmentId);
      const brands = await this.existingBrands(em, brandIds ?? []);
      const code = await this.nextProjectCode(em, new Date().getFullYear());
      const saved = await em.save(
        em.create(ProjectEntity, {
          ...fields,
          code,
          description: fields.description || null,
          departmentId: fields.departmentId ?? null,
          managerId: fields.managerId ?? null,
        }),
      );
      await this.replaceBrands(em, saved.id, brands);
      return saved.id;
    });
    return this.findOne(id);
  }

  /**
   * The next free `PRJ-<year>-<number>` code, inside `em`'s transaction. The
   * year's counter row is read with UPDLOCK, HOLDLOCK, which also locks the
   * key when the row doesn't exist yet, so concurrent creates wait for each
   * other and never get the same number. A new year starts above the highest
   * existing code of that year; the counter never goes down, so numbers of
   * deleted projects are not reused.
   */
  private async nextProjectCode(
    em: EntityManager,
    year: number,
  ): Promise<string> {
    const [counter] = (await em.query(
      'SELECT lastNumber FROM project_code_counters WITH (UPDLOCK, HOLDLOCK) WHERE year = @0',
      [year],
    )) as { lastNumber: number }[];
    let n = counter
      ? counter.lastNumber
      : await this.highestCodeNumber(em, year);
    let code: string;
    do {
      code = formatProjectCode(year, ++n);
    } while (await em.existsBy(ProjectEntity, { code }));

    if (counter) {
      await em.update(ProjectCodeCounterEntity, { year }, { lastNumber: n });
    } else {
      await em.insert(ProjectCodeCounterEntity, { year, lastNumber: n });
    }
    return code;
  }

  /** The highest number among existing `PRJ-<year>-<number>` codes, or 0. */
  private async highestCodeNumber(
    em: EntityManager,
    year: number,
  ): Promise<number> {
    const rows = await em
      .createQueryBuilder(ProjectEntity, 'p')
      .select('p.code', 'code')
      .where('p.code LIKE :prefix', { prefix: `PRJ-${year}-%` })
      .getRawMany<{ code: string }>();
    return rows.reduce((max, { code }) => {
      const parsed = parseProjectCode(code);
      return parsed?.year === year ? Math.max(max, parsed.n) : max;
    }, 0);
  }

  async update(
    id: number,
    dto: UpdateProjectDto,
    actor: MemberEntity,
  ): Promise<Project> {
    await this.dataSource.transaction(async (em) => {
      // Locked, so the restart decision below sees the current stage and figures.
      const project = await this.lockEntity(em, id);
      const startDate = dto.startDate ?? project.startDate;
      const endDate = dto.endDate ?? project.endDate;
      assertDateRange(startDate, endDate, 'Start date', 'End date');

      if (dto.managerId !== undefined) {
        await this.assertManager(dto.managerId, em);
      }
      await this.assertDepartment(em, dto.departmentId);
      const { brandIds, ...fields } = dto;
      // null (let through for PATCH by PartialType) clears the brands.
      const brands =
        brandIds === undefined
          ? undefined
          : await this.existingBrands(em, brandIds ?? []);
      if (startDate !== project.startDate || endDate !== project.endDate) {
        const outside = await em
          .createQueryBuilder(TaskEntity, 't')
          .where('t.projectId = :id', { id })
          .andWhere('(t.startDate < :startDate OR t.dueDate > :endDate)', {
            startDate,
            endDate,
          })
          .getCount();
        if (outside > 0) {
          throw new BadRequestException(
            `${outside} task(s) fall outside ${startDate} – ${endDate}. ` +
              'Reschedule those tasks first, or choose dates that cover them.',
          );
        }
      }

      // Changing figures that are waiting or approved restarts approval; saving the
      // same figures (or editing only other fields) leaves the stage alone.
      const oldFigures = savingsFigures(project);
      const newFigures = mergeFigures(oldFigures, dto);
      const restart =
        project.savingsStage !== SavingsApprovalStage.NotSent &&
        !savingsFiguresEqual(oldFigures, newFigures);

      // Only the fields in the DTO are written; the stage columns change only
      // through changeSavingsStage.
      await em.save(ProjectEntity, { id, ...fields });
      if (brands) await this.replaceBrands(em, id, brands);
      if (restart) {
        await this.changeSavingsStage(em, project, actor, {
          to: SavingsApprovalStage.NotSent,
          action: SavingsApprovalAction.Restarted,
          figures: newFigures,
        });
      }
    });
    return this.findOne(id, actor);
  }

  /**
   * Only a project whose savings were never sent can be deleted. The row stays
   * locked from the check to the delete, and sends, approvals and edits lock it
   * before they change the stage or add history, so none can slip in between.
   */
  async remove(id: number): Promise<void> {
    await this.dataSource.transaction(async (em) => {
      const project = await this.lockEntity(em, id);
      const refusal = whyCannotDeleteProject({
        stage: project.savingsStage,
        hasHistory: await em.existsBy(SavingsApprovalEventEntity, {
          projectId: id,
        }),
      });
      if (refusal) throw new BadRequestException(refusal.message);
      await em.delete(ProjectEntity, { id });
    });
  }

  /**
   * Moves the project's savings to `change.to` and records the history row, inside
   * `em`'s transaction. The update only applies while the stage is still the one
   * `project` was loaded with, so when two people act at once only one succeeds.
   */
  async changeSavingsStage(
    em: EntityManager,
    project: ProjectEntity,
    actor: MemberEntity,
    change: SavingsStageChange,
  ): Promise<void> {
    // One clock for the stage columns and the history row (not the DB default).
    const now = new Date();
    const set: Partial<
      Pick<ProjectEntity, 'savingsStage' | 'savingsSentById' | 'savingsSentAt'>
    > = { savingsStage: change.to };
    if (change.to === SavingsApprovalStage.WaitingManager) {
      // Sent: the actor is the sender.
      set.savingsSentById = actor.id;
      set.savingsSentAt = now;
    } else if (change.to === SavingsApprovalStage.NotSent) {
      set.savingsSentById = null;
      set.savingsSentAt = null;
    }

    const { affected } = await em.update(
      ProjectEntity,
      { id: project.id, savingsStage: project.savingsStage },
      set,
    );
    if (!affected) throw new ConflictException(SAVINGS_CONFLICT_MESSAGE);

    await em.insert(SavingsApprovalEventEntity, {
      projectId: project.id,
      action: change.action,
      step: change.step ?? null,
      comment: change.comment ?? null,
      memberId: actor.id,
      memberName: actor.name,
      ...(change.figures ?? savingsFigures(project)),
      createdAt: now,
      updatedAt: now,
    });
  }

  /** Ids of the projects that have savings approval history. */
  private async withHistory(projects: ProjectEntity[]): Promise<Set<number>> {
    if (!projects.length) return new Set();
    const rows = await this.dataSource
      .getRepository(SavingsApprovalEventEntity)
      .createQueryBuilder('e')
      .select('DISTINCT e.projectId', 'projectId')
      .where({ projectId: In(projects.map((p) => p.id)) })
      .getRawMany<{ projectId: number }>();
    return new Set(rows.map((r) => Number(r.projectId)));
  }

  /** Aggregated task statistics per project. */
  private async statsFor(
    projects: ProjectEntity[],
  ): Promise<Map<number, RawTaskStats>> {
    if (!projects.length) return new Map();
    const rows = await this.tasks
      .createQueryBuilder('t')
      .select('t.projectId', 'projectId')
      .addSelect('COUNT(*)', 'taskCount')
      .addSelect(
        'SUM(CASE WHEN t.status = :done THEN 1 ELSE 0 END)',
        'completedTaskCount',
      )
      .addSelect(
        'SUM(CASE WHEN t.status <> :done AND t.dueDate < :today THEN 1 ELSE 0 END)',
        'overdueTaskCount',
      )
      .addSelect('AVG(CAST(t.progress AS FLOAT))', 'progress')
      .where({ projectId: In(projects.map((p) => p.id)) })
      .groupBy('t.projectId')
      .setParameters({ done: TaskStatus.Done, today: toIsoDate(new Date()) })
      .getRawMany<RawTaskStats>();
    return new Map(rows.map((r) => [Number(r.projectId), r]));
  }

  /**
   * Fields are listed one by one so no column reaches the JSON by accident.
   * `savings` is added for internal calls (no viewer) and roles that may see it.
   */
  private toJson(
    p: ProjectEntity,
    raw: RawTaskStats | undefined,
    hasHistory: boolean,
    viewer?: MemberEntity,
  ): Project {
    const stats: Omit<ProjectStats, 'health'> = {
      taskCount: Number(raw?.taskCount ?? 0),
      completedTaskCount: Number(raw?.completedTaskCount ?? 0),
      overdueTaskCount: Number(raw?.overdueTaskCount ?? 0),
      progress: Math.round(Number(raw?.progress ?? 0)),
    };
    const project: Project = {
      id: p.id,
      code: p.code,
      name: p.name,
      description: p.description,
      department: p.department
        ? { id: p.department.id, name: p.department.name }
        : null,
      brands: (p.brands ?? [])
        .map((b) => ({ id: b.id, name: b.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      status: p.status,
      priority: p.priority,
      startDate: p.startDate,
      endDate: p.endDate,
      managerId: p.managerId,
      manager: p.manager ? toMemberJson(p.manager) : null,
      ...stats,
      health: computeProjectHealth({ ...p, ...stats }),
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
    if (!viewer || canSeeSavings(viewer.role)) {
      project.savings = toSavingsJson(p, hasHistory);
    }
    return project;
  }

  private async assertManager(
    managerId?: number | null,
    em: EntityManager = this.members.manager,
  ) {
    if (
      managerId != null &&
      !(await em.existsBy(MemberEntity, { id: managerId }))
    ) {
      throw new BadRequestException(`Team member #${managerId} does not exist`);
    }
  }

  // The department and brand checks read their rows with HOLDLOCK
  // (pessimistic_read), so the rows cannot be deleted before `em`'s
  // transaction saves the project that refers to them.

  private async assertDepartment(
    em: EntityManager,
    departmentId?: number | null,
  ) {
    if (departmentId == null) return;
    const department = await em.findOne(DepartmentEntity, {
      where: { id: departmentId },
      lock: { mode: 'pessimistic_read' },
    });
    if (!department) {
      throw new BadRequestException(
        `Department #${departmentId} does not exist.`,
      );
    }
  }

  /** `brandIds` without duplicates, after checking that each brand exists. */
  private async existingBrands(
    em: EntityManager,
    brandIds: number[],
  ): Promise<number[]> {
    const ids = [...new Set(brandIds)];
    if (!ids.length) return ids;
    const found = await em.find(BrandEntity, {
      select: { id: true },
      where: { id: In(ids) },
      lock: { mode: 'pessimistic_read' },
    });
    const known = new Set(found.map((b) => b.id));
    const missing = ids.find((id) => !known.has(id));
    if (missing !== undefined) {
      throw new BadRequestException(`Brand #${missing} does not exist.`);
    }
    return ids;
  }

  /**
   * Makes `brandIds` the project's whole set of brands, inside `em`'s
   * transaction; only the links that change are written.
   */
  private async replaceBrands(
    em: EntityManager,
    projectId: number,
    brandIds: number[],
  ) {
    const relation = em
      .createQueryBuilder()
      .relation(ProjectEntity, 'brands')
      .of(projectId);
    const current = (await relation.loadMany<BrandEntity>()).map((b) => b.id);
    const removed = current.filter((id) => !brandIds.includes(id));
    const added = brandIds.filter((id) => !current.includes(id));
    // Never with an empty list: TypeORM refuses a junction DELETE without ids.
    if (removed.length) await relation.remove(removed);
    if (added.length) await relation.add(added);
  }
}

export function escapeLike(value: string): string {
  return value.replace(/[[\]%_]/g, (c) => `[${c}]`);
}
