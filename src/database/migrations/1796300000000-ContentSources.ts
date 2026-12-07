import { MigrationInterface, QueryRunner } from 'typeorm';

export class ContentSources1796300000000 implements MigrationInterface {
	name = 'ContentSources1796300000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TABLE "content_sources" (
				"id" uuid NOT NULL DEFAULT uuid_generate_v4(),
				"name" varchar(100) NOT NULL,
				"provider" varchar(32) NOT NULL,
				"enabled" boolean NOT NULL DEFAULT true,
				"cronPattern" varchar(100) NULL,
				"filters" jsonb NOT NULL DEFAULT '{}'::jsonb,
				"lastRunAt" timestamptz NULL,
				"lastError" text NULL,
				"created_at" timestamptz NOT NULL DEFAULT now(),
				"updated_at" timestamptz NOT NULL DEFAULT now(),
				"deleted_at" timestamptz NULL,
				CONSTRAINT "pk_content_sources" PRIMARY KEY ("id"),
				CONSTRAINT "uq_content_sources_name" UNIQUE ("name")
			);
		`);
		await queryRunner.query(`
			CREATE INDEX "idx_content_sources_enabled_provider"
			ON "content_sources" ("enabled", "provider");
		`);

		await queryRunner.query(`
			CREATE TABLE "external_articles" (
				"id" uuid NOT NULL DEFAULT uuid_generate_v4(),
				"provider" varchar(32) NOT NULL,
				"externalId" varchar(32) NOT NULL,
				"sourceId" uuid NULL,
				"articleUrl" text NOT NULL,
				"title" text NOT NULL,
				"authorName" varchar(255) NULL,
				"description" text NULL,
				"publishedAt" timestamptz NULL,
				"tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
				"coverImage" text NULL,
				"content" jsonb NULL,
				"status" varchar(32) NOT NULL DEFAULT 'DISCOVERED',
				"importedAt" timestamptz NULL,
				"postId" uuid NULL,
				"created_at" timestamptz NOT NULL DEFAULT now(),
				"updated_at" timestamptz NOT NULL DEFAULT now(),
				"deleted_at" timestamptz NULL,
				CONSTRAINT "pk_external_articles" PRIMARY KEY ("id"),
				CONSTRAINT "uq_external_articles_provider_external_id"
					UNIQUE ("provider", "externalId"),
				CONSTRAINT "fk_external_articles_source"
					FOREIGN KEY ("sourceId") REFERENCES "content_sources"("id")
					ON DELETE SET NULL,
				CONSTRAINT "fk_external_articles_post"
					FOREIGN KEY ("postId") REFERENCES "posts"("id")
					ON DELETE SET NULL
			);
		`);
		await queryRunner.query(`
			CREATE INDEX "idx_external_articles_source_published"
			ON "external_articles" ("sourceId", "publishedAt");
		`);
		await queryRunner.query(`
			CREATE INDEX "idx_external_articles_status_created"
			ON "external_articles" ("status", "created_at");
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP TABLE IF EXISTS "external_articles";`);
		await queryRunner.query(
			`DROP INDEX IF EXISTS "idx_content_sources_enabled_provider";`,
		);
		await queryRunner.query(`DROP TABLE IF EXISTS "content_sources";`);
	}
}
