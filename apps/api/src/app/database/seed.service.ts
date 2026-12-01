import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Priority,
  ProjectStatus,
  SavingsApprovalAction,
  SavingsApprovalStage,
  TaskStatus,
  toIsoDate,
  UserRole,
} from '@pm/shared';
import { hashPassword } from '../auth/password';
import { DataSource } from 'typeorm';
import { BrandEntity } from '../catalog/brand.entity';
import { DepartmentEntity } from '../catalog/department.entity';
import { MemberEntity } from '../members/member.entity';
import { ProjectEntity } from '../projects/project.entity';
import { SavingsApprovalEventEntity } from '../savings/savings-approval-event.entity';
import { TaskEntity } from '../tasks/task.entity';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Date `n` days from today as YYYY-MM-DD. */
function day(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return toIsoDate(d);
}

type SeedTask = [
  title: string,
  status: TaskStatus,
  priority: Priority,
  start: number,
  due: number,
  progress: number,
  assignee: number,
  hours: number,
];

const { Todo, InProgress, InReview, Blocked, Done } = TaskStatus;
const { Low, Medium, High, Critical } = Priority;

/** Seed index of each demo member who takes part in the approval chain. */
const AARAV = 0;
const ANITA = 5;
const VIKRAM = 6;
const MEERA = 7;

type SeedEvent = [
  action: SavingsApprovalAction,
  step: 1 | 2 | 3 | null,
  member: number,
];

const { Sent, Approved } = SavingsApprovalAction;

/** SENT, then APPROVED at steps 1 to 3 (Vikram and Meera sign off steps 2 and 3). */
const fullChain = (sender: number, step1: number): SeedEvent[] => [
  [Sent, null, sender],
  [Approved, 1, step1],
  [Approved, 2, VIKRAM],
  [Approved, 3, MEERA],
];

interface SeedSavings {
  /** manual hours, system hours, cost per hour, system cost per month */
  figures: [number, number, number, number | null];
  stage: SavingsApprovalStage;
  events: SeedEvent[];
}

/** Demo savings by project code. */
const SEED_SAVINGS: Record<string, SeedSavings> = {
  'CRM-01': {
    figures: [160, 24, 45, 1500],
    stage: SavingsApprovalStage.Approved,
    events: fullChain(AARAV, ANITA),
  },
  'MOB-02': {
    figures: [120, 30, 40, 800],
    stage: SavingsApprovalStage.WaitingFinance,
    events: [
      [Sent, null, ANITA],
      [Approved, 1, AARAV],
    ],
  },
  'ERP-03': {
    figures: [200, 40, 50, 2000],
    stage: SavingsApprovalStage.NotSent,
    events: [],
  },
  'WEB-04': {
    figures: [60, 10, 35, 300],
    stage: SavingsApprovalStage.Approved,
    events: fullChain(ANITA, AARAV),
  },
  'SEC-05': {
    figures: [40, 16, 60, null],
    stage: SavingsApprovalStage.WaitingManager,
    events: [[Sent, null, AARAV]],
  },
};

const SEED_DEPARTMENTS = [
  'Merchandising',
  'Sales',
  'Production',
  'IT',
  'Finance',
];
const SEED_BRANDS = ['Adidas', 'Target', 'Under Armour', 'Nike'];

/** Password of every demo account (see README). */
export const DEMO_PASSWORD = 'Password@123';

/**
 * On startup:
 * - inserts sample data (dates relative to today) into an empty database
 *   when SEED_DEMO_DATA=true, so the dashboard has something to show;
 * - creates the first Admin account from ADMIN_EMAIL / ADMIN_PASSWORD
 *   when no Admin can sign in yet.
 */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    if (this.config.get('SEED_DEMO_DATA') === 'true') await this.seedDemoData();
    await this.ensureAdmin();
  }

  private async ensureAdmin() {
    const members = this.dataSource.getRepository(MemberEntity);
    const adminCanSignIn = await members
      .createQueryBuilder('m')
      .where('m.role = :role', { role: UserRole.Admin })
      .andWhere('m.isActive = 1')
      .andWhere('m.passwordHash IS NOT NULL')
      .getExists();
    if (adminCanSignIn) return;

    const email = this.config.get<string>('ADMIN_EMAIL')?.trim().toLowerCase();
    const password = this.config.get<string>('ADMIN_PASSWORD');
    if (!email || !password) {
      this.logger.warn(
        'No Admin account can sign in. Set ADMIN_EMAIL and ADMIN_PASSWORD to create one.',
      );
      return;
    }
    const existing = await members.findOneBy({ email });
    await members.save({
      ...existing,
      email,
      name: existing?.name ?? this.config.get('ADMIN_NAME', 'Administrator'),
      role: UserRole.Admin,
      isActive: true,
      passwordHash: await hashPassword(password),
    });
    this.logger.log(`Admin account ready: ${email}`);
  }

  private async seedDemoData() {
    if ((await this.dataSource.getRepository(ProjectEntity).count()) > 0)
      return;
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    await this.dataSource.transaction(async (em) => {
      const { Admin, Manager, FinanceManager, Ceo, User } = UserRole;
      const members = await em.save(
        MemberEntity,
        (
          [
            [
              'Aarav Patel',
              'aarav.patel@example.com',
              'Project Manager',
              Admin,
            ],
            [
              'Priya Sharma',
              'priya.sharma@example.com',
              'Frontend Developer',
              User,
            ],
            [
              'Rahul Verma',
              'rahul.verma@example.com',
              'Backend Developer',
              User,
            ],
            ['Sneha Reddy', 'sneha.reddy@example.com', 'QA Engineer', User],
            ['Kiran Rao', 'kiran.rao@example.com', 'UI/UX Designer', User],
            [
              'Anita Desai',
              'anita.desai@example.com',
              'Delivery Manager',
              Manager,
            ],
            [
              'Vikram Shah',
              'vikram.shah@example.com',
              'Finance Manager',
              FinanceManager,
            ],
            [
              'Meera Iyer',
              'meera.iyer@example.com',
              'Chief Executive Officer',
              Ceo,
            ],
          ] as const
        ).map(([name, email, jobTitle, role]) =>
          em.create(MemberEntity, {
            name,
            email,
            jobTitle,
            role,
            passwordHash,
          }),
        ),
      );

      const departments = await em.save(
        SEED_DEPARTMENTS.map((name) => em.create(DepartmentEntity, { name })),
      );
      const brands = await em.save(
        SEED_BRANDS.map((name) => em.create(BrandEntity, { name })),
      );

      const projects: Array<{
        project: Partial<ProjectEntity>;
        department: string;
        brands: string[];
        start: number;
        end: number;
        tasks: SeedTask[];
      }> = [
        {
          project: {
            code: 'CRM-01',
            name: 'Customer Portal Revamp',
            description:
              'Redesign the self-service customer portal with a new UI and faster APIs.',
            status: ProjectStatus.InProgress,
            priority: High,
          },
          department: 'Sales',
          brands: ['Adidas', 'Nike'],
          start: -40,
          end: 50,
          tasks: [
            ['Gather requirements', Done, High, -40, -30, 100, 5, 24],
            ['UI wireframes & design system', Done, High, -32, -18, 100, 4, 40],
            ['Authentication & SSO', InProgress, Critical, -18, 4, 70, 2, 32],
            ['Customer dashboard UI', InProgress, High, -14, 10, 45, 1, 48],
            ['Invoices & payments module', Todo, Medium, 0, 25, 0, 2, 40],
            ['Integration testing', Todo, Medium, 20, 40, 0, 3, 30],
            ['UAT & go-live', Todo, High, 38, 50, 0, 0, 16],
          ],
        },
        {
          project: {
            code: 'MOB-02',
            name: 'Mobile App v2',
            description:
              'Second major release of the field-service mobile app (offline mode, push notifications).',
            status: ProjectStatus.InProgress,
            priority: Critical,
          },
          department: 'IT',
          brands: ['Under Armour'],
          start: -60,
          end: 12,
          tasks: [
            ['Offline sync engine', InProgress, Critical, -50, -3, 60, 2, 80],
            ['Push notifications', Blocked, High, -30, -1, 30, 2, 24],
            ['Redesign navigation', InReview, Medium, -25, 2, 90, 1, 24],
            ['Regression test suite', Todo, High, -5, 8, 0, 3, 32],
            ['App store submission', Todo, Medium, 8, 12, 0, 0, 6],
          ],
        },
        {
          project: {
            code: 'ERP-03',
            name: 'ERP Data Migration',
            description:
              'Migrate legacy ERP data to the new SQL Server 2022 platform.',
            status: ProjectStatus.Planning,
            priority: Medium,
          },
          department: 'Finance',
          brands: ['Adidas', 'Target', 'Under Armour'],
          start: 5,
          end: 95,
          tasks: [
            ['Data mapping workshop', Todo, High, 5, 12, 0, 5, 16],
            ['Migration scripts', Todo, Medium, 12, 50, 0, 2, 120],
            ['Data validation', Todo, Medium, 45, 80, 0, 3, 60],
            ['Cut-over plan', Todo, Low, 80, 95, 0, 0, 12],
          ],
        },
        {
          project: {
            code: 'WEB-04',
            name: 'Marketing Website',
            description: 'New marketing website with CMS.',
            status: ProjectStatus.Completed,
            priority: Low,
          },
          department: 'Sales',
          brands: ['Target'],
          start: -120,
          end: -20,
          tasks: [
            ['Content strategy', Done, Medium, -120, -100, 100, 5, 20],
            ['Site design', Done, Medium, -100, -70, 100, 4, 40],
            ['Build & launch', Done, High, -70, -20, 100, 1, 80],
          ],
        },
        {
          project: {
            code: 'SEC-05',
            name: 'Security Audit',
            description:
              'Annual security review and penetration test remediation.',
            status: ProjectStatus.OnHold,
            priority: High,
          },
          department: 'IT',
          brands: [],
          start: -30,
          end: 30,
          tasks: [
            ['Vendor selection', Done, Medium, -30, -20, 100, 0, 8],
            ['Penetration test', InProgress, High, -15, 10, 40, 3, 40],
            ['Remediation', Todo, High, 10, 30, 0, 2, 40],
          ],
        },
      ];

      for (const [index, p] of projects.entries()) {
        const savings = SEED_SAVINGS[p.project.code as string];
        const [manual, system, perHour, systemCost] = savings.figures;
        const sent = savings.events.find((e) => e[0] === Sent);
        const sentDaysAgo = savings.events.length * 3;
        const project = await em.save(
          em.create(ProjectEntity, {
            ...p.project,
            departmentId: departments.find((d) => d.name === p.department)?.id,
            brands: brands.filter((b) => p.brands.includes(b.name)),
            startDate: day(p.start),
            endDate: day(p.end),
            managerId: members[index % 2 === 0 ? AARAV : ANITA].id,
            manualHoursPerMonth: manual,
            systemHoursPerMonth: system,
            costPerHour: perHour,
            systemCostPerMonth: systemCost,
            savingsStage: savings.stage,
            savingsSentById: sent ? members[sent[2]].id : null,
            savingsSentAt: sent ? new Date(Date.now() - sentDaysAgo * DAY_MS) : null,
          }),
        );
        // History: one event every 3 days, oldest first, the last 3 days ago.
        await em.save(
          savings.events.map(([action, step, who], i) =>
            em.create(SavingsApprovalEventEntity, {
              projectId: project.id,
              action,
              step,
              memberId: members[who].id,
              memberName: members[who].name,
              comment: null,
              manualHoursPerMonth: manual,
              systemHoursPerMonth: system,
              costPerHour: perHour,
              systemCostPerMonth: systemCost,
              createdAt: new Date(
                Date.now() - (savings.events.length - i) * 3 * DAY_MS,
              ),
            }),
          ),
        );
        await em.save(
          p.tasks.map(
            ([
              title,
              status,
              priority,
              start,
              due,
              progress,
              assignee,
              hours,
            ]) =>
              em.create(TaskEntity, {
                projectId: project.id,
                title,
                status,
                priority,
                startDate: day(start),
                dueDate: day(due),
                progress,
                assigneeId: members[assignee].id,
                estimatedHours: hours,
                completedAt:
                  status === Done ? new Date(`${day(due)}T12:00:00Z`) : null,
              }),
          ),
        );
      }
    });
    this.logger.log('Demo data inserted');
  }
}
