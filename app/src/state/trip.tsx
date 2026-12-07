// Selected trip (origin) shared by Home, destinations, route, ticket and arrival screens (FR-TRIP-03).
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Trip } from "../core/types.ts";
import { trips } from "../data/index.ts";

type TripState = { trip: Trip; trips: Trip[]; setOriginId: (id: string) => void };

const TripContext = createContext<TripState | null>(null);

export function TripProvider({ children }: { children: ReactNode }) {
  const [originId, setOriginId] = useState(trips[0].originId);
  const value = useMemo(
    () => ({ trip: trips.find((t) => t.originId === originId) ?? trips[0], trips, setOriginId }),
    [originId],
  );
  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
}

export function useTrip(): TripState {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error("useTrip must be used inside <TripProvider> (src/app/_layout.tsx)");
  return ctx;
}
