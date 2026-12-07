import { linesFromItems, parseLines, parseCsv } from './lib/parse.js';
import { computeStats } from './lib/stats.js';
import { renderSlides } from './lib/story.js';

const stage = document.getElementById('stage');
const upload = document.getElementById('upload');
const holder = document.getElementById('slides');
const fileInput = document.getElementById('file');
const status = document.getElementById('status');
const pwForm = document.getElementById('pw');
const chrome = stage.querySelector('.chrome');
let pending = null;

// ---------- reading the file (never leaves the browser) ----------
async function readPdf(data, password) {
  const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: data.slice(0), password, isEvalSupported: false }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) lines.push(...linesFromItems((await (await doc.getPage(p)).getTextContent()).items));
  return parseLines(lines);
}

const say = (msg, bad = false) => { status.textContent = msg; status.classList.toggle('bad', bad); };

async function handle(file, password) {
  if (!file) return;
  say('Reading your statement…');
  pwForm.hidden = true;
  try {
    let parsed;
    if (/\.csv$/i.test(file.name) || file.type === 'text/csv') parsed = parseCsv(await file.text());
    else {
      pending = pending?.file === file ? pending : { file, data: new Uint8Array(await file.arrayBuffer()) };
      parsed = await readPdf(pending.data, password);
    }
    if (!parsed.rows.length) return say('We couldn’t find payments in this file. See which statements work below, or use the CSV template.', true);
    const stats = computeStats(parsed.rows);
    if (!stats) return say('Found too few payments to wrap. We need at least 5 successful ones.', true);
    start(stats);
  } catch (err) {
    if (err?.name === 'PasswordException') {
      pwForm.hidden = false;
      pwForm.querySelector('input').focus();
      return say(password ? 'That password didn’t open it. Try again.' : 'This PDF has a password. Type it below; it stays on this device.', !!password);
    }
    console.error(err);
    say('Something went wrong reading that file. Is it a PDF or CSV statement?', true);
  }
}

fileInput.addEventListener('change', () => { pending = null; handle(fileInput.files[0]); });
pwForm.addEventListener('submit', (e) => { e.preventDefault(); handle(pending?.file, pwForm.querySelector('input').value); });
['dragover', 'dragenter'].forEach((t) => upload.addEventListener(t, (e) => { e.preventDefault(); upload.classList.add('over'); }));
['dragleave', 'drop'].forEach((t) => upload.addEventListener(t, () => upload.classList.remove('over')));
upload.addEventListener('drop', (e) => { e.preventDefault(); pending = null; handle(e.dataTransfer.files[0]); });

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
  fileInput.value = ''; say(''); music?.pause();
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
