import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Field, FieldGroup } from "@/components/FormFields";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { t, tp } from "@/i18n";
import { ApiError, joinWaitlist } from "@/lib/api";
import { embedPath } from "@/lib/embed";
import { rememberWaitlistToken } from "@/lib/storage";

interface WaitlistSheetProps {
  slug: string;
  partySize: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function WaitlistSheet({ slug, partySize, open, onOpenChange }: WaitlistSheetProps) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});

  const joinMutation = useMutation({
    mutationFn: () =>
      joinWaitlist(slug, { partySize, name: name.trim(), phone: phone.trim(), notes }),
    onSuccess: ({ waitlistToken }) => {
      rememberWaitlistToken(slug, waitlistToken);
      onOpenChange(false);
      navigate(embedPath(`/restaurant/${slug}/attente/${waitlistToken}`));
    },
    onError: (e: ApiError) => {
      toast({ title: t("waitlist.joinFailed"), description: e.message, variant: "destructive" });
    },
  });

  function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    const e: typeof errors = {};
    if (!name.trim()) e.name = t("common.required");
    if (!phone.trim()) e.phone = t("common.required");
    else if (!/^\+?[\d\s\-()]{7,20}$/.test(phone)) e.phone = t("common.invalidPhone");
    setErrors(e);
    if (Object.keys(e).length === 0) joinMutation.mutate();
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[calc(100%-56px)] max-w-[480px] overflow-y-auto rounded-t-2xl p-5"
      >
        <SheetHeader className="space-y-1.5 pr-8 text-left">
          <SheetTitle className="text-[17px] font-medium">{t("waitlist.join")}</SheetTitle>
          <SheetDescription className="leading-relaxed">{tp("waitlist.sheetDescription", partySize)}</SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
          <FieldGroup>
            <Field
              className="col-span-2"
              label={t("waitlist.fullName")}
              error={errors.name}
              placeholder={t("waitlist.namePlaceholder")}
              autoComplete="name"
              enterKeyHint="next"
              value={name}
              onValue={setName}
              maxLength={200}
            />
            <Field
              className="col-span-2"
              label={t("common.phone")}
              error={errors.phone}
              type="tel"
              placeholder={t("common.phonePlaceholder")}
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              onValue={setPhone}
              maxLength={20}
            />
            <Field
              className="col-span-2"
              label={t("common.noteOptional")}
              placeholder={t("waitlist.notesPlaceholder")}
              value={notes}
              onValue={setNotes}
              maxLength={500}
              multiline
            />
          </FieldGroup>

          <Button type="submit" size="lg" className="w-full" disabled={joinMutation.isPending}>
            {joinMutation.isPending && <Loader2 className="animate-spin" />}
            {joinMutation.isPending ? t("waitlist.joining") : t("waitlist.join")}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
