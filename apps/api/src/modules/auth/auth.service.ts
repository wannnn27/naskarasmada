import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';
import { Response } from 'express';
import { issueCsrf, validCsrf } from '../../common/security/csrf';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app-config.service';
import { AuditService } from '../audit-logs/audit.service';
import { AUDIT_ACTIONS } from '../audit-logs/audit-actions';
import { AuthUser } from '../../common/types/auth-user';
import { normalizeText } from '../../common/utils/date';
import { ChangePasswordDto, LoginDto } from './dto/auth.dto';
import { CSRF_COOKIE, SESSION_COOKIE } from './auth.constants';

const ARGON2_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

export interface SessionUser {
  id: string;
  username: string;
  role: 'ADMIN' | 'OPERATOR';
  mustChangePassword: boolean;
}

@Injectable()
export class AuthService {
  private dummyHashPromise?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  static async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  private dummyHash(): Promise<string> {
    this.dummyHashPromise ??= AuthService.hashPassword(randomBytes(24).toString('hex'));
    return this.dummyHashPromise;
  }

  private cookieOptions(maxAgeMs: number) {
    return {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: this.config.cookieSameSite,
      path: '/',
      maxAge: maxAgeMs,
    };
  }

  setSessionCookies(response: Response, token: string, csrfToken: string): void {
    const ttlMs = this.config.sessionTtlHours * 60 * 60 * 1000;
    response.cookie(SESSION_COOKIE, token, this.cookieOptions(ttlMs));
    response.cookie(CSRF_COOKIE, csrfToken, {
      ...this.cookieOptions(ttlMs),
      httpOnly: false,
    });
  }

  clearSessionCookies(response: Response): void {
    response.clearCookie(SESSION_COOKIE, { path: '/' });
    response.clearCookie(CSRF_COOKIE, { path: '/' });
  }

  ensureCsrfCookie(response: Response, existing: unknown, session: unknown): string {
    const token = validCsrf(this.config.jwtSecret, session, existing)
      ? existing
      : issueCsrf(this.config.jwtSecret, session);
    response.cookie(CSRF_COOKIE, token, {
      ...this.cookieOptions(this.config.sessionTtlHours * 60 * 60 * 1000),
      httpOnly: false,
    });
    return token;
  }

  private toSessionUser(user: User): SessionUser {
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    };
  }

  async login(
    dto: LoginDto,
    context: { ip: string; userAgent: string },
    response: Response,
  ): Promise<{ user: SessionUser; csrfToken: string }> {
    const username = normalizeText(dto.username).toLowerCase();
    const password = dto.password;
    const user = await this.prisma.user.findUnique({ where: { username } });

    if (!user) {
      // Verifikasi dummy agar waktu respons tidak membocorkan username terdaftar.
      try {
        await argon2.verify(await this.dummyHash(), password);
      } catch {
        /* ignore */
      }
      await this.audit.record({
        action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
        entityType: 'auth',
        metadata: { reason: 'invalid_credentials' },
        ipAddress: context.ip,
        userAgent: context.userAgent,
      });
      throw new UnauthorizedException('Username atau password salah');
    }

    let valid = false;
    try {
      valid = await argon2.verify(user.passwordHash, password);
    } catch {
      valid = false;
    }

    if (!valid || !user.active) {
      await this.audit.record({
        action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
        entityType: 'auth',
        entityId: user.id,
        metadata: { reason: user.active ? 'invalid_credentials' : 'inactive_account' },
        ipAddress: context.ip,
        userAgent: context.userAgent,
      });
      throw new UnauthorizedException('Username atau password salah');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const token = await this.jwt.signAsync(
      { sub: user.id, username: user.username, role: user.role, tv: user.tokenVersion },
      { expiresIn: `${this.config.sessionTtlHours}h` },
    );
    const csrfToken = issueCsrf(this.config.jwtSecret, token);
    this.setSessionCookies(response, token, csrfToken);

    await this.audit.record({
      actor: {
        id: user.id,
        username: user.username,
        role: user.role,
        tokenVersion: user.tokenVersion,
      },
      action: AUDIT_ACTIONS.AUTH_LOGIN_SUCCEEDED,
      entityType: 'auth',
      entityId: user.id,
      metadata: { role: user.role },
      ipAddress: context.ip,
      userAgent: context.userAgent,
    });

    return { user: this.toSessionUser(user), csrfToken };
  }

  async me(user: AuthUser): Promise<SessionUser> {
    const record = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!record || !record.active) {
      throw new UnauthorizedException('Akun tidak aktif');
    }
    return this.toSessionUser(record);
  }

  async logout(
    user: AuthUser | undefined,
    context: { ip: string; userAgent: string },
    response: Response,
  ): Promise<{ ok: true }> {
    this.clearSessionCookies(response);
    if (user) {
      await this.prisma.user.updateMany({
        where: { id: user.id, tokenVersion: user.tokenVersion },
        data: { tokenVersion: { increment: 1 } },
      });
      await this.audit.record({
        actor: user,
        action: AUDIT_ACTIONS.AUTH_LOGOUT,
        entityType: 'auth',
        entityId: user.id,
        ipAddress: context.ip,
        userAgent: context.userAgent,
      });
    }
    return { ok: true };
  }

  async changePassword(
    user: AuthUser,
    dto: ChangePasswordDto,
    context: { ip: string; userAgent: string },
  ): Promise<{ ok: true; reauthRequired: true }> {
    const record = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!record) throw new NotFoundException('Akun tidak ditemukan');

    let valid = false;
    try {
      valid = await argon2.verify(record.passwordHash, dto.currentPassword);
    } catch {
      valid = false;
    }
    if (!valid) throw new BadRequestException('Password saat ini salah');
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('Password baru harus berbeda dari password saat ini');
    }

    const changed = await this.prisma.user.updateMany({
      where: { id: user.id, tokenVersion: user.tokenVersion, active: true },
      data: {
        passwordHash: await AuthService.hashPassword(dto.newPassword),
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
      },
    });

    if (!changed.count) throw new UnauthorizedException('Sesi sudah berakhir');
    await this.audit.record({
      actor: user,
      action: AUDIT_ACTIONS.AUTH_PASSWORD_CHANGED,
      entityType: 'user',
      entityId: user.id,
      ipAddress: context.ip,
      userAgent: context.userAgent,
    });

    return { ok: true, reauthRequired: true };
  }
}
