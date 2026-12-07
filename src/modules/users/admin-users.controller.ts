import {
	Body,
	ClassSerializerInterceptor,
	Controller,
	Delete,
	Get,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Query,
	Req,
	SerializeOptions,
	UploadedFiles,
	UseGuards,
	UseInterceptors,
	BadRequestException,
	NotImplementedException,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { QueryUserDto } from './dto/query-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { JwtAccessTokenGuard } from '@modules/auth/guards/jwt-access-token.guard';
import { Roles } from 'src/decorators/roles.decorator';
import { RolesGuard } from '@modules/auth/guards/roles.guard';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import {
	ApiBearerAuth,
	ApiBody,
	ApiConsumes,
	ApiOperation,
	ApiParam,
	ApiTags,
} from '@nestjs/swagger';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { ApiDocsPagination } from 'src/decorators/swagger-form-data.decorator';
import { RequestWithUser } from 'src/types/requests.type';
import {
	MAX_UPLOAD_SIZE,
	multipleImageUploadOptions,
	validateFileSignature,
} from 'src/shared/upload-validation';
import { ApiSuccessMessage } from 'src/decorators/api-success-message.decorator';
import { FeatureFlag } from '../../decorators/feature-flag.decorator';
import { AuditLogService } from '../../observability/audit-log.service';
import { DataSource } from 'typeorm';
import { LANGUAGES } from './entities/user.entity';

@Controller('admin/users')
@ApiTags('Admin Users')
@ApiBearerAuth('token')
@UseInterceptors(ClassSerializerInterceptor)
@UseGuards(JwtAccessTokenGuard, RolesGuard)
@Roles(USER_ROLE.ADMIN)
export class AdminUsersController {
	constructor(
		private readonly usersService: UsersService,
		private readonly auditLog: AuditLogService,
		private readonly dataSource: DataSource,
	) {}

	@Post()
	@ApiSuccessMessage('USER_CREATED')
	@ApiOperation({
		summary: 'Admin create new user',
		description: `
* Only admin can use this API

* Admin create user and give some specific information`,
	})
	@ApiBody({
		type: CreateUserDto,
		examples: {
			user_1: {
				value: {
					first_name: 'Jane',
					last_name: 'Smith',
					email: 'janesmith@example.com',
					username: 'janesmith',
					password: 'ExamplePass123!',
					phone_number: '+14155552672',
					address: [
						{
							street: '456 Oak Avenue',
							state: 'New York',
							city: 'New York City',
							postal_code: 10001,
							country: 'United States',
						},
					],
					interested_languages: [LANGUAGES.ENGLISH, LANGUAGES.FRENCH],
				} as CreateUserDto,
			},
			user_2: {
				value: {
					first_name: 'Robert',
					last_name: 'Johnson',
					email: 'robertj@example.com',
					username: 'robertj',
					password: 'ExamplePass123!',
				} as CreateUserDto,
			},
		},
	})
	async create(
		@Body() createUserDto: CreateUserDto,
		@Req() request: RequestWithUser,
	) {
		return this.dataSource.transaction(async (manager) => {
			const user = await this.usersService.createInTransaction(
				createUserDto,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'security',
					action: 'USER_CREATED',
					actorUserId: request.user.id,
					subjectUserId: user.id,
					resourceType: 'User',
					resourceId: user.id,
				},
				manager,
			);
			return user;
		});
	}

	@SerializeOptions({
		excludePrefixes: ['first', 'last'],
	})
	@Get()
	@ApiDocsPagination('User')
	@ApiOperation({ summary: 'Admin get list of users with filtering' })
	findAll(@Query() query: QueryUserDto) {
		return this.usersService.findAllWithFilters(query);
	}

	@Post('student-cards')
	@FeatureFlag('studentCardUploads')
	@ApiOperation({
		summary: 'Upload student-card files (not implemented)',
	})
	@ApiConsumes('multipart/form-data')
	@ApiBody({
		schema: {
			type: 'object',
			properties: {
				student_card_front: {
					type: 'string',
					format: 'binary',
				},
				student_card_back: {
					type: 'string',
					format: 'binary',
				},
				live_photos: {
					type: 'array',
					items: {
						type: 'string',
						format: 'binary',
					},
				},
			},
			required: ['student_card_front', 'student_card_back', 'live_photos'],
		},
	})
	@UseInterceptors(AnyFilesInterceptor(multipleImageUploadOptions))
	updateStudentCard(@UploadedFiles() files: Array<Express.Multer.File>) {
		if (!files?.length) {
			throw new BadRequestException('At least one file is required');
		}
		if (files.length > 5 || files.some((file) => file.size > MAX_UPLOAD_SIZE)) {
			throw new BadRequestException('Student card upload exceeds file limits');
		}
		files.forEach(validateFileSignature);
		throw new NotImplementedException(
			'Student-card storage is not configured for this project',
		);
	}

	@Delete(':id')
	@ApiSuccessMessage('USER_DELETED')
	@ApiParam({
		name: 'id',
		example: 'c3f68744-8d48-43bf-939e-4e6ad9d7e35b',
		description: 'User UUID',
	})
	async remove(
		@Param('id', ParseUUIDPipe) id: string,
		@Req() request: RequestWithUser,
	) {
		if (id === request.user.id) {
			throw new BadRequestException('You cannot delete your own account');
		}
		await this.dataSource.transaction(async (manager) => {
			await this.usersService.removeInTransaction(id, manager);
			await this.auditLog.recordEvent(
				{
					eventType: 'security',
					action: 'USER_DELETED',
					actorUserId: request.user.id,
					subjectUserId: id,
					resourceType: 'User',
					resourceId: id,
				},
				manager,
			);
		});
	}

	@Patch(':id/role')
	@ApiOperation({ summary: 'Admin update user role' })
	@ApiParam({ name: 'id', description: 'User UUID' })
	async updateRole(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: UpdateUserRoleDto,
		@Req() request: RequestWithUser,
	) {
		return this.dataSource.transaction(async (manager) => {
			const updated = await this.usersService.updateRole(
				id,
				dto.role,
				request.user.id,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'security',
					action: 'USER_ROLE_CHANGED',
					actorUserId: request.user.id,
					subjectUserId: id,
					resourceType: 'User',
					resourceId: id,
					metadata: { newRole: dto.role },
				},
				manager,
			);
			return updated;
		});
	}

	@Patch(':id/status')
	@ApiOperation({ summary: 'Admin lock or unlock user account' })
	@ApiParam({ name: 'id', description: 'User UUID' })
	async updateStatus(
		@Param('id', ParseUUIDPipe) id: string,
		@Body() dto: UpdateUserStatusDto,
		@Req() request: RequestWithUser,
	) {
		return this.dataSource.transaction(async (manager) => {
			const updated = await this.usersService.updateStatus(
				id,
				dto.isActive,
				request.user.id,
				manager,
			);
			await this.auditLog.recordEvent(
				{
					eventType: 'security',
					action: dto.isActive ? 'USER_UNLOCKED' : 'USER_LOCKED',
					actorUserId: request.user.id,
					subjectUserId: id,
					resourceType: 'User',
					resourceId: id,
					metadata: { isActive: dto.isActive },
				},
				manager,
			);
			return updated;
		});
	}
}
