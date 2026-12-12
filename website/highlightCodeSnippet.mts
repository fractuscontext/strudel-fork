import { createHighlighter } from 'shiki';
import materialDarker from 'shiki/themes/material-theme-darker.mjs';
import { codeToHtml } from 'shiki';

/**
 * adds HTML tags to highlight javascript code.
 */
export async function highlightCodeSnippet(string: string) {
  return await codeToHtml(string, { lang: 'typescript', theme: strudelTheme });
}

/**
 * Trying to match the default strudel CodeMirror theme for Shiki.
 */
const strudelTheme = {
  ...materialDarker,
  name: 'strudelTheme',
  colors: {
    ...materialDarker.colors,
    'editor.background': '#222222',
    'editor.foreground': '#ffffff',
  },
  tokenColors: [...(materialDarker.tokenColors ?? []), { scope: ['variable'], settings: { foreground: '#c3e88d' } }],
};
