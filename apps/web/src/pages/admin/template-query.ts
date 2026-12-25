import { queryOptions } from '@tanstack/react-query';
import { request } from '@/lib/api';
import type { LetterTemplate } from '@/lib/types';

interface TemplateListResponse {
  maxTemplateBytes: number;
  items: LetterTemplate[];
}

export const adminTemplates = queryOptions({
  queryKey: ['letter-templates', 'admin'],
  queryFn: () => request<TemplateListResponse>('/letter-templates?includeInactive=true'),
});
