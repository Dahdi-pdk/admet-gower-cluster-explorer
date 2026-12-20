/**
 * Hitung matriks jarak Gower dari data ADMET berformat Excel, plus templat
 * unduhan Excel/CSV. Logika mengikuti notebook Clustering_Gower_Otomatis:
 * nama senyawa di baris 1 mulai kolom D, nama variabel di kolom B mulai
 * baris 2, lalu Gower (numerik: selisih/rentang; kategorik: beda/sama).
 */

import { buildZip, sheetXml, textBytes } from './xlsx.js';
import { colLetter } from './xlsx-read.js';

const TEMPLATE_VARIABLES = [
  'Molecular Weight', 'LogP', '#Rotatable Bonds', '#Acceptors', '#Donors', 'Surface Area',
  'Water solubility', 'Caco2 permeability', 'Intestinal absorption (human)', 'Skin Permeability',
  'P-glycoprotein substrate', 'P-glycoprotein I inhibitor', 'P-glycoprotein II inhibitor',
  'VDss (human)', 'Fraction unbound (human)', 'BBB permeability', 'CNS permeability',
  'CYP2D6 substrate', 'CYP3A4 substrate', 'CYP1A2 inhibitior', 'CYP2C19 inhibitior',
  'CYP2C9 inhibitior', 'CYP2D6 inhibitior', 'CYP3A4 inhibitior', 'Total Clearance',
  'Renal OCT2 substrate', 'AMES toxicity', 'Max. tolerated dose (human)', 'hERG I inhibitor',
  'hERG II inhibitor', 'Oral Rat Acute Toxicity (LD50)', 'Oral Rat Chronic Toxicity (LOAEL)',
  'Hepatotoxicity', 'Skin Sensitisation', 'T.Pyriformis toxicity', 'Minnow toxicity',
];

export const TEMPLATE_SHEET = 'ADMET dh di kode';

const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

function cell(sheet, row, col) {
  // row and col are 1-based
  const r = sheet.rows[row - 1];
  if (!r) return null;
  const v = r[col - 1];
  return v === undefined ? null : v;
}

export function parseColumnLetters(value, label) {
  const text = String(value ?? '').trim().toUpperCase();
  if (!text) throw new Error(`${label} belum diisi.`);
  if (!/^[A-Z]{1,3}$/.test(text)) throw new Error(`${label} '${value}' bukan huruf kolom Excel yang valid.`);
  let n = 0;
  for (const ch of text) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export function inspectWorkbook(workbook) {
  const sheets = [];
  for (const sheet of workbook.sheets) {
    const variabel = [];
    for (let r = 2; r <= sheet.maxRow; r += 1) {
      const v = cell(sheet, r, 2);
      if (!isBlank(v)) variabel.push(String(v).trim());
    }

    const headers = new Map();
    for (let c = 4; c <= sheet.maxCol; c += 1) {
      const v = cell(sheet, 1, c);
      if (!isBlank(v)) headers.set(c, String(v).trim());
    }
    if (!headers.size) {
      for (let c = 2; c <= sheet.maxCol; c += 1) {
        if (c === 2) continue;
        const v = cell(sheet, 1, c);
        if (!isBlank(v)) headers.set(c, String(v).trim());
      }
    }
    const cols = Array.from(headers.keys());
    const kAwal = cols.length ? Math.min(...cols) : 4;
    const kAkhir = cols.length ? Math.max(...cols) : 4;
    const senyawa = cols.map((c) => headers.get(c));

    const pratinjau = [];
    let shown = 0;
    for (let r = 2; r <= sheet.maxRow && shown < 8; r += 1) {
      const v = cell(sheet, r, 2);
      if (isBlank(v)) continue;
      shown += 1;
      const nilai = [];
      for (let c = kAwal; c <= Math.min(kAkhir, kAwal + 3); c += 1) {
        const val = cell(sheet, r, c);
        nilai.push(val === null || val === undefined ? '' : val);
      }
      pratinjau.push({ variabel: String(v).trim(), nilai });
    }

    sheets.push({
      nama_sheet: sheet.name,
      kolom_variabel: 'B',
      kolom_awal: colLetter(kAwal),
      kolom_akhir: colLetter(kAkhir),
      variabel,
      senyawa,
      n_senyawa: senyawa.length,
      n_variabel: variabel.length,
      pratinjau,
    });
  }

  let def = sheets.find((s) => s.nama_sheet === TEMPLATE_SHEET);
  if (!def) def = sheets.find((s) => s.n_senyawa > 0 && s.n_variabel > 0);
  if (!def) def = sheets[0];
  return { sheets, default_sheet: def ? def.nama_sheet : '' };
}

function numericOrNull(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Excel ADMET -> data senyawa x variabel -> matriks Gower. */
export function computeGower(workbook, { sheet: sheetName, kolom_awal, kolom_akhir, kolom_variabel }) {
  const sheet = workbook.sheets.find((s) => s.name === sheetName);
  if (!sheet) {
    throw new Error(`Sheet '${sheetName}' tidak ditemukan. Sheet tersedia: ${workbook.sheets.map((s) => s.name).join(', ')}`);
  }
  const kAwal = parseColumnLetters(kolom_awal, 'Kolom awal');
  const kAkhir = parseColumnLetters(kolom_akhir, 'Kolom akhir');
  const kVar = parseColumnLetters(kolom_variabel, 'Kolom parameter');
  if (kAwal > kAkhir) throw new Error('Kolom awal harus berada di kiri kolom akhir.');

  const varRows = [];
  const variabel = [];
  for (let r = 2; r <= sheet.maxRow; r += 1) {
    const v = cell(sheet, r, kVar);
    if (isBlank(v)) continue;
    varRows.push(r);
    variabel.push(String(v).trim());
  }
  if (!variabel.length) throw new Error(`Tidak ada nama variabel di kolom ${colLetter(kVar)} mulai baris 2.`);
  const dupVar = variabel.filter((v, i) => variabel.indexOf(v) !== i);
  if (dupVar.length) throw new Error(`Nama variabel ganda: ${Array.from(new Set(dupVar)).join(', ')}`);

  const compoundCols = [];
  const names = [];
  for (let c = kAwal; c <= kAkhir; c += 1) {
    const v = cell(sheet, 1, c);
    if (isBlank(v)) continue;
    const name = String(v).trim();
    if (names.includes(name)) throw new Error(`Nama senyawa ganda pada header: ${name}`);
    names.push(name);
    compoundCols.push(c);
  }
  if (!names.length) {
    throw new Error(`Tidak ada nama senyawa di baris 1 pada kolom ${colLetter(kAwal)} sampai ${colLetter(kAkhir)}.`);
  }
  if (names.length < 2) throw new Error('Minimal dua senyawa diperlukan untuk clustering.');

  const n = names.length;
  const m = variabel.length;

  // data per variabel: nilai tiap senyawa
  const columns = [];
  for (let j = 0; j < m; j += 1) {
    const row = varRows[j];
    const raw = compoundCols.map((c) => cell(sheet, row, c));
    const present = raw.filter((v) => !isBlank(v));
    const allNumeric = present.every((v) => numericOrNull(v) !== null);
    if (allNumeric) {
      const values = raw.map((v) => (isBlank(v) ? null : numericOrNull(v)));
      let min = Infinity;
      let max = -Infinity;
      for (const v of values) {
        if (v === null) continue;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const range = max > min ? max - min : 0;
      columns.push({ kind: 'numeric', values, range });
    } else {
      const values = raw.map((v) => (isBlank(v) ? null : String(v).trim()));
      columns.push({ kind: 'categorical', values });
    }
  }
  const nNumerik = columns.filter((c) => c.kind === 'numeric').length;
  const nKategorik = m - nNumerik;

  const matrix = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i += 1) {
    for (let k = i + 1; k < n; k += 1) {
      let sum = 0;
      let count = 0;
      for (const col of columns) {
        const a = col.values[i];
        const b = col.values[k];
        if (a === null || b === null) continue;
        count += 1;
        if (col.kind === 'numeric') {
          if (col.range > 0) sum += Math.abs(a - b) / col.range;
        } else if (a !== b) {
          sum += 1;
        }
      }
      let d = count ? sum / count : 0;
      if (d < 0) d = 0;
      if (d > 1) d = 1;
      matrix[i][k] = d;
      matrix[k][i] = d;
    }
  }

  let dMin = Infinity;
  let dMax = -Infinity;
  let dSum = 0;
  let pairs = 0;
  for (let i = 0; i < n; i += 1) {
    for (let k = i + 1; k < n; k += 1) {
      const d = matrix[i][k];
      if (d < dMin) dMin = d;
      if (d > dMax) dMax = d;
      dSum += d;
      pairs += 1;
    }
  }

  const previewSize = Math.min(5, n);
  const preview = {
    baris: names.slice(0, previewSize),
    kolom: names.slice(0, previewSize),
    nilai: matrix.slice(0, previewSize).map((row) => row.slice(0, previewSize).map((v) => Math.round(v * 10000) / 10000)),
  };

  let csv = `,${names.map(csvName).join(',')}\n`;
  for (let i = 0; i < n; i += 1) {
    csv += `${csvName(names[i])},${matrix[i].map(fmtGower).join(',')}\n`;
  }

  return {
    info: {
      n_senyawa: n,
      n_variabel: m,
      n_numerik: nNumerik,
      n_kategorik: nKategorik,
      nama_sheet: sheetName,
      kolom_awal: colLetter(kAwal),
      kolom_akhir: colLetter(kAkhir),
      kolom_variabel: colLetter(kVar),
      jarak_min: Number.isFinite(dMin) ? dMin : 0,
      jarak_maks: Number.isFinite(dMax) ? dMax : 0,
      jarak_rata: pairs ? dSum / pairs : 0,
      gower_pratinjau: preview,
    },
    senyawa: names,
    matrix,
    preview,
    csv,
  };
}

function csvName(value) {
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function fmtGower(v) {
  return Number(v.toFixed(10)).toString();
}

// ----------------------------------------------------------------- templates

export function buildTemplateXlsx() {
  const nCompounds = 6;
  const mainRows = [];
  const header = ['', 'Nama Variabel', ''];
  for (let i = 0; i < nCompounds; i += 1) header.push(`Senyawa_${i + 1}`);
  mainRows.push(header);
  for (const name of TEMPLATE_VARIABLES) {
    const row = ['', name, ''];
    for (let i = 0; i < nCompounds; i += 1) row.push(null);
    mainRows.push(row);
  }

  const guideLines = [
    'TEMPLAT HITUNG GOWER DARI DATA EXCEL',
    '',
    'Format yang dibaca aplikasi (sama dengan notebook Clustering_Gower_Otomatis):',
    '1. Nama senyawa ditulis di baris 1, mulai kolom D dan ke kanan (ganti Senyawa_1, Senyawa_2, ...).',
    '2. Nama variabel ADMET ditulis di kolom B, mulai baris 2 dan ke bawah.',
    '3. Nilai tiap senyawa diisi di perpotongan kolom senyawa dan baris variabel (mulai sel D2).',
    '4. Nilai boleh angka (numerik) atau teks (kategorik). Hindari sel kosong.',
    '5. Jangan memakai nama senyawa atau nama variabel yang sama dua kali.',
    "6. Nama sheet data: 'ADMET dh di kode' (boleh diganti, lalu pilih di aplikasi).",
    '',
    'Saat mengunggah di aplikasi, isi input berikut:',
    '• Kolom awal: kolom huruf untuk senyawa pertama, contoh D.',
    '• Kolom akhir: kolom huruf untuk senyawa terakhir yang dipakai, contoh I untuk templat ini.',
    '• Kolom parameter: kolom huruf untuk nama variabel, contoh B.',
    '',
    'Hapus kolom placeholder yang tidak dipakai, atau tambah kolom senyawa baru sesudahnya',
    "dan perbarui Kolom akhir. Sheet 'Petunjuk' ini tidak ikut dihitung.",
  ];
  const guideRows = guideLines.map((line, i) => ['', line, ...(i === 0 ? [] : [])]);

  const sheets = [
    { name: TEMPLATE_SHEET, rows: mainRows },
    { name: 'Petunjuk', rows: guideRows },
  ];

  const entries = sheets.map((s, i) => ({
    name: `xl/worksheets/sheet${i + 1}.xml`,
    data: textBytes(sheetXml(s.rows)),
  }));
  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>
${sheets.map((s, i) => `<sheet name="${escXmlAttr(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n')}
</sheets>
</workbook>`;
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
</Relationships>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  return buildZip([
    { name: '[Content_Types].xml', data: textBytes(contentTypes) },
    { name: '_rels/.rels', data: textBytes(rootRels) },
    { name: 'xl/workbook.xml', data: textBytes(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: textBytes(workbookRels) },
    ...entries,
  ]);
}

function escXmlAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildGowerTemplateCsv() {
  const nama = ['Senyawa_1', 'Senyawa_2', 'Senyawa_3', 'Senyawa_4'];
  const jarak = [
    [0.0, 0.25, 0.4, 0.6],
    [0.25, 0.0, 0.3, 0.5],
    [0.4, 0.3, 0.0, 0.2],
    [0.6, 0.5, 0.2, 0.0],
  ];
  const baris = [`,${nama.join(',')}`];
  nama.forEach((nm, i) => {
    baris.push(`${nm},${jarak[i].map((v) => v.toFixed(2)).join(',')}`);
  });
  return `${baris.join('\n')}\n`;
}
