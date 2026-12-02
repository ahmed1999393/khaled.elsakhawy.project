import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Strips type="module" and crossorigin from built index.html and moves the IIFE script
 * to the end of <body> so LG webOS (4/5/6+) and Samsung Tizen (4.0-6.0+) never hit
 * file:// CORS errors or black screens.
 */
function smartTvFileProtocolPlugin() {
  return {
    name: 'ar-smart-tv-file-protocol',
    enforce: 'post',
    transformIndexHtml(html) {
      let out = html
        .replace(/\s+crossorigin(?:="[^"]*")?/gi, '')
        .replace(/\s+type="module"/gi, '');

      const scripts = [];
      out = out.replace(/<script\b([^>]*)src="(\.\/assets\/[^"]+)"([^>]*)><\/script>/gi, (_, pre, src, post) => {
        const attrs = `${pre} ${post}`.replace(/\s+defer\b/gi, '').trim();
        scripts.push(`<script defer${attrs ? ' ' + attrs : ''} src="${src}"></script>`);
        return '';
      });

      if (scripts.length > 0) {
        out = out.replace(/<\/body>/i, `  ${scripts.join('\n  ')}\n</body>`);
      }
      return out;
    },
  };
}

export default defineConfig(() => {
  const isTvBuild = process.env.BUILD_TARGET === 'tv';

  return {
    base: './',
    define: {
      __IS_TV_BUILD__: JSON.stringify(isTvBuild),
    },
    resolve: {
      alias: {
        // TV build uses SubscriptionScreen.jsx; Android build uses ActivationGate.jsx
        '@active-gate': path.resolve(
          process.cwd(),
          isTvBuild ? 'src/pages/SubscriptionScreen.jsx' : 'src/pages/ActivationGate.jsx'
        ),
        // Completely tree-shake Favorites UI (Heart icon & handlers) out of TV build while keeping Android intact
        '@favorite-ui': path.resolve(
          process.cwd(),
          isTvBuild ? 'src/components/FavoriteUiStub.jsx' : 'src/components/FavoriteUiAndroid.jsx'
        ),
      },
    },
    plugins: [react(), ...(isTvBuild ? [smartTvFileProtocolPlugin()] : [])],
    build: {
      outDir: isTvBuild ? 'dist-tv' : 'dist',
      sourcemap: false,
      target: isTvBuild ? ['es2015', 'chrome53'] : 'es2019',
      cssCodeSplit: !isTvBuild,
      modulePreload: isTvBuild ? false : { polyfill: true },
      rollupOptions: isTvBuild
        ? {
            output: {
              format: 'iife',
              inlineDynamicImports: true,
              entryFileNames: 'assets/app.js',
              chunkFileNames: 'assets/[name].js',
              assetFileNames: 'assets/[name][extname]',
            },
          }
        : undefined,
    },
    server: {
      host: true,
      port: 5173,
    },
  };
});
