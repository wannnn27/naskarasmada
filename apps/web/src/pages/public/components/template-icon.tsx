import {
  Award,
  Briefcase,
  Building2,
  CalendarDays,
  ClipboardList,
  FileCheck2,
  FileSignature,
  FileText,
  GraduationCap,
  Mail,
  ScrollText,
  Stethoscope,
  Users,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  'file-signature': FileSignature,
  'clipboard-user': ClipboardList,
  'calendar-minus': CalendarDays,
  'user-nurse': Stethoscope,
  'file-text': FileText,
  'file-lines': FileText,
  'file-check': FileCheck2,
  envelope: Mail,
  building: Building2,
  'user-graduate': GraduationCap,
  'graduation-cap': GraduationCap,
  award: Award,
  briefcase: Briefcase,
  users: Users,
  scroll: ScrollText,
};

export function TemplateIcon({ name, className }: { name?: string | null; className?: string }) {
  const Icon = (name ? ICONS[name] : undefined) ?? FileText;
  return <Icon className={className} aria-hidden="true" />;
}
