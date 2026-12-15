import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export function throwValidation(message: string, errors: Record<string, string>): void {
  if (Object.keys(errors).length > 0) {
    throw new BadRequestException({ message, details: errors });
  }
}

export function uniqueFieldMessage(error: unknown, labels: Record<string, string>): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const target = Array.isArray(error.meta?.target) ? (error.meta?.target as string[]) : [];
    const field = target[0] ?? 'data';
    throw new ConflictException(`${labels[field] ?? field} sudah digunakan`);
  }
  throw error;
}
