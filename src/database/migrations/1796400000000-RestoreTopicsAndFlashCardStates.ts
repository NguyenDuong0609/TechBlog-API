import { MigrationInterface, QueryRunner } from 'typeorm';

export class RestoreTopicsAndFlashCardStates1796400000000 implements MigrationInterface {
	name = 'RestoreTopicsAndFlashCardStates1796400000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			DO $$
			BEGIN
				IF NOT EXISTS (
					SELECT 1
					FROM pg_type type
					JOIN pg_namespace namespace ON namespace.oid = type.typnamespace
					WHERE namespace.nspname = current_schema()
						AND type.typname = 'flash_card_state_enum'
				) THEN
					CREATE TYPE "flash_card_state_enum" AS ENUM (
						'draft',
						'in_review',
						'approved_one',
						'approved_two',
						'published'
					);
				END IF;
			END
			$$;
		`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "topics" (
				"id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
				"name" character varying NOT NULL,
				"description" character varying,
				"created_at" TIMESTAMP NOT NULL DEFAULT now(),
				"updated_at" TIMESTAMP NOT NULL DEFAULT now(),
				"deleted_at" TIMESTAMP,
				CONSTRAINT "UQ_topics_name" UNIQUE ("name")
			)
		`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "flash_cards_state" (
				"id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
				"title" character varying(255) NOT NULL,
				"question" text NOT NULL,
				"answer" text NOT NULL,
				"state" "flash_card_state_enum" NOT NULL DEFAULT 'draft',
				"created_by" uuid NOT NULL,
				"created_at" TIMESTAMP NOT NULL DEFAULT now(),
				"updated_at" TIMESTAMP NOT NULL DEFAULT now(),
				"deleted_at" TIMESTAMP,
				CONSTRAINT "FK_flash_cards_state_creator"
					FOREIGN KEY ("created_by")
					REFERENCES "users"("id")
					ON DELETE CASCADE
					ON UPDATE NO ACTION
			)
		`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "flash_card_transitions" (
				"id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
				"flash_card_id" uuid NOT NULL,
				"from_state" "flash_card_state_enum" NOT NULL,
				"to_state" "flash_card_state_enum" NOT NULL,
				"comment" text,
				"transitioned_by" uuid NOT NULL,
				"transitioned_at" TIMESTAMP NOT NULL DEFAULT now(),
				CONSTRAINT "FK_flash_card_transitions_flash_card"
					FOREIGN KEY ("flash_card_id")
					REFERENCES "flash_cards_state"("id")
					ON DELETE CASCADE
					ON UPDATE NO ACTION,
				CONSTRAINT "FK_flash_card_transitions_user"
					FOREIGN KEY ("transitioned_by")
					REFERENCES "users"("id")
					ON DELETE NO ACTION
					ON UPDATE NO ACTION
			)
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP TABLE IF EXISTS "flash_card_transitions"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "flash_cards_state"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "topics"`);
	}
}
