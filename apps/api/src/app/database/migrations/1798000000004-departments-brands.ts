import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Departments and brands: the `departments` and `brands` lists,
 * `projects.departmentId`, and the `project_brands` links (removed with their
 * project). Every distinct trimmed, non-empty `client` becomes a department,
 * spelled as on the lowest-id project (the case-insensitive collation groups
 * values that differ only by case), each project gets its client's department,
 * and `client` is dropped. `down` puts the department name back in `client`;
 * departments no project uses and all brands are lost.
 */
export class DepartmentsBrands1798000000004 implements MigrationInterface {
  name = 'DepartmentsBrands1798000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['departments', 'brands']) {
      await queryRunner.query(
        `CREATE TABLE "${table}" (
          "id" int NOT NULL IDENTITY(1,1),
          "createdAt" datetime2 NOT NULL CONSTRAINT "DF_${table}_createdAt" DEFAULT getdate(),
          "updatedAt" datetime2 NOT NULL CONSTRAINT "DF_${table}_updatedAt" DEFAULT getdate(),
          "name" nvarchar(150) NOT NULL,
          CONSTRAINT "PK_${table}" PRIMARY KEY ("id")
        )`,
      );
      await queryRunner.query(
        `CREATE UNIQUE INDEX "IDX_${table}_name" ON "${table}" ("name")`,
      );
    }

    await queryRunner.query(
      `ALTER TABLE "projects" ADD "departmentId" int NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_projects_departmentId" ON "projects" ("departmentId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "FK_projects_departmentId" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TABLE "project_brands" (
        "projectId" int NOT NULL,
        "brandId" int NOT NULL,
        CONSTRAINT "PK_project_brands" PRIMARY KEY ("projectId", "brandId")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_project_brands_brandId" ON "project_brands" ("brandId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_brands" ADD CONSTRAINT "FK_project_brands_projectId" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_brands" ADD CONSTRAINT "FK_project_brands_brandId" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `INSERT INTO departments (name)
       SELECT name FROM (SELECT LTRIM(RTRIM(client)) AS name,
         ROW_NUMBER() OVER (PARTITION BY LTRIM(RTRIM(client)) ORDER BY id) AS rn
         FROM projects WHERE client IS NOT NULL AND LTRIM(RTRIM(client)) <> '') t WHERE rn = 1`,
    );
    await queryRunner.query(
      `UPDATE p SET departmentId = d.id FROM projects p JOIN departments d ON d.name = LTRIM(RTRIM(p.client))`,
    );
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "client"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "projects" ADD "client" nvarchar(150) NULL`,
    );
    await queryRunner.query(
      `UPDATE p SET client = d.name FROM projects p JOIN departments d ON d.id = p.departmentId`,
    );

    await queryRunner.query(
      `ALTER TABLE "project_brands" DROP CONSTRAINT "FK_project_brands_brandId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_brands" DROP CONSTRAINT "FK_project_brands_projectId"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_project_brands_brandId" ON "project_brands"`,
    );
    await queryRunner.query(`DROP TABLE "project_brands"`);

    await queryRunner.query(
      `ALTER TABLE "projects" DROP CONSTRAINT "FK_projects_departmentId"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_projects_departmentId" ON "projects"`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" DROP COLUMN "departmentId"`,
    );

    for (const table of ['brands', 'departments']) {
      await queryRunner.query(`DROP INDEX "IDX_${table}_name" ON "${table}"`);
      await queryRunner.query(`DROP TABLE "${table}"`);
    }
  }
}
