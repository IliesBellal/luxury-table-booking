import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Check, Hourglass, X } from "lucide-react";
import { BookingShell } from "@/components/BookingShell";
import { ConfirmPanel } from "@/components/ConfirmPanel";
import { DetailList, DetailRow, StatusHeading } from "@/components/StatusParts";
import { TextButton } from "@/components/TextButton";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";
import { formatDate, people, pluralKey, t, tp } from "@/i18n";
import { tx } from "@/i18n/rich";
import { useRestaurant, useSlug } from "@/hooks/use-restaurant";
import {
  ApiError,
  getWaitlistStatus,
  leaveWaitlist,
  parseUtcTimestamp,
  type WaitlistState,
} from "@/lib/api";
import { embedPath } from "@/lib/embed";
import { clearWaitlistToken } from "@/lib/storage";
import { cn } from "@/lib/utils";

const POLL_INTERVAL_MS = 15_000;

export default function Waitlist() {
  const slug = useSlug();
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: restaurant } = useRestaurant(slug);

  const [confirmLeave, setConfirmLeave] = useState(false);
  // Tick minute pour rafraîchir le compte à rebours entre deux polls
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const {
    data: state,
    isLoading,
    error,
  } = useQuery<WaitlistState, ApiError>({
    queryKey: ["waitlist", slug, token],
    queryFn: () => getWaitlistStatus(slug, token!),
    enabled: !!slug && !!token,
    retry: (count, err) => err.code !== "0" && err.code !== "-1" && count < 2,
    refetchInterval: (query) => {
      const status = query.state.data?.entry.status;
      return status === "waiting" || status === "notified" ? POLL_INTERVAL_MS : false;
    },
  });

  // Entrée introuvable : on oublie le jeton local
  useEffect(() => {
    if (error?.code === "0") clearWaitlistToken(slug);
  }, [error, slug]);

  const leaveMutation = useMutation({
    mutationFn: () => leaveWaitlist(slug, token!),
    onSuccess: () => {
      clearWaitlistToken(slug);
      queryClient.invalidateQueries({ queryKey: ["waitlist", slug, token] });
      toast({ title: t("waitlist.left"), description: t("waitlist.leftText") });
    },
    onError: (e: ApiError) => {
      toast({ title: t("common.error"), description: e.message, variant: "destructive" });
    },
    onSettled: () => setConfirmLeave(false),
  });

  const entry = state?.entry;
  const active = entry?.status === "waiting" || entry?.status === "notified";

  const expiresAt = entry?.expires_at ? parseUtcTimestamp(entry.expires_at) : null;
  const minutesLeft = expiresAt
    ? Math.max(0, Math.round((expiresAt.getTime() - Date.now()) / 60_000))
    : null;

  const joinedAt = entry ? parseUtcTimestamp(entry.created_at) : null;

  return (
    <BookingShell merchant={restaurant?.merchant} handicapAccess={restaurant?.merchant.handicap_access}>
      <div className={cn("space-y-5 px-5 pb-4 pt-6", entry && "wr-cascade")}>
        {isLoading ? (
          <div className="space-y-4" aria-busy="true">
            <Skeleton className="h-11 w-11 rounded-full" />
            <Skeleton className="h-7 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : error ? (
          <>
            <StatusHeading icon={X} iconClass="text-destructive" title={error.message} />
            <Button variant="outline" onClick={() => navigate(embedPath(`/restaurant/${slug}`))}>
              {t("common.backHome")}
            </Button>
          </>
        ) : entry ? (
          <>
            <div role="status">
              {entry.status === "waiting" && (
                <StatusHeading
                  icon={Hourglass}
                  iconClass="text-[hsl(45,80%,35%)]"
                  title={t("waitlist.waitingTitle")}
                  text={t("waitlist.waitingText", { name: entry.customer_name })}
                />
              )}
              {entry.status === "notified" && (
                <StatusHeading
                  icon={BellRing}
                  iconClass="text-[hsl(152,94%,30%)] [&>svg]:animate-ring"
                  title={t("waitlist.readyTitle")}
                  text={
                    minutesLeft !== null && minutesLeft > 0
                      ? tx(pluralKey("waitlist.readyWithin", minutesLeft), {
                          deadline: (
                            <span className="font-medium text-foreground">{tp("waitlist.deadline", minutesLeft)}</span>
                          ),
                        })
                      : t("waitlist.ready")
                  }
                />
              )}
              {entry.status === "seated" && (
                <StatusHeading
                  icon={Check}
                  iconClass="text-[hsl(152,94%,30%)]"
                  title={t("waitlist.seatedTitle")}
                  text={t("common.enjoyMeal")}
                />
              )}
              {entry.status === "cancelled" && (
                <StatusHeading
                  icon={X}
                  iconClass="text-muted-foreground"
                  title={t("waitlist.closedTitle")}
                  text={t("waitlist.closedText")}
                />
              )}
            </div>

            <DetailList>
              <DetailRow label={t("common.guests")}>{people(entry.party_size)}</DetailRow>
              {joinedAt && (
                <DetailRow label={t("waitlist.joinedAt")}>
                  {formatDate(joinedAt, { hour: "2-digit", minute: "2-digit" })}
                </DetailRow>
              )}
            </DetailList>

            {active && <p className="text-xs text-muted-foreground">{t("waitlist.autoRefresh")}</p>}

            <div>
              {confirmLeave ? (
                <ConfirmPanel
                  question={t("waitlist.leaveQuestion")}
                  confirmLabel={t("waitlist.leaveYes")}
                  pending={leaveMutation.isPending}
                  onConfirm={() => leaveMutation.mutate()}
                  onCancel={() => setConfirmLeave(false)}
                />
              ) : (
                <div className="flex animate-rise flex-wrap items-center justify-center gap-x-6">
                  {active && (
                    <TextButton className="my-0" onClick={() => setConfirmLeave(true)}>
                      {t("waitlist.leave")}
                    </TextButton>
                  )}
                  <TextButton className="my-0" onClick={() => navigate(embedPath(`/restaurant/${slug}`))}>
                    {t("common.bookTable")}
                  </TextButton>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </BookingShell>
  );
}
