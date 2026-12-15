import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CreditCard, Loader2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";

interface BookingFormProps {
  onSubmit: (data: BookingFormData) => void;
  isSubmitting?: boolean;
  defaultValues?: Partial<BookingFormData>;
  submitLabel?: string;
  /** Empreinte bancaire demandée : texte de la politique à accepter */
  guaranteePolicy?: string;
}

export interface BookingFormData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  notes: string;
  /** Politique de l'empreinte bancaire acceptée (case cochée) */
  guaranteeAccepted: boolean;
}

export function BookingForm({
  onSubmit,
  isSubmitting,
  defaultValues,
  submitLabel,
  guaranteePolicy,
}: BookingFormProps) {
  const [form, setForm] = useState<Omit<BookingFormData, "guaranteeAccepted">>({
    firstName: defaultValues?.firstName ?? "",
    lastName: defaultValues?.lastName ?? "",
    email: defaultValues?.email ?? "",
    phone: defaultValues?.phone ?? "",
    notes: defaultValues?.notes ?? "",
  });
  const [accepted, setAccepted] = useState(false);
  // Nouveau texte (autre nombre de convives, réglages changés) : à accepter de nouveau.
  useEffect(() => setAccepted(false), [guaranteePolicy]);
  const [errors, setErrors] = useState<Partial<Record<keyof BookingFormData, string>>>({});

  function validate(): boolean {
    const e: typeof errors = {};
    if (!form.firstName.trim()) e.firstName = t("common.required");
    if (!form.lastName.trim()) e.lastName = t("common.required");
    if (!form.email.trim()) e.email = t("common.required");
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = t("form.invalidEmail");
    if (!form.phone.trim()) e.phone = t("common.required");
    else if (!/^\+?[\d\s\-()]{7,20}$/.test(form.phone)) e.phone = t("common.invalidPhone");
    if (guaranteePolicy && !accepted) e.guaranteeAccepted = t("form.acceptRequired");
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (isSubmitting) return;
    if (validate())
      onSubmit({
        ...form,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        guaranteeAccepted: !!guaranteePolicy && accepted,
      });
  }

  function update(field: keyof Omit<BookingFormData, "guaranteeAccepted">, value: string) {
    setForm((p) => ({ ...p, [field]: value }));
    if (errors[field]) setErrors((p) => ({ ...p, [field]: undefined }));
  }

  return (
    <motion.form
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      transition={{ duration: 0.35 }}
      onSubmit={handleSubmit}
      className="space-y-5"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.firstName")} error={errors.firstName}>
          <Input
            placeholder={t("form.firstNamePlaceholder")}
            autoComplete="given-name"
            value={form.firstName}
            onChange={(e) => update("firstName", e.target.value)}
            maxLength={100}
          />
        </Field>
        <Field label={t("form.lastName")} error={errors.lastName}>
          <Input
            placeholder={t("form.lastNamePlaceholder")}
            autoComplete="family-name"
            value={form.lastName}
            onChange={(e) => update("lastName", e.target.value)}
            maxLength={100}
          />
        </Field>
      </div>

      <Field label={t("form.email")} error={errors.email}>
        <Input
          type="email"
          placeholder={t("form.emailPlaceholder")}
          autoComplete="email"
          inputMode="email"
          value={form.email}
          onChange={(e) => update("email", e.target.value)}
          maxLength={255}
        />
      </Field>

      <Field label={t("common.phone")} error={errors.phone}>
        <Input
          type="tel"
          placeholder={t("common.phonePlaceholder")}
          autoComplete="tel"
          inputMode="tel"
          value={form.phone}
          onChange={(e) => update("phone", e.target.value)}
          maxLength={20}
        />
      </Field>

      <Field label={t("common.noteOptional")}>
        <Textarea
          placeholder={t("common.notePlaceholder")}
          value={form.notes}
          onChange={(e) => update("notes", e.target.value)}
          maxLength={500}
          rows={3}
        />
      </Field>

      {guaranteePolicy && (
        <div className="rounded-xl border border-border bg-secondary/40 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">{t("guarantee.title")}</p>
          </div>
          <p className="text-sm text-muted-foreground">
            {t("form.guaranteeIntro")} {guaranteePolicy}
          </p>
          <label className="flex items-start gap-3 cursor-pointer">
            <Checkbox
              checked={accepted}
              onCheckedChange={(v) => {
                setAccepted(v === true);
                if (errors.guaranteeAccepted) setErrors((p) => ({ ...p, guaranteeAccepted: undefined }));
              }}
              className="mt-0.5"
              aria-label={t("form.accept")}
            />
            <span className="text-sm text-foreground">{t("form.accept")}</span>
          </label>
          {errors.guaranteeAccepted && (
            <p className="text-xs text-destructive">{errors.guaranteeAccepted}</p>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className={cn(
          "w-full rounded-xl py-3.5 text-sm font-bold transition-all shadow-sm",
          "bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98]",
          "inline-flex items-center justify-center gap-2",
          isSubmitting && "opacity-60 cursor-not-allowed"
        )}
      >
        {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
        {isSubmitting
          ? t("form.sending")
          : guaranteePolicy
            ? t("form.toPayment")
            : submitLabel ?? t("form.submit")}
      </button>
    </motion.form>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-semibold text-foreground">{label}</label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
