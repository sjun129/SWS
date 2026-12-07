import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { t, tx } from "../core/i18n/index.ts";
import type { TicketOptionId } from "../core/types.ts";
import { stations, trips } from "../data/index.ts";
import { recommendFares } from "../features/ticket/recommend.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { colors } from "../ui/colors.ts";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt } from "../ui/strings.ts";

// Compares against the one sample trip (FR-TICKET-02); a real app would use the user's actual trip.

const STAYS = [
  { key: "ticket.stay1", days: 1 },
  { key: "ticket.stay2", days: 2 },
  { key: "ticket.stay4", days: 4 },
] as const;

const OPTION_ICON: Record<TicketOptionId, number> = {
  transit_card: require("../../assets/icons/card-primary.svg"),
  busan_metro_app: require("../../assets/icons/phone-primary.svg"),
  wechat_pay: require("../../assets/icons/qr-primary.svg"),
  visit_busan_pass: require("../../assets/icons/pass-primary.svg"),
  cash_machine: require("../../assets/icons/cash-primary.svg"),
};

const YELLOW = "#ffc531"; // Figma "yellow", only used by this badge

export default function TicketScreen() {
  const { lang } = useLang();
  const { trip } = useTrip();
  const [stayDays, setStayDays] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const ranked = recommendFares(trip, stayDays);
  const top = ranked[0];

  const from = trip.originId === "gimhae_airport" ? lt(lang, "journey.airport") : tx(trip.origin, lang);
  const to = tx(stations[trip.destinationStationId].name, lang);
  // Only options shown on this trip count; e.g. the unconfirmed Visit Busan Pass adds the "check again" line.
  const unverified = ranked.some((o) => !o.verified || o.priceKrw === null);
  const checkedOn = ranked.map((o) => o.checkedAt).filter(Boolean).sort().at(-1) ?? "";

  return (
    <Screen header={<NavHeader title={lt(lang, "ticket.navTitle")} />}>
      <View style={styles.body}>
        {top && (
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <Text style={styles.heroFor}>
                {lt(lang, "ticket.forTrip").replace("{from}", from).replace("{to}", to)}
              </Text>
              <View style={styles.bestPill}>
                <Text style={styles.bestText}>{lt(lang, "ticket.bestForYou")}</Text>
              </View>
            </View>
            <View style={styles.row10}>
              <View style={[styles.dot40, styles.dotWhite]}>
                <Image source={OPTION_ICON[top.id]} style={styles.icon21} />
              </View>
              <Text style={styles.heroName}>{tx(top.name, lang)}</Text>
            </View>
            <Text style={styles.heroBody}>{tx(top.howToPay, lang)}</Text>
            <View style={styles.row8}>
              <Text style={styles.heroFor}>{lt(lang, "ticket.staying")}</Text>
              {STAYS.map((s) => {
                const on = s.days === stayDays;
                return (
                  <Pressable
                    key={s.days}
                    onPress={() => setStayDays(s.days)}
                    hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={[styles.stayChip, on && styles.stayChipOn]}
                  >
                    <Text style={[styles.stayText, on && styles.stayTextOn]}>{lt(lang, s.key)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <Pressable
          onPress={() => router.push("/video/v1")}
          accessibilityRole="button"
          style={({ pressed }) => [styles.card, styles.video, pressed && styles.pressed]}
        >
          <View>
            <Image source={require("../../assets/images/photo_train_b.jpg")} style={styles.thumb} contentFit="cover" />
            <View style={styles.play}>
              <Image source={require("../../assets/icons/play-white.svg")} style={styles.icon14} />
            </View>
          </View>
          <View style={styles.flex3}>
            <Text style={styles.videoTag}>{lt(lang, "ticket.videoTag")}</Text>
            <Text style={styles.name}>{t(lang, "video.v1")}</Text>
          </View>
        </Pressable>

        <Text style={styles.section}>{lt(lang, "ticket.compare")}</Text>

        <View style={styles.list}>
          {ranked.map((option) => {
            const open = openId === option.id;
            const ko = lang === "ko" ? undefined : option.name.ko; // Korean original next to the name (FR-LANG-03)
            return (
              <Pressable
                key={option.id}
                onPress={() => setOpenId(open ? null : option.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                style={({ pressed }) => [
                  styles.card,
                  styles.option,
                  option.recommended && styles.optionOn,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.optionRow}>
                  <View style={styles.dot40}>
                    <Image source={OPTION_ICON[option.id]} style={styles.icon21} />
                  </View>
                  <View style={styles.flex3}>
                    <Text>
                      <Text style={styles.name}>{tx(option.name, lang)}</Text>
                      {ko ? (
                        <Text style={styles.ko}>
                          {"  "}
                          {ko}
                        </Text>
                      ) : null}
                    </Text>
                    <Text style={styles.sub}>{tx(option.requirements, lang)}</Text>
                    <View style={styles.row6}>
                      {option.transferAllowed === true ? (
                        <Chip kind="ok" label={t(lang, "ticket.transfer")} />
                      ) : option.transferAllowed === false ? (
                        <Chip kind="no" label={t(lang, "ticket.transfer.no")} />
                      ) : (
                        <Chip kind="unknown" label={t(lang, "ticket.transfer.unknown")} />
                      )}
                      <Chip
                        kind="ok"
                        label={lt(lang, option.validLines.includes("BGL") ? "ticket.lightRail" : "ticket.metroOnly")}
                      />
                    </View>
                  </View>
                  <Image
                    source={require("../../assets/icons/chevron-right-muted.svg")}
                    style={[styles.icon18, open && styles.chevronOpen]}
                  />
                </View>

                {open && (
                  <View style={styles.details}>
                    {option.note ? (
                      <>
                        <Text style={styles.fieldLabel}>{lt(lang, "ticket.price")}</Text>
                        <Text style={styles.fieldValue}>{tx(option.note, lang)}</Text>
                      </>
                    ) : null}
                    <Text style={styles.fieldLabel}>{t(lang, "ticket.howToPay")}</Text>
                    <Text style={styles.fieldValue}>{tx(option.howToPay, lang)}</Text>
                    <Text style={styles.fieldLabel}>{t(lang, "ticket.validLines")}</Text>
                    <Text style={styles.fieldValue}>{option.validLines.join(", ")}</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Prices come from data/fares.json (with source + check date), never hard-coded here (FR-GUIDE-03). */}
        <Text style={styles.footnote}>
          * {lt(lang, "ticket.checkedOn").replace("{date}", checkedOn)}
          {unverified ? ` ${t(lang, "ticket.unverified")}` : ""}
        </Text>
      </View>
    </Screen>
  );
}

function Chip({ kind, label }: { kind: "ok" | "no" | "unknown"; label: string }) {
  return (
    <View
      style={[styles.chip, kind === "no" ? styles.chipNo : kind === "unknown" ? styles.chipUnknown : styles.chipOk]}
    >
      {kind !== "unknown" && (
        <Image
          source={
            kind === "ok" ? require("../../assets/icons/check-teal.svg") : require("../../assets/icons/x-warn.svg")
          }
          style={styles.icon12}
        />
      )}
      <Text
        style={[
          styles.chipText,
          { color: kind === "no" ? colors.warn : kind === "unknown" ? colors.sub : colors.teal },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const shadow = {
  shadowColor: "#2b408c",
  shadowOpacity: 0.08,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
};

const styles = StyleSheet.create({
  // Screen pads 16 / gaps 16; the design uses 20 / 14.
  body: { marginHorizontal: 4, gap: 14 },
  card: { backgroundColor: colors.surface, ...shadow },
  pressed: { opacity: 0.7 },
  flex3: { flex: 1, gap: 3 },
  row6: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  row8: { flexDirection: "row", alignItems: "center", gap: 8 },
  row10: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon12: { width: 12, height: 12 },
  icon14: { width: 14, height: 14 },
  icon18: { width: 18, height: 18 },
  icon21: { width: 21, height: 21 },
  dot40: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  dotWhite: { backgroundColor: colors.surface },

  hero: { backgroundColor: colors.primary, borderRadius: 20, padding: 18, gap: 10, ...shadow, shadowOpacity: 0.18 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroFor: { fontSize: 13, fontWeight: "500", color: colors.primarySoft, flexShrink: 1 },
  bestPill: { backgroundColor: YELLOW, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 },
  bestText: { fontSize: 11, fontWeight: "700", color: colors.navy },
  heroName: { flex: 1, fontSize: 22, fontWeight: "900", color: colors.surface },
  heroBody: { fontSize: 13, lineHeight: 19, color: colors.surface },
  stayChip: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: "rgba(255,255,255,0.18)" },
  stayChipOn: { backgroundColor: colors.surface },
  stayText: { fontSize: 13, fontWeight: "700", color: colors.surface },
  stayTextOn: { color: colors.primary },

  video: { borderRadius: 20, padding: 12, flexDirection: "row", alignItems: "center", gap: 14 },
  thumb: { width: 112, height: 72, borderRadius: 12 },
  play: {
    position: "absolute",
    left: 38,
    top: 18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  videoTag: { fontSize: 11, fontWeight: "700", color: colors.primary },

  section: { fontSize: 18, fontWeight: "700", color: colors.navy },
  list: { gap: 8 },
  option: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 2, borderColor: "transparent" },
  optionOn: { borderColor: colors.primary },
  optionRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { fontSize: 15, fontWeight: "700", color: colors.text },
  ko: { fontSize: 12, color: colors.muted },
  sub: { fontSize: 12, color: colors.sub },
  chevronOpen: { transform: [{ rotate: "90deg" }] },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  chipOk: { backgroundColor: colors.tealSoft },
  chipNo: { backgroundColor: colors.warnSoft },
  chipUnknown: { backgroundColor: colors.bg },
  chipText: { fontSize: 11, fontWeight: "700" },
  details: { marginTop: 10, marginLeft: 52, gap: 2 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: colors.muted, marginTop: 4 },
  fieldValue: { fontSize: 13, color: colors.text },

  footnote: { fontSize: 11, lineHeight: 16, color: colors.muted },
});
