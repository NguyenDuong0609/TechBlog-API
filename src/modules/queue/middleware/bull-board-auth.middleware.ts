import { Injectable, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { NextFunction, Request, Response } from 'express';
import { USER_ROLE } from '@modules/user-roles/entities/user-role.entity';
import { extractCookieToken } from '@modules/auth/utils/cookie-token.extractor';

@Injectable()
export class BullBoardAuthMiddleware implements NestMiddleware {
	private readonly jwtService: JwtService;

	constructor(
		private readonly configService: ConfigService,
		private readonly dataSource: DataSource,
	) {
		this.jwtService = new JwtService({
			secret: this.configService.getOrThrow<string>('jwt.accessTokenSecret'),
		});
	}

	async use(req: Request, res: Response, next: NextFunction): Promise<void> {
		const token =
			extractCookieToken(req, 'access_token') ||
			req.headers.authorization?.replace(/^Bearer\s+/i, '');

		if (!token) {
			res.status(401).json({ message: 'Authentication required' });
			return;
		}

		try {
			const payload = await this.jwtService.verifyAsync<{ user_id?: string }>(
				token,
			);
			const userId = payload.user_id;
			if (!userId) {
				res.status(401).json({ message: 'Invalid token' });
				return;
			}

			const rows = await this.dataSource.query(
				`SELECT r.name AS role
				 FROM users u
				 JOIN user_roles r ON r.id = u.role_id
				 WHERE u.id = $1 AND u."isActive" = true AND u.deleted_at IS NULL`,
				[userId],
			);

			if (rows[0]?.role !== USER_ROLE.ADMIN) {
				res.status(403).json({ message: 'Admin access required' });
				return;
			}
			next();
		} catch {
			res.status(401).json({ message: 'Invalid or expired token' });
		}
	}
}
