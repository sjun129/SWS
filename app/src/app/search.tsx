import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { PlaceResults } from "../features/places/PlaceResults.tsx";
import { usePlaceSearch } from "../features/places/usePlaceSearch.tsx";
import { useLang } from "../state/lang.tsx";
import { NavHeader } from "../ui/NavHeader.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField } from "../ui/SearchField.tsx";
import { lt } from "../ui/strings.ts";

import { v } from "../ui/theme.ts";

// Place search on its own screen: the starting point (from the origin chip, with current location) or a destination
// (from the destinations screen). Home searches destinations in place, in its own field.
export default function SearchScreen() {
  const { lang } = useLang();
  const { mode } = useLocalSearchParams<{ mode?: "origin" | "dest" }>();
  const origin = mode === "origin";
  const [query, setQuery] = useState("");
  const search = usePlaceSearch(query, origin);
  return (
    <Screen bodyStyle={{ paddingTop: v(14) }} header={<NavHeader small title={lt(lang, origin ? "search.originTitle" : "search.destTitle")} />}>
      {search.view}
      <SearchField value={query} onChangeText={setQuery} placeholder={lt(lang, origin ? "search.originPlaceholder" : "home.search")} autoFocus />
      <PlaceResults query={query} places={search.places} state={search.state} mode={origin ? "origin" : "dest"} />
    </Screen>
  );
}

