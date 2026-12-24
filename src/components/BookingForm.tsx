import { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Field, FieldGroup } from "@/components/FormFields";
import { TextButton } from "@/components/TextButton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { t } from "@/i18n";

export interface BookingFormData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  notes: string;
  /** Politique de l'empreinte bancaire acceptée (case cochée) */
  guaranteeAccepted: boolean;
}

type Contact = Omit<BookingFormData, "guaranteeAccepted">;
type Errors = Partial<Record<keyof BookingFormData, string>>;

interface BookingFormProps {
  onSubmit: (data: BookingFormData) => void;
  isSubmitting?: boolean;
  defaultValues?: Partial<Contact>;
  /** Saisie en cours, à garder si le visiteur revient changer l'horaire */
  onDraft?: (values: Contact) => void;
  /** Empreinte bancaire demandée : texte de la politique à accepter */
  guaranteePolicy?: string;
}

/** Ordre d'affichage : le premier champ en erreur reçoit le focus. */
const FIELDS = ["firstName", "lastName", "phone", "email", "notes"] as const;

export function BookingForm({ onSubmit, isSubmitting, defaultValues, onDraft, guaranteePolicy }: BookingFormProps) {
  const [form, setForm] = useState<Contact>({
    firstName: defaultValues?.firstName ?? "",
    lastName: defaultValues?.lastName ?? "",
    email: defaultValues?.email ?? "",
    phone: defaultValues?.phone ?? "",
    notes: defaultValues?.notes ?? "",
  });
  const [noteOpen, setNoteOpen] = useState(!!defaultValues?.notes);
  const [accepted, setAccepted] = useState(false);
  // Nouveau texte (autre nombre de convives, réglages changés) : à accepter de nouveau.
  useEffect(() => setAccepted(false), [guaranteePolicy]);
  const [errors, setErrors] = useState<Errors>({});
  const inputs = useRef<Partial<Record<keyof BookingFormData, HTMLElement | null>>>({});
  const acceptId = useId();

  function validate(): Errors {
    const e: Errors = {};
    if (!form.firstName.trim()) e.firstName = t("common.required");
    if (!form.lastName.trim()) e.lastName = t("common.required");
    if (!form.email.trim()) e.email = t("common.required");
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = t("form.invalidEmail");
    if (!form.phone.trim()) e.phone = t("common.required");
    else if (!/^\+?[\d\s\-()]{7,20}$/.test(form.phone)) e.phone = t("common.invalidPhone");
    if (guaranteePolicy && !accepted) e.guaranteeAccepted = t("form.acceptRequired");
    return e;
  }

  function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (isSubmitting) return;
    const found = validate();
    setErrors(found);
    const first = [...FIELDS, "guaranteeAccepted" as const].find((name) => found[name]);
    if (first) {
      inputs.current[first]?.focus();
      return;
    }
    onSubmit({
      ...form,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      guaranteeAccepted: !!guaranteePolicy && accepted,
    });
  }

  function bind(field: keyof Contact) {
    return {
      name: field,
      value: form[field],
      error: errors[field],
      ref: (el: HTMLElement | null) => {
        inputs.current[field] = el;
      },
      onValue: (value: string) => {
        const next = { ...form, [field]: value };
        setForm(next);
        onDraft?.(next);
        if (errors[field]) setErrors((p) => ({ ...p, [field]: undefined }));
      },
    };
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <FieldGroup>
        <Field
          {...bind("firstName")}
          label={t("form.firstName")}
          placeholder={t("form.firstNamePlaceholder")}
          autoComplete="given-name"
          enterKeyHint="next"
          maxLength={100}
        />
        <Field
          {...bind("lastName")}
          label={t("form.lastName")}
          placeholder={t("form.lastNamePlaceholder")}
          autoComplete="family-name"
          enterKeyHint="next"
          maxLength={100}
        />
        <Field
          {...bind("phone")}
          className="col-span-2 wide:col-span-1"
          label={t("common.phone")}
          type="tel"
          inputMode="tel"
          placeholder={t("common.phonePlaceholder")}
          autoComplete="tel"
          enterKeyHint="next"
          maxLength={20}
        />
        <Field
          {...bind("email")}
          className="col-span-2 wide:col-span-1"
          label={t("form.email")}
          type="email"
          inputMode="email"
          placeholder={t("form.emailPlaceholder")}
          autoComplete="email"
          maxLength={255}
        />
        {noteOpen && (
          <Field
            {...bind("notes")}
            className="col-span-2 animate-fade"
            label={t("common.noteOptional")}
            placeholder={t("common.notePlaceholder")}
            maxLength={500}
            multiline
            autoFocus={!defaultValues?.notes}
          />
        )}
      </FieldGroup>

      {!noteOpen && (
        <div className="flex">
          <TextButton onClick={() => setNoteOpen(true)}>{t("form.addNote")}</TextButton>
        </div>
      )}

      {guaranteePolicy && (
        <div className="space-y-3 text-[13px] leading-relaxed">
          <p className="text-muted-foreground">
            {t("form.guaranteeIntro")} {guaranteePolicy}
          </p>
          <div className="flex items-start gap-3">
            <Checkbox
              id={acceptId}
              ref={(el) => {
                inputs.current.guaranteeAccepted = el;
              }}
              checked={accepted}
              onCheckedChange={(v) => {
                setAccepted(v === true);
                if (errors.guaranteeAccepted) setErrors((p) => ({ ...p, guaranteeAccepted: undefined }));
              }}
              aria-invalid={!!errors.guaranteeAccepted}
              className="h-5 w-5 rounded-[5px] border-foreground/40 data-[state=checked]:border-primary"
            />
            <label htmlFor={acceptId} className="-my-2 cursor-pointer py-2">
              {t("form.accept")}
            </label>
          </div>
          {errors.guaranteeAccepted && (
            <p role="alert" className="animate-rise text-xs text-destructive">
              {errors.guaranteeAccepted}
            </p>
          )}
        </div>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting && <Loader2 className="animate-spin" />}
        {isSubmitting ? t("form.sending") : guaranteePolicy ? t("form.toPayment") : t("form.submit")}
      </Button>
    </form>
  );
}
