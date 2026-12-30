/** Extension registry: add a built-in plugin here and give it a panel in modules/Plugins.tsx. */
export type PluginDef = { id: string; name: string; description: string; permissions: string[]; integration: "googleDrive" | "googleMaps" };
export const PLUGINS: PluginDef[] = [
  { id: "google-drive", name: "Google Drive", description: "Search and open files from your Drive.", permissions: ["Read file names and details (drive.metadata.readonly)"], integration: "googleDrive" },
  { id: "google-maps", name: "Google Maps", description: "Look up places on an embedded map.", permissions: ["Sends the place you type to Google Maps"], integration: "googleMaps" },
];
export const PERMISSIONS = [["allow-scripts", "Run scripts"], ["allow-forms", "Submit forms"], ["allow-popups", "Open new windows"], ["allow-same-origin", "Use its own cookies and storage"]] as const;
export type CustomPlugin = { name: string; url: string; description: string; permissions: string[] };
/** Custom plugins are sandboxed web pages from another origin. */
export function validPluginUrl(url: string, appOrigin: string) {
  try { const u = new URL(url); return u.protocol === "https:" && u.origin !== appOrigin; } catch { return false; }
}
