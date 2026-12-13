/* eslint-disable react-refresh/only-export-components */
import { Badge } from '@/components/ui/badge';
import { STATUS_TONES } from '@/lib/statusTones';
import { cn } from '@/lib/utils';

// Phone lead and source badges retain their original colors.
const phoneTones = {
  blue600: cn(STATUS_TONES.info, 'phone-skin:bg-blue-50 phone-skin:text-blue-600 phone-skin:border-blue-200'),
  cyan600: cn(STATUS_TONES.info, 'phone-skin:bg-cyan-50 phone-skin:text-cyan-600 phone-skin:border-cyan-200'),
  sky600: cn(STATUS_TONES.brand, 'phone-skin:bg-sky-50 phone-skin:text-sky-600 phone-skin:border-sky-200'),
  violet600: cn(STATUS_TONES.info, 'phone-skin:bg-violet-50 phone-skin:text-violet-600 phone-skin:border-violet-200'),
  pink600: cn(STATUS_TONES.info, 'phone-skin:bg-pink-50 phone-skin:text-pink-600 phone-skin:border-pink-200'),
  amber600: cn(STATUS_TONES.warning, 'phone-skin:bg-amber-50 phone-skin:text-amber-600 phone-skin:border-amber-200'),
  emerald800: cn(STATUS_TONES.success, 'phone-skin:bg-emerald-100 phone-skin:text-emerald-800 phone-skin:border-emerald-300'),
  yellow700: cn(STATUS_TONES.warning, 'phone-skin:bg-yellow-50 phone-skin:text-yellow-700 phone-skin:border-yellow-200'),
  blue700: cn(STATUS_TONES.info, 'phone-skin:bg-blue-50 phone-skin:text-blue-700 phone-skin:border-blue-200'),
  indigo700: cn(STATUS_TONES.info, 'phone-skin:bg-indigo-50 phone-skin:text-indigo-700 phone-skin:border-indigo-200'),
  orange600: cn(STATUS_TONES.warning, 'phone-skin:bg-orange-50 phone-skin:text-orange-600 phone-skin:border-orange-200'),
  emerald700: cn(STATUS_TONES.success, 'phone-skin:bg-emerald-50 phone-skin:text-emerald-700 phone-skin:border-emerald-200'),
  green800: cn(STATUS_TONES.success, 'phone-skin:bg-green-50 phone-skin:text-green-800 phone-skin:border-green-200'),
  red600: cn(STATUS_TONES.danger, 'phone-skin:bg-red-50 phone-skin:text-red-600 phone-skin:border-red-200'),
  gray500: cn(STATUS_TONES.neutral, 'phone-skin:bg-gray-100 phone-skin:text-gray-500 phone-skin:border-gray-200'),
  purple600: cn(STATUS_TONES.info, 'phone-skin:bg-purple-50 phone-skin:text-purple-600 phone-skin:border-purple-200'),
  green600: cn(STATUS_TONES.success, 'phone-skin:bg-green-50 phone-skin:text-green-600 phone-skin:border-green-200'),
  gray600: cn(STATUS_TONES.neutral, 'phone-skin:bg-gray-100 phone-skin:text-gray-600 phone-skin:border-gray-200'),
};

const STATUS_STYLES: Record<string, string> = {
  // Lead pipeline
  new:               phoneTones.blue600,
  contacted:         phoneTones.cyan600,
  interested:        phoneTones.sky600,
  site_visit:        phoneTones.violet600,
  office_visit:      phoneTones.cyan600,
  family_visit:      phoneTones.pink600,
  negotiation:       phoneTones.amber600,
  deal_close:        phoneTones.emerald800,
  token_paid:        phoneTones.yellow700,
  advance:           phoneTones.violet600,
  booked:            phoneTones.blue700,
  agreement_signed:  phoneTones.indigo700,
  documentation:     phoneTones.orange600,
  registration:      phoneTones.emerald700,
  registered:        phoneTones.emerald700,
  completed:         phoneTones.green800,
  closed:            phoneTones.emerald700,
  lost:              phoneTones.red600,
  // Priority / urgency
  low:               phoneTones.gray500,
  normal:            phoneTones.blue600,
  high:              phoneTones.red600,
  urgent:            phoneTones.red600,
  // Property
  available:         phoneTones.emerald700,
  reserved:          phoneTones.amber600,
  sold:              phoneTones.red600,
  hold:              phoneTones.gray500,
  // Finance
  paid:              phoneTones.emerald700,
  unpaid:            phoneTones.red600,
  partial:           phoneTones.amber600,
  overdue:           phoneTones.red600,
  draft:             phoneTones.gray500,
  sent:              phoneTones.blue600,
  pending:           phoneTones.amber600,
  approved:          phoneTones.emerald700,
  rejected:          phoneTones.red600,
  reimbursed:        phoneTones.blue600,
  // Order / delivery
  delivered:         phoneTones.emerald700,
  processing:        phoneTones.sky600,
  shipped:           phoneTones.blue600,
  confirmed:         phoneTones.emerald700,
  'out-for-delivery':phoneTones.cyan600,
  cancelled:         phoneTones.red600,
  returned:          phoneTones.orange600,
  // HR
  present:           phoneTones.emerald700,
  absent:            phoneTones.red600,
  half_day:          phoneTones.amber600,
  leave:             phoneTones.purple600,
  // Generic
  active:            phoneTones.emerald700,
  inactive:          phoneTones.gray500,
  converted:         phoneTones.emerald700,
  // Campaign
  planned:           phoneTones.blue600,
  paused:            phoneTones.amber600,
};

export const SOURCE_STYLES: Record<string, string> = {
  facebook:                 phoneTones.blue600,
  instagram:                phoneTones.blue600,
  google_ads:               phoneTones.red600,
  youtube:                  phoneTones.red600,
  '99acres':                phoneTones.orange600,
  magicbricks:              phoneTones.orange600,
  housing:                  phoneTones.orange600,
  justdial:                 phoneTones.orange600,
  nobroker:                 phoneTones.orange600,
  india_property:           phoneTones.orange600,
  walk_in:                  phoneTones.green600,
  referral_customer:        phoneTones.green600,
  referral_channel_partner: phoneTones.green600,
  cold_call:                phoneTones.purple600,
  referral:                 phoneTones.green600,
  website:                  phoneTones.gray600,
  social_media:             phoneTones.blue600,
  call:                     phoneTones.purple600,
  other:                    phoneTones.gray600,
};

interface StatusBadgeProps {
  value: string;
  styleMap?: Record<string, string>;
  className?: string;
}

export function StatusBadge({ value, styleMap = STATUS_STYLES, className }: StatusBadgeProps) {
  return (
    <Badge
      className={cn(
        'border capitalize',
        styleMap[value] ?? 'bg-muted text-muted-foreground border-border',
        className,
      )}
    >
      {value.replace(/_/g, ' ')}
    </Badge>
  );
}

export { STATUS_STYLES };
export default StatusBadge;
