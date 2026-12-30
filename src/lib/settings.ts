export type Settings = {
  theme: "dark" | "light" | "system"; glass: boolean; contrast: boolean; fontSize: number;
  editorFontSize: number; editorFont: string; wordWrap: boolean; minimap: boolean; autosync: boolean;
  sidebar: "expanded" | "collapsed"; language: "en" | "bn"; notifications: boolean; saveHistory: boolean;
};
export const DEFAULTS: Settings = {
  theme: "dark", glass: true, contrast: false, fontSize: 15, editorFontSize: 14, editorFont: "monospace",
  wordWrap: true, minimap: false, autosync: false, sidebar: "expanded", language: "en", notifications: false, saveHistory: true,
};
