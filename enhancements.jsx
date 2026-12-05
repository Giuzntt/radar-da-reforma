import React from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig, LazyMotion, domAnimation, useReducedMotion } from 'motion/react';
import { animate } from 'motion/mini';
import * as m from 'motion/react-m';
import { LottieLight as Lottie } from 'lottie-react';
import ApexCharts from 'apexcharts';
import { mountChatbot } from './chatbot.jsx';
import { mountSearchForm, mountSectionTabs } from './search-form.jsx';

// Original vector artwork: three fund-performance bars and an orbiting trend line.
// The shapes are drawn at build time from local data; there are no image/CDN requests.
const prop = (k) => ({ a: 0, k });
const ink = (r, g, b) => [r / 255, g / 255, b / 255, 1];
const fill = (c, o = 100) => ({ ty: 'fl', c: prop(c), o: prop(o), r: 1 });
const stroke = (c, w, o = 100) => ({ ty: 'st', c: prop(c), o: prop(o), w: prop(w), lc: 2, lj: 2 });
const rect = (x, y, w, h, r) => ({ ty: 'rc', p: prop([x, y]), s: prop([w, h]), r: prop(r) });
const ellipse = (x, y, size) => ({ ty: 'el', p: prop([x, y]), s: prop([size, size]) });
const path = (v) => {
  const tangent = v.map(() => [0, 0]);
  return { ty: 'sh', ks: prop({ v, i: tangent, o: tangent, c: false }) };
};
const drift = (y, phase = 0) => ({
  a: 1,
  k: [
    { t: 0, s: [0, 0, 0], e: [0, y, 0], o: { x: 0.42, y: 0 }, i: { x: 0.58, y: 1 } },
    { t: 58 + phase, s: [0, y, 0], e: [0, 0, 0], o: { x: 0.42, y: 0 }, i: { x: 0.58, y: 1 } },
    { t: 120, s: [0, 0, 0] },
  ],
});
const layer = (ind, shapes, p = prop([0, 0, 0])) => ({
  ddd: 0, ind, ty: 4, sr: 1, ip: 0, op: 121, st: 0, bm: 0, shapes,
  ks: { o: prop(100), r: prop(0), p, a: prop([0, 0, 0]), s: prop([100, 100, 100]) },
});
const blue = ink(108, 178, 255);
const white = ink(242, 249, 255);
const dark = ink(18, 52, 109);
const heroLottie = {
  v: '5.9.0', fr: 30, ip: 0, op: 120, w: 410, h: 245, nm: 'Radar da Reforma · análise de ativos', ddd: 0, assets: [],
  layers: [
    layer(1, [ellipse(305, 72, 28), fill(blue, 27)], drift(-5, 4)),
    layer(2, [ellipse(305, 72, 10), fill(white)], drift(-5, 4)),
    layer(3, [path([[111, 154], [155, 129], [183, 134], [225, 98], [253, 108], [305, 72]]), stroke(white, 3.5)], drift(-5, 4)),
    layer(4, [rect(242, 141, 22, 96, 6), fill(blue, 85)], drift(-6, 12)),
    layer(5, [rect(199, 153, 22, 72, 6), fill(blue, 65)], drift(-5, 1)),
    layer(6, [rect(156, 165, 22, 48, 6), fill(blue, 45)], drift(-3, -8)),
    layer(7, [path([[94, 190], [320, 190]]), stroke(blue, 1, 55)]),
    layer(8, [path([[94, 145], [320, 145]]), stroke(blue, 1, 21)]),
    layer(9, [path([[94, 105], [320, 105]]), stroke(blue, 1, 21)]),
    layer(10, [rect(207, 132, 273, 154, 16), stroke(blue, 1, 65)]),
    layer(11, [rect(207, 132, 273, 154, 16), fill(dark, 72)]),
    layer(12, [ellipse(207, 132, 220), stroke(blue, 1, 17)]),
    layer(13, [ellipse(207, 132, 242), stroke(blue, 1, 12)]),
    layer(14, [ellipse(316, 183, 6), fill(blue, 75)]),
    layer(15, [ellipse(103, 75, 4), fill(white, 80)]),
  ],
};

function Hero({ host }) {
  const reduce = useReducedMotion();
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation}>
      <m.div aria-hidden="true" initial={false}
        whileHover={reduce ? undefined : { y: -4 }}
        transition={{ type: 'spring', stiffness: 180, damping: 21 }}
        style={{ width: '100%', margin: 'auto', maxWidth: 460 }}>
        {/* The four-second animation plays once and falls back to a still illustration. */}
        <Lottie key={String(Boolean(reduce))} src={heroLottie}
          loop={false} autoplay={!reduce}
          subscriptions={{ ready: () => { host.dataset.enhanced = 'true'; }, error: () => { delete host.dataset.enhanced; } }}
          rendererSettings={{ preserveAspectRatio: 'xMidYMid meet' }}
          style={{ width: '100%', aspectRatio: '410 / 245', display: 'block' }} />
      </m.div>
      </LazyMotion>
    </MotionConfig>
  );
}

function mountHero() {
  const host = document.getElementById('motionHero');
  if (host) createRoot(host).render(<Hero host={host} />);
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const targets = document.querySelectorAll('[data-motion-reveal]');
  // No content starts hidden. Reduced-motion users get the normal static design.
  if (media?.matches || typeof IntersectionObserver === 'undefined' || !targets.length) return;
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (!media?.matches) {
        animate(entry.target, { opacity: [0.86, 1], transform: ['translateY(8px)', 'translateY(0px)'] }, { duration: 0.34, ease: 'easeOut' });
      }
    }
  }, { threshold: 0.08 });
  targets.forEach((el) => observer.observe(el));
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numeral = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const formatValue = (value, format) => {
  if (!Number.isFinite(Number(value))) return '—';
  return format === 'brl' ? currency.format(value) :
    format === 'percent' ? `${numeral.format(value)}%` : numeral.format(value);
};
const active = new WeakMap();
const palette = ['#245ddc', '#3590e3', '#7d62dc', '#086da9', '#3730a3'];
// Older Apex builds interpolate some config text into HTML internally. Keep API labels plain.
const clean = (value) => String(value ?? '').slice(0, 144).replace(/[<>&"'\x00-\x1f]/g, (char) => ({
  '<': '‹', '>': '›', '&': '＆', '"': '”', "'": '’',
}[char] ?? ' '));

function chartFallback(mount, title, rows, format) {
  const heading = document.createElement('p');
  heading.textContent = `${title}: gráfico indisponível.`;
  mount.replaceChildren(heading);
  if (!rows.length) return;
  const list = document.createElement('ul');
  for (const row of rows) {
    const values = row.data.filter((item) => item != null);
    if (!values.length) continue;
    const item = document.createElement('li');
    item.textContent = `${row.name}: ${formatValue(values[values.length - 1], format)} (último valor)`;
    list.append(item);
  }
  if (list.children.length) mount.append(list);
}

const dispose = (chart) => { try { chart?.destroy(); } catch {} };

async function renderChart(mount, spec = {}) {
  if (!(mount instanceof HTMLElement)) return false;
  const prev = active.get(mount);
  active.delete(mount);
  dispose(prev?.chart);
  const title = clean(spec.title) || 'Histórico do ativo';
  const format = spec.format;
  const categories = (Array.isArray(spec.categories) ? spec.categories : []).map(clean);
  const rows = (Array.isArray(spec.series) ? spec.series : []).map((row, index) => ({
    name: clean(row?.name) || `Série ${index + 1}`,
    data: (Array.isArray(row?.data) ? row.data : []).map(
      (point) => point != null && point !== '' && Number.isFinite(Number(point)) ? Number(point) : null,
    ),
  }));
  const type = ['line', 'area', 'bar', 'donut'].includes(spec.type) ? spec.type : 'line';
  mount.setAttribute('role', 'img');
  mount.setAttribute('aria-label', title);
  if (!rows.some((row) => row.data.some((item) => item != null))) {
    mount.removeAttribute('role');
    chartFallback(mount, title, [], format);
    return false;
  }
  const inner = document.createElement('div');
  mount.replaceChildren(inner);
  const token = {};
  active.set(mount, token);
  const optionSeries = type === 'donut' ? rows[0].data.map((item) => item ?? 0) : rows;
  const val = (value) => formatValue(value, format);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  try {
    token.chart = new ApexCharts(inner, {
      chart: {
        type, height: 254, parentHeightOffset: 0, foreColor: '#496080', fontFamily: 'inherit',
        toolbar: { show: false }, zoom: { enabled: false }, animations: { enabled: !reduced, speed: 350 },
      },
      series: optionSeries,
      labels: type === 'donut' ? categories : undefined,
      colors: palette,
      dataLabels: { enabled: type === 'donut' },
      stroke: { width: type === 'bar' ? 0 : type === 'donut' ? 2 : 3, curve: 'straight', lineCap: 'round', dashArray: type === 'line' ? rows.map((_, i) => spec.series[i]?.dashStyle === 'Dash' ? 5 : 0) : 0 },
      markers: { size: type !== 'donut' && rows.some((row) => row.data.length === 1) ? 4 : 0 },
      fill: type === 'area' ? { type: 'gradient', gradient: { opacityFrom: 0.32, opacityTo: 0.04 } } : { opacity: 1 },
      legend: { show: type === 'donut' || rows.length > 1, position: 'bottom' },
      grid: { borderColor: '#dbe7f5', strokeDashArray: 4, padding: { left: 5, right: 8 } },
      xaxis: { type: 'category', categories, labels: { hideOverlappingLabels: true }, axisBorder: { show: false }, axisTicks: { show: false } },
      yaxis: { labels: { formatter: val } },
      tooltip: { y: { formatter: val } },
      plotOptions: { bar: { borderRadius: 4, columnWidth: '54%' } },
      noData: { text: 'Sem dados disponíveis' },
    });
    await token.chart.render();
    if (active.get(mount) !== token) return false;
    return true;
  } catch {
    if (active.get(mount) !== token) return false;
    active.delete(mount);
    dispose(token.chart);
    mount.removeAttribute('role');
    chartFallback(mount, title, rows, format);
    return false;
  }
}

function destroyChart(mount) {
  const prev = active.get(mount);
  active.delete(mount);
  dispose(prev?.chart);
  mount?.replaceChildren();
}

window.RadarVisuals = Object.freeze({ renderChart, destroyChart });
window.dispatchEvent(new Event('radar:visuals-ready'));
function mountEnhancements() {
  mountHero();
  mountSearchForm();
  mountSectionTabs();
  mountChatbot();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountEnhancements, { once: true });
else mountEnhancements();
