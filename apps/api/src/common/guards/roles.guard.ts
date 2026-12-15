import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthUser } from '../types/auth-user';
import { ROLES_KEY } from '../../modules/auth/auth.constants';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Array<'ADMIN' | 'OPERATOR'>>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Akses staf TU diperlukan');
    }
    if (!required.includes(user.role)) {
      throw new ForbiddenException(
        required.includes('ADMIN') ? 'Akses admin diperlukan' : 'Akses staf TU diperlukan',
      );
    }
    return true;
  }
}
