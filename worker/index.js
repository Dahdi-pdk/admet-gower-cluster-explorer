import { methodsList, DEFAULT_METHOD, DEFAULT_CUTOFF, emptyReport, randomHex, validateCsvBytes, buildDataset, datasetMeta, normalizeReferences, validateMethod, validateCutoff, computeLinkage, linkagePayload, analyze, compareCutoffs, defaults as defaultsFn } from './lib/engine.js';
import { buildXlsx } from './lib/xlsx.js';
import { parseWorkbook } from './lib/xlsx-read.js';
import { inspectWorkbook, computeGower, buildTemplateXlsx, buildGowerTemplateCsv } from './lib/gower.js';
import sampleCsv from './lib/sample_csv.js';

// In-memory session store (per isolate).
const store = {
  dataset: null,
  linkageCache: new Map(),
  sampleError: null,
  sampleAttempted: false,
  gowerUploads: new Map(),
};

const MAX_EXCEL_BYTES = 25 * 1024 * 1024;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function errorResponse(status, message, extra = {}) {
  return json({ detail: { message, ...extra } }, status);
}

function installDataset(filename, source, validated, report) {
  const ds = buildDataset(validated, report, filename, source);
  store.dataset = ds;
  store.linkageCache.clear();
  return ds;
}

function loadSample() {
  if (store.sampleAttempted) {
    if (store.dataset) return store.dataset;
    throw new Error(store.sampleError || 'Sample not available.');
  }
  store.sampleAttempted = true;
  const bytes = new TextEncoder().encode(sampleCsv);
  const { report: r, validated } = validateCsvBytes(bytes, 'gower_distance.csv');
  if (!validated) {
    store.sampleError = (r.errors || []).join('; ');
    throw new Error(store.sampleError || 'Invalid sample CSV.');
  }
  store.sampleError = null;
  return installDataset('gower_distance.csv', 'sample', validated, r);
}

function requireDataset() {
  if (!store.dataset) throw new Error('No dataset is loaded. Upload a Gower distance CSV first.');
  return store.dataset;
}

async function getLinkage(method) {
  validateMethod(method);
  const ds = requireDataset();
  if (store.linkageCache.has(method)) {
    const cached = store.linkageCache.get(method);
    return { ds, Z: cached.Z, computeMs: cached.computeMs, computedNow: false };
  }
  const { Z, elapsed } = computeLinkage(ds, method);
  store.linkageCache.set(method, { Z, computeMs: elapsed });
  return { ds, Z, computeMs: elapsed, computedNow: true };
}

function statePayload() {
  if (!store.dataset) {
    return {
      dataset: null,
      report: null,
      defaults: defaultsFn(null),
      methods: methodsList(),
      sample: { available: true, error: store.sampleError },
    };
  }
  const ds = store.dataset;
  return {
    dataset: datasetMeta(ds),
    report: ds.report,
    defaults: defaultsFn(ds),
    methods: methodsList(),
    sample: { available: true, error: store.sampleError },
  };
}

function parseBody(request) {
  return request.json().catch(() => ({}));
}

async function handleApi(request, url) {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/health' && method === 'GET') return json({ status: 'ok' });

  if (path === '/api/template/excel' && method === 'GET') {
    const bytes = buildTemplateXlsx();
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="templat_hitung_gower.xlsx"',
      },
    });
  }

  if (path === '/api/template/gower' && method === 'GET') {
    return new Response(buildGowerTemplateCsv(), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="templat_gower_distance.csv"',
      },
    });
  }

  if (path === '/api/gower/inspect' && method === 'POST') {
    let form;
    try {
      form = await request.formData();
    } catch {
      return errorResponse(400, 'Gagal membaca unggahan berkas.');
    }
    const file = form.get('file');
    if (!file || typeof file === 'string') return errorResponse(422, 'Pilih berkas Excel terlebih dahulu.');
    const filename = file.name || 'data.xlsx';
    if (!/\.(xlsx|xlsm)$/i.test(filename)) {
      return errorResponse(400, 'Format berkas tidak didukung. Pilih berkas Excel (.xlsx atau .xlsm).');
    }
    const data = new Uint8Array(await file.arrayBuffer());
    if (!data.length) return errorResponse(400, 'Berkas kosong. Pilih berkas yang berisi data.');
    if (data.length > MAX_EXCEL_BYTES) return errorResponse(400, 'Ukuran berkas melebihi batas 25 MB.');
    try {
      const workbook = parseWorkbook(data);
      const inspection = inspectWorkbook(workbook);
      const token = randomHex(24);
      while (store.gowerUploads.size >= 8) {
        const oldest = store.gowerUploads.keys().next().value;
        store.gowerUploads.delete(oldest);
      }
      store.gowerUploads.set(token, { workbook, filename, size: data.length });
      return json({ token, filename, size: data.length, ...inspection });
    } catch (e) {
      return errorResponse(400, `Gagal membaca berkas Excel: ${String(e && e.message || e)}`);
    }
  }

  if (path === '/api/gower/compute' && method === 'POST') {
    const body = await parseBody(request);
    const upload = store.gowerUploads.get(body.token);
    if (!upload) return errorResponse(400, 'Sesi unggahan tidak ditemukan. Unggah ulang berkas Excel.');
    try {
      if (!body.sheet) throw new Error('Pilih sheet data terlebih dahulu.');
      const result = computeGower(upload.workbook, {
        sheet: String(body.sheet),
        kolom_awal: body.kolom_awal,
        kolom_akhir: body.kolom_akhir,
        kolom_variabel: body.kolom_variabel,
      });
      const csvName = `gower_dari_${upload.filename.replace(/\.[^.]+$/, '')}.csv`;
      const bytes = new TextEncoder().encode(result.csv);
      const { report, validated } = validateCsvBytes(bytes, csvName);
      if (!validated) {
        throw new Error(`Matriks Gower tidak valid: ${(report.errors || []).join('; ')}`);
      }
      const ds = installDataset(csvName, 'upload', validated, report);
      return json({
        ok: true,
        info: { ...result.info, filename: upload.filename },
        senyawa: result.senyawa,
        preview: result.preview,
        csv: result.csv,
        dataset: datasetMeta(ds),
        report,
      });
    } catch (e) {
      return errorResponse(400, String(e && e.message || e));
    }
  }
  if (path === '/api/state' && method === 'GET') {
    return json(statePayload());
  }

  if (path === '/api/dataset/upload' && method === 'POST') {
    const form = await request.formData();
    const file = form.get('file');
    if (!file) return errorResponse(422, 'No file provided.');
    const data = new Uint8Array(await file.arrayBuffer());
    const filename = (file.name || 'uploaded.csv');
    const { report, validated } = validateCsvBytes(data, filename);
    if (!validated) {
      return json({ detail: { message: 'CSV validation failed. The active dataset was not changed.', errors: report.errors, report } }, 422);
    }
    const ds = installDataset(filename, 'upload', validated, report);
    return json({ ok: true, dataset: datasetMeta(ds), report, defaults: defaultsFn(ds) });
  }

  if (path === '/api/dataset/sample' && method === 'POST') {
    try {
      const ds = loadSample();
      return json({ ok: true, dataset: datasetMeta(ds), report: ds.report, defaults: defaultsFn(ds) });
    } catch (e) {
      return errorResponse(422, String(e && e.message || e));
    }
  }

  if (path === '/api/linkage' && method === 'POST') {
    const body = await parseBody(request);
    const m = body.method || DEFAULT_METHOD;
    try {
      validateMethod(m);
      const { ds, Z, computeMs, computedNow } = await getLinkage(m);
      return json(linkagePayload(ds, Z, m, !computedNow, computeMs));
    } catch (e) {
      return errorResponse(422, String(e && e.message || e));
    }
  }

  if (path === '/api/analyze' && method === 'POST') {
    const body = await parseBody(request);
    const m = body.method || DEFAULT_METHOD;
    const cutoff = body.cutoff ?? DEFAULT_CUTOFF;
    const references = body.references || [];
    const sliderMax = Math.max(0.5, Math.min(1.0, Number(body.slider_max ?? 0.5)));
    try {
      validateMethod(m);
      const { ds, Z, computeMs, computedNow } = await getLinkage(m);
      const payload = analyze(ds, Z, m, cutoff, references, computedNow, sliderMax);
      payload.compute_ms = Math.round(computeMs * 1000) / 1000;
      return json(payload);
    } catch (e) {
      return errorResponse(422, String(e && e.message || e));
    }
  }

  if (path === '/api/compare' && method === 'POST') {
    const body = await parseBody(request);
    const m = body.method || DEFAULT_METHOD;
    const cutoffs = body.cutoffs || [];
    const references = body.references || [];
    try {
      validateMethod(m);
      const { ds, Z, computeMs, computedNow } = await getLinkage(m);
      const payload = compareCutoffs(ds, Z, m, cutoffs, references, computedNow);
      payload.compute_ms = Math.round(computeMs * 1000) / 1000;
      return json(payload);
    } catch (e) {
      return errorResponse(422, String(e && e.message || e));
    }
  }

  if (path === '/api/export/xlsx' && method === 'POST') {
    const body = await parseBody(request);
    const m = body.method || DEFAULT_METHOD;
    const cutoff = body.cutoff ?? DEFAULT_CUTOFF;
    const references = body.references || [];
    const comparisonCutoffs = body.comparison_cutoffs || null;
    try {
      validateMethod(m);
      const { ds, Z } = await getLinkage(m);
      const { bytes, filename } = buildXlsx(ds, Z, m, cutoff, references, comparisonCutoffs);
      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
        },
      });
    } catch (e) {
      return errorResponse(422, String(e && e.message || e));
    }
  }

  return null;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/app/' || url.pathname === '/app/index.html') {
      return Response.redirect(new URL('/app', url).toString(), 308);
    }
    if (url.pathname === '/app' && (request.method === 'GET' || request.method === 'HEAD')) {
      if (env.ASSETS) {
        const assetUrl = new URL('/explorer.html', url);
        return env.ASSETS.fetch(new Request(assetUrl.toString(), { method: request.method, headers: request.headers }));
      }
    }
    if (url.pathname.startsWith('/api/')) {
      const res = await handleApi(request, url);
      if (res) return res;
    }
    // Serve static assets
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404 });
  },
};