import { cn } from "@/lib/utils";
import { motion } from "framer-motion";

interface Slot {
  time: string;
  available: boolean;
  hoo_id?: string;
}

interface TimeSlotSelectorProps {
  slots: Slot[];
  selected: string | null;
  onSelect: (time: string) => void;
}

/** Groupe les créneaux par hoo_id, chaque groupe trié par heure, groupes ordonnés par leur premier horaire. */
function groupSlots(slots: Slot[]): Slot[][] {
  const groups = new Map<string, Slot[]>();
  slots.forEach((slot, i) => {
    const key = slot.hoo_id ?? `__no-hoo-id-${i}`;
    const group = groups.get(key);
    if (group) group.push(slot);
    else groups.set(key, [slot]);
  });

  return Array.from(groups.values())
    .map((group) => [...group].sort((a, b) => a.time.localeCompare(b.time)))
    .sort((a, b) => a[0].time.localeCompare(b[0].time));
}

export function TimeSlotSelector({ slots, selected, onSelect }: TimeSlotSelectorProps) {
  if (slots.length === 0) {
    return (
      <p className="text-sm text-muted-foreground text-center py-8">
        Aucun créneau disponible pour cette date.
      </p>
    );
  }

  const groups = groupSlots(slots);
  let index = 0;

  return (
    <div className="space-y-4">
      {groups.map((group, groupIndex) => (
        <div key={group[0].hoo_id ?? groupIndex}>
          {groupIndex > 0 && <div className="border-t border-border/50 mb-4" />}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {group.map((slot) => {
              const i = index++;
              return (
                <motion.button
                  key={slot.time}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03, duration: 0.25 }}
                  onClick={() => slot.available && onSelect(slot.time)}
                  disabled={!slot.available}
                  aria-disabled={!slot.available}
                  className={cn(
                    "rounded-xl py-3 text-sm font-semibold transition-all border",
                    !slot.available
                      ? "bg-muted text-muted-foreground border-border/50 opacity-50 cursor-not-allowed"
                      : selected === slot.time
                        ? "bg-primary text-primary-foreground border-primary shadow-md scale-105"
                        : "bg-card text-foreground border-border hover:border-primary/40 hover:shadow-sm"
                  )}
                >
                  {slot.time}
                </motion.button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
