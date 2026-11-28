import { MigrationInterface, QueryRunner } from 'typeorm';

export class PostContentJsonb1794000000000 implements MigrationInterface {
	name = 'PostContentJsonb1794000000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		const col = await queryRunner.query(`
			SELECT data_type
			FROM information_schema.columns
			WHERE table_schema = 'public'
			  AND table_name = 'posts'
			  AND column_name = 'content'
		`);

		if (!col.length || col[0].data_type === 'jsonb') {
			return;
		}

		// Safely convert existing text content to TipTap JSONB without data loss
		await queryRunner.query(`
			CREATE OR REPLACE FUNCTION pg_temp.to_tiptap_jsonb(raw text)
			RETURNS jsonb
			LANGUAGE plpgsql
			AS $$
			DECLARE
				parsed jsonb;
			BEGIN
				IF raw IS NULL OR btrim(raw) = '' THEN
					RETURN '{"type":"doc","content":[]}'::jsonb;
				END IF;
				BEGIN
					parsed := raw::jsonb;
					IF jsonb_typeof(parsed) = 'object' AND parsed->>'type' = 'doc' THEN
						RETURN parsed;
					END IF;
				EXCEPTION WHEN others THEN
					-- Not JSON, fall through to wrap as paragraph text
				END;
				RETURN jsonb_build_object(
					'type', 'doc',
					'content', jsonb_build_array(
						jsonb_build_object(
							'type', 'paragraph',
							'content', jsonb_build_array(
								jsonb_build_object('type', 'text', 'text', raw)
							)
						)
					)
				);
			END;
			$$;
		`);

		await queryRunner.query(`
			ALTER TABLE "posts"
			ALTER COLUMN "content" TYPE jsonb USING pg_temp.to_tiptap_jsonb("content"),
			ALTER COLUMN "content" SET DEFAULT '{"type":"doc","content":[]}'::jsonb,
			ALTER COLUMN "content" SET NOT NULL;
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		const col = await queryRunner.query(`
			SELECT data_type
			FROM information_schema.columns
			WHERE table_schema = 'public'
			  AND table_name = 'posts'
			  AND column_name = 'content'
		`);

		if (col.length && col[0].data_type === 'jsonb') {
			await queryRunner.query(`
				ALTER TABLE "posts"
				ALTER COLUMN "content" DROP DEFAULT,
				ALTER COLUMN "content" TYPE text USING "content"::text;
			`);
		}
	}
}

