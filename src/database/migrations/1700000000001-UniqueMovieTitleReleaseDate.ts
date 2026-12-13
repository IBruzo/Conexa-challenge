import type { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueMovieTitleReleaseDate1700000000001
  implements MigrationInterface
{
  name = 'UniqueMovieTitleReleaseDate1700000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_movies_title_release_date"
      ON "movies" (LOWER("title"), "release_date")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."UQ_movies_title_release_date"`,
    );
  }
}
