/**
 * Shared cache namespace constants.
 *
 * Kept in a neutral module so services can invalidate each other's caches
 * without creating circular imports between feature modules.
 */
export const POSTS_CACHE_NAMESPACE = 'posts';
export const ADMIN_IDS_CACHE_NAMESPACE = 'admin-users';
export const USERS_CACHE_NAMESPACE = 'users';
