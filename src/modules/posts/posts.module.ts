import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Post } from './entities/post.entity';
import { PostModerationLog } from './entities/post-moderation-log.entity';
import { PostRevision } from './entities/post-revision.entity';
import { Category } from '../categories/entities/category.entity';
import { Tag } from '../tags/entities/tag.entity';
import { User } from '../users/entities/user.entity';
import { PostsService } from './services/posts.service';
import { PostsController } from './controllers/posts.controller';
import { AdminPostsController } from './controllers/admin-posts.controller';
import { AuthorsController } from './controllers/authors.controller';
import { PostRepository } from '@repositories/post.repository';
import { AuditLogModule } from 'src/observability/audit-log.module';
import { CategoriesModule } from '../categories/categories.module';
import { TagsModule } from '../tags/tags.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FollowsModule } from '../follows/follows.module';
import { QueueModule } from '../queue/queue.module';

@Module({
	imports: [
		TypeOrmModule.forFeature([
			Post,
			PostModerationLog,
			PostRevision,
			Category,
			Tag,
			User,
		]),
		AuditLogModule,
		CategoriesModule,
		TagsModule,
		NotificationsModule,
		FollowsModule,
		forwardRef(() => QueueModule),
	],
	controllers: [PostsController, AdminPostsController, AuthorsController],
	providers: [
		PostsService,
		{ provide: 'PostsRepositoryInterface', useClass: PostRepository },
	],
	exports: [PostsService, 'PostsRepositoryInterface'],
})
export class PostsModule {}
