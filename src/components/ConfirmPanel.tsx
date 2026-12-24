import { useId } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

/** Question posée à la place des boutons, avant une action définitive. */
export function ConfirmPanel({
  question,
  confirmLabel,
  pending,
  onConfirm,
  onCancel,
}: {
  question: string;
  confirmLabel: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="animate-rise space-y-3 rounded-xl border border-destructive/40 p-4">
      <p id={id} className="text-sm leading-relaxed">
        {question}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" autoFocus onClick={onCancel}>
          {t("common.no")}
        </Button>
        <Button variant="destructive" className="flex-1" disabled={pending} onClick={onConfirm}>
          {pending && <Loader2 className="animate-spin" />}
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
