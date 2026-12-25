import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../../database/prisma.service';
import { RequestWithUser } from '../types/auth-user';
import { IS_PUBLIC_KEY, SESSION_COOKIE } from '../../modules/auth/auth.constants';

interface JwtPayload {
  sub: string;
  username: string;
  role: 'ADMIN' | 'OPERATOR';
  tv: number;
  exp: number;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic && this.reflector.get<boolean>('skipSession', context.getClass())) return true;
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractToken(request);

    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException('Sesi login diperlukan');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, { algorithms: ['HS256'] });
      if (
        typeof payload.sub !== 'string' ||
        !/^[A-Za-z0-9_-]{1,80}$/.test(payload.sub) ||
        !Number.isSafeInteger(payload.tv) ||
        !Number.isSafeInteger(payload.exp)
      )
        throw new UnauthorizedException();
    } catch {
      if (isPublic) return true;
      throw new UnauthorizedException('Sesi login tidak valid atau telah berakhir');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        username: true,
        role: true,
        active: true,
        mustChangePassword: true,
        tokenVersion: true,
      },
    });

    if (!user || !user.active || user.tokenVersion !== payload.tv) {
      if (isPublic) return true;
      throw new UnauthorizedException('Akun tidak aktif atau sesi telah berakhir');
    }

    if (
      user.mustChangePassword &&
      !this.reflector.get<boolean>('passwordChangeAllowed', context.getHandler())
    ) {
      throw new ForbiddenException('Ganti password sebelum melanjutkan.');
    }
    request.user = {
      id: user.id,
      username: user.username,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };
    return true;
  }

  private extractToken(request: Request): string | null {
    const header = request.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      return header.slice(7).trim();
    }
    const cookies = (request as Request & { cookies?: Record<string, string> }).cookies;
    const session = cookies?.[SESSION_COOKIE];
    return typeof session === 'string' ? session : null;
  }
}
