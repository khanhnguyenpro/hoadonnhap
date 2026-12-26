import express, {type Request, type Response} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MST_PATTERN = /^\d{10}(-\d{3})?$/;
const FETCH_TIMEOUT_MS = 7000;

interface TaxLookupResult {
  taxCode: string;
  name: string;
  internationalName: string;
  shortName: string;
  address: string;
  status: string;
  source: string;
}

function cleanText(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value.replace(/\s+/g, ' ').trim();
}

function normalizeTaxCode(raw: string): string {
  const compact = raw.replace(/[^\d-]/g, '').trim();
  if (/^\d{13}$/.test(compact)) {
    return `${compact.slice(0, 10)}-${compact.slice(10)}`;
  }
  return compact;
}

async function fetchFromVietQR(mst: string): Promise<TaxLookupResult | null> {
  const url = `https://api.vietqr.io/v2/business/${encodeURIComponent(mst)}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'TitanInvoiceApp/1.0',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    return null;
  }

  const payload = (await res.json()) as {
    code?: string;
    desc?: string;
    data?: {
      id?: string;
      name?: string;
      internationalName?: string;
      shortName?: string;
      address?: string;
      status?: string;
    } | null;
  };

  if (payload.code !== '00' || !payload.data || !cleanText(payload.data.name)) {
    return null;
  }

  return {
    taxCode: cleanText(payload.data.id) || mst,
    name: cleanText(payload.data.name),
    internationalName: cleanText(payload.data.internationalName),
    shortName: cleanText(payload.data.shortName),
    address: cleanText(payload.data.address),
    status: cleanText(payload.data.status),
    source: 'VietQR Business API',
  };
}

async function fetchFromEsgoo(mst: string): Promise<TaxLookupResult | null> {
  const url = `https://esgoo.net/api-mst/${encodeURIComponent(mst)}.htm`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'TitanInvoiceApp/1.0',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    return null;
  }

  const payload = (await res.json()) as {
    error?: number;
    data?: {
      id?: string;
      name?: string;
      ten?: string;
      diachi?: string;
      address?: string;
      status?: string;
    } | null;
  };

  if (payload.error !== 0 || !payload.data) {
    return null;
  }

  const name = cleanText(payload.data.name) || cleanText(payload.data.ten);
  if (!name) {
    return null;
  }

  return {
    taxCode: cleanText(payload.data.id) || mst,
    name,
    internationalName: '',
    shortName: '',
    address: cleanText(payload.data.address) || cleanText(payload.data.diachi),
    status: cleanText(payload.data.status),
    source: 'Esgoo MST API',
  };
}

const lookupCache = new Map<string, {expiresAt: number; result: TaxLookupResult}>();
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '256kb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ok: true});
  });

  app.get('/api/tax-lookup/:mst', async (req: Request, res: Response) => {
    const rawMst = typeof req.params.mst === 'string' ? req.params.mst : '';
    const mst = normalizeTaxCode(rawMst);

    if (!MST_PATTERN.test(mst)) {
      res.status(400).json({
        ok: false,
        error: 'Mã số thuế không hợp lệ. Vui lòng nhập 10 số (hoặc 13 số cho chi nhánh).',
      });
      return;
    }

    const cached = lookupCache.get(mst);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ok: true, cached: true, data: cached.result});
      return;
    }

    let lookupFailed = false;
    let found: TaxLookupResult | null = null;

    try {
      found = await fetchFromVietQR(mst);
    } catch {
      lookupFailed = true;
    }

    if (!found) {
      try {
        found = await fetchFromEsgoo(mst);
      } catch {
        lookupFailed = true;
      }
    }

    if (found) {
      if (lookupCache.size > 500) {
        const firstKey = lookupCache.keys().next().value;
        if (firstKey) {
          lookupCache.delete(firstKey);
        }
      }
      lookupCache.set(mst, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        result: found,
      });
      res.json({ok: true, cached: false, data: found});
      return;
    }

    if (lookupFailed) {
      res.status(502).json({
        ok: false,
        error: 'Không kết nối được dịch vụ tra cứu MST lúc này. Vui lòng kiểm tra lại hoặc nhập tay thông tin khách hàng.',
      });
      return;
    }

    res.status(404).json({
      ok: false,
      error: `Không tìm thấy doanh nghiệp với MST ${mst}. Vui lòng kiểm tra lại mã số hoặc nhập thông tin thủ công.`,
    });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ok: false, error: 'Không tìm thấy endpoint.'});
  });

  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (indexHtml.startsWith(distDir + path.sep) && fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err: unknown) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
