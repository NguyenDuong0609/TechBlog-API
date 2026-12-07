import {
	CanActivate,
	ExecutionContext,
	ForbiddenException,
	Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

const PRIVATE_IPV4 =
	/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

@Injectable()
export class MetricsAccessGuard implements CanActivate {
	constructor(private readonly configService: ConfigService) {}

	canActivate(context: ExecutionContext): boolean {
		const request = context.switchToHttp().getRequest<Request>();
		const ip = this.resolveIp(request);
		const allowlist = this.configService.get<string>('metrics.allowedIps', '');

		if (allowlist) {
			const allowed = allowlist
				.split(',')
				.map((entry) => entry.trim())
				.filter(Boolean);
			if (allowed.includes(ip)) {
				return true;
			}
			throw new ForbiddenException('Metrics access denied');
		}

		if (ip === '::1' || ip === '::ffff:127.0.0.1' || PRIVATE_IPV4.test(ip)) {
			return true;
		}
		throw new ForbiddenException('Metrics access denied');
	}

	private resolveIp(request: Request): string {
		const forwarded = request.headers['x-forwarded-for'];
		if (typeof forwarded === 'string' && forwarded.length) {
			return forwarded.split(',')[0].trim();
		}
		return request.ip || request.socket?.remoteAddress || '';
	}
}
