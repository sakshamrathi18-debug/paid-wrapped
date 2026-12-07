// Statement text -> payment rows. No DOM here, so it runs in the browser and in `node --test`.
// Row: { dt: Date, name: string, vpa: string, amount: number, dir: 'out' | 'in', ok: boolean }

/** pdf.js text items of one page -> text lines, cells kept apart by two spaces. */
export function linesFromItems(items) {
  const rows = new Map();
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = Math.round(it.transform[5] / 2) * 2; // items on one visual line can differ by a pixel
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y).push({ x: it.transform[4], w: it.width, s: it.str });
  }
  return [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, cells]) => {
    cells.sort((a, b) => a.x - b.x);
    let line = '', end = null;
    for (const c of cells) {
      const gap = end === null ? 0 : c.x - end;
      line += end === null ? '' : gap > 4 ? '  ' : gap > 0.5 ? ' ' : '';
      line += c.s.trim(); end = c.x + c.w;
    }
    return line;
  });
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const num = (s) => parseFloat(String(s).replace(/[,\s]/g, ''));

function parseTime(s) {
  const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?/i.exec(s || '');
  if (!m) return [12, 0, 0];
  let h = +m[1];
  const ap = m[4] && m[4][0].toLowerCase();
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  return [h, +m[2], +(m[3] || 0)];
}

// Date at the start of a line, in the shapes Indian UPI apps print.
const DATE_RES = [
  [/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/, (m) => [+m[3], +m[2] - 1, +m[1]]],                       // 07/12/2026
  [/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})\b/, (m) => [+m[3], MONTHS[m[1].toLowerCase()], +m[2]]], // Dec 07, 2026
  [/^(\d{1,2}) ([A-Za-z]{3})[a-z]*,? (\d{4})\b/, (m) => [+m[3], MONTHS[m[2].toLowerCase()], +m[1]]],    // 07 Dec, 2026
];
function leadingDate(line) {
  for (const [re, pick] of DATE_RES) {
    const m = re.exec(line);
    if (m) { const [y, mo, d] = pick(m); if (mo !== undefined && d >= 1 && d <= 31) return { y, mo, d, len: m[0].length }; }
  }
  return null;
}

// BHIM "Transaction History" (any bank): date time bank account sender receiver ref PAY|COLLECT amount DR|CR status
const BHIM = /^(\d\d)\/(\d\d)\/(\d{4})\s+(\d\d:\d\d:\d\d)\s+.+?\s+X{3,}\d+\s+(.+?)\s{2,}(\S.*?)\s{2,}\d{6,}\s+(?:PAY|COLLECT)\s+([\d.,]+)\s+(DR|CR)\s+(\w+)\s*$/;
const NAME_IN_PARENS = /\(([^()]*)\)\s*$/;

function parseBhim(lines) {
  const rows = [];
  for (const line of lines) {
    const m = BHIM.exec(line);
    if (!m) continue;
    const [, d, mo, y, t, snd, rcv, amt, drcr, status] = m;
    const party = drcr === 'DR' ? rcv : snd;
    const [h, mi, s] = parseTime(t);
    rows.push({
      dt: new Date(+y, +mo - 1, +d, h, mi, s),
      name: (NAME_IN_PARENS.exec(party)?.[1] || '').trim(),
      vpa: party.split('(')[0].trim(),
      from: snd.split('(')[0].trim(),
      amount: num(amt), dir: drcr === 'DR' ? 'out' : 'in', ok: status.toUpperCase() === 'SUCCESS', timed: true,
    });
  }
  return rows;
}

// "Paid to X / Received from X" statements (PhonePe, Google Pay and similar). The time and
// status often sit on the next lines, so each entry reads up to the next dated line.
const OUT_WORDS = /\b(paid to|sent to|payment to|bill paid|recharged?|debit(ed)?|dr)\b/i;
const IN_WORDS = /\b(received from|refund|cashback|credit(ed)?|cr)\b/i;
const AMOUNT = /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/gi;

function parseNarrative(lines) {
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const date = leadingDate(lines[i].trim());
    if (!date) continue;
    let j = i + 1;
    while (j < lines.length && j - i < 6 && !leadingDate(lines[j].trim())) j++;
    const first = lines[i].trim().slice(date.len);
    const block = [first, ...lines.slice(i + 1, j)].join('  ');
    const amounts = [...first.matchAll(AMOUNT)];
    const amt = amounts.length ? amounts[amounts.length - 1][1] : /([\d,]+\.\d{2})\s*$/.exec(first)?.[1];
    if (!amt) continue;
    const dir = IN_WORDS.test(first) && !/paid to|sent to/i.test(first) ? 'in' : OUT_WORDS.test(first) ? 'out' : null;
    if (!dir) continue;
    const who = /(?:paid to|sent to|payment to|received from|bill paid -?|recharged)\s+(.+?)(?:\s{2,}|\s+(?:debit|credit|dr|cr)\b|\s*(?:₹|rs\.?|inr)\s*[\d,]|$)/i.exec(first);
    const [h, mi, s] = parseTime(block);
    rows.push({
      dt: new Date(date.y, date.mo, date.d, h, mi, s),
      name: (who ? who[1] : first.replace(AMOUNT, '')).replace(/\s+/g, ' ').trim().slice(0, 60),
      vpa: '', amount: num(amt), dir, ok: !/\b(failed|failure|declined|reversed)\b/i.test(block), timed: /\d{1,2}:\d\d/.test(block),
    });
    i = j - 1;
  }
  return rows;
}

/** Text lines of a statement -> { rows, format }. Empty rows means the format is not recognised. */
export function parseLines(lines) {
  const bhim = parseBhim(lines);
  if (bhim.length) return { rows: bhim, format: 'BHIM UPI transaction history' };
  const narrative = parseNarrative(lines);
  return { rows: narrative, format: narrative.length ? 'UPI app statement' : null };
}

/** CSV with a header row: date, amount, type (debit/credit), name, optional time and status. */
export function parseCsv(text) {
  const split = (l) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim());
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const head = split(lines[0] || '').map((h) => h.toLowerCase());
  const col = (...names) => head.findIndex((h) => names.some((n) => h.includes(n)));
  const c = { date: col('date'), time: col('time'), amount: col('amount'), type: col('type', 'dr/cr', 'direction'), name: col('name', 'merchant', 'party', 'details', 'description'), status: col('status') };
  if (c.date < 0 || c.amount < 0) return { rows: [], format: null };
  const rows = [];
  for (const l of lines.slice(1)) {
    const f = split(l);
    const date = leadingDate(f[c.date] || '');
    if (!date) continue;
    let amount = num(f[c.amount]);
    if (!Number.isFinite(amount)) continue;
    const type = (f[c.type] || '').toLowerCase();
    let dir = /^(cr|credit|in|received)/.test(type) ? 'in' : /^(dr|debit|out|paid|sent)/.test(type) ? 'out' : amount < 0 ? 'out' : 'in';
    amount = Math.abs(amount);
    const timeText = (c.time >= 0 ? f[c.time] : '') || (f[c.date] || '').slice(date.len);
    const [h, mi, s] = parseTime(timeText);
    rows.push({ dt: new Date(date.y, date.mo, date.d, h, mi, s), name: (f[c.name] || '').trim(), vpa: '', amount, dir, timed: /\d{1,2}:\d\d/.test(timeText),
      ok: c.status < 0 || !/fail|declin|revers/i.test(f[c.status] || '') });
  }
  return { rows, format: rows.length ? 'CSV' : null };
}

/**
 * Rows from several statements -> one list. The same payment can show up in two files (a PhonePe
 * statement and the bank's BHIM history, say): same direction, same amount, within 2 minutes, or
 * the same day when either file has no time. Rows inside one file are never merged with each other,
 * since two ₹10 teas a minute apart are two payments.
 */
export function mergeStatements(lists) {
  const merged = [];
  const sameDay = (a, b) => a.dt.toDateString() === b.dt.toDateString();
  const near = (a, b) => (a.timed && b.timed ? Math.abs(a.dt - b.dt) <= 120000 : sameDay(a, b));
  let dropped = 0;
  lists.forEach((rows, file) => {
    const taken = new Set(); // each earlier row can absorb at most one row from this file
    for (const r of rows) {
      const twin = merged.find((m) => m.file !== file && !taken.has(m) && m.dir === r.dir && m.ok === r.ok && Math.abs(m.amount - r.amount) < 0.005 && near(m, r));
      if (!twin) { merged.push({ ...r, file }); continue; }
      taken.add(twin); dropped++;
      if (/^x{4,}/i.test(twin.name) && r.name && !/^x{4,}/i.test(r.name)) twin.name = r.name; // keep the readable name
      if (!twin.timed && r.timed) { twin.dt = r.dt; twin.timed = true; }
    }
  });
  return { rows: merged, dropped };
}
