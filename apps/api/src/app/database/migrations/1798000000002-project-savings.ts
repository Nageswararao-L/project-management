import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Project savings: figure columns and approval stage on `projects`, the
 * `savings_approval_events` history table, and the Admin / Finance Manager /
 * CEO roles. The earliest active Manager becomes the first Admin, preferring
 * one with a password so the Admin can sign in.
 */
export class ProjectSavings1798000000002 implements MigrationInterface {
  name = 'ProjectSavings1798000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "members" DROP CONSTRAINT "CHK_d6846f064f2e7aa0d426879ca7_ENUM"`,
    );
    await queryRunner.query(
      `ALTER TABLE "members" ADD CONSTRAINT "CHK_members_role_5" CHECK (role IN ('ADMIN','MANAGER','FINANCE_MANAGER','CEO','USER'))`,
    );

    await queryRunner.query(`ALTER TABLE "projects" ADD "manualHoursPerMonth" decimal(10,2)`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "systemHoursPerMonth" decimal(10,2)`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "costPerHour" decimal(14,2)`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "systemCostPerMonth" decimal(14,2)`);
    await queryRunner.query(
      `ALTER TABLE "projects" ADD "savingsStage" nvarchar(20) NOT NULL CONSTRAINT "DF_projects_savingsStage" DEFAULT 'NOT_SENT'`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "CHK_projects_savingsStage" CHECK (savingsStage IN ('NOT_SENT','WAITING_MANAGER','WAITING_FINANCE','WAITING_CEO','APPROVED'))`,
    );
    await queryRunner.query(`ALTER TABLE "projects" ADD "savingsSentById" int`);
    await queryRunner.query(`ALTER TABLE "projects" ADD "savingsSentAt" datetime2`);

    await queryRunner.query(
      `CREATE TABLE "savings_approval_events" (
        "id" int NOT NULL IDENTITY(1,1),
        "createdAt" datetime2 NOT NULL CONSTRAINT "DF_savings_approval_events_createdAt" DEFAULT getdate(),
        "updatedAt" datetime2 NOT NULL CONSTRAINT "DF_savings_approval_events_updatedAt" DEFAULT getdate(),
        "projectId" int NOT NULL,
        "action" nvarchar(20) NOT NULL,
        "step" int,
        "memberId" int,
        "memberName" nvarchar(150) NOT NULL,
        "comment" nvarchar(1000),
        "manualHoursPerMonth" decimal(10,2),
        "systemHoursPerMonth" decimal(10,2),
        "costPerHour" decimal(14,2),
        "systemCostPerMonth" decimal(14,2),
        CONSTRAINT "PK_savings_approval_events" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_savings_approval_events_action" CHECK (action IN ('SENT','APPROVED','REJECTED','RESTARTED'))
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_savings_approval_events_projectId" ON "savings_approval_events" ("projectId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_approval_events" ADD CONSTRAINT "FK_savings_approval_events_projectId" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `UPDATE "members" SET role = 'ADMIN' WHERE id = (SELECT TOP 1 id FROM "members" WHERE role = 'MANAGER' AND isActive = 1 ORDER BY CASE WHEN passwordHash IS NULL THEN 1 ELSE 0 END, createdAt, id)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "savings_approval_events" DROP CONSTRAINT "FK_savings_approval_events_projectId"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_savings_approval_events_projectId" ON "savings_approval_events"`,
    );
    await queryRunner.query(`DROP TABLE "savings_approval_events"`);

    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "CHK_projects_savingsStage"`);
    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "DF_projects_savingsStage"`);
    for (const column of [
      'savingsSentAt',
      'savingsSentById',
      'savingsStage',
      'systemCostPerMonth',
      'costPerHour',
      'systemHoursPerMonth',
      'manualHoursPerMonth',
    ]) {
      await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "${column}"`);
    }

    await queryRunner.query(`ALTER TABLE "members" DROP CONSTRAINT "CHK_members_role_5"`);
    await queryRunner.query(`UPDATE "members" SET role = 'MANAGER' WHERE role = 'ADMIN'`);
    await queryRunner.query(
      `UPDATE "members" SET role = 'USER' WHERE role IN ('FINANCE_MANAGER','CEO')`,
    );
    await queryRunner.query(
      `ALTER TABLE "members" ADD CONSTRAINT "CHK_d6846f064f2e7aa0d426879ca7_ENUM" CHECK (role IN ('MANAGER','USER'))`,
    );
  }
}
