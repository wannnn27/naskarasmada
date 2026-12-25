import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppConfigModule } from './config/app-config.module';
import { PrismaModule } from './database/prisma.module';
import { StorageModule } from './storage/storage.module';
import { RequestValidationPipe } from './common/pipes/request-validation.pipe';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { CsrfGuard } from './common/guards/csrf.guard';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { StaffSearchModule } from './modules/staff-search/staff-search.module';
import { StudentsModule } from './modules/students/students.module';
import { ArchiveCodesModule } from './modules/archive-codes/archive-codes.module';
import { LetterTemplatesModule } from './modules/letter-templates/letter-templates.module';
import { LettersModule } from './modules/letters/letters.module';
import { ArchivesModule } from './modules/archives/archives.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { HealthModule } from './modules/health/health.module';
import { NeonModule } from './modules/neon/neon.module';

@Module({
  imports: [
    AppConfigModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    StorageModule,
    AuditLogsModule,
    AuthModule,
    UsersModule,
    EmployeesModule,
    StudentsModule,
    StaffSearchModule,
    ArchiveCodesModule,
    LetterTemplatesModule,
    LettersModule,
    ArchivesModule,
    DashboardModule,
    HealthModule,
    NeonModule,
  ],
  providers: [
    { provide: APP_PIPE, useClass: RequestValidationPipe },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
})
export class AppModule {}
