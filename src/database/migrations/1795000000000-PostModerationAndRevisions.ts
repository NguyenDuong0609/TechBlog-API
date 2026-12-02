import { MigrationInterface, QueryRunner } from 'typeorm';

export class PostModerationAndRevisions1795000000000 implements MigrationInterface {
	name = 'PostModerationAndRevisions1795000000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE "posts"
			ADD COLUMN IF NOT EXISTS "submittedAt" timestamptz NULL,
			ADD COLUMN IF NOT EXISTS "approvedById" uuid NULL,
			ADD COLUMN IF NOT EXISTS "approvedAt" timestamptz NULL;
		`);

		await queryRunner.query(`
			DO $$ BEGIN
				IF NOT EXISTS (
					SELECT 1 FROM pg_constraint WHERE conname = 'fk_posts_approved_by'
				) THEN
					ALTER TABLE "posts"
					ADD CONSTRAINT "fk_posts_approved_by"
					FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL;
				END IF;
			END $$;
		`);

		await queryRunner.query(`
			DO $$ BEGIN
				IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'post_moderation_action_enum') THEN
					CREATE TYPE "post_moderation_action_enum" AS ENUM (
						'SUBMITTED',
						'APPROVED',
						'REJECTED',
						'ARCHIVED',
						'RESTORED',
						'WITHDRAWN',
						'PUBLISHED'
					);
				END IF;
			END $$;
		`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "post_moderation_logs" (
				"id" uuid NOT NULL DEFAULT uuid_generate_v4(),
				"postId" uuid NOT NULL,
				"action" "post_moderation_action_enum" NOT NULL,
				"actorId" uuid NULL,
				"reason" text NULL,
				"created_at" timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT "pk_post_moderation_logs" PRIMARY KEY ("id"),
				CONSTRAINT "fk_post_moderation_logs_post" FOREIGN KEY ("postId") REFERENCES "posts"("id") ON DELETE CASCADE,
				CONSTRAINT "fk_post_moderation_logs_actor" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL
			);
		`);

		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "idx_post_moderation_logs_post_created"
			ON "post_moderation_logs" ("postId", "created_at");
		`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "post_revisions" (
				"id" uuid NOT NULL DEFAULT uuid_generate_v4(),
				"postId" uuid NOT NULL,
				"version" integer NOT NULL,
				"title" varchar(255) NOT NULL,
				"content" jsonb NOT NULL,
				"excerpt" text NULL,
				"status" "post_status_enum" NOT NULL,
				"createdBy" uuid NULL,
				"created_at" timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT "pk_post_revisions" PRIMARY KEY ("id"),
				CONSTRAINT "uq_post_revisions_post_version" UNIQUE ("postId", "version"),
				CONSTRAINT "fk_post_revisions_post" FOREIGN KEY ("postId") REFERENCES "posts"("id") ON DELETE CASCADE,
				CONSTRAINT "fk_post_revisions_creator" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL
			);
		`);

		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "idx_post_revisions_post_version"
			ON "post_revisions" ("postId", "version");
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(
			`DROP INDEX IF EXISTS "idx_post_revisions_post_version";`,
		);
		await queryRunner.query(`DROP TABLE IF EXISTS "post_revisions";`);
		await queryRunner.query(
			`DROP INDEX IF EXISTS "idx_post_moderation_logs_post_created";`,
		);
		await queryRunner.query(`DROP TABLE IF EXISTS "post_moderation_logs";`);
		await queryRunner.query(
			`DROP TYPE IF EXISTS "post_moderation_action_enum";`,
		);
		await queryRunner.query(
			`ALTER TABLE "posts" DROP CONSTRAINT IF EXISTS "fk_posts_approved_by";`,
		);
		await queryRunner.query(`
			ALTER TABLE "posts"
			DROP COLUMN IF EXISTS "approvedAt",
			DROP COLUMN IF EXISTS "approvedById",
			DROP COLUMN IF EXISTS "submittedAt";
		`);
	}
}
