// Stats -> slide HTML. Names come from the uploaded file, so every one is escaped.
import { TYPES } from './stats.js';

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inr = (n) => Math.round(n).toLocaleString('en-IN');
const rs = (n) => `₹${inr(n)}`;
const pct = (x) => `${Math.round(x * 100)}%`;
const day = (d) => `${d.getDate()} ${MONTH[d.getMonth()]}`;
const hourLabel = (h) => (h === 0 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h} am` : `${h - 12} pm`);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** A name: the bank's masked ones become a bar with the visible letters. */
const who = (d) => (d.masked ? `<span class="mask">${esc(d.text)}</span>` : esc(d.text));
const whoText = (d) => (d.masked ? `the one ending in ${esc(d.text)}` : esc(d.text));

export function rangeLabel(s) {
  const a = s.first, b = s.last;
  if (a.getFullYear() !== b.getFullYear()) return `${MONTH[a.getMonth()]} ${a.getFullYear()} to ${MONTH[b.getMonth()]} ${b.getFullYear()}`;
  if (a.getMonth() === b.getMonth()) return `${MONTH[a.getMonth()]} ${a.getFullYear()}`;
  if (a.getMonth() === 0 && b.getMonth() === 11) return `${a.getFullYear()}`;
  return `${MONTH[a.getMonth()]} to ${MONTH[b.getMonth()]} ${a.getFullYear()}`;
}

const bars = (vals, labels) => {
  const max = Math.max(...vals) || 1;
  return vals.map((v, i) => `<div class="bar${v === max ? ' peak' : ''}" style="--v:${Math.round((v / max) * 100)};--d:${i}"><i></i>${labels ? `<b>${labels[i]}</b>` : ''}</div>`).join('');
};
const legend = (pairs) => `<div class="legend">${pairs.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('')}</div>`;
const slide = (ground, label, body, attrs = '') => `<section class="slide ${ground}" aria-label="${label}"${attrs}>${body}</section>`;

export function renderSlides(s) {
  const range = rangeLabel(s);
  const out = [];
  const months = s.months.length;

  out.push(slide('red', 'Intro', `
    <h1 class="big">Paid, wrapped.</h1>
    <p class="line">${plural(s.days, 'day')} of UPI, ${day(s.first)} to ${day(s.last)}.</p>
    ${s.topVisits.some((m) => m.masked) ? '<p class="line">Your bank hid most names behind x’s. We kept them hidden. You’ll know who they are.</p>' : `<p class="line">${plural(s.nOut, 'payment')}, read straight from your statement.</p>`}
    <p class="note">This wrap covers ${esc(range)}, as far as your ${s.files > 1 ? `${s.files} statements go${s.dropped ? `, with ${plural(s.dropped, 'payment')} that showed up twice counted once` : ''}` : 'statement goes'}. Tap the right side to go on.</p>`));

  out.push(slide('black', 'Total spent', `
    <p class="k">From ${day(s.first)} to ${day(s.last)}, you sent out</p>
    <p class="big"><span class="rup">₹</span><span data-count="${Math.round(s.totalOut)}" data-fmt="inr">${inr(s.totalOut)}</span></p>
    <p class="line">That’s ${rs(s.perDay)} every single day.</p>
    <div class="curtain no-js-hide" aria-hidden="true"></div>
    <p class="note">Successful payments only.${s.failed ? ` ${plural(s.failed, 'failed one')} didn’t count.` : ''}</p>`));

  out.push(slide('acid', 'Number of payments', `
    <p class="big" data-count="${s.nOut}">${s.nOut}</p>
    <p class="k">payments. ${s.merchantCount} different people and places.</p>
    <p class="line">${s.under100} of them were under ₹100${s.under100 / s.nOut > 0.35 ? '. A lot of your money moved in small change.' : '.'}</p>
    <p class="note">On ${day(s.busiest.date)} you paid ${s.busiest.n} times in one day. Your busiest day.</p>`));

  const quiz = s.topVisits.slice(0, 3);
  if (quiz.length === 3 && quiz[0].n > quiz[1].n) {
    const order = [quiz[1], quiz[0], quiz[2]]; // the right answer sits in the middle, never first
    out.push(slide('tang', 'Quiz', `
      <p class="k">Quick one. Where did you pay most often?</p>
      <div class="quiz" role="group" aria-label="Pick one">
        ${order.map((m) => `<button class="opt" type="button" data-right="${m === quiz[0]}">${who(m)}</button>`).join('')}
      </div>
      <p class="answer">It’s ${who(quiz[0])}, ${quiz[0].n} times. ${quiz[1].masked ? `The one ending in ${esc(quiz[1].text)}` : esc(quiz[1].text)} came second with ${quiz[1].n}.</p>`, ' data-quiz'));
  }

  const r = s.regular;
  out.push(slide('pink', 'Your regular spot', `
    <p class="mid">${who(r)}</p>
    <p class="big" data-count="${r.n}">${r.n}</p>
    <p class="k">visits. ${rs(r.amt)} in all, about ${rs(r.amt / r.n)} a time.</p>
    ${r.atHour >= 3 ? `<p class="line">${r.atHour} of them between ${hourLabel(r.hour)} and ${hourLabel((r.hour + 1) % 24)}. That’s not a habit, that’s a ritual.</p>` : ''}`));

  const top = s.topSpend;
  out.push(slide('cream', 'Where the money went', `
    <p class="k">Where the money actually went</p>
    <ol class="rows">${top.map((m, i) => `<li><span class="n">${i + 1}</span><span class="who">${who(m)}<small>${plural(m.n, 'payment')}</small></span><span class="amt">${rs(m.amt)}</span></li>`).join('')}</ol>
    ${top[0].cat === 'Subscriptions' ? '<p class="note">Your #1 isn’t a shop or a friend. It’s a subscription.</p>' : ''}`));

  if (s.subs.n >= 2) {
    const lead = s.subs.by[0];
    out.push(slide('cobalt', 'Subscriptions', `
      <p class="k">Subscriptions took</p>
      <p class="big"><span class="rup">₹</span><span data-count="${Math.round(s.subs.total)}" data-fmt="inr">${inr(s.subs.total)}</span></p>
      <p class="line">${plural(s.subs.n, 'charge')}. ${esc(lead.name)} alone was ${rs(lead.amt)}, which is ${pct(lead.amt / s.subs.total)} of it.</p>
      ${legend(s.subs.by.slice(1, 7).map((x) => [esc(x.name), rs(x.amt)]))}`));
  }

  const shopsShare = s.categories.find((c) => c.name === 'Shops and people')?.share || 0;
  out.push(slide('lilac', 'Categories', `
    <p class="k">Your money, by kind of spend</p>
    <div class="strip" aria-hidden="true">${s.categories.map((c) => `<span style="--w:${Math.round(c.amt)}"></span>`).join('')}</div>
    ${legend(s.categories.map((c) => [esc(c.name), pct(c.share)]))}
    ${shopsShare > 0.3 ? '<p class="note">“Shops and people” is everything we couldn’t sort from the name alone, like local shops and friends.</p>' : ''}`));

  if (months >= 2) {
    const peak = s.months.reduce((a, m) => (m.amt > a.amt ? m : a));
    const runner = [...s.months].sort((a, b) => b.amt - a.amt)[1];
    out.push(slide('acid', 'Month by month', `
      <p class="k">${peak.label} was your big month</p>
      <div class="chart" aria-hidden="true">${bars(s.months.map((m) => m.amt), s.months.map((m) => m.label.slice(0, 3)))}</div>
      <p class="line">${rs(peak.amt)} across ${plural(peak.n, 'payment')}. ${runner.label} came next at ${rs(runner.amt)}.</p>
      <p class="note">The first and last months only count from ${day(s.first)} and up to ${day(s.last)}.</p>`));
  }

  const ph = s.hours.indexOf(Math.max(...s.hours));
  const second = s.hours.map((n, h) => [n, h]).filter(([, h]) => Math.abs(h - ph) > 1).sort((a, b) => b[0] - a[0])[0];
  const moment = ph >= 5 && ph < 11 ? 'in the morning' : ph < 15 ? 'around lunch' : ph < 18 ? 'in the afternoon' : ph < 22 ? 'in the evening' : 'late at night';
  out.push(slide('black', 'Time of day', `
    <p class="k">Your money moves ${moment}</p>
    <div class="chart hours" aria-hidden="true">${bars(s.hours)}</div>
    <p class="line">${s.hours[ph]} payments between ${hourLabel(ph)} and ${hourLabel((ph + 1) % 24)}${second && second[0] ? `, ${second[0]} between ${hourLabel(second[1])} and ${hourLabel((second[1] + 1) % 24)}` : ''}. From 10 pm to 5 am: ${s.late.n}${s.late.n ? `, costing ${rs(s.late.amt)}` : ''}.</p>
    <p class="note">Midnight on the left, 11 pm on the right.</p>`));

  const wd = [...s.weekday].sort((a, b) => b.amt - a.amt);
  const often = [...s.weekday].sort((a, b) => b.n - a.n)[0];
  out.push(slide('tang', 'Days of the week', `
    <p class="k">${wd[0].day}s hit hardest</p>
    <p class="big"><span class="rup">₹</span><span data-count="${Math.round(wd[0].amt)}" data-fmt="inr">${inr(wd[0].amt)}</span></p>
    <p class="line">spent on ${wd[0].day}s. ${wd[6].day}s were the calmest at ${rs(wd[6].amt)}.</p>
    ${often.day !== wd[0].day ? `<p class="note">You tapped most often on ${often.day}s (${often.n} times), but spent less.</p>` : ''}`));

  if (s.streak.days >= 3) {
    out.push(slide('pink', 'Streak', `
      <p class="big" data-count="${s.streak.days}">${s.streak.days}</p>
      <p class="k">days in a row with at least one payment.</p>
      <p class="line">${day(s.streak.start)} to ${day(s.streak.end)}.${s.streak.days >= 21 ? ' Not one quiet day.' : ''}</p>`));
  }

  const sm = s.smallest;
  out.push(slide('cream', 'Biggest and smallest', `
    <p class="k">Your biggest payment</p>
    <p class="mid">${rs(s.biggest.amt)} to ${who(s.biggest)}</p>
    <p class="line">On ${day(s.biggest.date)}.</p>
    <p class="k">Your smallest</p>
    <p class="mid">₹${sm.amt.toLocaleString('en-IN')}.${sm.count > 1 ? (sm.count === 2 ? ' Twice.' : ` ${sm.count} times.`) : ''}</p>
    <p class="line">${sm.who.map((w) => `${who(w)} on ${day(w.date)}`).join(' and ')}.</p>`));

  if (s.nIn) {
    out.push(slide('red', 'Money in', `
      <p class="k">Money in</p>
      <p class="big"><span class="rup">₹</span><span data-count="${Math.round(s.totalIn)}" data-fmt="inr">${inr(s.totalIn)}</span></p>
      <p class="line">From ${plural(s.nIn, 'payment')}. Your top senders:</p>
      ${legend(s.senders.map((x) => [who(x), rs(x.amt)]))}
      <p class="line">For every ₹1 that came in, ₹${(s.totalOut / s.totalIn).toFixed(2)} went out.</p>`));
  }

  const type = TYPES.find((t) => t.id === s.type);
  const share = (name) => s.categories.find((c) => c.name === name)?.share || 0;
  const why = {
    regular: `${whoText(r)[0].toUpperCase() + whoText(r).slice(1)}, ${r.n} visits. ${s.under100} payments under ₹100. You don’t splurge, you return.`,
    subscriber: `${pct(share('Subscriptions'))} of your money went on subscriptions${s.subs.by[0] ? `, led by ${esc(s.subs.by[0].name)}` : ''}. Auto-pay is your love language.`,
    foodie: `${pct(share('Food and coffee') + share('Quick commerce'))} of your money went on food, coffee and ten-minute deliveries.`,
    wanderer: `${pct(share('Travel'))} of your money went on getting somewhere else.`,
    owl: `${s.late.n} payments between 10 pm and 5 am The city sleeps, your UPI doesn’t.`,
    big: `Your five biggest payments made up ${pct(s.signals.big * 0.4)} of everything you spent.`,
  }[s.type];
  out.push(slide('cobalt', 'Your payment type', `
    <p class="k">Your payment type</p>
    <p class="big">${type.name}</p>
    <p class="line">${why}</p>
    <ul class="types" aria-label="All six types">${TYPES.map((t) => `<li${t.id === s.type ? ' class="me"' : ''}>${t.name}</li>`).join('')}</ul>`));

  const bigMonth = s.months.reduce((a, m) => (m.amt > a.amt ? m : a));
  const topCat = s.categories.find((c) => !['Shops and people', 'To yourself'].includes(c.name));
  out.push(slide('acid', 'Summary', `
    <p class="k">Paid, wrapped. ${esc(range)}</p>
    <dl class="card">
      <div class="wide"><dt>Sent out</dt><dd class="big">${rs(s.totalOut)}</dd></div>
      <div><dt>Payments</dt><dd>${s.nOut}</dd></div>
      <div><dt>Money in</dt><dd>${rs(s.totalIn)}</dd></div>
      <div><dt>Your spot</dt><dd>${who(r)}</dd></div>
      ${s.subs.by[0] ? `<div><dt>Top subscription</dt><dd>${esc(s.subs.by[0].name.split(' ')[0])}</dd></div>` : `<div><dt>Top category</dt><dd>${esc(topCat ? topCat.name : 'Shops and people')}</dd></div>`}
      ${months >= 2 ? `<div><dt>Big month</dt><dd>${bigMonth.label}</dd></div>` : ''}
      <div><dt>Longest streak</dt><dd>${plural(s.streak.days, 'day')}</dd></div>
      <div class="wide"><dt>Type</dt><dd>${type.name}</dd></div>
    </dl>
    <p class="note">Screenshot this one. <button class="again" type="button">Make another</button></p>`));

  return out.join('\n');
}
