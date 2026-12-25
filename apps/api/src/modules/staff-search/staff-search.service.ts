import { Injectable } from '@nestjs/common';
import { EmployeesService } from '../employees/employees.service';
import { StudentsService } from '../students/students.service';
import { StaffSearchQueryDto } from './dto/staff-search-query.dto';

@Injectable()
export class StaffSearchService {
  constructor(
    private readonly employees: EmployeesService,
    private readonly students: StudentsService,
  ) {}

  async search({ q, kategori, limit }: StaffSearchQueryDto) {
    if (kategori === 'guru') {
      const rows = await this.employees.searchActive(q, limit);
      return {
        items: rows.map(({ nip, nama, jabatan }) => ({
          id: nip,
          name: nama,
          identifier: nip,
          detail: jabatan,
        })),
      };
    }
    const rows = await this.students.searchActive(q, limit);
    return {
      items: rows.map(({ nis, nama, kelas, nisn }) => ({
        id: nis,
        name: nama,
        identifier: nis,
        detail: `${kelas} · NISN ${nisn}`,
      })),
    };
  }
}
