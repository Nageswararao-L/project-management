import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Project codes are generated as `PRJ-<year>-<number>`: one counter row per
 * year holds the last number handed out. Rows are created on first use, so
 * existing projects keep their codes; `down` drops only the counters.
 */
export class ProjectCodeCounter1798000000003 implements MigrationInterface {
  name = 'ProjectCodeCounter1798000000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "project_code_counters" (
        "year" int NOT NULL,
        "lastNumber" int NOT NULL,
        CONSTRAINT "PK_project_code_counters" PRIMARY KEY ("year")
      )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "project_code_counters"`);
  }
}
