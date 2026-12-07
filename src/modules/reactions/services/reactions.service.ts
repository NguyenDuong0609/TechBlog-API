import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PostReaction } from '../entities/post-reaction.entity';
import { Post } from '../../posts/entities/post.entity';
import { PostStatus } from '@common/enums';
import { SocketService } from '../../socket/services/socket.service';

@Injectable()
export class ReactionsService {
	constructor(
		@InjectRepository(PostReaction)
		private readonly reactionRepo: Repository<PostReaction>,
		@InjectRepository(Post)
		private readonly postRepo: Repository<Post>,
		@Optional() private readonly socketService?: SocketService,
	) {}

	async toggleReaction(
		postId: string,
		userId: string,
		type = 'like',
	): Promise<{ reacted: boolean; reactionCount: number; type: string }> {
		const { reacted, updatedCount } =
			await this.reactionRepo.manager.transaction(async (manager) => {
				const txReactionRepo = manager.getRepository(PostReaction);
				const txPostRepo = manager.getRepository(Post);

				const post = await txPostRepo.findOne({
					where: { id: postId, status: PostStatus.PUBLISHED },
					select: ['id', 'reactionCount'],
				});
				if (!post) {
					throw new NotFoundException(`Post #${postId} not found`);
				}

				const deleted = await txReactionRepo.delete({ postId, userId, type });
				let isReacted = false;

				if ((deleted.affected || 0) > 0) {
					await txPostRepo
						.createQueryBuilder()
						.update(Post)
						.set({
							reactionCount: () => 'GREATEST(0, "reactionCount" - 1)',
						})
						.where('id = :postId', { postId })
						.execute();
					isReacted = false;
				} else {
					const insertResult = await txReactionRepo
						.createQueryBuilder()
						.insert()
						.into(PostReaction)
						.values({ postId, userId, type })
						.orIgnore()
						.returning('id')
						.execute();
					const inserted =
						Array.isArray(insertResult.raw) && insertResult.raw.length > 0;
					if (inserted) {
						await txPostRepo.increment({ id: postId }, 'reactionCount', 1);
					}
					isReacted = true;
				}

				const updatedPost = await txPostRepo.findOne({
					where: { id: postId },
					select: ['reactionCount'],
				});
				return {
					reacted: isReacted,
					updatedCount: updatedPost?.reactionCount ?? 0,
				};
			});

		// Emit realtime reaction update to all readers in post room
		this.socketService?.emitToPost(postId, 'reaction_updated', {
			postId,
			reactionCount: updatedCount,
			reacted,
			type,
		});

		return { reacted, reactionCount: updatedCount, type };
	}

	async getMyReaction(
		postId: string,
		userId: string,
	): Promise<{ reacted: boolean; reactions: string[] }> {
		const found = await this.reactionRepo.find({
			where: { postId, userId },
			select: ['type'],
		});

		return {
			reacted: found.length > 0,
			reactions: found.map((r) => r.type),
		};
	}

	async getReactionCount(postId: string): Promise<number> {
		const post = await this.postRepo.findOne({
			where: { id: postId, status: PostStatus.PUBLISHED },
			select: ['reactionCount'],
		});
		return post?.reactionCount ?? 0;
	}
}
