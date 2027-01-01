import { cloudDemo } from '@/lib/cloud-demo';
import { queryOptions } from '@tanstack/react-query';
import { request } from '@/lib/api';
import type { LetterTemplate } from '@/lib/types';

interface TemplateListResponse {
  maxTemplateBytes: number;
  items: LetterTemplate[];
}

export const adminTemplates = queryOptions({
  queryKey: ['letter-templates', 'admin'],
  queryFn: async () => !cloudDemo && import.meta.env.MODE === 'preview'
    ? { items: (await import('./demo-data')).catalog, maxTemplateBytes: 0 }
    : request<TemplateListResponse>('/letter-templates?includeInactive=true'),
});
