import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { CSRF_COOKIE, CSRF_HEADER, SKIP_CSRF_KEY } from '../../modules/auth/auth.constants';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return true;

    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;
    // Klien API dengan Bearer token tidak memakai cookie, sehingga tidak rentan CSRF.
    if (request.headers.authorization?.startsWith('Bearer ')) return true;

    const cookies = (request as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const cookieToken = cookies[CSRF_COOKIE] ?? '';
    const headerToken = String(request.headers[CSRF_HEADER] ?? '');
    if (!cookieToken || !headerToken) {
      throw new ForbiddenException('Token CSRF tidak ditemukan. Muat ulang halaman.');
    }
    const left = Buffer.from(cookieToken);
    const right = Buffer.from(headerToken);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new ForbiddenException('Token CSRF tidak valid. Muat ulang halaman.');
    }
    return true;
  }
}
