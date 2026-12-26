import type { editor } from "monaco-editor";

export const FCP_LIGHT_THEME = "fcp-light";
export const FCP_DARK_THEME = "fcp-dark";

let themesRegistered = false;

export function registerFcpMonacoThemes(monaco: {
  editor: {
    defineTheme: (themeName: string, themeData: editor.IStandaloneThemeData) => void;
  };
}): void {
  if (themesRegistered) return;
  themesRegistered = true;

  monaco.editor.defineTheme(FCP_LIGHT_THEME, {
    base: "vs",
    inherit: true,
    rules: [
      { token: "comment", foreground: "7C766A", fontStyle: "italic" },
      { token: "keyword", foreground: "A84D2E", fontStyle: "bold" },
      { token: "string", foreground: "266940" },
      { token: "number", foreground: "8A5A12" },
      { token: "type", foreground: "3B5C82" },
      { token: "delimiter", foreground: "5E5A51" },
    ],
    colors: {
      "editor.background": "#FAF9F5",
      "editor.foreground": "#1D1C19",
      "editor.lineHighlightBackground": "#F1EDE3",
      "editor.selectionBackground": "#EBD6CA",
      "editorCursor.foreground": "#A84D2E",
      "editorLineNumber.foreground": "#969083",
      "editorLineNumber.activeForeground": "#1D1C19",
      "editorGutter.background": "#FAF9F5",
      "editorIndentGuide.background1": "#E6E1D6",
      "editorWidget.background": "#FFFFFF",
      "editorWidget.border": "#CFC8B9",
    },
  });

  monaco.editor.defineTheme(FCP_DARK_THEME, {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "857F73", fontStyle: "italic" },
      { token: "keyword", foreground: "E08262", fontStyle: "bold" },
      { token: "string", foreground: "7AC793" },
      { token: "number", foreground: "E0AE4D" },
      { token: "type", foreground: "8FB4DC" },
      { token: "delimiter", foreground: "ABA69A" },
    ],
    colors: {
      "editor.background": "#1B1A17",
      "editor.foreground": "#ECEAE2",
      "editor.lineHighlightBackground": "#252420",
      "editor.selectionBackground": "#4A3229",
      "editorCursor.foreground": "#E08262",
      "editorLineNumber.foreground": "#6F6A60",
      "editorLineNumber.activeForeground": "#ECEAE2",
      "editorGutter.background": "#1B1A17",
      "editorIndentGuide.background1": "#2E2D28",
      "editorWidget.background": "#22211E",
      "editorWidget.border": "#47443D",
    },
  });
}
