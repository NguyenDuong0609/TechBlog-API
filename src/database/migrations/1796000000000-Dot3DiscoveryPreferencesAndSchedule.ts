import { MigrationInterface, QueryRunner } from 'typeorm';

export class Dot3DiscoveryPreferencesAndSchedule1796000000000 implements MigrationInterface {
	name = 'Dot3DiscoveryPreferencesAndSchedule1796000000000';
	transaction = false;

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TYPE "post_status_enum" ADD VALUE IF NOT EXISTS 'SCHEDULED';
		`);
		await queryRunner.query(`
			ALTER TYPE "post_moderation_action_enum" ADD VALUE IF NOT EXISTS 'SCHEDULED';
		`);
		await queryRunner.query(`
			ALTER TYPE "post_moderation_action_enum" ADD VALUE IF NOT EXISTS 'SCHEDULE_CANCELLED';
		`);

		await queryRunner.query(`
			ALTER TABLE "posts"
			ADD COLUMN IF NOT EXISTS "scheduledAt" timestamptz NULL;
		`);

		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "idx_posts_status_published_at"
			ON "posts" ("status", "publishedAt");
		`);
		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "idx_posts_author_status_created"
			ON "posts" ("authorId", "status", "created_at");
		`);
		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "idx_posts_status_submitted_at"
			ON "posts" ("status", "submittedAt");
		`);
		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "idx_posts_status_scheduled_at"
			ON "posts" ("status", "scheduledAt");
		`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "notification_preferences" (
				"id" uuid NOT NULL DEFAULT uuid_generate_v4(),
				"userId" uuid NOT NULL,
				"type" "notification_type_enum" NOT NULL,
				"inAppEnabled" boolean NOT NULL DEFAULT true,
				"emailEnabled" boolean NOT NULL DEFAULT true,
				"created_at" timestamptz NOT NULL DEFAULT now(),
				"updated_at" timestamptz NOT NULL DEFAULT now(),
				CONSTRAINT "pk_notification_preferences" PRIMARY KEY ("id"),
				CONSTRAINT "uq_notification_preferences_user_type" UNIQUE ("userId", "type"),
				CONSTRAINT "fk_notification_preferences_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
			);
		`);

		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "idx_notification_preferences_user"
			ON "notification_preferences" ("userId");
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(
			`DROP INDEX IF EXISTS "idx_notification_preferences_user";`,
		);
		await queryRunner.query(`DROP TABLE IF EXISTS "notification_preferences";`);
		await queryRunner.query(
			`DROP INDEX IF EXISTS "idx_posts_status_scheduled_at";`,
		);
		await queryRunner.query(
			`DROP INDEX IF EXISTS "idx_posts_status_submitted_at";`,
		);
		await queryRunner.query(
			`DROP INDEX IF EXISTS "idx_posts_author_status_created";`,
		);
		await queryRunner.query(
			`DROP INDEX IF EXISTS "idx_posts_status_published_at";`,
		);
		await queryRunner.query(
			`ALTER TABLE "posts" DROP COLUMN IF EXISTS "scheduledAt";`,
		);
	}
}
