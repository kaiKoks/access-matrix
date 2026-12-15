import type { MigrationInterface, QueryRunner } from 'typeorm';

// Совместима с таблицами, ранее созданными synchronize.
export class CatalogIntegrity1797200000000 implements MigrationInterface {
  async up(query: QueryRunner) {
    await query.query(`
      CREATE TABLE IF NOT EXISTS matrix_folders (
        id varchar(128) PRIMARY KEY, name varchar(255) NOT NULL,
        "parentId" varchar(128), "order" integer NOT NULL DEFAULT 0,
        "createdAt" varchar(64) NOT NULL, "updatedAt" varchar(64)
      );
      CREATE TABLE IF NOT EXISTS matrix_systems (
        id varchar(128) PRIMARY KEY, name varchar(255) NOT NULL,
        "folderId" varchar(128), "updatedAt" varchar(64) NOT NULL, sheets jsonb
      );
      ALTER TABLE matrix_systems ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
      CREATE INDEX IF NOT EXISTS matrix_folders_parent_idx ON matrix_folders ("parentId");
      CREATE INDEX IF NOT EXISTS matrix_systems_folder_idx ON matrix_systems ("folderId");
      ALTER TABLE matrix_folders ADD CONSTRAINT matrix_parent_fk FOREIGN KEY ("parentId")
        REFERENCES matrix_folders(id) NOT VALID;
      ALTER TABLE matrix_systems ADD CONSTRAINT matrix_folder_fk FOREIGN KEY ("folderId")
        REFERENCES matrix_folders(id) NOT VALID;
    `);
  }

  async down(query: QueryRunner) {
    await query.query(`
      ALTER TABLE matrix_systems DROP CONSTRAINT matrix_folder_fk;
      ALTER TABLE matrix_folders DROP CONSTRAINT matrix_parent_fk;
      DROP INDEX matrix_systems_folder_idx;
      DROP INDEX matrix_folders_parent_idx;
      ALTER TABLE matrix_systems DROP COLUMN version;
    `);
  }
}
