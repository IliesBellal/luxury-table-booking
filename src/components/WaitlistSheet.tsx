import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { t, tp } from "@/i18n";
import { cn } from "@/lib/utils";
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
        className="rounded-t-2xl sm:rounded-t-none sm:max-w-md overflow-y-auto"
      >
        <SheetHeader className="text-left">
          <SheetTitle>{t("waitlist.join")}</SheetTitle>
          <SheetDescription>{tp("waitlist.sheetDescription", partySize)}</SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5 pb-4">
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-foreground">{t("waitlist.fullName")}</label>
            <Input
              placeholder={t("waitlist.namePlaceholder")}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
            />
            {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-foreground">{t("common.phone")}</label>
            <Input
              type="tel"
              placeholder={t("common.phonePlaceholder")}
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={20}
            />
            {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-foreground">{t("common.noteOptional")}</label>
            <Textarea
              placeholder={t("waitlist.notesPlaceholder")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              rows={2}
            />
          </div>

          <button
            type="submit"
            disabled={joinMutation.isPending}
            className={cn(
              "w-full rounded-xl py-3.5 text-sm font-bold transition-all shadow-sm",
              "bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98]",
              "inline-flex items-center justify-center gap-2",
              joinMutation.isPending && "opacity-60 cursor-not-allowed"
            )}
          >
            {joinMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {joinMutation.isPending ? t("waitlist.joining") : t("waitlist.join")}
          </button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
