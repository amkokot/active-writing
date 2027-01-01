export const palettes = ["Classic", "Studio", "Solar", "Fjord", "Grove", "Contrast"] as const;
export const codeStyles = ["Default", "Cascadia", "Courier", "Serif", "Sans"] as const;
export interface ChromePreferences {
  syntax?: boolean;
  palette: typeof palettes[number];
  codeStyle: typeof codeStyles[number];
  autoHideTopbar: boolean;
  hideTopbarByDefault: boolean;
  sidebarPinned: boolean;
  theme: "light" | "dark";
  pdfTheme: "follow" | "light" | "dark";
  automaticCompilation: boolean;
  sectionPdf: boolean;
  interfaceSize: "auto" | "compact" | "comfortable" | "large";
  browserPinch?: boolean;
  nativePan?: boolean;
  compactAwLinks: boolean;
  referencePane: boolean;
  commentColumn: boolean;
  spelling: boolean;
  latexCompletion: boolean;
}

export const chromePreferencesKey = "active-writing.chrome.v1";
export const defaultChromePreferences: ChromePreferences = { palette:"Classic", codeStyle:"Default", syntax:true, autoHideTopbar: false, hideTopbarByDefault: false, sidebarPinned: false, theme: "light", pdfTheme: "follow", automaticCompilation: false, sectionPdf: false, interfaceSize: "auto", browserPinch: false, nativePan: false, compactAwLinks: true, referencePane: true, commentColumn: true, spelling:true, latexCompletion:true };

// These are app-wide appearance choices, not part of a paper or its saved work.
export function loadChromePreferences(storage?: Pick<Storage, "getItem">): ChromePreferences {
  try {
    const saved = JSON.parse(storage?.getItem(chromePreferencesKey) ?? "null");
    // The hide button changes this session only. Old saved hide choices must
    // not silently opt users into hiding the toolbar on every startup.
    return { autoHideTopbar: typeof saved?.autoHideTopbar === "boolean" ? saved.autoHideTopbar : saved?.hideTopbarByDefault === true, hideTopbarByDefault: saved?.hideTopbarByDefault === true, sidebarPinned: saved?.sidebarPinned === true,
      palette: palettes.includes(saved?.palette) ? saved.palette : "Classic",
      syntax: saved?.syntax!==false,
      codeStyle: codeStyles.includes(saved?.codeStyle) ? saved.codeStyle : "Default",
      theme: saved?.theme === "dark" ? "dark" : "light", pdfTheme: saved?.pdfTheme === "light" || saved?.pdfTheme === "dark" ? saved.pdfTheme : saved?.darkPdf === true && saved?.theme !== "dark" ? "dark" : "follow", automaticCompilation: saved?.automaticCompilation === true,
      // Retired: separate TeX jobs per section were slower on long papers.
      // Keep the field for old saved settings, but always use continuous PDFs.
      sectionPdf: false, browserPinch: saved?.browserPinch === true, nativePan: saved?.nativePan === true, referencePane: saved?.referencePane !== false, commentColumn: saved?.commentColumn !== false, spelling:saved?.spelling!==false, latexCompletion:saved?.latexCompletion!==false,
      interfaceSize: ["compact", "comfortable", "large"].includes(saved?.interfaceSize) ? saved.interfaceSize : "auto", compactAwLinks: saved?.compactAwLinks !== false };
  } catch { return { ...defaultChromePreferences }; }
}

export function saveChromePreferences(preferences: ChromePreferences, storage?: Pick<Storage, "setItem">): boolean {
  try { storage?.setItem(chromePreferencesKey, JSON.stringify(preferences)); return Boolean(storage); }
  catch { return false; }
}

// Project windows can run on separate localhost ports. Only these enumerated
// appearance values belong in the host-wide cookie. Paper and tab state stay local.
const appearanceCookie = "awAppearanceV1";
function appearance(p: ChromePreferences) {
  return { theme: p.theme, palette: p.palette, pdfTheme: p.pdfTheme, codeStyle: p.codeStyle, syntax: p.syntax !== false, autoHideTopbar:p.autoHideTopbar };
}
function encodeAppearance(p: ChromePreferences) {
  return [p.theme, p.palette, p.pdfTheme, p.codeStyle, p.syntax === false ? "0" : "1",p.autoHideTopbar?"1":"0"].join(".");
}
function sharedAppearance(doc: Document) {
  try {
    const raw = doc.cookie.split(/;\s*/).find(s => s.startsWith(appearanceCookie + "="))?.slice(appearanceCookie.length + 1);
    if (!raw) return;
    const [theme, palette, pdfTheme, codeStyle, syntax,topbar] = raw.split(".");
    const parsed = loadChromePreferences({ getItem: () => JSON.stringify({ theme, palette, pdfTheme, codeStyle, syntax: syntax === "1",autoHideTopbar:topbar==="1" }) });
    if (encodeAppearance(parsed) === raw) return appearance(parsed);
    if(topbar===undefined&&encodeAppearance(parsed).slice(0,-2)===raw){
      const {autoHideTopbar,...legacy}=appearance(parsed);
      return legacy;
    }
  } catch { /* Local storage still works in some cookie-restricted browsers. */ }
}

export function createChromePreferencesStore(host: Window = window) {
  function read(key: "sessionStorage" | "localStorage") {
    try { if (host[key].getItem(chromePreferencesKey)) return loadChromePreferences(host[key]); }
    catch { /* Storage can be disabled. */ }
  }
  const saved = read("localStorage");
  let current = read("sessionStorage") ?? saved ?? loadChromePreferences();
  function latestAppearance() {
    return sharedAppearance(host.document) ?? appearance(read("localStorage") ?? current);
  }
  current = { ...current, ...latestAppearance() };
  const listeners = new Set<() => void>();
  let cookies: EventTarget | undefined;
  try { cookies = (host as Window & {cookieStore?: EventTarget}).cookieStore; } catch { /* Restricted context. */ }
  function publish() {
    try { host.document.cookie = appearanceCookie + "=" + encodeAppearance(current) + "; Path=/; Max-Age=31536000; SameSite=Strict"; }
    catch { /* Same-origin tabs can still share local storage. */ }
  }
  function refresh() {
    const next = { ...current, ...latestAppearance() };
    if (encodeAppearance(current) === encodeAppearance(next)) return;
    current = next;
    listeners.forEach(notify => notify());
  }
  function storage(event: StorageEvent) {
    if (event.key === chromePreferencesKey || event.key === null) refresh();
  }
  function subscribe(notify: () => void) {
    listeners.add(notify);
    host.addEventListener("storage", storage);
    host.addEventListener("focus", refresh);
    host.addEventListener("pageshow", refresh);
    host.document.addEventListener("visibilitychange", refresh);
    cookies?.addEventListener("change", refresh);
    refresh();
    if (saved && !sharedAppearance(host.document)) publish();
    return () => {
      listeners.delete(notify);
      host.removeEventListener("storage", storage);
      host.removeEventListener("focus", refresh);
      host.removeEventListener("pageshow", refresh);
      host.document.removeEventListener("visibilitychange", refresh);
      cookies?.removeEventListener("change", refresh);
    };
  }
  function update(change: (p: ChromePreferences) => ChromePreferences) {
    // A background tab may still have a pending notification. Merge the latest
    // theme before changing any one setting, and never echo incoming updates.
    const base = { ...current, ...latestAppearance() };
    current = change(base);
    if (encodeAppearance(current) !== encodeAppearance(base)) publish();
    try { saveChromePreferences(current, host.localStorage); } catch { /* optional */ }
    try { saveChromePreferences(current, host.sessionStorage); } catch { /* optional */ }
    listeners.forEach(notify => notify());
  }
  return { subscribe, getSnapshot: () => current, update };
}
