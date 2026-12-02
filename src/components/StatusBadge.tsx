import { CheckCircle2, Clock, ShieldCheck, XCircle, Ban, AlertTriangle } from 'lucide-react';
import { getStatusMeta } from '../lib/format';
import type { ReservationStatus } from '../types/index';

interface StatusBadgeProps {
  status: ReservationStatus | string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const meta = getStatusMeta(status);

  const renderIcon = () => {
    switch (status) {
      case 'confirmed':
        return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
      case 'waiting_verification':
        return <ShieldCheck className="w-3.5 h-3.5 shrink-0" />;
      case 'pending_payment':
        return <Clock className="w-3.5 h-3.5 shrink-0" />;
      case 'rejected':
        return <XCircle className="w-3.5 h-3.5 shrink-0" />;
      case 'cancelled':
        return <Ban className="w-3.5 h-3.5 shrink-0" />;
      case 'expired':
        return <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
      default:
        return <Clock className="w-3.5 h-3.5 shrink-0" />;
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap ${meta.bgColor} ${meta.textColor} ${meta.borderColor}`}
    >
      {renderIcon()}
      <span>{meta.label}</span>
    </span>
  );
}
