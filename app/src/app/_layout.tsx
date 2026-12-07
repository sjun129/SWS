import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colors } from "../ui/colors.ts";
import { LangProvider } from "../state/lang.tsx";
import { TripProvider } from "../state/trip.tsx";

export default function RootLayout() {
  return (
    <LangProvider>
      <TripProvider>
      {/* Light screens everywhere; even in system dark mode the icons must stay dark. */}
      <StatusBar style="dark" />
      {/* Screens draw their own Figma NavHeader. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
      </TripProvider>
    </LangProvider>
  );
}
