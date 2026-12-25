import type { AuditAction } from './audit-actions';
import { Prisma } from '@prisma/client';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuthUser } from '../../common/types/auth-user';
import { normalizeText } from '../../common/utils/date';

export interface AuditEvent {
  actor?: AuthUser | null;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Audit log append-only. Kegagalan audit tidak boleh menggagalkan aksi bisnis,
   * tetapi tetap dicatat ke log proses tanpa PII.
   */
  async record(event: AuditEvent): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: event.actor?.id ?? null,
          actorName: event.actor?.username ?? 'anonymous',
          actorRole: event.actor?.role ?? 'PUBLIC',
          action: normalizeText(event.action).slice(0, 80),
          entityType: normalizeText(event.entityType).slice(0, 60),
          entityId: event.entityId ? String(event.entityId).slice(0, 80) : null,
          metadata: (event.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
          ipAddress: event.ipAddress ? event.ipAddress.slice(0, 64) : null,
          userAgent: event.userAgent ? event.userAgent.slice(0, 300) : null,
        },
      });
    } catch {
      this.logger.error({ message: 'Gagal menulis log audit', action: event.action });
    }
  }
}
