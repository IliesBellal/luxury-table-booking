import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ApiError, getAvailability, type ApiSlot } from "@/lib/api";

/** Créneaux d'un jour ; les précédents restent affichés pendant le chargement. */
export function useAvailability(slug: string, dateKey: string | null, guests: number, enabled = true) {
  return useQuery<ApiSlot[], ApiError>({
    queryKey: ["availability", slug, dateKey, guests],
    queryFn: () => getAvailability(slug, dateKey!, guests),
    enabled: enabled && !!dateKey,
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
  });
}
