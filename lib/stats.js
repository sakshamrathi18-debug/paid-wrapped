// Payment rows -> everything the story shows. Every number on screen comes from here.

// shortcut: keyword rules on merchant names; unknown names fall to "Shops and people". Add rules as new statements show new merchants.
export const CATEGORIES = [
  ['Subscriptions', ['apple media', 'apple services', 'itunes', 'youtube', 'spotify', 'netflix', 'hotstar', 'prime video', 'sonyliv', 'zee5', 'jiocinema', 'openai', 'chatgpt', 'eleven labs', 'nvidia', 'google play', 'google one', 'microsoft', 'adobe', 'canva', 'notion', 'linkedin', 'swiggy one', 'zomato gold']],
  ['Recharges and bills', ['airtel', 'jio', 'vodafone', ' vi ', 'bsnl', 'electricity', 'bescom', 'tata power', 'adani', 'mahanagar gas', 'indane', 'bharat gas', 'broadband', 'act fibernet', 'dth', 'tata play', 'recharge', ' bill']],
  ['Quick commerce', ['blinkit', 'zepto', 'instamart', 'bigbasket', 'bb now', 'dunzo', 'jiomart', 'flipkart minutes', 'amazon now']],
  ['Food and coffee', ['zomato', 'swiggy', 'eatsure', 'domino', 'pizza', 'izza', 'mcdonald', 'kfc', 'burger', 'subway', 'starbucks', 'coffee', 'cafe', 'cbtl', 'chai', ' tea ', 'bakery', 'bakers', 'kery', 'kers', 'sweets', 'restaurant', 'dhaba', 'kitchen', 'food', 'canteen', ' mess ', 'club', 'eats', 'eals', 'biryani', 'momo']],
  ['Travel', ['irctc', 'railway', 'ways', 'bdpg2.ir', 'uber', ' ola ', 'ola cabs', 'rapido', 'makemytrip', 'goibibo', 'agoda', 'booking.com', 'airbnb', 'oyo', 'redbus', 'indigo', 'air india', 'akasa', 'spicejet', 'cleartrip', 'ixigo', 'metro', 'fastag', 'petrol', 'fuel', 'hpcl', 'iocl', 'bpcl', 'indian oil']],
  ['Shopping', ['amazon', 'flipkart', 'myntra', 'ajio', 'nykaa', 'meesho', 'decathlon', 'croma', 'reliance', 'lifestyle', 'zara', 'h&m', 'uniqlo', 'shop', 'mart', 'store', 'tore', 'market', 'rket', 'mall', 'bazaar', 'zaar']],
  ['Health', ['pharmacy', 'chemist', 'medical', 'apollo', 'medplus', 'netmeds', 'pharmeasy', '1mg', 'tata 1mg', 'hospital', 'clinic', 'diagnostic', ' lab ']],
];

export const TYPES = [
  { id: 'regular', name: 'The Regular' },
  { id: 'subscriber', name: 'The Subscriber' },
  { id: 'foodie', name: 'The Foodie' },
  { id: 'wanderer', name: 'The Wanderer' },
  { id: 'owl', name: 'The Night Owl' },
  { id: 'big', name: 'The Big Spender' },
];

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const round2 = (v) => Math.round(v * 100) / 100;

/** The bank masks names as "xxxxxxxxCLUB": keep only the visible tail. */
export function displayName(raw) {
  const name = (raw || '').trim()
    .replace(/\s+(s\/?o|w\/?o|d\/?o)\s.*$/i, '')                               // "RAVI KUMAR SO SH ..." -> "RAVI KUMAR"
    .replace(/\s+(india\s+)?(pvt\.?|private)?\s*(ltd\.?|limited)\.?$/i, '');     // "SPOTIFY INDIA PVT LTD" -> "SPOTIFY
  const m = /^x{4,}\s*(.*)$/i.exec(name);
  if (m) return { masked: true, text: m[1].trim() || '?' };
  const pretty = name === name.toUpperCase() ? name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : name;
  return { masked: false, text: pretty || 'Unknown' };
}

export function category(row) {
  if (row.self) return 'To yourself';
  const hay = ` ${row.name} ${row.vpa} `.toLowerCase();
  for (const [cat, keys] of CATEGORIES) if (keys.some((k) => hay.includes(k))) return cat;
  return 'Shops and people';
}

const merchantKey = (r) => (r.name || r.vpa || 'unknown').toUpperCase().replace(/\s+/g, ' ').trim();

export function computeStats(allRows) {
  const ok = allRows.filter((r) => r.ok);
  const out = ok.filter((r) => r.dir === 'out').sort((a, b) => a.dt - b.dt);
  const inc = ok.filter((r) => r.dir === 'in');
  if (out.length < 5) return null;

  // payments to your own UPI ID (BHIM statements show the sender's ID on every debit)
  const tally = {};
  for (const r of out) if (r.from) tally[r.from] = (tally[r.from] || 0) + 1;
  const mine = Object.entries(tally).sort((a, b) => b[1] - a[1])[0]?.[0];
  const myTail = mine && mine.replace(/^x+/i, '');
  for (const r of out) r.self = !!(myTail && r.vpa && r.vpa.replace(/^x+/i, '') === myTail);
  for (const r of out) r.cat = category(r);

  const totalOut = out.reduce((a, r) => a + r.amount, 0);
  const totalIn = inc.reduce((a, r) => a + r.amount, 0);
  const first = out[0].dt, last = new Date(Math.max(...ok.map((r) => +r.dt)));
  const days = Math.round((new Date(last.getFullYear(), last.getMonth(), last.getDate()) - new Date(first.getFullYear(), first.getMonth(), first.getDate())) / 864e5) + 1;

  const merchants = new Map();
  for (const r of out) {
    if (r.self) continue;
    const k = merchantKey(r);
    const m = merchants.get(k) || { key: k, raw: r.name || r.vpa, n: 0, amt: 0, cat: r.cat, hours: new Array(24).fill(0) };
    m.n++; m.amt += r.amount; m.hours[r.dt.getHours()]++;
    merchants.set(k, m);
  }
  const ms = [...merchants.values()];
  const byVisits = [...ms].sort((a, b) => b.n - a.n || b.amt - a.amt);
  const bySpend = [...ms].sort((a, b) => b.amt - a.amt);
  const shape = (m) => ({ ...displayName(m.raw), n: m.n, amt: round2(m.amt), cat: m.cat });

  const cats = new Map();
  for (const r of out) { const c = cats.get(r.cat) || { name: r.cat, n: 0, amt: 0 }; c.n++; c.amt += r.amount; cats.set(r.cat, c); }
  const categories = [...cats.values()].sort((a, b) => b.amt - a.amt).map((c) => ({ ...c, amt: round2(c.amt), share: c.amt / totalOut }));
  const catShare = (name) => categories.find((c) => c.name === name)?.share || 0;

  const months = [];
  for (const r of out) {
    const label = MONTH[r.dt.getMonth()], key = `${r.dt.getFullYear()}-${r.dt.getMonth()}`;
    let m = months.find((x) => x.key === key);
    if (!m) months.push((m = { key, label, n: 0, amt: 0 }));
    m.n++; m.amt += r.amount;
  }
  const hours = new Array(24).fill(0);
  const wdAmt = new Array(7).fill(0), wdN = new Array(7).fill(0);
  for (const r of out) { hours[r.dt.getHours()]++; wdAmt[r.dt.getDay()] += r.amount; wdN[r.dt.getDay()]++; }

  const perDay = new Map();
  for (const r of out) perDay.set(dayKey(r.dt), (perDay.get(dayKey(r.dt)) || 0) + 1);
  const dayList = [...new Set(out.map((r) => +new Date(r.dt.getFullYear(), r.dt.getMonth(), r.dt.getDate())))].sort((a, b) => a - b);
  let best = 1, run = 1, bestEnd = dayList[0];
  for (let k = 1; k < dayList.length; k++) {
    run = Math.round((dayList[k] - dayList[k - 1]) / 864e5) === 1 ? run + 1 : 1;
    if (run > best) { best = run; bestEnd = dayList[k]; }
  }
  const busiest = [...perDay.entries()].sort((a, b) => b[1] - a[1])[0];
  const busiestDate = out.find((r) => dayKey(r.dt) === busiest[0]).dt;

  const biggest = out.reduce((a, r) => (r.amount > a.amount ? r : a));
  const minAmt = Math.min(...out.map((r) => r.amount));
  const smallest = out.filter((r) => r.amount === minAmt);
  const subs = out.filter((r) => r.cat === 'Subscriptions');
  const subBy = new Map();
  for (const r of subs) { const k = displayName(r.name || r.vpa).text; subBy.set(k, (subBy.get(k) || 0) + r.amount); }

  const senders = new Map();
  for (const r of inc) { const k = merchantKey(r); const s = senders.get(k) || { raw: r.name || r.vpa, amt: 0, n: 0 }; s.amt += r.amount; s.n++; senders.set(k, s); }
  const late = out.filter((r) => r.dt.getHours() >= 22 || r.dt.getHours() < 5);
  const top = byVisits[0];
  const topHour = top.hours.indexOf(Math.max(...top.hours));
  const top5Payments = [...out].sort((a, b) => b.amount - a.amount).slice(0, 5).reduce((a, r) => a + r.amount, 0);

  // personality: each signal against the level where it starts to define you; the strongest wins
  const signals = {
    regular: Math.max(top.n / 25, top.n / out.length / 0.15),
    subscriber: catShare('Subscriptions') / 0.15,
    foodie: (catShare('Food and coffee') + catShare('Quick commerce')) / 0.3,
    wanderer: catShare('Travel') / 0.15,
    owl: late.length / out.length / 0.2,
    big: top5Payments / totalOut / 0.4,
  };
  const type = Object.entries(signals).sort((a, b) => b[1] - a[1])[0][0];

  const s = {
    first, last, days, totalOut: round2(totalOut), totalIn: round2(totalIn), nOut: out.length, nIn: inc.length,
    perDay: totalOut / days, failed: allRows.filter((r) => !r.ok).length, merchantCount: ms.length,
    under100: out.filter((r) => r.amount < 100).length,
    topVisits: byVisits.slice(0, 5).map(shape), topSpend: bySpend.slice(0, 5).map(shape),
    regular: { ...shape(top), hour: topHour, atHour: top.hours[topHour] },
    categories, months: months.map((m) => ({ label: m.label, n: m.n, amt: round2(m.amt) })),
    hours, weekday: DAY.map((d, k) => ({ day: d, amt: round2(wdAmt[k]), n: wdN[k] })),
    streak: { days: best, start: new Date(bestEnd - (best - 1) * 864e5), end: new Date(bestEnd) },
    busiest: { date: busiestDate, n: busiest[1] },
    biggest: { ...displayName(biggest.name || biggest.vpa), amt: biggest.amount, date: biggest.dt },
    smallest: { amt: minAmt, count: smallest.length, who: smallest.slice(0, 2).map((r) => ({ ...displayName(r.name || r.vpa), date: r.dt })) },
    subs: { total: round2(subs.reduce((a, r) => a + r.amount, 0)), n: subs.length, by: [...subBy.entries()].sort((a, b) => b[1] - a[1]).map(([name, amt]) => ({ name, amt: round2(amt) })) },
    senders: [...senders.values()].sort((a, b) => b.amt - a.amt).slice(0, 3).map((x) => ({ ...displayName(x.raw), amt: round2(x.amt), n: x.n })),
    late: { n: late.length, amt: round2(late.reduce((a, r) => a + r.amount, 0)) },
    type, signals,
  };
  // the parts must add back up to the whole, or a slide would be lying
  console.assert(Math.abs(categories.reduce((a, c) => a + c.amt, 0) - s.totalOut) < 0.05, 'categories != total');
  console.assert(months.reduce((a, m) => a + m.n, 0) === out.length, 'months != count');
  return s;
}
