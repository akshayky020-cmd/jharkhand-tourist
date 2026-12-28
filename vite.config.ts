import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import type {Connect, Plugin} from 'vite';
import {defineConfig} from 'vite';

const rootDir = import.meta.dirname;

const PUBLIC_INDEXABLE_PAGES = [
  '',
  '?page=routes',
  '?page=support',
  '?page=terms',
  '?page=privacy',
  '?page=data-retention',
  '?page=cancellation',
  '?page=refund',
  '?page=payment',
  '?page=booking',
  '?page=rescheduling',
  '?page=cookies',
  '?page=disclaimer',
  '?page=passenger-policy',
  '?page=driver-responsibilities',
  '?page=child-travel',
  '?page=boarding-dropping',
  '?page=luggage',
  '?page=no-show',
  '?page=women-safety',
  '?page=bus-operator',
  '?page=coupon-offers',
  '?page=customer-support',
  '?page=grievance-redressal',
  '?page=about',
  '?page=contact',
  '?page=faq',
];

function getPublicSiteUrl(): string {
  const configured = (process.env.VITE_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  return process.env.NODE_ENV === 'production'
    ? 'https://jharkhand-tourist-02frontend.vercel.app'
    : 'http://127.0.0.1:5174';
}

function buildRobotsTxt(baseUrl: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /api/',
    'Disallow: /uploads/',
    '',
    'User-agent: GPTBot',
    'User-agent: OAI-SearchBot',
    'User-agent: ChatGPT-User',
    'User-agent: ClaudeBot',
    'User-agent: PerplexityBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

function buildSitemapXml(baseUrl: string): string {
  const lastmod = new Date().toISOString().slice(0, 10);
  const urls = PUBLIC_INDEXABLE_PAGES.map((page) => {
    const loc = page ? `${baseUrl}/${page}` : `${baseUrl}/`;
    const priority = page === '' ? '1.0' : page === '?page=routes' ? '0.8' : '0.5';
    return `  <url>\n    <loc>${loc.replace(/&/g, '&amp;')}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

function attachSeoFileHandlers(middlewares: Connect.Server): void {
  middlewares.use((req, res, next) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== '/robots.txt' && pathname !== '/sitemap.xml') {
      next();
      return;
    }
    const baseUrl = getPublicSiteUrl();
    if (pathname === '/robots.txt') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(buildRobotsTxt(baseUrl));
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.end(buildSitemapXml(baseUrl));
  });
}

const seoFilesPlugin: Plugin = {
  name: 'seo-files',
  configureServer(server): void {
    attachSeoFileHandlers(server.middlewares);
  },
  configurePreviewServer(server): void {
    attachSeoFileHandlers(server.middlewares);
  },
  generateBundle(): void {
    const baseUrl = getPublicSiteUrl();
    this.emitFile({ type: 'asset', fileName: 'robots.txt', source: buildRobotsTxt(baseUrl) });
    this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: buildSitemapXml(baseUrl) });
  },
};

function resolveBackendTarget(): string {
  const configured = (process.env.VITE_BACKEND_PROXY_TARGET || '').trim();
  return (configured || 'http://127.0.0.1:4001').replace(/\/+$/, '');
}

function attachDynamicBackendProxy(middlewares: Connect.Server): void {
  const proxyPrefixes = ['/api', '/uploads'];
  middlewares.use((req, res, next) => {
    const reqUrl = req.url || '/';
    if (!proxyPrefixes.some((prefix) => reqUrl === prefix || reqUrl.startsWith(`${prefix}/`) || reqUrl.startsWith(`${prefix}?`))) {
      next();
      return;
    }

    const target = new URL(resolveBackendTarget());
    const client = target.protocol === 'https:' ? https : http;
    const headers: http.OutgoingHttpHeaders = { ...req.headers, host: target.host };
    if (req.headers.host) {
      headers['x-forwarded-host'] = req.headers.host;
    }

    const proxyReq = client.request(
      {
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: reqUrl,
        method: req.method,
        headers,
      },
      (proxyRes) => {
        res.statusCode = proxyRes.statusCode || 502;
        for (const [key, value] of Object.entries(proxyRes.headers)) {
          if (value !== undefined) {
            res.setHeader(key, value);
          }
        }
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('error', (err) => {
      if (!res.headersSent) {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            error: `Backend proxy could not reach ${target.origin} (${err.message}). Ensure the backend server is running.`,
          })
        );
      } else {
        res.end();
      }
    });

    req.pipe(proxyReq);
  });
}

const dynamicBackendProxyPlugin: Plugin = {
  name: 'dynamic-backend-proxy',
  configureServer(server): void {
    if (server.config.server.middlewareMode) {
      return;
    }
    attachDynamicBackendProxy(server.middlewares);
  },
  configurePreviewServer(server): void {
    attachDynamicBackendProxy(server.middlewares);
  },
};

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      dynamicBackendProxyPlugin,
      seoFilesPlugin,
      // Serves /src/assets/images/... from 02_FRONTEND/Assets in dev and copies
      // them into dist/src/assets/ in production builds so existing DB media URLs
      // continue resolving identically.
      {
        name: 'copy-unbundled-src-assets',
        configureServer(server): void {
          const frontendAssets = path.resolve(rootDir, '02_FRONTEND/Assets');
          server.middlewares.use('/src/assets', (req, res, next) => {
            const relPath = (req.url || '/').split('?')[0].replace(/^\/+/, '');
            const filePath = path.resolve(frontendAssets, relPath);
            if (!filePath.startsWith(frontendAssets + path.sep) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
              next();
              return;
            }
            const ext = path.extname(filePath).toLowerCase();
            if (ext === '.jpg' || ext === '.jpeg') res.setHeader('Content-Type', 'image/jpeg');
            else if (ext === '.png') res.setHeader('Content-Type', 'image/png');
            else if (ext === '.webp') res.setHeader('Content-Type', 'image/webp');
            else if (ext === '.svg') res.setHeader('Content-Type', 'image/svg+xml');
            fs.createReadStream(filePath).pipe(res);
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, '02_FRONTEND/Assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5174,
      strictPort: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host: '127.0.0.1',
      port: 5174,
      strictPort: true,
    },
  };
});
