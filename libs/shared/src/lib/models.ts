import type {
  Priority,
  ProjectHealth,
  ProjectStatus,
  SavingsApprovalAction,
  SavingsApprovalStage,
  TaskStatus,
  UserRole,
} from './enums.js';

/** Calendar date in ISO format, e.g. `2026-03-31`. */
export type IsoDate = string;

export interface Member {
  id: number;
  name: string;
  email: string;
  jobTitle: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MemberWithWorkload extends Member {
  /** Whether a password is set, i.e. the member can sign in. */
  hasLogin: boolean;
  openTasks: number;
  overdueTasks: number;
  managedProjects: number;
}

export interface ProjectStats {
  taskCount: number;
  completedTaskCount: number;
  overdueTaskCount: number;
  /** 0-100, average of task progress. */
  progress: number;
  health: ProjectHealth;
}

/** Monthly figures a manager enters to describe the savings of a project. */
export interface SavingsFigures {
  manualHoursPerMonth: number | null;
  systemHoursPerMonth: number | null;
  /** USD. */
  costPerHour: number | null;
  /** USD running cost of the system per month. */
  systemCostPerMonth: number | null;
}

export interface SavingsCalculation {
  savedHoursPerMonth: number;
  savedHoursPerYear: number;
  /** Whole number; null when manual hours are 0. */
  savedHoursPercent: number | null;
  /** Null when the cost per hour is unknown. */
  costBeforePerMonth: number | null;
  costAfterPerMonth: number | null;
  savedCostPerMonth: number | null;
  savedCostPerYear: number | null;
  /** Null when the cost before is 0 or unknown. */
  savedCostPercent: number | null;
}

export interface ProjectSavingsInfo extends SavingsFigures {
  stage: SavingsApprovalStage;
  sentById: number | null;
  sentAt: string | null;
  /** Whether the savings were ever sent, i.e. the project has approval history. */
  hasHistory: boolean;
  /** Null unless both hours are set. */
  calc: SavingsCalculation | null;
}

export interface NamedRef {
  id: number;
  name: string;
}

export interface CatalogItem extends NamedRef {
  projectCount: number;
}

export interface CatalogInput {
  name: string;
}

/** One Dashboard row: savings of the projects in a department or brand. */
export interface GroupSavings {
  /** Null for the "No department" / "No brand" row. */
  id: number | null;
  name: string;
  /** Projects counted in this row (Approved or In approval). */
  projects: number;
  approvedPerYear: number;
  inApprovalPerYear: number;
}

export interface SavingsTotals {
  projects: number;
  savedHoursPerMonth: number;
  savedCostPerMonth: number;
  savedCostPerYear: number;
}

export interface DashboardSavings {
  /** Approved and the project is completed. */
  approvedAchieved: SavingsTotals;
  /** Approved and the project is not completed. */
  approvedExpected: SavingsTotals;
  /** Any WAITING_* stage. */
  waiting: SavingsTotals;
  notSent: SavingsTotals;
  /** One row per department; projects without one are grouped last. */
  byDepartment: GroupSavings[];
  /** One row per brand; a project with several brands counts in full under each. */
  byBrand: GroupSavings[];
  /** Filled by the API. */
  waitingForMe: number;
}

export interface SavingsApprovalEvent {
  id: number;
  projectId: number;
  action: SavingsApprovalAction;
  step: 1 | 2 | 3 | null;
  memberId: number | null;
  memberName: string;
  comment: string | null;
  figures: SavingsFigures;
  createdAt: string;
}

export interface Project extends ProjectStats {
  id: number;
  code: string;
  name: string;
  description: string | null;
  department: NamedRef | null;
  /** Sorted by name. */
  brands: NamedRef[];
  status: ProjectStatus;
  priority: Priority;
  startDate: IsoDate;
  endDate: IsoDate;
  managerId: number | null;
  manager: Member | null;
  /** Absent for the User role. */
  savings?: ProjectSavingsInfo;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: number;
  projectId: number;
  project?: Pick<Project, 'id' | 'code' | 'name'>;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  startDate: IsoDate;
  dueDate: IsoDate;
  progress: number;
  estimatedHours: number | null;
  assigneeId: number | null;
  assignee: Member | null;
  completedAt: string | null;
  isOverdue: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpcomingDeadline {
  type: 'project' | 'task';
  id: number;
  projectId: number;
  title: string;
  projectName: string;
  dueDate: IsoDate;
  daysLeft: number;
}

export interface DashboardSummary {
  totals: {
    projects: number;
    activeProjects: number;
    tasks: number;
    openTasks: number;
    overdueTasks: number;
    completedTasksLast30Days: number;
  };
  projectsByStatus: Record<ProjectStatus, number>;
  projectsByHealth: Record<ProjectHealth, number>;
  tasksByStatus: Record<TaskStatus, number>;
  upcomingDeadlines: UpcomingDeadline[];
  overdueTasks: Task[];
  atRiskProjects: Project[];
  workload: MemberWithWorkload[];
  /** Absent for the User role. */
  savings?: DashboardSavings;
}

/** Payloads accepted by the API. */
export interface ProjectInput extends Partial<SavingsFigures> {
  name: string;
  description?: string | null;
  departmentId?: number | null;
  /** Replaces the project's whole set of brands; duplicates are ignored. */
  brandIds?: number[];
  status: ProjectStatus;
  priority: Priority;
  startDate: IsoDate;
  endDate: IsoDate;
  managerId?: number | null;
}

export interface TaskInput {
  projectId: number;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: Priority;
  startDate: IsoDate;
  dueDate: IsoDate;
  progress?: number;
  estimatedHours?: number | null;
  assigneeId?: number | null;
}

export interface MemberInput {
  name: string;
  email: string;
  jobTitle?: string | null;
  role?: UserRole;
  /** Sets or resets the sign-in password (min. 8 characters). */
  password?: string;
  isActive?: boolean;
}

/** Fields a user (non-manager) may change on a task assigned to them. */
export type OwnTaskUpdate = Pick<TaskInput, 'status' | 'progress'>;

export interface LoginInput {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  user: Member;
}
