import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    fullName: text('full_name').notNull(),
    phone: text('phone').default('').notNull(),
    avatarUrl: text('avatar_url').default('').notNull(),
    role: text('role').default('customer').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_profiles_role').on(table.role),
    index('idx_profiles_email').on(table.email),
  ]
);

export const courts = pgTable(
  'courts',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    floorType: text('floor_type').notNull(),
    hourlyRate: integer('hourly_rate').notNull(),
    description: text('description').notNull(),
    imageUrl: text('image_url').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    sortOrder: integer('sort_order').default(1).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_courts_active_sort').on(table.isActive, table.sortOrder)]
);

export const operatingHours = pgTable('operating_hours', {
  id: serial('id').primaryKey(),
  dayOfWeek: integer('day_of_week').notNull().unique(),
  dayName: text('day_name').notNull(),
  openHour: integer('open_hour').default(7).notNull(),
  closeHour: integer('close_hour').default(23).notNull(),
  isClosed: boolean('is_closed').default(false).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const courtClosures = pgTable(
  'court_closures',
  {
    id: serial('id').primaryKey(),
    courtId: integer('court_id').references(() => courts.id, { onDelete: 'cascade' }),
    closureDate: text('closure_date').notNull(),
    startHour: integer('start_hour'),
    endHour: integer('end_hour'),
    reason: text('reason').notNull(),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_court_closures_date').on(table.closureDate, table.courtId)]
);

export const reservations = pgTable(
  'reservations',
  {
    id: serial('id').primaryKey(),
    bookingCode: text('booking_code').notNull().unique(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    courtId: integer('court_id')
      .references(() => courts.id, { onDelete: 'restrict' })
      .notNull(),
    subCourt: text('sub_court').default('A').notNull(),
    reservationDate: text('reservation_date').notNull(),
    startHour: integer('start_hour').notNull(),
    durationHours: integer('duration_hours').notNull(),
    endHour: integer('end_hour').notNull(),
    hourlyRateSnapshot: integer('hourly_rate_snapshot').notNull(),
    totalPrice: integer('total_price').notNull(),
    status: text('status').default('pending_payment').notNull(),
    notes: text('notes').default('').notNull(),
    cancelReason: text('cancel_reason').default('').notNull(),
    paymentDeadline: timestamp('payment_deadline', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_reservations_court_date_status').on(
      table.courtId,
      table.subCourt,
      table.reservationDate,
      table.status
    ),
    index('idx_reservations_user_created').on(table.userId, table.createdAt),
    index('idx_reservations_status_deadline').on(table.status, table.paymentDeadline),
  ]
);

export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    reservationId: integer('reservation_id')
      .references(() => reservations.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    amount: integer('amount').notNull(),
    bankName: text('bank_name').notNull(),
    senderName: text('sender_name').notNull(),
    senderAccount: text('sender_account').default('').notNull(),
    transferDate: text('transfer_date').notNull(),
    proofFileName: text('proof_file_name').notNull(),
    proofMimeType: text('proof_mime_type').notNull(),
    proofBase64: text('proof_base64').notNull(),
    status: text('status').default('pending').notNull(),
    adminNote: text('admin_note').default('').notNull(),
    verifiedBy: integer('verified_by').references(() => profiles.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_payments_status').on(table.status),
    index('idx_payments_user').on(table.userId),
  ]
);

export const settings = pgTable('settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  description: text('description').default('').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const profilesRelations = relations(profiles, ({ many }) => ({
  reservations: many(reservations),
  payments: many(payments),
}));

export const courtsRelations = relations(courts, ({ many }) => ({
  reservations: many(reservations),
  closures: many(courtClosures),
}));

export const courtClosuresRelations = relations(courtClosures, ({ one }) => ({
  court: one(courts, {
    fields: [courtClosures.courtId],
    references: [courts.id],
  }),
}));

export const reservationsRelations = relations(reservations, ({ one }) => ({
  user: one(profiles, {
    fields: [reservations.userId],
    references: [profiles.id],
  }),
  court: one(courts, {
    fields: [reservations.courtId],
    references: [courts.id],
  }),
  payment: one(payments, {
    fields: [reservations.id],
    references: [payments.reservationId],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  reservation: one(reservations, {
    fields: [payments.reservationId],
    references: [reservations.id],
  }),
  user: one(profiles, {
    fields: [payments.userId],
    references: [profiles.id],
  }),
}));
