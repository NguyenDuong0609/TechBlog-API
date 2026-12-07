import { NotFoundException } from '@nestjs/common';
import { ReactionsService } from '../services/reactions.service';
import { PostReaction } from '../entities/post-reaction.entity';

describe('ReactionsService', () => {
	let service: ReactionsService;
	let reactionRepo: Record<string, any>;
	let postRepo: Record<string, any>;
	let socketService: Record<string, jest.Mock>;
	let currentCount: number;
	let insertMock: jest.Mock;

	beforeEach(() => {
		currentCount = 5;
		insertMock = jest.fn(async () => ({ raw: [{ id: 'rx-1' }] }));

		reactionRepo = {
			delete: jest.fn(async () => ({ affected: 0 })),
			find: jest.fn(async () => []),
			createQueryBuilder: jest.fn(() => ({
				insert: jest.fn().mockReturnThis(),
				into: jest.fn().mockReturnThis(),
				values: jest.fn().mockReturnThis(),
				orIgnore: jest.fn().mockReturnThis(),
				returning: jest.fn().mockReturnThis(),
				execute: insertMock,
			})),
		};

		postRepo = {
			findOne: jest.fn(async () => ({
				id: 'post-1',
				reactionCount: currentCount,
			})),
			increment: jest.fn(async () => {
				currentCount += 1;
			}),
			createQueryBuilder: jest.fn(() => ({
				update: jest.fn().mockReturnThis(),
				set: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				execute: jest.fn(async () => {
					currentCount = Math.max(0, currentCount - 1);
					return { affected: 1 };
				}),
			})),
		};

		const manager = {
			getRepository: jest.fn((entity) =>
				entity === PostReaction ? reactionRepo : postRepo,
			),
		};
		reactionRepo.manager = {
			transaction: jest.fn((cb) => cb(manager)),
		};

		socketService = {
			emitToPost: jest.fn(),
		};

		service = new ReactionsService(
			reactionRepo as never,
			postRepo as never,
			socketService as never,
		);
	});

	it('should throw NotFoundException if post not found', async () => {
		postRepo.findOne.mockResolvedValueOnce(null);
		await expect(
			service.toggleReaction('nonexistent', 'user-1'),
		).rejects.toThrow(NotFoundException);
	});

	it('should add reaction when user has not reacted yet', async () => {
		reactionRepo.delete.mockResolvedValueOnce({ affected: 0 });

		const result = await service.toggleReaction('post-1', 'user-1', 'like');

		expect(result.reacted).toBe(true);
		expect(result.reactionCount).toBe(6);
		expect(insertMock).toHaveBeenCalled();
		expect(postRepo.increment).toHaveBeenCalledWith(
			{ id: 'post-1' },
			'reactionCount',
			1,
		);
		expect(socketService.emitToPost).toHaveBeenCalledWith(
			'post-1',
			'reaction_updated',
			expect.objectContaining({
				postId: 'post-1',
				reacted: true,
				reactionCount: 6,
			}),
		);
	});

	it('should remove reaction when user has already reacted', async () => {
		reactionRepo.delete.mockResolvedValueOnce({ affected: 1 });

		const result = await service.toggleReaction('post-1', 'user-1', 'like');

		expect(result.reacted).toBe(false);
		expect(result.reactionCount).toBe(4);
		expect(reactionRepo.delete).toHaveBeenCalledWith({
			postId: 'post-1',
			userId: 'user-1',
			type: 'like',
		});
		expect(postRepo.createQueryBuilder).toHaveBeenCalled();
		expect(socketService.emitToPost).toHaveBeenCalledWith(
			'post-1',
			'reaction_updated',
			expect.objectContaining({
				postId: 'post-1',
				reacted: false,
				reactionCount: 4,
			}),
		);
	});

	it('should return user reaction status', async () => {
		reactionRepo.find.mockResolvedValueOnce([{ type: 'like' }]);
		const result = await service.getMyReaction('post-1', 'user-1');
		expect(result.reacted).toBe(true);
		expect(result.reactions).toEqual(['like']);
	});

	it('should handle concurrent toggleReaction without duplicate key error or wrong count', async () => {
		let storedReaction: any = null;
		let currentCount = 5;

		const txReactionRepo: any = {
			delete: jest.fn(async () => {
				if (storedReaction) {
					storedReaction = null;
					return { affected: 1 };
				}
				return { affected: 0 };
			}),
			createQueryBuilder: jest.fn(() => ({
				insert: jest.fn().mockReturnThis(),
				into: jest.fn().mockReturnThis(),
				values: jest.fn().mockReturnThis(),
				orIgnore: jest.fn().mockReturnThis(),
				returning: jest.fn().mockReturnThis(),
				execute: jest.fn(async () => {
					if (storedReaction) {
						return { raw: [] };
					}
					storedReaction = {
						id: 'rx-1',
						postId: 'post-1',
						userId: 'user-1',
						type: 'like',
					};
					return { raw: [{ id: 'rx-1' }] };
				}),
			})),
		};

		const txPostRepo: any = {
			findOne: jest.fn(async () => ({
				id: 'post-1',
				reactionCount: currentCount,
			})),
			increment: jest.fn(async () => {
				currentCount += 1;
			}),
			createQueryBuilder: jest.fn(() => ({
				update: jest.fn().mockReturnThis(),
				set: jest.fn().mockReturnThis(),
				where: jest.fn().mockReturnThis(),
				execute: jest.fn(async () => {
					currentCount = Math.max(0, currentCount - 1);
					return { affected: 1 };
				}),
			})),
		};

		const txManager = {
			getRepository: jest.fn((entity) =>
				entity.name === 'PostReaction' ? txReactionRepo : txPostRepo,
			),
		};

		Object.assign(reactionRepo, {
			manager: {
				transaction: jest.fn((cb) => cb(txManager)),
			},
			findOneBy: jest.fn(async () => storedReaction),
			save: jest.fn(async () => {
				if (storedReaction) {
					const err: any = new Error(
						'duplicate key value violates unique constraint',
					);
					err.code = '23505';
					throw err;
				}
				// Simulate delay between check and insert
				await new Promise((r) => setTimeout(r, 10));
				if (storedReaction) {
					const err: any = new Error(
						'duplicate key value violates unique constraint',
					);
					err.code = '23505';
					throw err;
				}
				storedReaction = { id: 'rx-1' };
				return storedReaction;
			}),
		});

		const results = await Promise.all([
			service.toggleReaction('post-1', 'user-1', 'like'),
			service.toggleReaction('post-1', 'user-1', 'like'),
		]);

		expect(results).toHaveLength(2);
		expect(currentCount).toBe(6);
		expect(results[0].reactionCount).toBe(6);
	});
});
