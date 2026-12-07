import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Comment } from './entities/comment.entity';
import { CommentClosure } from './entities/comment-closure.entity';
import { Post } from '../posts/entities/post.entity';
import { User } from '../users/entities/user.entity';
import { CommentsService } from './comments.service';
import { CommentsController } from './comments.controller';
import { AdminCommentsController } from './admin-comments.controller';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
	imports: [
		TypeOrmModule.forFeature([Comment, CommentClosure, Post, User]),
		NotificationsModule,
	],
	controllers: [CommentsController, AdminCommentsController],
	providers: [CommentsService],
	exports: [CommentsService],
})
export class CommentsModule {}
