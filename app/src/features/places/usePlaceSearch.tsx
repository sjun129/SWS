// Kakao keyword search through the Kakao Maps JavaScript SDK (`services` library) in a hidden WebView. Only the
// JavaScript key ships in the app; Kakao checks the page origin against the key's registered Web domains, so the page is
// loaded with baseUrl KAKAO_ORIGIN, which must be registered in the Kakao console. No key / no network / blocked origin
// -> "offline", and screens fall back to the app's own destination list.
import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode, type Ref } from "react";
import { StyleSheet } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import type { AndroidWebViewProps } from "react-native-webview/lib/WebViewTypes";
import { fromKakao, type Place } from "./match.ts";

export const KAKAO_ORIGIN = "http://localhost";
const KEY = process.env.EXPO_PUBLIC_KAKAO_JS_KEY ?? "";
const DEBOUNCE_MS = 300;
const SDK_TIMEOUT_MS = 10_000;
const SEARCH_TIMEOUT_MS = 8_000;
// react-native-webview 14 types its props as iOS & Android & Windows props, which collapse to `never` with RN 0.88's
// types. The app ships on Android only, so use the Android props.
const AndroidWebView = WebView as unknown as ComponentType<AndroidWebViewProps & { ref?: Ref<WebView> }>;

export type SearchState = "idle" | "loading" | "done" | "offline";

const html = (key: string, origin: boolean) => `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
function post(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));}
window.onerror=function(){post({type:"error"});};
</script>
<script src="https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&libraries=services&autoload=false" onerror="post({type:'error'})"></script>
<script>
if(!window.kakao||!kakao.maps){post({type:"error"});}else kakao.maps.load(function(){
  var ps=new kakao.maps.services.Places(), S=kakao.maps.services.Status;
  window.bego={search:function(q){
    ps.keywordSearch(q,function(data,status){
      post({type:"results",q:q,ok:status===S.OK||status===S.ZERO_RESULT,data:status===S.OK?data:[]});
    },{size:15${origin ? ",location:new kakao.maps.LatLng(35.157774,129.059259)" : ""}});
  }};
  post({type:"ready"});
});
</script></body></html>`;

/** Debounced place search for `query`. Render `view` (an invisible WebView) somewhere on the screen. */
export function usePlaceSearch(query: string, origin = false): { view: ReactNode; places: Place[]; state: SearchState } {
  const web = useRef<WebView>(null);
  const [sdk, setSdk] = useState<"loading" | "ready" | "error">(KEY ? "loading" : "error");
  // Answers are keyed by the query they answer, so a late answer to an older query is ignored.
  const [answer, setAnswer] = useState<{ q: string; ok: boolean; places: Place[] } | null>(null);
  const [timedOut, setTimedOut] = useState<string | null>(null);
  const q = query.trim();

  useEffect(() => {
    if (sdk !== "loading") return;
    const t = setTimeout(() => setSdk((s) => (s === "loading" ? "error" : s)), SDK_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [sdk]);

  useEffect(() => {
    if (!q || sdk !== "ready") return; // re-runs once the SDK is ready
    const debounce = setTimeout(() => web.current?.injectJavaScript(`window.bego&&bego.search(${JSON.stringify(q)});true;`), DEBOUNCE_MS);
    const timeout = setTimeout(() => setTimedOut(q), DEBOUNCE_MS + SEARCH_TIMEOUT_MS);
    return () => {
      clearTimeout(debounce);
      clearTimeout(timeout);
    };
  }, [q, sdk]);

  const onMessage = useCallback((e: WebViewMessageEvent) => {
    let m: { type?: string; q?: string; ok?: boolean; data?: unknown[] };
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === "ready") setSdk("ready");
    else if (m.type === "error") setSdk((s) => (s === "ready" ? s : "error"));
    else if (m.type === "results" && typeof m.q === "string")
      setAnswer({ q: m.q, ok: !!m.ok, places: m.ok ? (m.data ?? []).map(fromKakao).filter((p): p is Place => p !== null) : [] });
  }, []);

  const current = answer?.q === q ? answer : null;
  const state: SearchState = !q
    ? "idle"
    : sdk === "error" || (current && !current.ok) || (!current && timedOut === q)
      ? "offline"
      : current
        ? "done"
        : "loading";
  const places = q && current?.ok ? current.places : [];

  const view = KEY ? (
    <AndroidWebView
      ref={web}
      style={styles.hidden}
      source={{ html: html(KEY, origin), baseUrl: KAKAO_ORIGIN }}
      originWhitelist={["*"]}
      javaScriptEnabled
      onMessage={onMessage}
      onError={() => setSdk("error")}
      onHttpError={() => setSdk("error")}
    />
  ) : null;
  return { view, places, state };
}

const styles = StyleSheet.create({ hidden: { position: "absolute", width: 1, height: 1, opacity: 0 } });
