import { Module } from '@nestjs/common';
import { EmployeesModule } from '../employees/employees.module';
import { StudentsModule } from '../students/students.module';
import { StaffSearchController } from './staff-search.controller';
import { StaffSearchService } from './staff-search.service';

@Module({
  imports: [EmployeesModule, StudentsModule],
  controllers: [StaffSearchController],
  providers: [StaffSearchService],
})
export class StaffSearchModule {}
