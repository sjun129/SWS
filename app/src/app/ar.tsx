// AR route. ViroReact is native code that exists only in a development build, not in Expo Go or
// the browser. In Expo Go we show the photo-guide fallback and never load the Viro module (a
// deferred require keeps it out of module evaluation). On web, Metro resolves ArNavScreen.web.tsx.
import Constants, { ExecutionEnvironment } from "expo-constants";
import ArUnavailable from "../ar/ArUnavailable.tsx";

const IN_EXPO_GO = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export default function ArRoute() {
  if (IN_EXPO_GO) return <ArUnavailable />;
  // Extensionless on purpose so Metro can pick ArNavScreen.web.tsx for the browser.
  const ArNavScreen = require("../ar/ArNavScreen").default as () => React.JSX.Element;
  return <ArNavScreen />;
}
