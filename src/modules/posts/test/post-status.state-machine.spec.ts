import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PostStatus } from '@common/enums';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import {
	assertTransition,
	PostStatusTransitionMap,
} from '../state-machine/post-status.state-machine';

describe('PostStatusStateMachine', () => {
	it('should define transition map', () => {
		expect(PostStatusTransitionMap).toBeDefined();
	});

	it.each([
		[PostStatus.DRAFT, PostStatus.PENDING, USER_ROLE.AUTHOR],
		[PostStatus.DRAFT, PostStatus.PENDING, USER_ROLE.ADMIN],
		[PostStatus.DRAFT, PostStatus.PUBLISHED, USER_ROLE.ADMIN],
		[PostStatus.PENDING, PostStatus.PUBLISHED, USER_ROLE.ADMIN],
		[PostStatus.PENDING, PostStatus.DRAFT, USER_ROLE.ADMIN],
		[PostStatus.PENDING, PostStatus.DRAFT, USER_ROLE.AUTHOR],
		[PostStatus.PUBLISHED, PostStatus.ARCHIVED, USER_ROLE.ADMIN],
		[PostStatus.PUBLISHED, PostStatus.ARCHIVED, USER_ROLE.AUTHOR],
		[PostStatus.ARCHIVED, PostStatus.DRAFT, USER_ROLE.ADMIN],
		[PostStatus.ARCHIVED, PostStatus.PUBLISHED, USER_ROLE.ADMIN],
		[PostStatus.DRAFT, PostStatus.SCHEDULED, USER_ROLE.ADMIN],
		[PostStatus.PENDING, PostStatus.SCHEDULED, USER_ROLE.ADMIN],
		[PostStatus.SCHEDULED, PostStatus.PUBLISHED, USER_ROLE.ADMIN],
		[PostStatus.SCHEDULED, PostStatus.DRAFT, USER_ROLE.ADMIN],
	])('allows %s -> %s for role %s', (from, to, role) => {
		expect(() => assertTransition(from, to, role)).not.toThrow();
	});

	it.each([
		[PostStatus.DRAFT, PostStatus.PUBLISHED, USER_ROLE.AUTHOR],
		[PostStatus.PENDING, PostStatus.PUBLISHED, USER_ROLE.AUTHOR],
		[PostStatus.ARCHIVED, PostStatus.DRAFT, USER_ROLE.AUTHOR],
		[PostStatus.ARCHIVED, PostStatus.PUBLISHED, USER_ROLE.AUTHOR],
		[PostStatus.DRAFT, PostStatus.SCHEDULED, USER_ROLE.AUTHOR],
		[PostStatus.PENDING, PostStatus.SCHEDULED, USER_ROLE.AUTHOR],
		[PostStatus.SCHEDULED, PostStatus.PUBLISHED, USER_ROLE.AUTHOR],
		[PostStatus.SCHEDULED, PostStatus.DRAFT, USER_ROLE.AUTHOR],
		[PostStatus.DRAFT, PostStatus.PENDING, USER_ROLE.USER],
	])('forbids %s -> %s for role %s', (from, to, role) => {
		expect(() => assertTransition(from, to, role)).toThrow(ForbiddenException);
	});

	it.each([
		[PostStatus.DRAFT, PostStatus.ARCHIVED, USER_ROLE.ADMIN],
		[PostStatus.PENDING, PostStatus.ARCHIVED, USER_ROLE.ADMIN],
		[PostStatus.PUBLISHED, PostStatus.PENDING, USER_ROLE.ADMIN],
		[PostStatus.PUBLISHED, PostStatus.DRAFT, USER_ROLE.ADMIN],
		[PostStatus.ARCHIVED, PostStatus.PENDING, USER_ROLE.ADMIN],
		[PostStatus.DRAFT, PostStatus.DRAFT, USER_ROLE.ADMIN],
	])('rejects invalid transition %s -> %s', (from, to, role) => {
		expect(() => assertTransition(from, to, role)).toThrow(BadRequestException);
	});
});

