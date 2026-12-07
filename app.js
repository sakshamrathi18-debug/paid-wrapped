import { linesFromItems, parseLines, parseCsv, mergeStatements } from './lib/parse.js';
import { computeStats } from './lib/stats.js';
import { renderSlides } from './lib/story.js';

const stage = document.getElementById('stage');
const upload = document.getElementById('upload');
const holder = document.getElementById('slides');
const fileInput = document.getElementById('file');
const status = document.getElementById('status');
const list = document.getElementById('files');
const goBtn = document.getElementById('go');
const pwForm = document.getElementById('pw');
const pwLabel = pwForm.querySelector('label');
const chrome = stage.querySelector('.chrome');

// ---------- reading statements: everything stays in this tab's memory and is gone when it closes ----------
async function readPdf(data, password) {
  const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: data.slice(0), password, isEvalSupported: false }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) lines.push(...linesFromItems((await (await doc.getPage(p)).getTextContent()).items));
  return parseLines(lines);
}

const say = (msg, bad = false) => { status.textContent = msg; status.classList.toggle('bad', bad); };
let files = []; // { file, data, state: 'reading' | 'ok' | 'password' | 'empty' | 'error', rows, note }

const NOTE = { reading: 'Reading…', password: 'Needs its password', empty: 'No payments found in this one', error: 'Couldn’t read this file' };
function draw() {
  list.replaceChildren(...files.map((f, k) => {
    const li = document.createElement('li');
    li.className = f.state;
    const name = Object.assign(document.createElement('span'), { textContent: f.file.name });
    const note = Object.assign(document.createElement('small'), { textContent: f.state === 'ok' ? `${f.rows.length} payments, ${f.format}` : NOTE[f.state] });
    const rm = Object.assign(document.createElement('button'), { type: 'button', className: 'rm', textContent: 'Remove' });
    rm.setAttribute('aria-label', `Remove ${f.file.name}`);
    rm.addEventListener('click', () => { files.splice(k, 1); draw(); });
    li.append(name, note, rm);
    return li;
  }));
  const ready = files.filter((f) => f.state === 'ok');
  goBtn.hidden = !ready.length || files.some((f) => f.state === 'reading');
  goBtn.textContent = ready.length > 1 ? `Make my wrap from ${ready.length} statements` : 'Make my wrap';
  const locked = files.find((f) => f.state === 'password');
  pwForm.hidden = !locked;
  if (locked) { pwLabel.textContent = `Password for ${locked.file.name}`; }
  fileInput.closest('.drop').querySelector('span').textContent = files.length ? 'Add another statement' : 'Choose your statements';
}

async function read(f, password) {
  f.state = 'reading'; draw();
  try {
    let parsed;
    if (/\.csv$/i.test(f.file.name) || f.file.type === 'text/csv') parsed = parseCsv(await f.file.text());
    else { f.data ??= new Uint8Array(await f.file.arrayBuffer()); parsed = await readPdf(f.data, password); }
    Object.assign(f, parsed.rows.length ? { state: 'ok', rows: parsed.rows, format: parsed.format } : { state: 'empty' });
  } catch (err) {
    f.state = err?.name === 'PasswordException' ? 'password' : 'error';
    if (f.state === 'password' && password) say('That password didn’t open it. Try again.', true);
  }
  draw();
}

async function add(picked) {
  say('');
  const fresh = [...picked].filter((p) => !files.some((f) => f.file.name === p.name && f.file.size === p.size)).map((file) => ({ file, state: 'reading' }));
  files.push(...fresh); draw();
  for (const f of fresh) await read(f);
  if (files.some((f) => f.state === 'empty' || f.state === 'error')) say('Some files didn’t work. See which statements work below, or use the CSV template.', true);
  pwForm.querySelector('input').value = '';
  if (!pwForm.hidden) pwForm.querySelector('input').focus();
}

function make() {
  const { rows, dropped } = mergeStatements(files.filter((f) => f.state === 'ok').map((f) => f.rows));
  const stats = computeStats(rows);
  if (!stats) return say('Found too few payments to wrap. We need at least 5 successful ones.', true);
  stats.files = files.filter((f) => f.state === 'ok').length; stats.dropped = dropped;
  start(stats);
}

fileInput.addEventListener('change', () => { add(fileInput.files); fileInput.value = ''; });
goBtn.addEventListener('click', make);
pwForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = files.find((x) => x.state === 'password');
  const input = pwForm.querySelector('input');
  if (f) { await read(f, input.value); input.value = ''; if (f.state === 'ok') say(''); }
});
['dragover', 'dragenter'].forEach((t) => upload.addEventListener(t, (e) => { e.preventDefault(); upload.classList.add('over'); }));
['dragleave', 'drop'].forEach((t) => upload.addEventListener(t, () => upload.classList.remove('over')));
upload.addEventListener('drop', (e) => { e.preventDefault(); add(e.dataTransfer.files); });

// ---------- the story player ----------
const DUR = 7000;
const light = new Set(['acid', 'tang', 'pink', 'cream', 'lilac', 'red']);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bar = stage.querySelector('.progress');
const pauseBtn = stage.querySelector('.pause');
let slides = [], segs = [], i = 0, timer = null, left = DUR, started = 0, paused = false;

const inr = (n) => n.toLocaleString('en-IN');
function countUp(el) {
  if (reduce) return;
  const to = +el.dataset.count, fmt = el.dataset.fmt === 'inr' ? inr : String, t0 = performance.now(), d = 1100;
  const step = (t) => { const p = Math.min(1, (t - t0) / d); el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
const waiting = (s) => s.hasAttribute('data-quiz') && !s.dataset.answered;
const isLast = () => i === slides.length - 1;

function arm(ms) {
  clearTimeout(timer); left = ms; started = Date.now();
  if (!paused && !waiting(slides[i]) && !isLast()) timer = setTimeout(() => go(i + 1), ms);
}
function restartSeg(ms) { const g = segs[i]; g.className = ''; void g.offsetWidth; g.style.setProperty('--dur', ms + 'ms'); g.className = 'now'; }
function go(n) {
  if (n < 0 || n >= slides.length) return;
  slides[i]?.classList.remove('on'); i = n; const s = slides[i];
  s.classList.add('on');
  stage.classList.toggle('dark-chrome', [...s.classList].some((c) => light.has(c)));
  segs.forEach((g, k) => { g.className = k < i ? 'done' : ''; });
  if (waiting(s) || isLast()) segs[i].className = 'done'; else restartSeg(DUR);
  s.querySelectorAll('[data-count]').forEach(countUp);
  arm(DUR);
}
function setPaused(p) {
  paused = p; stage.classList.toggle('paused', p);
  pauseBtn.textContent = p ? 'Play' : 'Pause'; pauseBtn.setAttribute('aria-pressed', p);
  if (p) { clearTimeout(timer); left -= Date.now() - started; } else arm(Math.max(left, 300));
}

function start(stats) {
  holder.innerHTML = renderSlides(stats);
  slides = [...holder.querySelectorAll('.slide')];
  bar.replaceChildren(...slides.map(() => Object.assign(document.createElement('span'), { innerHTML: '<i></i>' })));
  segs = [...bar.children];
  holder.querySelectorAll('[data-quiz]').forEach((q) => q.querySelectorAll('.opt').forEach((b) => b.addEventListener('click', () => {
    q.querySelectorAll('.opt').forEach((o) => { o.disabled = true; o.dataset.state = o.dataset.right === 'true' ? 'right' : o === b ? 'wrong' : ''; });
    q.querySelector('.answer').classList.add('shown');
    q.dataset.answered = '1';
    if (q === slides[i]) { restartSeg(4000); arm(4000); }
  })));
  holder.querySelector('.again').addEventListener('click', reset);
  upload.hidden = true; chrome.hidden = false; stage.classList.add('playing');
  i = 0; paused = false; stage.classList.remove('paused'); pauseBtn.textContent = 'Pause';
  go(0);
  startMusic();
}
function reset() {
  clearTimeout(timer); holder.innerHTML = ''; slides = [];
  chrome.hidden = true; upload.hidden = false; stage.classList.remove('playing', 'dark-chrome');
  files = []; draw(); say(''); music?.pause();
}

// tap zones never keep focus, so no focus ring cuts across a slide; arrow keys cover keyboard use
stage.querySelector('.tap.next').addEventListener('click', (e) => { e.currentTarget.blur(); go(i + 1); });
stage.querySelector('.tap.prev').addEventListener('click', (e) => { e.currentTarget.blur(); go(i - 1); });
pauseBtn.addEventListener('click', () => setPaused(!paused));
addEventListener('keydown', (e) => {
  if (!slides.length) return;
  if (e.key === 'ArrowRight') go(i + 1);
  else if (e.key === 'ArrowLeft') go(i - 1);
  else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); setPaused(!paused); }
});
let hold = null; // hold to pause, like a story
stage.addEventListener('pointerdown', (e) => { if (!slides.length || e.target.closest('.opt, .pause, .sound, .again')) return; hold = setTimeout(() => { hold = 'held'; setPaused(true); }, 350); });
stage.addEventListener('pointerup', () => { if (hold === 'held') { setPaused(false); stage.addEventListener('click', (e) => e.stopPropagation(), { capture: true, once: true }); } else clearTimeout(hold); hold = null; });

// ---------- music: song.mp3 beside this page if present, else a small original loop made in the browser ----------
const soundBtn = stage.querySelector('.sound');
let soundOn = true, music = null;
function synth() {
  const ctx = new AudioContext(), out = ctx.createGain(); out.gain.value = 0.12; out.connect(ctx.destination);
  const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G, as MIDI notes
  const hz = (m) => 440 * 2 ** ((m - 69) / 12), beat = 0.42;
  let t = ctx.currentTime + 0.05, n = 0;
  const note = (m, at, len, type, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz(m);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.02); g.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.05);
  };
  setInterval(() => {
    while (t < ctx.currentTime + 1) {
      const ch = chords[n % 4];
      ch.forEach((m) => note(m, t, beat * 8, 'sine', 0.18));
      [0, 1, 2, 1, 0, 2, 1, 2].forEach((k, s) => note(ch[k] + 12, t + s * beat, beat * 1.6, 'triangle', 0.12));
      note(ch[0] - 12, t, beat * 4, 'sine', 0.3); note(ch[0] - 12, t + beat * 4, beat * 4, 'sine', 0.25);
      t += beat * 8; n++;
    }
  }, 300);
  return { pause: () => ctx.suspend(), play: () => ctx.resume() };
}
function startMusic() {
  if (!soundOn) return;
  if (music) return music.play();
  const a = new Audio('song.mp3'); a.loop = true; a.volume = 0.6;
  music = { pause: () => a.pause(), play: () => a.play() };
  // blocked until a tap (NotAllowedError): keep the file and retry on the next tap; any other error means no song.mp3
  a.play().catch((e) => { if (e.name !== 'NotAllowedError') music = synth(); });
}
stage.addEventListener('pointerdown', () => { if (soundOn && slides.length) startMusic(); });
soundBtn.addEventListener('click', () => {
  soundOn = !soundOn; soundBtn.textContent = soundOn ? 'Sound on' : 'Sound off'; soundBtn.setAttribute('aria-pressed', soundOn);
  if (soundOn) startMusic(); else music?.pause();
});
