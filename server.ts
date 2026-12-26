import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { attachBrawlArenaServer } from './src/server/brawlArenaWs.ts';
import { attachFpsDuelServer } from './src/server/fpsDuelWs.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  process.env.npm_lifecycle_event === 'start';

function getCliPort(): number | null {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if ((arg === '--port' || arg === '-p') && i + 1 < args.length) {
      const n = Number(args[i + 1]);
      if (Number.isInteger(n) && n > 0 && n < 65536) return n;
    } else if (arg.startsWith('--port=')) {
      const n = Number(arg.slice('--port='.length));
      if (Number.isInteger(n) && n > 0 && n < 65536) return n;
    }
  }
  return null;
}

const envPort = Number(process.env.PORT);
const PORT =
  getCliPort() ??
  (IS_PROD
    ? Number.isInteger(envPort) && envPort > 0 && envPort < 65536
      ? envPort
      : 8080
    : 3000);

function extractClientIp(req: express.Request): string {
  const xff = req.headers['x-forwarded-for'];
  let raw = '';
  if (typeof xff === 'string' && xff.trim()) {
    raw = xff.split(',')[0].trim();
  } else if (Array.isArray(xff) && xff.length > 0) {
    raw = String(xff[0]).split(',')[0].trim();
  } else if (typeof req.headers['x-real-ip'] === 'string' && req.headers['x-real-ip'].trim()) {
    raw = req.headers['x-real-ip'].trim();
  } else if (req.ip) {
    raw = req.ip;
  } else if (req.socket?.remoteAddress) {
    raw = req.socket.remoteAddress;
  }

  raw = raw.replace(/^::ffff:/i, '').replace(/%[a-zA-Z0-9_.-]+$/, '').trim();
  if (/^[0-9a-fA-F.:]{3,64}$/.test(raw)) {
    return raw;
  }
  return 'unknown';
}

function resolvePublicOrigin(req: express.Request): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    typeof protoHeader === 'string' && protoHeader.trim()
      ? protoHeader.split(',')[0].trim()
      : req.protocol || 'https';
  const hostHeader = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
  const host = String(hostHeader).split(',')[0].trim();
  return `${proto}://${host}`;
}

function injectSeoUrls(html: string, origin: string): string {
  const canonicalUrl = `${origin}/`;
  const escapedOrigin = origin.replace(/"/g, '&quot;');
  const escapedCanonical = canonicalUrl.replace(/"/g, '&quot;');

  let out = html
    .replace(
      /(<meta\s+property=["']og:image["']\s+content=["'])\/src\/assets\//gi,
      `$1${escapedOrigin}/src/assets/`
    )
    .replace(
      /(<meta\s+name=["']twitter:image["']\s+content=["'])\/src\/assets\//gi,
      `$1${escapedOrigin}/src/assets/`
    );

  const extraTags = `    <link rel="canonical" href="${escapedCanonical}" />\n    <meta property="og:url" content="${escapedCanonical}" />\n`;
  if (!/rel=["']canonical["']/i.test(out) && out.includes('</head>')) {
    out = out.replace('</head>', `${extraTags}  </head>`);
  }

  out = out.replace(
    /(<script\s+type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/i,
    (match, openTag: string, body: string, closeTag: string) => {
      try {
        const parsed = JSON.parse(body);
        const nodes = Array.isArray(parsed?.['@graph']) ? parsed['@graph'] : [parsed];
        let changed = false;
        for (const node of nodes) {
          if (node && typeof node === 'object' && node['@type'] === 'WebSite' && !node.url) {
            node.url = canonicalUrl;
            changed = true;
          }
          if (node && typeof node === 'object' && node['@type'] === 'WebApplication' && !node.url) {
            node.url = canonicalUrl;
            changed = true;
          }
        }
        if (!changed) return match;
        return `${openTag}\n${JSON.stringify(parsed, null, 2)}\n    ${closeTag}`;
      } catch {
        return match;
      }
    }
  );
  return out;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json());

  app.use((req, res, next) => {
    if (
      req.path.startsWith('/admin') ||
      req.path.startsWith('/hb-ops-9k4m') ||
      req.path.startsWith('/api/')
    ) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicOrigin(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /admin.html',
        'Disallow: /hb-ops-9k4m',
        'Disallow: /hb-ops-9k4m.html',
        'Disallow: /api/',
        'Disallow: /ws/',
        '',
        `Sitemap: ${origin}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const escapedLoc = `${origin}/`
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const lastmod = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        `  <url>\n` +
        `    <loc>${escapedLoc}</loc>\n` +
        `    <lastmod>${lastmod}</lastmod>\n` +
        `    <changefreq>weekly</changefreq>\n` +
        `    <priority>1.0</priority>\n` +
        `  </url>\n` +
        `</urlset>\n`
    );
  });

  app.use('/api/arena', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/client-ip', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.json({ ip: extractClientIp(req) });
  });

  const server = http.createServer(app);
  const brawlArena = attachBrawlArenaServer(server, app);
  const fpsDuel = attachFpsDuelServer(app);

  app.get('/healthz', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.json({
      ok: true,
      services: ['brawl-arena-ws', 'fps-duel-ws'],
      fps: fpsDuel.getStats(),
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws') {
      brawlArena.handleUpgrade(req, socket, head);
    } else if (pathname === '/ws/fps') {
      fpsDuel.handleUpgrade(req, socket, head);
    } else {
      socket.destroy();
    }
  });

  if (!IS_PROD) {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    let resolvedVite: import('vite').ViteDevServer | null = null;
    const vitePromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true, hmr: false, ws: false },
          appType: 'mpa',
        })
      )
      .then((vite) => {
        resolvedVite = vite;
        return vite;
      })
      .catch((err) => {
        console.error('Failed to initialize Vite dev middleware:', err);
        throw err;
      });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const vite = resolvedVite ?? (await vitePromise);
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const code = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR disabled */'
        );
        res.setHeader('Content-Type', 'application/javascript');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(code);
      } catch (err) {
        return next(err);
      }
    });
    app.use((req, _res, next) => {
      if (req.path === '/admin') {
        req.url = '/admin.html';
      } else if (req.path === '/hb-ops-9k4m') {
        req.url = '/hb-ops-9k4m.html';
      }
      next();
    });
    app.use((req, res, next) => {
      if (resolvedVite) {
        resolvedVite.middlewares(req, res, next);
        return;
      }
      vitePromise
        .then((vite) => {
          vite.middlewares(req, res, next);
        })
        .catch(next);
    });
  } else {
    const wsOnly = process.env.ARENA_WS_ONLY === 'true';
    const distDir = path.resolve(__dirname, 'dist');
    const indexFile = path.join(distDir, 'index.html');
    if (wsOnly || !fs.existsSync(indexFile)) {
      app.get('/', (_req, res) => {
        res.json({
          ok: true,
          service: 'dopadoparoom-ws',
          services: {
            brawlArena: { ws: '/ws', health: '/api/arena/health' },
            fpsDuel: { ws: '/ws/fps', health: '/api/fps/health' },
          },
        });
      });
    } else {
      app.get(['/', '/index.html'], (req, res) => {
        try {
          const rawHtml = fs.readFileSync(indexFile, 'utf-8');
          const origin = resolvePublicOrigin(req);
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.send(injectSeoUrls(rawHtml, origin));
        } catch {
          res.sendFile(indexFile);
        }
      });
      app.use(express.static(distDir, { index: false, extensions: ['html'] }));
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    fpsDuel.close();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

void startServer();
