import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { t, tx } from "../core/i18n/index.ts";
import type { TicketOptionId } from "../core/types.ts";
import { fares, stations } from "../data/index.ts";
import { recommendFares } from "../features/ticket/recommend.ts";
import { useLang } from "../state/lang.tsx";
import { useTrip } from "../state/trip.tsx";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { lt, ltf, shortName } from "../ui/strings.ts";
import { colors, f, s, v } from "../ui/theme.ts";

// Figma BeGo_Screens "04_TRANSIT_GUIDE" (252:10260). Options come from data/fares.json, ranked for the trip
// (FR-TICKET-02); options that don't work on this trip follow the ranked ones.

const TILE: Record<TicketOptionId, number> = {
  transit_card: require("../../assets/figma/04-transit/tile_card.svg"),
  visit_busan_pass: require("../../assets/figma/04-transit/tile_card.svg"),
  busan_metro_app: require("../../assets/figma/04-transit/tile_qr.svg"),
  wechat_pay: require("../../assets/figma/04-transit/tile_qr.svg"),
  cash_machine: require("../../assets/figma/04-transit/tile_single.svg"),
};

export default function TicketScreen() {
  const { lang } = useLang();
  const { trip } = useTrip();
  const [openId, setOpenId] = useState<string | null>(null);
  const ranked = recommendFares(trip);
  const rankedIds = new Set(ranked.map((o) => o.id));
  const options = [...ranked, ...fares.options.filter((o) => !rankedIds.has(o.id)).map((o) => ({ ...o, recommended: false }))];
  const top = ranked[0];
  const transfer = trip.legs.find((l) => l.kind === "transfer");
  const transferLabel = (allowed: boolean | null) =>
    t(lang, allowed === true ? "ticket.transfer.yes" : allowed === false ? "ticket.transfer.no" : "ticket.transfer.unknown");

  return (
    <Screen header={<NavHeader small title={lt(lang, "ticket.navTitle")} />}>
      {top && (
        <View style={styles.hero}>
          <Image source={require("../../assets/figma/04-transit/hero_art.svg")} contentFit="fill" style={styles.heroArt} />
          <Text style={styles.heroTitle} numberOfLines={2}>
            {ltf(lang, "ticket.heroTitle", { name: shortName(top.name, lang) })}
          </Text>
          {transfer?.kind === "transfer" && (
            <Text style={styles.heroSub} numberOfLines={1}>
              {ltf(lang, "ticket.heroSub", { station: tx(stations[transfer.stationId].name, lang) })}
            </Text>
          )}
        </View>
      )}

      {options.map((option, i) => {
        const open = openId === option.id;
        const best = option.recommended && i === 0;
        return (
          <Pressable
            key={option.id}
            onPress={() => setOpenId(open ? null : option.id)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            style={({ pressed }) => [styles.card, i === 0 && { marginTop: v(19.3) }, best && styles.cardBest, pressed && styles.pressed]}
          >
            <View style={styles.row}>
              <Image source={TILE[option.id]} contentFit="fill" style={styles.tile} />
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {tx(option.name, lang)}
                </Text>
                <Text style={best ? styles.subBest : styles.sub} numberOfLines={1}>
                  {best ? `${lt(lang, "ticket.bestTag")} · ${transferLabel(option.transferAllowed)}` : tx(option.requirements, lang)}
                </Text>
              </View>
            </View>
            {open && (
              <View style={styles.details}>
                {option.note ? <Field label={lt(lang, "ticket.price")} value={tx(option.note, lang)} /> : null}
                <Field label={t(lang, "ticket.howToPay")} value={tx(option.howToPay, lang)} />
                <Field label={t(lang, "ticket.validLines")} value={`${option.validLines.join(", ")} · ${transferLabel(option.transferAllowed)}`} />
              </View>
            )}
          </Pressable>
        );
      })}
    </Screen>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.85 },
  flex: { flex: 1 },

  hero: { height: v(131.5), marginTop: v(17), marginLeft: s(-0.83), width: s(333.13) },
  heroArt: { position: "absolute", left: 0, top: v(-52.23), width: s(369.8), height: s(229) },
  heroTitle: { ...f(18.5, "bold"), lineHeight: v(23), color: colors.surface, marginLeft: s(20.8), marginTop: v(21.7), marginRight: s(110) },
  heroSub: { ...f(11.5), color: colors.skySoft, position: "absolute", left: s(20.8), top: v(85.7) },

  card: {
    width: s(333.13),
    minHeight: v(102.5),
    marginLeft: s(-0.83),
    marginTop: v(15.5),
    justifyContent: "center",
    paddingLeft: s(19.3),
    paddingRight: s(16),
    paddingVertical: v(12),
    borderRadius: s(23.2),
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: colors.surface,
  },
  cardBest: { borderColor: colors.primaryBorder },
  row: { flexDirection: "row", alignItems: "center", gap: s(15.3) },
  tile: { width: s(50.2), height: s(52.2) },
  name: { ...f(14, "bold"), color: colors.text },
  sub: { ...f(12), color: colors.sub, marginTop: v(6) },
  subBest: { ...f(12, "bold"), color: colors.primary, marginTop: v(6) },
  details: { marginTop: v(12), marginLeft: s(65.5), gap: v(6) },
  fieldLabel: { ...f(11, "bold"), color: colors.muted },
  fieldValue: { ...f(12.5), lineHeight: s(17), color: colors.text },
});

