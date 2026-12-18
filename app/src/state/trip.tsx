// Selected trip (origin) and destination, shared by Home, destinations, route, ticket and arrival screens (FR-TRIP-03),
// plus the recently picked destinations shown in Home's story row (stored on the device).
import { useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Trip } from "../core/types.ts";
import { trips } from "../data/index.ts";
import { addRecent, parseRecent, type RecentPlace } from "../features/places/recent.ts";

/** A destination the user actually picked (search or the destinations list): a place reached by a station exit. */
export type ChosenDestination = { name: string; stationId: string; exitNodeId: string; walkM?: number; key?: string };

export type ActiveGuide = { station: string; from: string; to: string; step: number; noStairs?: string };

type TripState = {
  activeGuide: ActiveGuide | null;
  setActiveGuide: (guide: ActiveGuide | null) => void;
  trip: Trip;
  trips: Trip[];
  setOriginId: (id: string) => void;
  /** null until the user picks one; screens then fall back to the trip's own exit. */
  destination: ChosenDestination | null;
  setDestination: (d: ChosenDestination | null) => void;
  /** Picks a destination and remembers it in `recent`. */
  chooseDestination: (d: ChosenDestination & { key: string; kind: RecentPlace["kind"] }) => void;
  /** Remembers a whole station picked from search (the user then picks a place there). */
  rememberStation: (stationId: string, name: string) => void;
  recent: RecentPlace[];
};

const TripContext = createContext<TripState | null>(null);
const RECENT_KEY = "bego.recentPlaces.v1";

export function TripProvider({ children }: { children: ReactNode }) {
  const [activeGuide, setActiveGuide] = useState<ActiveGuide | null>(null);
  const [originId, setOriginId] = useState(trips[0].originId);
  const [destination, setDestination] = useState<ChosenDestination | null>(null);
  const [recent, setRecent] = useState<RecentPlace[]>([]);

  const [recentsLoaded, setRecentsLoaded] = useState(false);
  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(RECENT_KEY)
      .then((json) => {
        if (mounted) setRecent((pending) => pending.reduceRight((list, item) => addRecent(list, item), parseRecent(json)));
      })
      .catch(() => {})
      .finally(() => { if (mounted) setRecentsLoaded(true); });
    return () => { mounted = false; };
  }, []);
  useEffect(() => {
    if (recentsLoaded) AsyncStorage.setItem(RECENT_KEY, JSON.stringify(recent)).catch(() => {});
  }, [recentsLoaded, recent]);
  const remember = useCallback((item: RecentPlace) => {
    setRecent((list) => addRecent(list, item));
  }, []);
  const chooseDestination = useCallback<TripState["chooseDestination"]>(
    ({ kind, ...d }) => {
      setDestination(d);
      remember({ kind, key: d.key, name: d.name, stationId: d.stationId, exitNodeId: d.exitNodeId, walkM: d.walkM });
    },
    [remember],
  );
  const rememberStation = useCallback((stationId: string, name: string) => remember({ kind: "station", key: `station:${stationId}`, name, stationId }), [remember]);

  const value = useMemo(
    () => ({ activeGuide, setActiveGuide, trip: trips.find((t) => t.originId === originId) ?? trips[0], trips, setOriginId, destination, setDestination, chooseDestination, rememberStation, recent }),
    [activeGuide, originId, destination, chooseDestination, rememberStation, recent],
  );
  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
}

export function useTrip(): TripState {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error("useTrip must be used inside <TripProvider> (src/app/_layout.tsx)");
  return ctx;
}

/** Remember only the focused guide. A screen underneath another route can stay mounted. */
export function useGuideProgress(guide: ActiveGuide | null) {
  const { setActiveGuide } = useTrip();
  const { station, from, to, step, noStairs } = guide ?? {};
  useFocusEffect(useCallback(() => {
    if (station && from && to && step !== undefined) setActiveGuide({ station, from, to, step, noStairs });
  }, [station, from, to, step, noStairs, setActiveGuide]));
}
