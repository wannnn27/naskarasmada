import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { AUDIT_ACTIONS } from '../audit-logs/audit-actions';
import { AuthService } from '../auth/auth.service';
import { AuthUser } from '../../common/types/auth-user';
import { paginated } from '../../common/dto/pagination.dto';
import { formatWibTimestamp, normalizeText } from '../../common/utils/date';
import { CreateUserDto, ResetPasswordDto, UpdateUserDto, UserQueryDto } from './dto/user.dto';

export function generatePassword(): string {
  // Huruf dan digit wajib selalu tersedia di samping 144 bit acak.
  return randomBytes(18).toString('base64url') + 'A1';
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private mapUser(user: {
    id: string;
    username: string;
    role: 'ADMIN' | 'OPERATOR';
    active: boolean;
    mustChangePassword: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
  }) {
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      active: user.active,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      lastLoginDisplay: user.lastLoginAt ? formatWibTimestamp(user.lastLoginAt) : null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async list(query: UserQueryDto) {
    const q = normalizeText(query.q);
    const where: Prisma.UserWhereInput = {};
    if (q) where.username = { contains: q, mode: 'insensitive' };
    if (query.role) where.role = query.role;
    if (query.active !== undefined) where.active = query.active;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ role: 'asc' }, { username: 'asc' }],
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
        select: {
          id: true,
          username: true,
          role: true,
          active: true,
          mustChangePassword: true,
          lastLoginAt: true,
          createdAt: true,
        },
      }),
    ]);
    return paginated(
      rows.map((row) => this.mapUser(row)),
      total,
      query.page,
      query.perPage,
    );
  }

  async create(dto: CreateUserDto, actor: AuthUser) {
    const username = normalizeText(dto.username).toLowerCase();
    try {
      const user = await this.prisma.user.create({
        data: {
          username,
          passwordHash: await AuthService.hashPassword(dto.password),
          role: dto.role,
          active: true,
          mustChangePassword: true,
        },
      });
      await this.audit.record({
        actor,
        action: AUDIT_ACTIONS.USER_CREATED,
        entityType: 'user',
        entityId: user.id,
        metadata: { role: user.role },
      });
      return this.mapUser(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Username sudah digunakan');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(29117, 1)`;
      const user = await tx.user.findUnique({ where: { id } });
      if (!user) throw new NotFoundException('Akun tidak ditemukan');
      if (id === actor.id && dto.active === false) {
        throw new BadRequestException('Tidak dapat menonaktifkan akun sendiri');
      }
      if (id === actor.id && dto.role && dto.role !== user.role) {
        throw new BadRequestException('Tidak dapat mengubah peran akun sendiri');
      }

      if (user.role === 'ADMIN' && (dto.role === 'OPERATOR' || dto.active === false)) {
        const remainingAdmins = await tx.user.count({
          where: { role: 'ADMIN', active: true, id: { not: id } },
        });
        if (remainingAdmins === 0) {
          throw new BadRequestException('Minimal satu admin aktif harus tersedia');
        }
      }

      return tx.user.update({
        where: { id },
        data: {
          ...(dto.role !== undefined ? { role: dto.role } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
          ...(dto.active === false || (dto.role !== undefined && dto.role !== user.role)
            ? { tokenVersion: { increment: 1 } }
            : {}),
        },
      });
    });
    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.USER_UPDATED,
      entityType: 'user',
      entityId: updated.id,
      metadata: { role: updated.role, active: updated.active },
    });

    return this.mapUser(updated);
  }

  async resetPassword(id: string, dto: ResetPasswordDto, actor: AuthUser) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Akun tidak ditemukan');

    const password = dto.password ?? generatePassword();
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        passwordHash: await AuthService.hashPassword(password),
        mustChangePassword: true,
        tokenVersion: { increment: 1 },
      },
    });

    await this.audit.record({
      actor,
      action: AUDIT_ACTIONS.USER_PASSWORD_RESET,
      entityType: 'user',
      entityId: updated.id,
      metadata: { generated: dto.password === undefined },
    });

    return {
      user: this.mapUser(updated),
      temporaryPassword: dto.password === undefined ? password : undefined,
    };
  }

  async deactivate(id: string, actor: AuthUser) {
    return this.update(id, { active: false }, actor);
  }
}
