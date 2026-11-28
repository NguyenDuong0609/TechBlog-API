import { DataSource } from 'typeorm';
import { PostStatus, PostLevel } from '@common/enums';
import { User } from '../../modules/users/entities/user.entity';
import { UserRole } from '../../modules/user-roles/entities/user-role.entity';
import { Category } from '../../modules/categories/entities/category.entity';
import { Series } from '../../modules/series/entities/series.entity';
import { SeriesPost } from '../../modules/series/entities/series-post.entity';
import { Post } from '../../modules/posts/entities/post.entity';
import { createContextLogger } from '../../configs/logger.config';
import { markdownToTipTap } from './markdown-to-tiptap';

const logger = createContextLogger('BlogContentSeed');

// Sample blog datasets copied from the TechBlog-UI client repo (scripts/data).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const FRONTEND_POSTS = require('./blog-content/frontend.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const LARAVEL_POSTS = require('./blog-content/laravel.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const NESTJS_POSTS = require('./blog-content/nestjs.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const DEVOPS_POSTS = require('./blog-content/devops.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const K8S_ARGOCD_POSTS = require('./blog-content/k8s-argocd.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const K8S_VIETTQ_POSTS = require('./blog-content/k8s-viettq.js');

interface BlogAuthorSeed {
	username: string;
	name: string;
	firstName: string;
	lastName: string;
	email: string;
	password: string;
	avatar: string;
	bio: string;
}

const BLOG_AUTHORS: BlogAuthorSeed[] = [
	{
		username: 'thangtd90',
		name: 'Tran Duc Thang',
		firstName: 'Tran',
		lastName: 'Duc Thang',
		email: 'thangtd90@example.com',
		password: 'Password123!',
		avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Thang',
		bio: 'Senior DevOps & Backend Engineer. Passionate about Kubernetes, Docker, Cloud Native & High-concurrency systems.',
	},
	{
		username: 'alice_dev',
		name: 'Alice Developer',
		firstName: 'Alice',
		lastName: 'Developer',
		email: 'alice_dev@example.com',
		password: 'Password123!',
		avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Alice',
		bio: 'Senior Fullstack Developer. Love React 19, Next.js App Router, TypeScript and Modern UI/UX Architecture.',
	},
	{
		username: 'hmquan08011996',
		name: 'Quân Huỳnh',
		firstName: 'Quân',
		lastName: 'Huỳnh',
		email: 'hmquan08011996@example.com',
		password: 'Password123!',
		avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=QuanHuynh',
		bio: 'Senior DevOps & Cloud Native Engineer tại Viblo. Đam mê Kubernetes, GitOps, ArgoCD, Microservices & High-availability Systems.',
	},
	{
		username: 'viettq',
		name: 'Trịnh Quốc Việt',
		firstName: 'Trịnh',
		lastName: 'Quốc Việt',
		email: 'viettq@example.com',
		password: 'Password123!',
		avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=TrinhQuocViet',
		bio: 'Senior DevOps / Cloud Solutions Architect tại Viblo. Chuyên sâu về Kubernetes, Terraform, Prometheus, CI/CD và kiến trúc Microservices phân tán.',
	},
];

const BLOG_CATEGORIES = [
	{ name: 'DevOps', slug: 'devops' },
	{ name: 'Backend', slug: 'backend' },
	{ name: 'Kubernetes', slug: 'kubernetes' },
	{ name: 'Frontend', slug: 'frontend' },
	{ name: 'Cloud', slug: 'cloud' },
];

const BLOG_SERIES = [
	{
		title: 'Modern Frontend Engineering',
		slug: 'modern-frontend-engineering',
		description:
			'Làm chủ React 19, Next.js 15, TypeScript nâng cao và tối ưu Core Web Vitals.',
		authorUsername: 'alice_dev',
	},
	{
		title: 'Laravel Enterprise Architecture',
		slug: 'laravel-enterprise-architecture',
		description:
			'Xây dựng hệ thống Laravel quy mô lớn với Clean Architecture, Queues, Redis và Octane.',
		authorUsername: 'thangtd90',
	},
	{
		title: 'NestJS High-Performance Microservices',
		slug: 'nestjs-high-performance-microservices',
		description:
			'Kiến trúc Microservices, RabbitMQ, Clean Architecture và Distributed Caching với NestJS.',
		authorUsername: 'thangtd90',
	},
	{
		title: 'Production DevOps & Cloud Engineering',
		slug: 'production-devops-cloud-engineering',
		description:
			'Tự động hóa CI/CD, Infrastructure as Code, Monitoring và Hardening hệ thống máy chủ.',
		authorUsername: 'thangtd90',
	},
	{
		title: 'ArgoCD & GitOps Kubernetes Practice',
		slug: 'argocd-gitops-kubernetes-practice',
		description:
			'Chuỗi bài viết thực chiến chuyên sâu về GitOps, cài đặt vận hành ArgoCD, Blue/Green Deployment với Argo Rollouts và kiến trúc Microservices trên Kubernetes.',
		authorUsername: 'hmquan08011996',
	},
	{
		title: 'Chinh phục Kubernetes từ số 0',
		slug: 'chinh-phuc-kubernetes-tu-so-0',
		description:
			'Lộ trình thực chiến toàn diện từ kiến trúc cơ bản, cài đặt cluster với kubeadm, lưu trữ PV/PVC, mạng Ingress, bảo mật RBAC đến giám sát Prometheus và GitOps.',
		authorUsername: 'viettq',
	},
];

function normalizeSlug(slug: string): string {
	if (!slug) return '';
	return slug
		.toString()
		.toLowerCase()
		.trim()
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[đĐ]/g, 'd')
		.replace(/[^a-z0-9 -]/g, '')
		.replace(/\s+/g, '-')
		.replace(/-+/g, '-')
		.replace(/-+$/, '')
		.replace(/^-+/, '');
}

interface BlogPostSeed {
	title: string;
	slug?: string;
	excerpt?: string;
	content: string[] | string;
	readTime?: number;
	views?: number;
	likes?: number;
	comments?: number;
	categorySlug?: string;
	seriesSlug?: string;
	authorUsername?: string;
	thumbnail?: string;
}

export async function seedBlogContent(dataSource: DataSource): Promise<void> {
	const userRepo = dataSource.getRepository(User);
	const roleRepo = dataSource.getRepository(UserRole);
	const categoryRepo = dataSource.getRepository(Category);
	const seriesRepo = dataSource.getRepository(Series);
	const seriesPostRepo = dataSource.getRepository(SeriesPost);
	const postRepo = dataSource.getRepository(Post);

	const authorRole =
		(await roleRepo.findOne({ where: { name: 'Author' } })) ??
		(await roleRepo.findOne({ where: { name: 'User' } }));
	if (!authorRole) {
		logger.warn('No Author/User role found; skipping blog content seed');
		return;
	}

	// 1. Authors → users
	const authors = new Map<string, User>();
	for (const a of BLOG_AUTHORS) {
		let user = await userRepo.findOne({ where: { username: a.username } });
		if (!user) {
			user = userRepo.create({
				username: a.username,
				email: a.email,
				password: a.password,
				first_name: a.firstName,
				last_name: a.lastName,
				avatar: a.avatar,
				avatarUrl: a.avatar,
				bio: a.bio,
				role: authorRole,
				isEmailVerified: true,
				isActive: true,
			});
			user = await userRepo.save(user);
			logger.info({ username: a.username }, 'Seeded blog author');
		} else {
			user.first_name = a.firstName;
			user.last_name = a.lastName;
			user.avatar = a.avatar;
			user.avatarUrl = a.avatar;
			user.bio = a.bio;
			if (!user.role) user.role = authorRole;
			user = await userRepo.save(user);
		}
		authors.set(a.username, user);
	}

	// 2. Categories
	const categories = new Map<string, Category>();
	for (const c of BLOG_CATEGORIES) {
		let category = await categoryRepo.findOne({ where: { slug: c.slug } });
		if (!category) {
			category = await categoryRepo.save(
				categoryRepo.create({ name: c.name, slug: c.slug }),
			);
		} else if (category.name !== c.name) {
			category.name = c.name;
			category = await categoryRepo.save(category);
		}
		categories.set(c.slug, category);
	}

	// 3. Series
	const seriesMap = new Map<string, Series>();
	for (const s of BLOG_SERIES) {
		const author =
			authors.get(s.authorUsername) ?? authors.values().next().value;
		let series = await seriesRepo.findOne({ where: { slug: s.slug } });
		if (!series) {
			series = await seriesRepo.save(
				seriesRepo.create({
					title: s.title,
					slug: s.slug,
					description: s.description,
					authorId: author.id,
				}),
			);
		} else {
			series.title = s.title;
			series.description = s.description;
			series.authorId = author.id;
			series = await seriesRepo.save(series);
		}
		seriesMap.set(s.slug, series);
	}

	// 4. Posts
	const allPosts: BlogPostSeed[] = [
		...FRONTEND_POSTS,
		...LARAVEL_POSTS,
		...NESTJS_POSTS,
		...DEVOPS_POSTS,
		...K8S_ARGOCD_POSTS,
		...K8S_VIETTQ_POSTS,
	];

	logger.info({ count: allPosts.length }, 'Seeding blog posts');

	const fallbackAuthor =
		authors.get('thangtd90') ?? authors.values().next().value;
	const fallbackCategory =
		categories.get('backend') ?? categories.values().next().value;
	const seriesOrder = new Map<string, number>();
	const now = Date.now();

	let seeded = 0;
	for (let idx = 0; idx < allPosts.length; idx++) {
		const p = allPosts[idx];
		try {
			const slug = normalizeSlug(p.slug || p.title);
			if (!slug) continue;

			const author = authors.get(p.authorUsername) ?? fallbackAuthor;
			const category = categories.get(p.categorySlug) ?? fallbackCategory;
			const series = p.seriesSlug ? seriesMap.get(p.seriesSlug) : null;
			const rawContent = Array.isArray(p.content)
				? p.content.join('\n')
				: p.content;

			const fields = {
				title: p.title,
				excerpt: p.excerpt || '',
				content: markdownToTipTap(rawContent || ''),
				coverImage:
					p.thumbnail ||
					'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?w=800&auto=format&fit=crop&q=60',
				status: PostStatus.PUBLISHED,
				level: series ? PostLevel.SERIES : PostLevel.BASIC,
				viewCount: p.views || 2500,
				readingTime: p.readTime || 8,
				reactionCount: p.likes || 120,
				commentCount: p.comments || 15,
				authorId: author.id,
				categoryId: category?.id ?? null,
				publishedAt: new Date(now - (allPosts.length - idx) * 3600_000),
			};

			let post = await postRepo.findOne({ where: { slug } });
			if (post) {
				Object.assign(post, fields);
				post = await postRepo.save(post);
			} else {
				post = await postRepo.save(postRepo.create({ slug, ...fields }));
			}

			if (series) {
				const order = seriesOrder.get(series.id) ?? 0;
				seriesOrder.set(series.id, order + 1);
				const existing = await seriesPostRepo.findOne({
					where: { seriesId: series.id, postId: post.id },
				});
				if (!existing) {
					await seriesPostRepo.save(
						seriesPostRepo.create({
							seriesId: series.id,
							postId: post.id,
							order,
						}),
					);
				} else if (existing.order !== order) {
					existing.order = order;
					await seriesPostRepo.save(existing);
				}
			}

			seeded++;
		} catch (error) {
			logger.error({ err: error, title: p.title }, 'Failed to seed blog post');
		}
	}
	logger.info({ seeded, total: allPosts.length }, 'Blog posts seeded');

	// 5. Refresh denormalized counters
	await dataSource.query(
		`UPDATE users SET "postCount" = (SELECT COUNT(*) FROM posts WHERE posts."authorId" = users.id) WHERE username = ANY($1)`,
		[BLOG_AUTHORS.map((a) => a.username)],
	);
	await dataSource.query(
		`UPDATE categories SET "postCount" = (SELECT COUNT(*) FROM posts WHERE posts."categoryId" = categories.id)`,
	);
	await dataSource.query(
		`UPDATE series SET "postCount" = (SELECT COUNT(*) FROM series_posts WHERE series_posts."seriesId" = series.id)`,
	);

	logger.info('Blog content seed completed');
}
