/**
 * Minimal .xlsx/.xlsm reader for the Gower-from-Excel flow.
 * Reads the central directory of the ZIP container, inflates raw DEFLATE
 * entries, and parses workbook, shared strings, and worksheet XML.
 */

// ---------------------------------------------------------------- raw inflate

function buildHuffman(lengths) {
  const maxBits = Math.max(...lengths);
  const counts = new Array(maxBits + 1).fill(0);
  for (const l of lengths) if (l > 0) counts[l] += 1;
  const offs = new Array(maxBits + 1).fill(0);
  for (let i = 1; i < maxBits; i += 1) offs[i + 1] = offs[i] + counts[i];
  const symbols = new Array(lengths.length).fill(0);
  for (let s = 0; s < lengths.length; s += 1) {
    const l = lengths[s];
    if (l > 0) {
      symbols[offs[l]] = s;
      offs[l] += 1;
    }
  }
  return { counts, symbols, maxBits };
}

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

const FIXED_LIT = buildHuffman([
  ...new Array(144).fill(8), ...new Array(112).fill(9),
  ...new Array(24).fill(7), ...new Array(8).fill(8),
]);
const FIXED_DIST = buildHuffman(new Array(32).fill(5));

export function inflateRaw(data) {
  let pos = 0;
  let bitBuf = 0;
  let bitCnt = 0;
  let out = new Uint8Array(1024);
  let outLen = 0;

  const grow = (need) => {
    if (outLen + need <= out.length) return;
    let size = out.length;
    while (size < outLen + need) size *= 2;
    const next = new Uint8Array(size);
    next.set(out.subarray(0, outLen));
    out = next;
  };
  const ensure = (n) => {
    while (bitCnt < n) {
      if (pos >= data.length) throw new Error('Unexpected end of compressed data.');
      bitBuf |= data[pos] << bitCnt;
      pos += 1;
      bitCnt += 8;
    }
  };
  const bits = (n) => {
    ensure(n);
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return v;
  };
  const decode = (h) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= h.maxBits; len += 1) {
      ensure(1);
      code |= bitBuf & 1;
      bitBuf >>>= 1;
      bitCnt -= 1;
      const count = h.counts[len];
      if (code - count < first) return h.symbols[index + (code - first)];
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    throw new Error('Invalid Huffman code in compressed entry.');
  };

  for (;;) {
    const last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0;
      bitCnt = 0;
      if (pos + 4 > data.length) throw new Error('Truncated stored block.');
      const len = data[pos] | (data[pos + 1] << 8);
      const nlen = data[pos + 2] | (data[pos + 3] << 8);
      if ((len ^ 0xffff) !== nlen) throw new Error('Bad stored block length.');
      pos += 4;
      if (pos + len > data.length) throw new Error('Truncated stored block data.');
      grow(len);
      out.set(data.subarray(pos, pos + len), outLen);
      outLen += len;
      pos += len;
    } else if (type === 1 || type === 2) {
      let lit;
      let dist;
      if (type === 1) {
        lit = FIXED_LIT;
        dist = FIXED_DIST;
      } else {
        const hlit = bits(5) + 257;
        const hdist = bits(5) + 1;
        const hclen = bits(4) + 4;
        const order = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
        const codeLens = new Array(19).fill(0);
        for (let i = 0; i < hclen; i += 1) codeLens[order[i]] = bits(3);
        const codeHuff = buildHuffman(codeLens);
        const lengths = [];
        while (lengths.length < hlit + hdist) {
          const sym = decode(codeHuff);
          if (sym < 16) {
            lengths.push(sym);
          } else if (sym === 16) {
            const rep = bits(2) + 3;
            const prev = lengths[lengths.length - 1] || 0;
            for (let i = 0; i < rep; i += 1) lengths.push(prev);
          } else if (sym === 17) {
            const rep = bits(3) + 3;
            for (let i = 0; i < rep; i += 1) lengths.push(0);
          } else {
            const rep = bits(7) + 11;
            for (let i = 0; i < rep; i += 1) lengths.push(0);
          }
        }
        lit = buildHuffman(lengths.slice(0, hlit));
        dist = buildHuffman(lengths.slice(hlit));
      }
      for (;;) {
        const sym = decode(lit);
        if (sym < 256) {
          grow(1);
          out[outLen] = sym;
          outLen += 1;
        } else if (sym === 256) {
          break;
        } else {
          const li = sym - 257;
          if (li >= LEN_BASE.length) throw new Error('Invalid length symbol.');
          const length = LEN_BASE[li] + bits(LEN_EXTRA[li]);
          const di = decode(dist);
          if (di >= DIST_BASE.length) throw new Error('Invalid distance symbol.');
          const distance = DIST_BASE[di] + bits(DIST_EXTRA[di]);
          if (distance > outLen) throw new Error('Invalid back-reference.');
          grow(length);
          let from = outLen - distance;
          for (let i = 0; i < length; i += 1) {
            out[outLen] = out[from];
            outLen += 1;
            from += 1;
          }
        }
      }
    } else {
      throw new Error('Invalid DEFLATE block type.');
    }
    if (last) break;
  }
  return out.subarray(0, outLen);
}

// ---------------------------------------------------------------------- unzip

export function unzip(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const minPos = Math.max(0, data.length - 65557);
  let eocd = -1;
  for (let p = data.length - 22; p >= minPos; p -= 1) {
    if (dv.getUint32(p, true) === 0x06054b50) { eocd = p; break; }
  }
  if (eocd < 0) throw new Error('Berkas Excel tidak valid (ZIP tidak ditemukan).');
  const count = dv.getUint16(eocd + 10, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder('utf-8');
  const entries = new Map();
  let p = cdOffset;
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > data.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error('Direktori ZIP rusak.');
    const method = dv.getUint16(p + 10, true);
    const compSize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOffset = dv.getUint32(p + 42, true);
    const name = dec.decode(data.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;

    if (localOffset + 30 > data.length || dv.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error('Header lokal ZIP rusak.');
    }
    const lNameLen = dv.getUint16(localOffset + 26, true);
    const lExtraLen = dv.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + lNameLen + lExtraLen;
    const raw = data.subarray(start, start + compSize);
    if (method === 0) {
      entries.set(name, raw);
    } else if (method === 8) {
      entries.set(name, inflateRaw(raw));
    } else {
      throw new Error(`Metode kompresi ZIP ${method} tidak didukung.`);
    }
  }
  return entries;
}

// ------------------------------------------------------------------ XML utils

function decodeXml(text) {
  return String(text)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function attr(tag, name) {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`).exec(tag) || new RegExp(`(?:^|\\s)${name}\\s*=\\s*'([^']*)'`).exec(tag);
  return m ? decodeXml(m[1]) : null;
}

function colNumber(ref) {
  const m = /^([A-Z]+)/i.exec(ref || '');
  if (!m) return 0;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export function colLetter(index) {
  let n = Number(index);
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseSharedStrings(entries) {
  const raw = entries.get('xl/sharedStrings.xml');
  if (!raw) return [];
  const xml = new TextDecoder('utf-8').decode(raw);
  const out = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xml))) {
    let text = '';
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let t;
    while ((t = tRe.exec(m[1]))) text += decodeXml(t[1]);
    out.push(text);
  }
  return out;
}

function parseSheet(xml, shared) {
  const rows = [];
  let maxRow = 0;
  let maxCol = 0;
  const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let rm;
  let autoRow = 0;
  while ((rm = rowRe.exec(xml))) {
    autoRow += 1;
    const rAttr = attr(`<row ${rm[1]}>`, 'r');
    const r = rAttr ? Number(rAttr) : autoRow;
    if (!Number.isFinite(r) || r < 1) continue;
    if (r > maxRow) maxRow = r;
    const row = rows[r - 1] || (rows[r - 1] = []);
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    let autoCol = 0;
    while ((cm = cellRe.exec(rm[2]))) {
      autoCol += 1;
      const tag = `<c ${cm[1]}>`;
      const ref = attr(tag, 'r');
      const c = ref ? colNumber(ref) : autoCol;
      if (!c) continue;
      if (c > maxCol) maxCol = c;
      const type = attr(tag, 't') || 'n';
      const body = cm[2] || '';
      let value = null;
      if (type === 'inlineStr') {
        let text = '';
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let t;
        while ((t = tRe.exec(body))) text += decodeXml(t[1]);
        value = text;
      } else {
        const vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        if (vm) {
          const raw = decodeXml(vm[1]);
          if (type === 's') value = shared[Number(raw)] ?? '';
          else if (type === 'b') value = raw === '1' ? 1 : 0;
          else if (type === 'str' || type === 'e') value = raw;
          else {
            const num = Number(raw);
            value = Number.isFinite(num) ? num : raw;
          }
        } else if (type === 'inlineStr') {
          value = '';
        }
      }
      row[c - 1] = value;
    }
  }
  return { rows, maxRow, maxCol };
}

/**
 * Parse an .xlsx/.xlsm byte array into a workbook description:
 * { sheets: [{ name, rows, maxRow, maxCol }] }.
 */
export function parseWorkbook(bytes) {
  const entries = unzip(bytes);
  const dec = new TextDecoder('utf-8');
  const wbRaw = entries.get('xl/workbook.xml');
  if (!wbRaw) throw new Error('Berkas Excel tidak memiliki workbook.xml.');
  const wbXml = dec.decode(wbRaw);

  const relsRaw = entries.get('xl/_rels/workbook.xml.rels');
  const rels = new Map();
  if (relsRaw) {
    const relsXml = dec.decode(relsRaw);
    const relRe = /<Relationship\b[^>]*>/g;
    let rm;
    while ((rm = relRe.exec(relsXml))) {
      const id = attr(rm[0], 'Id');
      const target = attr(rm[0], 'Target');
      if (id && target) rels.set(id, target);
    }
  }

  const shared = parseSharedStrings(entries);
  const sheets = [];
  const sheetRe = /<sheet\b[^>]*>/g;
  let sm;
  let idx = 0;
  while ((sm = sheetRe.exec(wbXml))) {
    idx += 1;
    const name = attr(sm[0], 'name');
    if (!name) continue;
    const rid = attr(sm[0], 'r:id');
    let target = rid ? rels.get(rid) : null;
    if (!target) target = `worksheets/sheet${idx}.xml`;
    let path = target.replace(/^\/+/, '');
    if (!path.startsWith('xl/')) path = `xl/${path}`;
    const raw = entries.get(path);
    if (!raw) continue;
    const parsed = parseSheet(dec.decode(raw), shared);
    sheets.push({ name, ...parsed });
  }
  if (!sheets.length) throw new Error('Tidak ada sheet data yang dapat dibaca dari berkas Excel.');
  return { sheets };
}
