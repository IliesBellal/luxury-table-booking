// Client API réservation publique WelloResto — routes /rsv/{slug}
// Toutes les réponses sont enveloppées { id, data } ; le succès/l'échec est
// porté par data.status (métier), pas par le code HTTP.

import { API_BASE_URL as BASE_URL } from "@/lib/apiBase";
import { bookingOrigin } from "@/lib/audience";

// ---------------------------------------------------------------------------
// Types (miroir des modèles publics de l'API)
// ---------------------------------------------------------------------------

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "seated"
  | "completed"
  | "cancelled"
  | "no_show"
  | "denied"
  /** Réservation qui attend l'enregistrement de la carte (empreinte bancaire) */
  | "awaiting_guarantee";

export interface MerchantDesign {
  primary_color: string;
  text_color_on_primary_color: string;
}

export interface MerchantAddress {
  street_number: string;
  street: string;
  zip_code: string;
  city: string;
}

export interface Merchant {
  merchant_id: string;
  timezone: string;
  logo_url: string;
  business_name: string;
  handicap_access: boolean;
  phone: string;
  design: MerchantDesign;
  address: MerchantAddress;
  default_booking_duration: number;
  slot_interval_minutes: number;
  reserve_maximum_party_size: number;
  reserve_minimum_party_size: number;
  first_booking_offset_minutes: number;
  last_booking_offset_minutes: number;
  max_booking_horizon_days: number;
  pending_expiration_hours: number;
  cancelable_by_customer: boolean;
  cancel_booking_limit_offset_hours: number;
  auto_accept_reserve_bookings: boolean;
  open_hours?: Record<string, string>;
}

export interface RestaurantInfo {
  /** Jours ouverts au format JS getDay() (0 = dimanche) */
  openDays: number[];
  maximumPartySize: number;
  minimumPartySize: number;
  merchant: Merchant;
  /** Empreinte bancaire demandée par le restaurant (absente si désactivée) */
  guarantee?: GuaranteeConfig;
}

// Empreinte bancaire (docs/reservation-empreinte.md §5 de l'API)
export interface GuaranteeConfig {
  enabled: boolean;
  amount_per_person_cents: number;
  min_party_size: number;
  free_cancellation_hours: number;
  /** Frais prélevés automatiquement après une absence ou une annulation tardive */
  auto_charge?: boolean;
  /** … tant de jours après la date de la réservation */
  auto_charge_delay_days?: number;
}

export type GuaranteeStatus =
  | "awaiting"
  | "unavailable"
  | "active"
  | "charge_pending"
  | "charge_failed"
  | "requires_action"
  | "charged"
  | "released"
  | "expired"
  | "refunded"
  | "disputed";

/** Frais à régler par un lien de paiement envoyé par le restaurant */
export interface PaymentDue {
  amount_cents: number;
  fee_label: string;
  /** RFC3339 */
  expires_at: string;
}

export interface GuaranteeView {
  required: boolean;
  status?: GuaranteeStatus;
  /** Session d'enregistrement de la carte (création, « Réessayer ») */
  client_secret?: string;
  stripe_account_id?: string;
  policy_text?: string;
  card_brand?: string;
  card_last4?: string;
  /** > 0 : une annulation maintenant serait tardive (frais prélevables) */
  late_cancellation_fee_cents: number;
  /** Les conditions acceptées annoncent le prélèvement automatique */
  auto_charge?: boolean;
  /** Prélèvement automatique prévu (RFC3339) ; un e-mail l'a annoncé */
  auto_charge_at?: string;
  payment_due?: PaymentDue;
}

export interface GuaranteeState {
  booking_status: string;
  guarantee_status: GuaranteeStatus;
  card_brand?: string;
  card_last4?: string;
}

export interface ApiSlot {
  time: string;
  available: boolean;
  duration_minutes?: number;
  hoo_id?: string;
}

export interface MerchantPublic {
  business_name: string;
  phone: string;
  address: MerchantAddress;
  logo_url: string;
  design: MerchantDesign;
  timezone: string;
}

export interface BookingPublic {
  booking_number: string;
  status: BookingStatus;
  party_size: number;
  /** RFC3339, exprimé dans le fuseau du restaurant */
  date_from: string;
  duration_minutes: number;
  comment?: string;
  cancelable: boolean;
  modifiable: boolean;
  remaining_updates: number;
  merchant: MerchantPublic;
  /** Empreinte bancaire (renvoyée à côté de la réservation par l'API) */
  guarantee?: GuaranteeView;
}

export interface WaitlistPublicEntry {
  status: "waiting" | "notified" | "seated" | "cancelled";
  party_size: number;
  customer_name: string;
  created_at: string;
  notified_at?: string;
  expires_at?: string;
}

export interface WaitlistState {
  waitlistToken: string;
  entry: WaitlistPublicEntry;
}

// Réponses brutes (data de l'enveloppe)
interface OpenHoursData {
  status?: string;
  error?: string;
  open_days?: number[];
  maximum_party_size?: number;
  merchant?: Merchant;
  guarantee?: GuaranteeConfig;
}

interface AvailabilityData {
  status?: string;
  error?: string;
  slots?: ApiSlot[];
}

interface PublicBookingData {
  status: string;
  error?: string;
  warning?: string;
  booking?: BookingPublic;
  guarantee?: GuaranteeView;
}

interface GenericData {
  status: string;
  error?: string;
}

interface GuaranteeStatusData extends Partial<GuaranteeState> {
  status: string;
  error?: string;
}

interface GuaranteeRetryData {
  status: string;
  error?: string;
  guarantee?: GuaranteeView;
}

interface GuaranteePaymentData {
  status: string;
  error?: string;
  url?: string;
}

interface WaitlistPublicData {
  status: string;
  error?: string;
  waitlist_id?: string;
  waitlist_token?: string;
  entry?: WaitlistPublicEntry;
}

// ---------------------------------------------------------------------------
// Erreurs
// ---------------------------------------------------------------------------

const GENERIC_ERROR = "Une erreur est survenue. Veuillez réessayer.";

const STATUS_MESSAGES: Record<string, string> = {
  "-1": "Ce restaurant est introuvable ou n'accepte plus de réservations en ligne.",
  "0": "Cette réservation est introuvable.",
  "-4": "Les informations envoyées sont invalides.",
  slot_unavailable: "Ce créneau vient d'être réservé. Merci d'en choisir un autre.",
  too_late_to_edit: "Le délai pour modifier ou annuler cette réservation est dépassé.",
  maximum_party_size_reached: "Le nombre de convives dépasse le maximum autorisé.",
  minimum_party_size_not_reached: "Le nombre de convives est inférieur au minimum requis.",
  waitlist_disabled: "La liste d'attente n'est pas disponible pour ce restaurant.",
  waitlist_full: "La liste d'attente est complète pour le moment.",
  already_closed: "Cette inscription en liste d'attente est déjà clôturée.",
  network: "Connexion impossible. Vérifiez votre réseau puis réessayez.",
  guarantee_acceptance_required:
    "Ce restaurant demande l'enregistrement d'une carte bancaire : merci d'accepter les conditions pour continuer.",
  guarantee_not_awaiting: "Cette réservation n'attend plus de carte bancaire.",
  guarantee_not_found: "Aucune carte n'est demandée pour cette réservation.",
  guarantee_unavailable: "L'enregistrement de la carte n'est pas disponible pour le moment. Réessayez plus tard.",
  guarantee_stripe_unavailable: "Le service de paiement ne répond pas. Réessayez dans quelques instants.",
  guarantee_no_payment_due: "Aucun paiement n'est en attente pour cette réservation.",
  guarantee_already_paid: "Ces frais ont déjà été réglés. Merci !",
  stripe_unavailable: "Le paiement sécurisé n'a pas pu s'afficher. Réessayez dans quelques instants.",
};

export class ApiError extends Error {
  code: string;

  constructor(code: string, message?: string) {
    super(message ?? STATUS_MESSAGES[code] ?? GENERIC_ERROR);
    this.name = "ApiError";
    this.code = code;
  }
}

function failure(status?: string): ApiError {
  return new ApiError(status ?? "unknown");
}

/** Le restaurant demande une empreinte : texte de la politique à accepter. */
export class GuaranteeAcceptanceRequired extends ApiError {
  policyText: string;

  constructor(policyText: string) {
    super("guarantee_acceptance_required");
    this.name = "GuaranteeAcceptanceRequired";
    this.policyText = policyText;
  }
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

interface Envelope<T> {
  id: string;
  data: T;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/rsv/${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError("network");
  }

  let envelope: Envelope<T>;
  try {
    envelope = (await res.json()) as Envelope<T>;
  } catch {
    throw new ApiError(`http_${res.status}`);
  }

  if (!res.ok) {
    // Refus métier porté par un code HTTP (routes de l'empreinte) : on garde
    // le code de l'API pour afficher le bon message.
    const status = (envelope?.data as { status?: unknown } | undefined)?.status;
    throw new ApiError(typeof status === "string" && status !== "1" ? status : `http_${res.status}`);
  }
  return envelope.data;
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

export async function getOpenHours(slug: string): Promise<RestaurantInfo> {
  const data = await request<OpenHoursData>(`${encodeURIComponent(slug)}/open-hours`);
  if (!data.merchant) throw failure(data.status);
  return {
    // L'API renvoie 1–7 (7 = dimanche) ; JS getDay() attend 0 = dimanche.
    openDays: (data.open_days ?? []).map((d) => d % 7),
    maximumPartySize: data.maximum_party_size || data.merchant.reserve_maximum_party_size,
    minimumPartySize: Math.max(1, data.merchant.reserve_minimum_party_size || 1),
    merchant: data.merchant,
    guarantee: data.guarantee?.enabled ? data.guarantee : undefined,
  };
}

export async function getAvailability(
  slug: string,
  date: string, // YYYY-MM-DD
  partySize: number
): Promise<ApiSlot[]> {
  const params = new URLSearchParams({ date, party_size: String(partySize) });
  const data = await request<AvailabilityData>(
    `${encodeURIComponent(slug)}/booking-availability?${params}`
  );
  if (data.status && data.status !== "1") throw failure(data.status);
  return data.slots ?? [];
}

export interface BookingInput {
  /** YYYY-MM-DD (jour choisi, fuseau du restaurant) */
  date: string;
  /** HH:MM (heure locale du restaurant, telle que renvoyée par l'availability) */
  time: string;
  partySize: number;
  comment: string;
}

export interface CustomerInput {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}

export interface CreateBookingResult {
  booking: BookingPublic;
  /** ex: possible_duplicate_same_phone_same_slot */
  warning?: string;
}

/** Réservation et empreinte réunies (l'API les renvoie côte à côte). */
function withGuarantee(data: PublicBookingData): BookingPublic {
  const booking = data.booking!;
  return data.guarantee ? { ...booking, guarantee: data.guarantee } : booking;
}

export async function createBooking(
  slug: string,
  input: BookingInput,
  customer: CustomerInput,
  idempotencyKey: string,
  guaranteeAccepted = false
): Promise<CreateBookingResult> {
  const data = await request<PublicBookingData>(`${encodeURIComponent(slug)}/booking/create`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({
      booking: {
        start_date: `${input.date} ${input.time}:00`,
        party_size: input.partySize,
        comment: input.comment,
      },
      customer: {
        customer_first_name: customer.firstName,
        customer_last_name: customer.lastName,
        customer_email: customer.email,
        customer_tel: customer.phone,
      },
      ...(guaranteeAccepted ? { guarantee_accepted: true } : {}),
      // Origine : widget ou site, source et site du restaurant (mesure d'audience)
      ...bookingOrigin(),
    }),
  });
  if (data.status === "guarantee_acceptance_required") {
    throw new GuaranteeAcceptanceRequired(data.guarantee?.policy_text ?? "");
  }
  if (data.status !== "1" || !data.booking) throw failure(data.status);
  return { booking: withGuarantee(data), warning: data.warning };
}

export async function getBooking(slug: string, bookingNumber: string): Promise<BookingPublic> {
  const data = await request<PublicBookingData>(
    `${encodeURIComponent(slug)}/booking/${encodeURIComponent(bookingNumber)}`
  );
  if (data.status !== "1" || !data.booking) throw failure(data.status);
  return withGuarantee(data);
}

export async function updateBooking(
  slug: string,
  bookingNumber: string,
  input: BookingInput
): Promise<BookingPublic> {
  const data = await request<PublicBookingData>(
    `${encodeURIComponent(slug)}/booking/${encodeURIComponent(bookingNumber)}/update`,
    {
      method: "POST",
      body: JSON.stringify({
        booking: {
          booking_number: bookingNumber,
          start_date: `${input.date} ${input.time}:00`,
          party_size: input.partySize,
          comment: input.comment,
        },
      }),
    }
  );
  if (data.status !== "1" || !data.booking) throw failure(data.status);
  return withGuarantee(data);
}

export async function cancelBooking(slug: string, bookingNumber: string): Promise<void> {
  const data = await request<GenericData>(
    `${encodeURIComponent(slug)}/booking/${encodeURIComponent(bookingNumber)}/cancel`,
    { method: "DELETE" }
  );
  if (data.status !== "1") throw failure(data.status);
}

/** État de l'enregistrement de la carte (interrogé toutes les 2 s après la saisie). */
export async function getGuaranteeStatus(slug: string, bookingNumber: string): Promise<GuaranteeState> {
  const data = await request<GuaranteeStatusData>(
    `${encodeURIComponent(slug)}/booking/${encodeURIComponent(bookingNumber)}/guarantee-status`
  );
  if (data.status !== "1" || !data.guarantee_status) throw failure(data.status);
  return {
    booking_status: data.booking_status ?? "",
    guarantee_status: data.guarantee_status,
    card_brand: data.card_brand,
    card_last4: data.card_last4,
  };
}

/** Nouvelle session d'enregistrement de la carte (l'ancienne est fermée). */
export async function retryGuarantee(slug: string, bookingNumber: string): Promise<GuaranteeView> {
  const data = await request<GuaranteeRetryData>(
    `${encodeURIComponent(slug)}/booking/${encodeURIComponent(bookingNumber)}/guarantee/retry`,
    { method: "POST" }
  );
  if (data.status !== "1" || !data.guarantee?.client_secret) throw failure(data.status);
  return data.guarantee;
}

/** Adresse de la page de paiement des frais demandés par le restaurant. */
export async function getGuaranteePaymentUrl(slug: string, bookingNumber: string): Promise<string> {
  const data = await request<GuaranteePaymentData>(
    `${encodeURIComponent(slug)}/booking/${encodeURIComponent(bookingNumber)}/guarantee/payment`
  );
  if (data.status !== "1" || !data.url) throw failure(data.status);
  return data.url;
}

export interface WaitlistJoinInput {
  partySize: number;
  name: string;
  phone: string;
  notes?: string;
}

export async function joinWaitlist(slug: string, input: WaitlistJoinInput): Promise<WaitlistState> {
  const data = await request<WaitlistPublicData>(`${encodeURIComponent(slug)}/waitlist`, {
    method: "POST",
    body: JSON.stringify({
      party_size: input.partySize,
      customer_name: input.name,
      customer_phone: input.phone,
      notes: input.notes?.trim() ? input.notes.trim() : null,
    }),
  });
  if (data.status !== "1" || !data.waitlist_token || !data.entry) throw failure(data.status);
  return { waitlistToken: data.waitlist_token, entry: data.entry };
}

export async function getWaitlistStatus(slug: string, token: string): Promise<WaitlistState> {
  const data = await request<WaitlistPublicData>(
    `${encodeURIComponent(slug)}/waitlist/${encodeURIComponent(token)}`
  );
  if (data.status !== "1" || !data.waitlist_token || !data.entry) throw failure(data.status);
  return { waitlistToken: data.waitlist_token, entry: data.entry };
}

export async function leaveWaitlist(slug: string, token: string): Promise<void> {
  const data = await request<GenericData>(
    `${encodeURIComponent(slug)}/waitlist/${encodeURIComponent(token)}`,
    { method: "DELETE" }
  );
  if (data.status !== "1" && data.status !== "already_closed") throw failure(data.status);
}

// ---------------------------------------------------------------------------
// Helpers dates
// ---------------------------------------------------------------------------

/** Clé de date locale YYYY-MM-DD (sans conversion UTC) */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Parse un timestamp API "YYYY-MM-DD HH:MM:SS" exprimé en UTC (waitlist) */
export function parseUtcTimestamp(value: string): Date | null {
  const date = new Date(value.replace(" ", "T") + "Z");
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Décompose date_from (RFC3339) en clé de jour et heure locales du
 * restaurant — utile pour pré-remplir le calendrier et les créneaux.
 */
export function bookingLocalParts(
  dateFrom: string,
  timezone: string
): { dateKey: string; time: string } {
  const date = new Date(dateFrom);
  try {
    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
    const time = new Intl.DateTimeFormat("fr-FR", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
    return { dateKey, time };
  } catch {
    return { dateKey: toDateKey(date), time: date.toTimeString().slice(0, 5) };
  }
}

/** Formatte date_from (RFC3339) dans le fuseau du restaurant */
export function formatBookingDate(
  dateFrom: string,
  timezone: string,
  options: Intl.DateTimeFormatOptions
): string {
  const date = new Date(dateFrom);
  if (Number.isNaN(date.getTime())) return dateFrom;
  try {
    return new Intl.DateTimeFormat("fr-FR", { timeZone: timezone, ...options }).format(date);
  } catch {
    return new Intl.DateTimeFormat("fr-FR", options).format(date);
  }
}
