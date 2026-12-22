export interface ChromePreferences {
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
  commentColumn: boolean;
  spelling: boolean;
  latexCompletion: boolean;
}

export const chromePreferencesKey = "active-writing.chrome.v1";
export const defaultChromePreferences: ChromePreferences = { autoHideTopbar: false, hideTopbarByDefault: false, sidebarPinned: false, theme: "light", pdfTheme: "follow", automaticCompilation: false, sectionPdf: false, interfaceSize: "auto", browserPinch: false, nativePan: false, compactAwLinks: true, commentColumn: true, spelling:true, latexCompletion:true };

// These are app-wide appearance choices, not part of a paper or its saved work.
export function loadChromePreferences(storage?: Pick<Storage, "getItem">): ChromePreferences {
  try {
    const saved = JSON.parse(storage?.getItem(chromePreferencesKey) ?? "null");
    // The hide button changes this session only. Old saved hide choices must
    // not silently opt users into hiding the toolbar on every startup.
    return { autoHideTopbar: saved?.hideTopbarByDefault === true, hideTopbarByDefault: saved?.hideTopbarByDefault === true, sidebarPinned: saved?.sidebarPinned === true,
      theme: saved?.theme === "dark" ? "dark" : "light", pdfTheme: saved?.pdfTheme === "light" || saved?.pdfTheme === "dark" ? saved.pdfTheme : saved?.darkPdf === true && saved?.theme !== "dark" ? "dark" : "follow", automaticCompilation: saved?.automaticCompilation === true,
      // Retired: separate TeX jobs per section were slower on long papers.
      // Keep the field for old saved settings, but always use continuous PDFs.
      sectionPdf: false, browserPinch: saved?.browserPinch === true, nativePan: saved?.nativePan === true, commentColumn: saved?.commentColumn !== false, spelling:saved?.spelling!==false, latexCompletion:saved?.latexCompletion!==false,
      interfaceSize: ["compact", "comfortable", "large"].includes(saved?.interfaceSize) ? saved.interfaceSize : "auto", compactAwLinks: saved?.compactAwLinks !== false };
  } catch { return { ...defaultChromePreferences }; }
}

export function saveChromePreferences(preferences: ChromePreferences, storage?: Pick<Storage, "setItem">): boolean {
  try { storage?.setItem(chromePreferencesKey, JSON.stringify(preferences)); return Boolean(storage); }
  catch { return false; }
}
