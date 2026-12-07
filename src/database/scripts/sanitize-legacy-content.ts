import AppDataSource from '../data-source';
import { Post } from '../../modules/posts/entities/post.entity';
import { Comment } from '../../modules/comments/entities/comment.entity';
import {
	sanitizePlainText,
	sanitizeTipTapDoc,
} from '../../common/utils/sanitize.util';

const BATCH_SIZE = 100;

async function main() {
	const apply = process.argv.includes('--apply');
	const dryRun = !apply;
	console.log(
		`Running legacy content sanitizer (${dryRun ? 'DRY-RUN' : 'APPLY'})...`,
	);

	await AppDataSource.initialize();

	try {
		const postRepo = AppDataSource.getRepository(Post);
		const commentRepo = AppDataSource.getRepository(Comment);

		let postsChanged = 0;
		let offset = 0;
		while (true) {
			const posts = await postRepo.find({
				withDeleted: true,
				order: { created_at: 'ASC' },
				skip: offset,
				take: BATCH_SIZE,
			});
			if (!posts.length) break;

			for (const post of posts) {
				let changed = false;
				const nextContent =
					post.content && post.content.type === 'doc'
						? sanitizeTipTapDoc(post.content)
						: post.content;
				if (JSON.stringify(nextContent) !== JSON.stringify(post.content)) {
					post.content = nextContent;
					changed = true;
				}
				if (post.excerpt !== undefined && post.excerpt !== null) {
					const nextExcerpt = sanitizePlainText(post.excerpt);
					if (nextExcerpt !== post.excerpt) {
						post.excerpt = nextExcerpt;
						changed = true;
					}
				}
				if (post.title) {
					const nextTitle = sanitizePlainText(post.title);
					if (nextTitle !== post.title) {
						post.title = nextTitle;
						changed = true;
					}
				}
				if (changed) {
					postsChanged++;
					if (!dryRun) {
						await postRepo.save(post);
					}
				}
			}

			if (posts.length < BATCH_SIZE) break;
			offset += BATCH_SIZE;
		}

		let commentsChanged = 0;
		let commentOffset = 0;
		while (true) {
			const comments = await commentRepo.find({
				withDeleted: true,
				order: { createdAt: 'ASC' },
				skip: commentOffset,
				take: BATCH_SIZE,
			});
			if (!comments.length) break;

			for (const comment of comments) {
				const nextContent = sanitizePlainText(comment.content);
				if (nextContent !== comment.content) {
					commentsChanged++;
					if (!dryRun) {
						comment.content = nextContent;
						await commentRepo.save(comment);
					}
				}
			}

			if (comments.length < BATCH_SIZE) break;
			commentOffset += BATCH_SIZE;
		}

		console.log(
			`Done (${dryRun ? 'DRY-RUN' : 'APPLY'}). Posts affected: ${postsChanged}, Comments affected: ${commentsChanged}`,
		);
	} finally {
		await AppDataSource.destroy();
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
