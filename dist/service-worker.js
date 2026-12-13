const APP_CACHE = "sketchizi-v1.12.0";
const ERASER_CACHE = "sketchizi-eraser-icons-v4";
const LOCAL_ICON_PATH = "/api/eraser-icon";

// The app shell is the page every navigation falls back to when the network is unavailable or too slow.
// It is stored together with the bundles it references (same cache, same version), so it can never point at
// files that are gone. It is NOT refreshed from the network on its own: only a new service worker version
// (the build changes this file on every deployment) replaces it.
const SHELL_URL = "/";
const STATIC_ASSETS = ["/manifest.webmanifest", "/favicon.ico", "/sketchizi-favicon.svg", "/sketchizi-icon.svg", "/sketchizi-icon-192.png", "/sketchizi-icon-512.png", "/apple-touch-icon.png"];
// Injected at build time by scripts/vite-precache-plugin.mjs: { static: [...entry bundles + css + fonts], lazy: [...code-split chunks] }.
// Empty in development.
/*PRECACHE:BEGIN*/const PRECACHE = {"static":["/assets/Assistant-Bold-gm-uSS1B.woff2","/assets/Assistant-Medium-DrcxCXg3.woff2","/assets/Assistant-Regular-DVxZuzxb.woff2","/assets/Assistant-SemiBold-SCI4bEL9.woff2","/assets/index-9Vy_eGJo.js","/assets/index-Cc-G8vgl.css"],"lazy":["/assets/ArchitectureTemplatesModal-BKKll6Xm.js","/assets/CloudSaveDialog-Cq3hcMd3.js","/assets/CodeMirrorEditor-UCMRAMCV-Dfc7-Ysi.js","/assets/CreateDesignScreen-CmEgQTNx.js","/assets/DeveloperStudioInspector-BV_BISYF.css","/assets/DeveloperStudioInspector-CUzgG8bA.js","/assets/DockerComposeStudio-BdwOECAp.js","/assets/DockerComposeStudio-Cl4C0yKg.css","/assets/ExportStudioModal-BLVuP4Xf.js","/assets/KubernetesStudio--4gn_WYq.css","/assets/KubernetesStudio-DSMa214h.js","/assets/QuotaInspectorModal-ClA8nTDT.js","/assets/StorageTargetNotice-BQca-Cco.js","/assets/StorageTargetNotice-Dfl1ZP1g.css","/assets/SystemDesignStudio-C001oRDh.js","/assets/SystemDesignStudio-Dz7-s3zt.css","/assets/abnfDiagram-VCTEODGH-DO5GKQFl.js","/assets/ar-SA-5WIASEJP-DktYnJo-.js","/assets/arc-DdP23jYQ.js","/assets/architectureDiagram-5GKGNRK7-B3p1I8X2.js","/assets/az-AZ-V5EUQD6C-CNYmHLDD.js","/assets/bg-BG-EXASCMTR-U15ZFkb7.js","/assets/blockDiagram-I7D4REHJ-B8HnKGKq.js","/assets/bn-BD-U4SYNFCO-BEMGM3i0.js","/assets/bn-IN-HKDJIITE-BEMGM3i0.js","/assets/c4Diagram-7LVT6UL2-B-JncZor.js","/assets/ca-ES-2KGUU5XB-CaICkaA7.js","/assets/channel-BDQvrRqm.js","/assets/chunk-2Q5K7J3B-CT_m2tUj.js","/assets/chunk-5VM5RSS4-V7Cri2kR.js","/assets/chunk-F27PBJKO-DfJqYC4S.js","/assets/chunk-IMKFNOWR-DM5IeIlN.js","/assets/chunk-JWPE2WC7-CRC2t11b.js","/assets/chunk-POPQ4Y6H-BH_WV6vX.js","/assets/chunk-SVP7TREG-DGbFhwpM.js","/assets/chunk-TICWLB2K-B_PPXNaa.js","/assets/chunk-XXDRQBXY-B5jcLutt.js","/assets/classDiagram-ZZMXUADV-C0qxQl5J.js","/assets/classDiagram-v2-VYDZK3BY-C0qxQl5J.js","/assets/cose-bilkent-JH36ORCC-C9LTR1fX.js","/assets/cs-CZ-VUCGPRML-Cm0Y4w_7.js","/assets/cynefin-OW5HDTMX-C51ApTqn.js","/assets/cynefinDiagram-5FMLGOSQ-CN-7ZEqk.js","/assets/cytoscape.esm-C5JX3QLV.js","/assets/da-DK-NNDP2IVP-Dv6j8i9o.js","/assets/dagre-GXQ25YYZ-BhdedHJe.js","/assets/de-CH-I7RAVIZN-DRFgGjoN.js","/assets/de-DE-WBQ3DQLR-DRFgGjoN.js","/assets/defaultLocale-DX6XiGOO.js","/assets/diagnostics-Bnynu2dC.js","/assets/diagram-S7CK7UJ4-DjqdMrlu.js","/assets/diagram-UQ7AKVKN-Bw5w0QQN.js","/assets/diagram-VSXAHHWV-nTvLxlDJ.js","/assets/diagram-VX7I27RA-ByBgIf_L.js","/assets/diagram-Z3DM3KII-D6nuWEGU.js","/assets/ebnfDiagram-PWID7BFC-CAsaFJVd.js","/assets/el-GR-TYQHVGXW-BxBFAAd5.js","/assets/erDiagram-RLTQ6QDP-CRsv7h9m.js","/assets/es-ES-JEUOREKJ-BlfQQw-w.js","/assets/eu-ES-SO5DEEAN-CIIzsMvU.js","/assets/fa-IR-I4JNTJHK-DQ9q3SqY.js","/assets/fi-FI-REAEF6HQ-D9bd9snl.js","/assets/flowDiagram-HODETNUW-Bz3RYsCt.js","/assets/fr-FR-SUCL7J6B-BPJdYiOF.js","/assets/ganttDiagram-EL5Y4UJY-Bb_J6OBS.js","/assets/gitGraphDiagram-WWUBYQGX-v2mcQj-k.js","/assets/gl-ES-KHCSOGVH-D1tsV4Yj.js","/assets/he-IL-JYXVXV2Q-kx0JlVHK.js","/assets/hi-IN-BU52H3BO-BYthwaps.js","/assets/hu-HU-OWADXDQ3-CxdEDbac.js","/assets/id-ID-2WY7E4VX-BDeJx7aL.js","/assets/image-blob-reduce.esm-B6b2_-a4.js","/assets/infoDiagram-27XIBGKW-Bg11inJi.js","/assets/init-Gi6I4Gst.js","/assets/ishikawaDiagram-5VMMS53U-DoB41eyX.js","/assets/it-IT-INVHSAJF-Djs0UMBZ.js","/assets/ja-JP-JBNTKYP4-BY915kyK.js","/assets/journeyDiagram-3NMN7TZE-jWtCeh_o.js","/assets/kaa-TC3VIB7V-DmmB8hqW.js","/assets/kab-KAB-UOUDSQKM-CTS4EJai.js","/assets/kanban-definition-UXKFOSKX-v7F6sWnp.js","/assets/katex-C5jXJg4s.js","/assets/kk-KZ-P5H2X7YS-xLlR7Xfr.js","/assets/km-KH-IHMV2US7-DPy1Jre2.js","/assets/ko-KR-ZTMANIDF-CNr9c8W1.js","/assets/ku-TR-GPJTRB5G-B65A29Sv.js","/assets/layout-Bb1yfOXs.js","/assets/linear-De-yt2Vw.js","/assets/lt-LT-V3XDOK3P-ByKBEi-Y.js","/assets/lv-LV-DVQ3FADO-BabA4kyH.js","/assets/mindmap-definition-YA3MSWOX--757MXef.js","/assets/mr-IN-VZ6HH5FE-C_J71k4L.js","/assets/my-MM-XYKWHRK6-Ct0QW1U8.js","/assets/nb-NO-UNO2GGZJ-DNLYpi0S.js","/assets/nl-NL-76EFHT4P-BlIXVzlw.js","/assets/nn-NO-CFKD7ABE-CNFoOYu1.js","/assets/oc-FR-YBJTCJ3J-GPDEF75W.js","/assets/ordinal-Cboi1Yqb.js","/assets/pa-IN-SNOXSMRV-BEXS2tM-.js","/assets/pegDiagram-XKGWAZYB-BT8CeiQ1.js","/assets/pica-BoRcJCn3.js","/assets/pieDiagram-E7YTZNPT-BbuMrY09.js","/assets/pl-PL-BSY6YFZ3-t_0qkbEW.js","/assets/pt-BR-CZDV62R3-Dyc8FNXL.js","/assets/pt-PT-JO57XJJW-3j9VGYej.js","/assets/quadrantDiagram-AXDQQJYC-BP7p699-.js","/assets/railroadDiagram-O6MQD6OU-DWbaG2Yz.js","/assets/requirementDiagram-BXWQKSXE-HSPbO3Lb.js","/assets/ro-RO-UZ5ICYYN-5yU9cpAe.js","/assets/roundRect-0PYZxl1G.js","/assets/ru-RU-AN7JPREC-DI4t3IdP.js","/assets/sankeyDiagram-P5KCCOFB-DTCbJ-uS.js","/assets/sequenceDiagram-WJ2MYXX4-Carjy3kT.js","/assets/si-LK-7CBLD6QQ-BF0PB3qf.js","/assets/sizeCapture-INFHLROL-0imCmTVW.js","/assets/sk-SK-SWR6DKBI-D7RPh-NQ.js","/assets/sl-SI-QY5KCFGA-C1NGaOao.js","/assets/stateDiagram-D77RDMKH-BF2TeKUS.js","/assets/stateDiagram-v2-MP3YSRHH-BXUI5Oa5.js","/assets/subset-shared.chunk-DVDB9752.js","/assets/subset-worker.chunk-D-3O3LWI.js","/assets/sv-SE-O3OFCY3J-B_pmSX2Z.js","/assets/swimlanes-42K2YHIH-BnbmPunN.js","/assets/swimlanesDiagram-VR7AAH4N-zmBXnoFP.js","/assets/ta-IN-V6NHHU6Z-CpjvhC9b.js","/assets/th-TH-WLSZUSBX-Bn_6Q-2a.js","/assets/timeline-definition-24CTP7MA-BwpUBwaI.js","/assets/tr-TR-GUFYG22B-ATkoBAD7.js","/assets/trafficSimulator-DQmRGbs2.js","/assets/uk-UA-K6SV5NFQ-B8j1bNgZ.js","/assets/uz-UZ-TVKTZO2G-CkKJP5CC.js","/assets/vennDiagram-4TSXK5OY-1wkfVg7E.js","/assets/vi-VN-7FKFXJNO-DUCVE7M1.js","/assets/wardleyDiagram-VM6X3IG4-BWuS9rQP.js","/assets/xychartDiagram-S5SC5T6Z-CX9pjX9k.js","/assets/zh-CN-AOKVLNNK-APhLKc8W.js","/assets/zh-HK-CDKPF5DC-BIY8YWyo.js","/assets/zh-TW-ZVGYESGW-DnCeegf1.js"]};/*PRECACHE:END*/
// A slow connection must not hold the app hostage: after this long the cached shell is shown instead.
const NAVIGATION_TIMEOUT_MS = 4000;

async function cacheAll(cache, urls) {
  await Promise.allSettled(urls.map(async (url) => {
    const response = await fetch(url, { cache: "reload" });
    if (response.ok) await cache.put(url, response);
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    // The shell is mandatory: without it there is nothing to open offline, so a failure fails the install and retries later.
    const shell = await fetch(SHELL_URL, { cache: "reload" });
    // A redirected response cannot answer a navigation request, so it is never stored as the shell.
    if (!shell.ok || shell.redirected) throw new Error("App shell unavailable");
    await cache.put(SHELL_URL, shell);
    // Everything else is best effort: one missing file must not block the install.
    await cacheAll(cache, [...STATIC_ASSETS, ...PRECACHE.static]);
    await self.skipWaiting();
  })());
});

// Code-split features (studios, diagram engines) are warmed in the background once the app is idle,
// so they are available offline without making the first install heavy.
self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  if (type === "SKIP_WAITING") self.skipWaiting();
  if (type === "WARM_CACHE") {
    event.waitUntil(caches.open(APP_CACHE).then((cache) => cacheAll(cache, PRECACHE.lazy)));
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) => key !== APP_CACHE && key !== ERASER_CACHE)
        .map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Personalized APIs must always reach the network. Never cache sessions,
  // CSRF tokens, workspace projects/diagrams, AI responses, or diagram context.
  if (url.origin === self.location.origin && [
    "/api/auth", "/api/ai", "/api/workspace",
  ].some((prefix) => url.pathname === prefix || url.pathname.startsWith(prefix + "/"))) return;

  if (url.origin === self.location.origin && url.pathname === LOCAL_ICON_PATH) {
    event.respondWith((async () => {
      const cache = await caches.open(ERASER_CACHE);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      try {
        const response = await fetch(event.request);
        if (response.ok) await cache.put(event.request, response.clone());
        return response;
      } catch (error) {
        const fallback = await cache.match(event.request);
        if (fallback) return fallback;
        throw error;
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Always fetch document navigations from Cloudflare first so a deployment is picked up immediately. When the network is
  // down or slower than NAVIGATION_TIMEOUT_MS the cached app shell is served instead, which is what lets an
  // installed app open offline. The shell is only ever the one stored together with its own bundles (see above).
  if (event.request.mode === "navigate" || event.request.destination === "document") {
    event.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      const shell = await cache.match(SHELL_URL);
      const network = fetch(event.request);
      try {
        if (!shell) return await network;
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), NAVIGATION_TIMEOUT_MS));
        return await Promise.race([network, timeout]);
      } catch (error) {
        network.catch(() => {});
        if (shell) return shell;
        return new Response("Sketchizi is offline. Reconnect and reload.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
    })());
    return;
  }

  // App scripts, styles, and other same-origin assets use network-first so
  // deployments cannot remain hidden behind a previously cached bundle.
  // Keep the current response cached for offline fallback only.
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (response?.ok) {
        const cache = await caches.open(APP_CACHE);
        await cache.put(event.request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      throw error;
    }
  })());
});
