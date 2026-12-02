export type UserRole = 'customer' | 'admin';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  avatarUrl: string;
  role: UserRole;
  isActive: boolean;
  hasPassword: boolean;
  createdAt: string;
}

export interface Court {
  id: number;
  code: string;
  name: string;
  floorType: string;
  hourlyRate: number;
  description: string;
  imageUrl: string;
  isActive: boolean;
  sortOrder: number;
}

export interface OperatingHour {
  id: number;
  dayOfWeek: number;
  dayName: string;
  openHour: number;
  closeHour: number;
  isClosed: boolean;
}

export interface CourtClosure {
  id: number;
  courtId: number | null;
  courtName: string;
  closureDate: string;
  startHour: number | null;
  endHour: number | null;
  reason: string;
  createdAt: string;
}

export interface SlotAvailability {
  hour: number;
  label: string;
  status: 'available' | 'booked' | 'pending' | 'closed' | 'past';
  reason?: string;
}

export type SubCourtCode = 'A' | 'B' | 'C';

export interface SubCourtSummary {
  subCourt: SubCourtCode;
  availableCount: number;
  totalCount: number;
}

export interface AvailabilityResponse {
  court: Court;
  subCourt: SubCourtCode;
  date: string;
  dayName: string;
  openHour: number;
  closeHour: number;
  isOperatingDayClosed: boolean;
  slots: SlotAvailability[];
  unitSummary: SubCourtSummary[];
}

export type ReservationStatus =
  | 'pending_payment'
  | 'waiting_verification'
  | 'confirmed'
  | 'cancelled'
  | 'expired'
  | 'rejected';

export interface PaymentSummary {
  id: number;
  reservationId?: number;
  amount: number;
  bankName: string;
  senderName: string;
  senderAccount: string;
  transferDate: string;
  proofFileName: string;
  status: 'pending' | 'verified' | 'rejected';
  adminNote: string;
  verifiedAt?: string | null;
  createdAt?: string;
}

export interface ReservationItem {
  id: number;
  bookingCode: string;
  userId: number;
  courtId: number;
  subCourt: SubCourtCode;
  reservationDate: string;
  startHour: number;
  durationHours: number;
  endHour: number;
  hourlyRateSnapshot: number;
  totalPrice: number;
  status: ReservationStatus;
  notes: string;
  cancelReason: string;
  paymentDeadline: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  court: {
    id: number;
    code: string;
    name: string;
    floorType?: string;
    imageUrl?: string;
  };
  customer?: {
    id: number;
    fullName: string;
    email: string;
    phone: string;
  };
  payment: PaymentSummary | null;
}

export interface VenueSettings {
  venue_name: string;
  venue_address: string;
  venue_phone: string;
  bank_name: string;
  bank_account_number: string;
  bank_account_holder: string;
  payment_deadline_minutes: string;
  cancel_min_hours_before: string;
  max_booking_days_ahead: string;
  [key: string]: string;
}

export interface AdminStatsResponse {
  stats: {
    totalRevenue: number;
    monthRevenue: number;
    totalReservations: number;
    waitingVerification: number;
    confirmedCount: number;
    pendingPaymentCount: number;
    cancelledCount: number;
    todayBookedHours: number;
    occupancyPct: number;
    totalCustomers: number;
  };
  revenueByCourt: Array<{
    courtId: number;
    courtName: string;
    courtCode: string;
    revenue: number;
    bookingsCount: number;
  }>;
  recentReservations: Array<
    ReservationItem & {
      courtName: string;
      customerName: string;
      customerEmail: string;
    }
  >;
  pendingVerifications: Array<{
    payment: PaymentSummary;
    bookingCode: string;
    reservationDate: string;
    startHour: number;
    endHour: number;
    subCourt: SubCourtCode;
    courtName: string;
    customerName: string;
    customerPhone: string;
  }>;
}

export interface CustomerAdminRow {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: 'customer' | 'admin';
  isActive: boolean;
  createdAt: string;
  totalBookings: number;
  confirmedSpend: number;
}

export interface ReportResponse {
  summary: {
    totalRecords: number;
    confirmedBookings: number;
    totalHours: number;
    totalRevenue: number;
  };
  courtSummary: Array<{
    courtName: string;
    bookings: number;
    hours: number;
    revenue: number;
  }>;
  records: Array<
    ReservationItem & {
      courtName: string;
      courtCode: string;
      customerName: string;
      customerEmail: string;
      paymentBank: string;
      paymentStatus: string;
    }
  >;
}
