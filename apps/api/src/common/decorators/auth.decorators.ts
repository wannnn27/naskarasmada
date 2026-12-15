import { SetMetadata } from '@nestjs/common';
import { IS_PUBLIC_KEY, ROLES_KEY, SKIP_CSRF_KEY } from '../../modules/auth/auth.constants';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const Roles = (...roles: Array<'ADMIN' | 'OPERATOR'>) => SetMetadata(ROLES_KEY, roles);
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);
