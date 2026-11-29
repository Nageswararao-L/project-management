import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ApprovalRefusal,
  ApprovalSubject,
  approvalStep,
  Project,
  SavingsApprovalAction,
  SavingsApprovalEvent,
  SavingsApprovalStage,
  stageAfterApproval,
  whyCannotDecide,
  whyCannotSend,
} from '@pm/shared';
import { DataSource, Repository } from 'typeorm';
import { MemberEntity } from '../members/member.entity';
import { ProjectEntity } from '../projects/project.entity';
import {
  ProjectsService,
  SavingsStageChange,
  savingsFigures,
  toSavingsJson,
} from '../projects/projects.service';
import { SavingsApprovalEventEntity } from './savings-approval-event.entity';

/** Turns a refusal from the shared approval rules into the matching HTTP error. */
function assertAllowed(refusal: ApprovalRefusal | null): void {
  if (!refusal) return;
  throw refusal.kind === 'forbidden'
    ? new ForbiddenException(refusal.message)
    : new BadRequestException(refusal.message);
}

function approvalSubject(p: ProjectEntity): ApprovalSubject {
  return { managerId: p.managerId, savings: toSavingsJson(p) };
}

function toEventJson(e: SavingsApprovalEventEntity): SavingsApprovalEvent {
  return {
    id: e.id,
    projectId: e.projectId,
    action: e.action,
    step: e.step as SavingsApprovalEvent['step'],
    memberId: e.memberId,
    memberName: e.memberName,
    comment: e.comment,
    figures: savingsFigures(e),
    createdAt: e.createdAt.toISOString(),
  };
}

/** Send, approve and reject a project's savings; every rule comes from @pm/shared. */
@Injectable()
export class SavingsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly projects: ProjectsService,
    @InjectRepository(SavingsApprovalEventEntity)
    private readonly events: Repository<SavingsApprovalEventEntity>,
  ) {}

  send(id: number, actor: MemberEntity): Promise<Project> {
    return this.act(id, actor, (project) => {
      assertAllowed(whyCannotSend(actor, approvalSubject(project)));
      return {
        to: SavingsApprovalStage.WaitingManager,
        action: SavingsApprovalAction.Sent,
      };
    });
  }

  approve(id: number, actor: MemberEntity): Promise<Project> {
    return this.act(id, actor, (project) => {
      assertAllowed(whyCannotDecide(actor, approvalSubject(project)));
      return {
        to: stageAfterApproval(project.savingsStage),
        action: SavingsApprovalAction.Approved,
        step: approvalStep(project.savingsStage),
      };
    });
  }

  reject(id: number, reason: string, actor: MemberEntity): Promise<Project> {
    return this.act(id, actor, (project) => {
      assertAllowed(whyCannotDecide(actor, approvalSubject(project)));
      return {
        to: SavingsApprovalStage.NotSent,
        action: SavingsApprovalAction.Rejected,
        step: approvalStep(project.savingsStage),
        comment: reason,
      };
    });
  }

  /** Newest first. */
  async history(id: number): Promise<SavingsApprovalEvent[]> {
    await this.projects.getEntity(id);
    const events = await this.events.find({
      where: { projectId: id },
      order: { id: 'DESC' },
    });
    return events.map(toEventJson);
  }

  /**
   * Re-reads and locks the project inside a transaction, lets `decide` check the
   * rules against that fresh state, then changes the stage and records the event.
   * Returns the project as the actor sees it.
   */
  private async act(
    id: number,
    actor: MemberEntity,
    decide: (project: ProjectEntity) => SavingsStageChange,
  ): Promise<Project> {
    await this.dataSource.transaction(async (em) => {
      const project = await this.projects.lockEntity(em, id);
      await this.projects.changeSavingsStage(
        em,
        project,
        actor,
        decide(project),
      );
    });
    return this.projects.findOne(id, actor);
  }
}
