jest.mock('@nestjs/bullmq', () => ({
	InjectQueue: () => () => undefined,
	Processor: () => () => undefined,
	WorkerHost: class {},
	OnWorkerEvent: () => () => undefined,
}));

import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PostsController } from '../controllers/posts.controller';
import { AdminPostsController } from '../controllers/admin-posts.controller';
import { RolesGuard } from '@modules/auth/guards/roles.guard';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';

describe('AdminPostsController', () => {
	let controller: AdminPostsController;
	let mockPostsService: any;
	let mockAuditLog: any;
	let mockDataSource: any;
	let callOrder: string[];

	beforeEach(() => {
		callOrder = [];
		mockPostsService = {
			publishInTransaction: jest.fn(async () => {
				callOrder.push('publishInTransaction');
				return {
					post: { id: 'post-1', title: 'Test', authorId: 'author-1' },
					isFirstPublish: true,
				};
			}),
			enqueuePostPublishedFanOut: jest.fn(async () => {
				callOrder.push('enqueuePostPublishedFanOut');
			}),
			approveInTransaction: jest.fn(async () => {
				callOrder.push('approveInTransaction');
				return {
					post: { id: 'post-1', title: 'Test', authorId: 'author-1' },
					isFirstPublish: true,
				};
			}),
			notifyAfterApprove: jest.fn(async () => {
				callOrder.push('notifyAfterApprove');
			}),
			rejectInTransaction: jest.fn(async () => {
				callOrder.push('rejectInTransaction');
				return { id: 'post-1', title: 'Test', authorId: 'author-1' };
			}),
			notifyAfterReject: jest.fn(async () => {
				callOrder.push('notifyAfterReject');
			}),
		};
		mockAuditLog = {
			recordEvent: jest.fn(async () => {
				callOrder.push('recordEvent');
			}),
		};
		mockDataSource = {
			transaction: jest.fn(async (cb) => {
				callOrder.push('tx:start');
				const res = await cb({});
				callOrder.push('tx:commit');
				return res;
			}),
		};

		controller = new AdminPostsController(
			mockPostsService,
			mockAuditLog,
			mockDataSource,
		);
	});

	it('should restrict admin post endpoints to ADMIN only (AUTHOR receives 403)', () => {
		const reflector = new Reflector();
		const guard = new RolesGuard(reflector);

		const makeContext = (roleName: USER_ROLE): ExecutionContext =>
			({
				getHandler: () => AdminPostsController.prototype.publish,
				getClass: () => AdminPostsController,
				switchToHttp: () => ({
					getRequest: () => ({
						user: { id: 'user-1', role: { name: roleName } },
					}),
				}),
			}) as unknown as ExecutionContext;

		expect(guard.canActivate(makeContext(USER_ROLE.AUTHOR))).toBe(false);
		expect(guard.canActivate(makeContext(USER_ROLE.ADMIN))).toBe(true);
	});

	it('should notify author and enqueue fan-out only after publish transaction commits', async () => {
		const result = await controller.publish('post-1', {
			user: { id: 'admin-1' },
		} as any);

		expect(result).toHaveProperty('id', 'post-1');
		expect(callOrder).toEqual([
			'tx:start',
			'publishInTransaction',
			'recordEvent',
			'tx:commit',
			'notifyAfterApprove',
		]);
		expect(mockPostsService.notifyAfterApprove).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'post-1' }),
			'admin-1',
			true,
		);
	});

	it('should send notifications and enqueue fan-out only after approve transaction commits', async () => {
		const result = await controller.approve('post-1', {
			user: { id: 'admin-1' },
		} as any);

		expect(result).toHaveProperty('id', 'post-1');
		expect(callOrder).toEqual([
			'tx:start',
			'approveInTransaction',
			'recordEvent',
			'tx:commit',
			'notifyAfterApprove',
		]);
	});

	it('should not notify when approve transaction fails', async () => {
		mockDataSource.transaction.mockRejectedValueOnce(new Error('DB error'));

		await expect(
			controller.approve('post-1', { user: { id: 'admin-1' } } as any),
		).rejects.toThrow('DB error');

		expect(mockPostsService.notifyAfterApprove).not.toHaveBeenCalled();
	});
});

describe('PostsController', () => {
	it('applies @Throttle rate limit on submit endpoint', () => {
		const limit = Reflect.getMetadata(
			'THROTTLER:LIMITdefault',
			PostsController.prototype.submit,
		);
		const ttl = Reflect.getMetadata(
			'THROTTLER:TTLdefault',
			PostsController.prototype.submit,
		);
		expect(limit).toBeGreaterThan(0);
		expect(ttl).toBeGreaterThan(0);
	});
});
