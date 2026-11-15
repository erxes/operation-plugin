import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';
import { defineConfig } from '@rsbuild/core';
import { pluginBabel } from '@rsbuild/plugin-babel';
import { pluginReact } from '@rsbuild/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import reactCompiler from 'babel-plugin-react-compiler';
// What web shares. The host provides each one (`import: false`), so the plugin
// never bundles a second React, router, query client or erxes-ui.
import { SHARED } from 'erxes-ui/federation';

/**
 * Standalone Operation's API in development (OPERATION_STANDALONE_PORT). It
 * keeps the browser's Host, which names the organisation and the origin CSRF checks.
 */
const standaloneApi = {
  target: `http://localhost:${process.env.OPERATION_STANDALONE_PORT ?? 3337}`,
  changeOrigin: false,
};

export default defineConfig({
  plugins: [
    pluginReact(),
    // The React Compiler memoizes components and hooks; it runs on our source before SWC.
    pluginBabel({
      include: /[\\/]src[\\/]/,
      babelLoaderOptions: (options) => {
        options.plugins ??= [];
        options.plugins.unshift(reactCompiler);
      },
    }),
    // The Module Federation remote web loads (`./config`, `./operation`); the standalone page has none.
    pluginModuleFederation(
      {
        name: 'operation_ui',
        filename: 'remoteEntry.js',
        exposes: { './config': './src/config.tsx', './operation': './src/Operation.tsx' },
        dts: false,
        shared: Object.fromEntries(
          SHARED.map((name) => [name, { singleton: true, requiredVersion: false, import: false }]),
        ),
      },
      { environment: 'remote' },
    ),
  ],
  environments: {
    // The remote web loads.
    remote: {
      source: {
        entry: { index: './src/index.ts' },
        define: { 'import.meta.env.OPERATION_STANDALONE': 'false' },
      },
      // Chunks load from wherever remoteEntry.js came from, not from web's origin.
      output: { assetPrefix: 'auto', cleanDistPath: { keep: [/[\\/]standalone[\\/]/] } },
      // No page: web loads remoteEntry.js.
      tools: { htmlPlugin: false },
    },
    // Standalone Operation: its own page with what web would provide, served by the API on OPERATION_STANDALONE_PORT.
    standalone: {
      source: {
        entry: { index: './src/standalone/index.tsx' },
        define: { 'import.meta.env.OPERATION_STANDALONE': 'true' },
      },
      output: { distPath: { root: 'dist/standalone' }, assetPrefix: '/' },
      html: { title: 'Operation', mountId: 'root' },
    },
  },
  dev: { assetPrefix: true, lazyCompilation: false },
  server: {
    port: Number(process.env.UI_PORT) || 3099,
    cors: { origin: '*' },
    // Standalone Operation's sign-in and API, so the page and its cookie share an origin.
    proxy: { '/auth': standaloneApi, '/api': standaloneApi },
    // Its routes (/operation/*, /signed-out) are the page.
    historyApiFallback: true,
  },
  // src/standalone/styles.css: the standalone page's Tailwind utilities.
  tools: { postcss: (_options, { addPlugins }) => addPlugins(tailwindcss()) },
});
