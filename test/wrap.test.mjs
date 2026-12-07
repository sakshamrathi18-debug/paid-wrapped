// node --test   (all data here is made up)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLines, parseCsv, linesFromItems } from '../lib/parse.js';
import { computeStats, displayName } from '../lib/stats.js';
import { renderSlides } from '../lib/story.js';

const bhim = (d, t, sender, receiver, amt, drcr, status = 'SUCCESS') =>
  `${d}  ${t}  State Bank of India  XXXXXX1234  ${sender}  ${receiver}  123456789012  PAY  ${amt}  ${drcr}  ${status}`;

test('BHIM transaction history rows', () => {
  const lines = [
    'Date  Time  Bank Name  Account Number  Sender  Receiver  Payment ID/Reference Number  Pay/Collect  Amount (in Rs.)  DR/CR  Status',
    bhim('07/12/2026', '13:34:22', 'xxxxx11111@upi(ASHA DEVI)', 'xbkPOS.xxx27868@icici(xxxxxxxxRAGE)', '10.00', 'DR'),
    bhim('06/12/2026', '19:51:49', 'xxxxxxi2002-1@okhdfcbank(RAVI KUMAR)', 'xxxxx11111@upi(xxxxxxxxEVI)', '1,500.00', 'CR'),
    bhim('05/12/2026', '09:00:00', 'xxxxx11111@upi(ASHA DEVI)', 'xxinkit.rzp@hdfcbank(Blinkit)', '217.00', 'DR', 'FAILURE'),
  ];
  const { rows, format } = parseLines(lines);
  assert.equal(format, 'BHIM UPI transaction history');
  assert.equal(rows.length, 3);
  assert.deepEqual([rows[0].amount, rows[0].dir, rows[0].name, rows[0].ok], [10, 'out', 'xxxxxxxxRAGE', true]);
  assert.deepEqual([rows[1].amount, rows[1].dir, rows[1].name], [1500, 'in', 'RAVI KUMAR']);
  assert.equal(rows[2].ok, false);
  assert.equal(rows[0].dt.getHours(), 13);
});

test('"Paid to / Received from" statements, time on the next line', () => {
  const lines = [
    'Date  Transaction Details  Type  Amount',
    'Dec 07, 2026  Paid to Zomato  DEBIT  ₹253.41',
    '12:18 pm  Transaction ID T2512071218',
    'Dec 06, 2026  Received from Ravi Kumar  CREDIT  ₹500',
    '07:51 pm  Transaction ID T2512061951',
    '05 Dec, 2026  Paid to Blinkit  ₹1,217',
    '09:00 AM  UPI Transaction ID: 1234  Failed',
  ];
  const { rows } = parseLines(lines);
  assert.equal(rows.length, 3);
  assert.deepEqual([rows[0].name, rows[0].amount, rows[0].dir, rows[0].dt.getHours()], ['Zomato', 253.41, 'out', 12]);
  assert.deepEqual([rows[1].name, rows[1].dir, rows[1].dt.getHours()], ['Ravi Kumar', 'in', 19]);
  assert.deepEqual([rows[2].amount, rows[2].ok], [1217, false]);
});

test('unknown text finds nothing', () => {
  assert.deepEqual(parseLines(['Hello', 'Balance 1,000.00']).rows, []);
});

test('CSV with quotes and signed amounts', () => {
  const { rows } = parseCsv('Date,Time,Amount,Name\n04/07/2026,08:48,-226,"Bakers, Sector 15"\n05/07/2026,19:30,1500,Rahul\n');
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].dir, rows[0].amount, rows[0].name], ['out', 226, 'Bakers, Sector 15']);
  assert.equal(rows[1].dir, 'in');
});

test('pdf.js items become lines with cells two spaces apart', () => {
  const it = (s, x, y, w) => ({ str: s, transform: [1, 0, 0, 1, x, y], width: w });
  const lines = linesFromItems([it('b', 100, 500, 10), it('a', 10, 500.6, 20), it(' ', 30, 500, 5), it('next', 10, 480, 20)]);
  assert.deepEqual(lines, ['a  b', 'next']);
});

test('masked names keep only their tail', () => {
  assert.deepEqual(displayName('xxxxxxxxClub'), { masked: true, text: 'Club' });
  assert.deepEqual(displayName('APPLE MEDIA SERVICES'), { masked: false, text: 'Apple Media Services' });
});

test('stats add up, and names are escaped in the slides', () => {
  const rows = [];
  for (let k = 0; k < 40; k++) {
    rows.push({ dt: new Date(2026, 6 + (k % 3), 1 + k % 28, 9 + (k % 10)), name: k % 4 ? 'Corner Cafe' : '<img src=x onerror=alert(1)>', vpa: '', amount: 50 + k * 10, dir: 'out', ok: true });
  }
  rows.push({ dt: new Date(2026, 7, 2), name: 'Ravi', vpa: '', amount: 1000, dir: 'in', ok: true });
  const s = computeStats(rows);
  assert.equal(s.nOut, 40);
  assert.equal(s.totalOut, rows.filter((r) => r.dir === 'out').reduce((a, r) => a + r.amount, 0));
  assert.equal(Math.round(s.categories.reduce((a, c) => a + c.amt, 0)), Math.round(s.totalOut));
  assert.equal(s.regular.text, 'Corner Cafe');
  const html = renderSlides(s);
  assert.ok(!html.includes('<img'), 'raw HTML from a name reached the page');
  assert.ok(html.includes('&lt;img'));
});

test('too few payments gives no wrap', () => {
  assert.equal(computeStats([{ dt: new Date(), name: 'A', vpa: '', amount: 1, dir: 'out', ok: true }]), null);
});

import { mergeStatements } from '../lib/parse.js';
test('several statements: a payment in two files counts once, two in one file stay two', () => {
  const at = (h, m, s = 0) => new Date(2026, 6, 4, h, m, s);
  const bank = [
    { dt: at(10, 0, 5), name: 'xxxxxxxxCLUB', amount: 60, dir: 'out', ok: true, timed: true },
    { dt: at(10, 1, 0), name: 'xxxxxxxxCLUB', amount: 60, dir: 'out', ok: true, timed: true }, // a second tea
  ];
  const phonepe = [
    { dt: at(10, 0), name: 'Campus Club', amount: 60, dir: 'out', ok: true, timed: true },
    { dt: at(18, 0), name: 'Zomato', amount: 250, dir: 'out', ok: true, timed: true },
  ];
  const csv = [{ dt: at(12, 0), name: 'Zomato', amount: 250, dir: 'out', ok: true, timed: false }];
  const { rows, dropped } = mergeStatements([bank, phonepe, csv]);
  assert.equal(dropped, 2);
  assert.equal(rows.length, 3);
  assert.equal(rows.filter((r) => r.amount === 60).length, 2);
  assert.equal(rows[0].name, 'Campus Club', 'the readable name wins over the masked one');
  assert.equal(mergeStatements([bank]).rows.length, 2, 'one file is never merged with itself');
});
