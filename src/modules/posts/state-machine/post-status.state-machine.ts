import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PostStatus } from '@common/enums';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';

export const PostStatusTransitionMap: Record<
	PostStatus,
	Partial<Record<PostStatus, USER_ROLE[]>>
> = {
	[PostStatus.DRAFT]: {
		[PostStatus.PENDING]: [USER_ROLE.AUTHOR, USER_ROLE.ADMIN],
		[PostStatus.PUBLISHED]: [USER_ROLE.ADMIN],
		[PostStatus.SCHEDULED]: [USER_ROLE.ADMIN],
	},
	[PostStatus.PENDING]: {
		[PostStatus.PUBLISHED]: [USER_ROLE.ADMIN],
		[PostStatus.DRAFT]: [USER_ROLE.ADMIN, USER_ROLE.AUTHOR],
		[PostStatus.SCHEDULED]: [USER_ROLE.ADMIN],
	},
	[PostStatus.SCHEDULED]: {
		[PostStatus.PUBLISHED]: [USER_ROLE.ADMIN],
		[PostStatus.DRAFT]: [USER_ROLE.ADMIN],
	},
	[PostStatus.PUBLISHED]: {
		[PostStatus.ARCHIVED]: [USER_ROLE.ADMIN, USER_ROLE.AUTHOR],
	},
	[PostStatus.ARCHIVED]: {
		[PostStatus.DRAFT]: [USER_ROLE.ADMIN],
		[PostStatus.PUBLISHED]: [USER_ROLE.ADMIN],
	},
};

export function extractRoleName(
	role?: string | { name?: string },
): string | undefined {
	return typeof role === 'object' ? role?.name : role;
}

export function assertTransition(
	from: PostStatus,
	to: PostStatus,
	role?: string | { name?: string },
): void {
	const allowedForTarget = PostStatusTransitionMap[from]?.[to];
	if (!allowedForTarget) {
		throw new BadRequestException(
			`Invalid post status transition from ${from} to ${to}`,
		);
	}

	const roleName = extractRoleName(role) as USER_ROLE | undefined;
	if (!roleName || !allowedForTarget.includes(roleName)) {
		throw new ForbiddenException(
			`Role ${roleName || 'unknown'} is not allowed to transition post from ${from} to ${to}`,
		);
	}
}
