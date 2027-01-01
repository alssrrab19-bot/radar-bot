/* محرك الرادار: يشتغل بالمتصفح وبـ Node. كل الكشف على شموع مقفلة فقط. */
(function (g) {
'use strict';
const SCHOOLS = { ict:'ICT', harm:'الهارمونيك', sk:'SK System', div:'الدايفرجنس', classic:'الكلاسيكي', wyckoff:'Wyckoff', vsa:'التحليل الحجمي VSA', crt:'CRT', elliott:'التحليل الموجي', whale:'تجميع الحيتان', rev:'شموع انعكاسية', cont:'شموع استمرارية' };
const TFS = { '15m':'15 دقيقة', '1h':'ساعة', '4h':'4 ساعات', '1d':'يومي', '1w':'أسبوعي' };
const API = 'https://data-api.binance.vision/api/v3';
const fmt = v => !isFinite(v) ? '-' : v >= 1000 ? v.toFixed(1) : v >= 1 ? v.toFixed(3) : +v.toPrecision(4) + '';

/* ---------- أدوات ---------- */
function atr(c, n = 14) {
  let s = 0, k = 0;
  for (let i = Math.max(1, c.length - n); i < c.length; i++, k++)
    s += Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i-1].c), Math.abs(c[i].l - c[i-1].c));
  return s / (k || 1);
}
function rsi(c, n = 14) {
  const out = new Array(c.length).fill(NaN); let g_ = 0, l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i].c - c[i-1].c, up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= n) { g_ += up / n; l += dn / n; } else { g_ = (g_*(n-1) + up) / n; l = (l*(n-1) + dn) / n; }
    if (i >= n) out[i] = l === 0 ? 100 : 100 - 100 / (1 + g_ / l);
  }
  return out;
}
function pivots(c, w) {
  const H = [], L = [];
  for (let i = w; i < c.length - w; i++) {
    let hi = true, lo = true;
    for (let j = i - w; j <= i + w; j++) {
      if (j === i) continue;
      if (c[j].h > c[i].h || (j < i && c[j].h === c[i].h)) hi = false;
      if (c[j].l < c[i].l || (j < i && c[j].l === c[i].l)) lo = false;
    }
    if (hi) H.push({ i, p: c[i].h, t: 'H' });
    if (lo) L.push({ i, p: c[i].l, t: 'L' });
  }
  return { H, L };
}
/* تناوب قمة/قاع */
function zigzag(P) {
  const all = [...P.H, ...P.L].sort((a, b) => a.i - b.i), z = [];
  for (const p of all) {
    const q = z[z.length - 1];
    if (!q || q.t !== p.t) z.push(p);
    else if ((p.t === 'H' && p.p > q.p) || (p.t === 'L' && p.p < q.p)) z[z.length - 1] = p;
  }
  return z;
}
const line = (i1, p1, i2, p2, dash) => ({ i1, p1, i2, p2, dash });
const at = (a, b, i) => a.p + (b.p - a.p) * (i - a.i) / (b.i - a.i);
/* أول شمعة بعد from تقفل خارج المستوى */
function firstBreak(c, from, level, up) {
  for (let i = from; i < c.length; i++) {
    const L = typeof level === 'function' ? level(i) : level;
    if (up ? c[i].c > L : c[i].c < L) return i;
  }
  return -1;
}
const FRESH = 5; // "تفعّل قبل شوي" = خلال آخر 5 شموع
const stateOf = (c, b) => b < 0 ? 'ready' : (c.length - 1 - b < FRESH ? 'triggered' : null);

/* ---------- ICT ---------- */
function ict(c, ctx, add) {
  const n = c.length, last = c[n-1], A = ctx.atr, { H, L } = ctx.p3;
  const win = c.slice(-100), hi = Math.max(...win.map(x => x.h)), lo = Math.min(...win.map(x => x.l));
  const pos = Math.round((last.c - lo) / (hi - lo || 1) * 100);
  const tag = (pos < 50 ? 'Discount' : 'Premium') + ': السعر عند ' + pos + '% من مدى آخر 100 شمعة';
  const touches = (top, bot) => last.l <= top && last.h >= bot;
  const near = (top, bot) => touches(top, bot) || Math.min(Math.abs(last.c - top), Math.abs(last.c - bot)) < 0.6 * A;
  const zone = (i, top, bot, label) => ({ zones: [{ i1: i, i2: n - 1, top, bot, label }] });
  const emit = (id, name, dir, i, top, bot, what) => add({ school:'ict', id, name, dir, state: touches(top,bot) ? 'triggered' : 'ready',
    note: (touches(top,bot) ? 'السعر داخل ' : 'السعر قريب من ') + what, tag, level: dir > 0 ? top : bot, stop: dir > 0 ? bot : top, key: c[i].t, draw: zone(i, top, bot, name) });
  for (const dir of [1, -1]) {
    /* FVG لم تُملأ */
    for (let i = n - 2; i > n - 60 && i > 1; i--) {
      const bot = dir > 0 ? c[i-1].h : c[i+1].h, top = dir > 0 ? c[i+1].l : c[i-1].l;
      if (top - bot < 0.3 * A) continue;
      let dead = false;
      for (let j = i + 2; j < n - 1; j++) if (dir > 0 ? c[j].l <= (top+bot)/2 : c[j].h >= (top+bot)/2) { dead = true; break; }
      if (dead || (dir > 0 ? last.c < bot : last.c > top) || !near(top, bot) || i > n - 4) continue;
      emit('fvg', 'فجوة FVG', dir, i, top, bot, 'الفجوة'); break;
    }
    /* Order Block و Breaker: آخر شمعة معاكسة قبل كسر هيكل */
    const sw = dir > 0 ? H : L; let gotOB = false, gotBB = false;
    for (let k = sw.length - 1; k >= 0 && k > sw.length - 8; k--) {
      const s = sw[k], b = firstBreak(c, s.i + 1, s.p, dir > 0);
      if (b < 0) continue;
      let o = b - 1; while (o > b - 12 && o > 0 && (dir > 0 ? c[o].c >= c[o].o : c[o].c <= c[o].o)) o--;
      if (o <= 0 || (dir > 0 ? c[o].c >= c[o].o : c[o].c <= c[o].o)) continue;
      const top = c[o].h, bot = c[o].l;
      const failAt = firstBreak(c, b + 1, dir > 0 ? bot : top, dir < 0);
      if (failAt < 0) {
        if (!gotOB && b < n - 3 && near(top, bot)) { emit('ob', 'أوردر بلوك', dir, o, top, bot, 'الأوردر بلوك'); gotOB = true; }
      } else if (!gotBB && failAt < n - 3 && near(top, bot)) {
        /* انكسر البلوك فانقلب دوره */
        const back = firstBreak(c, failAt + 1, dir > 0 ? top : bot, dir > 0);
        if (back < 0) { emit('breaker', 'بريكر بلوك', -dir, o, top, bot, 'البريكر'); gotBB = true; }
      }
    }
    /* سحب سيولة */
    const lv = dir > 0 ? L : H;
    sweep: for (let j = n - 1; j >= n - FRESH; j--) for (let k = lv.length - 1; k >= 0; k--) {
      const s = lv[k]; if (s.i >= j - 3 || j - s.i > 60) continue;
      const took = dir > 0 ? c[j].l < s.p && c[j].c > s.p : c[j].h > s.p && c[j].c < s.p;
      if (!took) continue;
      let clean = true; for (let m = s.i + 1; m < j; m++) if (dir > 0 ? c[m].l < s.p : c[m].h > s.p) { clean = false; break; }
      if (!clean) continue;
      add({ school:'ict', id:'sweep', name:'سحب سيولة', dir, state:'triggered', tag, key: c[j].t, level: s.p, stop: dir > 0 ? c[j].l : c[j].h,
        note: 'ذيل أخذ السيولة ' + (dir > 0 ? 'تحت القاع' : 'فوق القمة') + ' ورجع أقفل', draw: { lines:[line(s.i, s.p, j, s.p, true)], points:[{ i:j, p: dir>0 ? c[j].l : c[j].h }] } });
      break sweep;
    }
    /* تغيّر هيكل MSS */
    const h = H.slice(-2), l = L.slice(-2);
    if (h.length === 2 && l.length === 2) {
      const prior = dir > 0 ? (h[1].p < h[0].p && l[1].p < l[0].p) : (h[1].p > h[0].p && l[1].p > l[0].p);
      const s = dir > 0 ? h[1] : l[1];
      if (prior) { const b = firstBreak(c, s.i + 1, s.p, dir > 0), st = stateOf(c, b);
        if (st && (st === 'triggered' || Math.abs(last.c - s.p) < A))
          add({ school:'ict', id:'mss', name:'تغيّر هيكل MSS', dir, state: st, tag, key: c[s.i].t, level: s.p, stop: dir > 0 ? l[1].p : h[1].p,
            note: st === 'ready' ? 'يتفعل بإقفال ' + (dir>0?'فوق ':'تحت ') + fmt(s.p) : 'انكسر الهيكل', draw:{ lines:[line(s.i, s.p, n-1, s.p, true)] } }); }
    }
  }
}

/* ---------- الهارمونيك ---------- */
const HARM = [ /* [B من XA, C من AB, D من XA] */
  { id:'gartley', name:'جارتلي', b:[.58,.66], c:[.382,.886], d:[.786,.786] },
  { id:'bat', name:'الخفاش', b:[.36,.53], c:[.382,.886], d:[.886,.886] },
  { id:'butterfly', name:'الفراشة', b:[.74,.83], c:[.382,.886], d:[1.27,1.41] },
  { id:'crab', name:'السلطعون', b:[.36,.65], c:[.382,.886], d:[1.55,1.68] },
  { id:'deepcrab', name:'السلطعون العميق', b:[.85,.92], c:[.382,.886], d:[1.55,1.68] },
];
function harmonic(c, ctx, add) {
  const n = c.length, z = ctx.z3, last = c[n-1], A = ctx.atr;
  for (let k = z.length - 4; k >= 0 && k > z.length - 8; k--) {
    const [X, Aa, B, C] = z.slice(k, k + 4);
    const dir = X.t === 'L' ? 1 : -1, XA = (Aa.p - X.p) * dir, AB = (Aa.p - B.p) * dir, BC = (C.p - B.p) * dir;
    if (XA < 4 * A || AB <= 0 || BC <= 0) continue;
    const rb = AB / XA, rc = BC / AB;
    for (const h of HARM) {
      if (rb < h.b[0] || rb > h.b[1] || rc < h.c[0] || rc > h.c[1]) continue;
      const d1 = Aa.p - dir * XA * h.d[0], d2 = Aa.p - dir * XA * h.d[1];
      const top = Math.max(d1, d2) + .15 * A, bot = Math.min(d1, d2) - .15 * A;
      /* هل وصل السعر للمنطقة؟ ولازم ما يكون كسر C أو تجاوز المنطقة */
      let hit = -1, bad = false;
      for (let i = C.i + 1; i < n; i++) {
        if (hit < 0 && (dir > 0 ? c[i].h > C.p : c[i].l < C.p)) { bad = true; break; }
        if (dir > 0 ? c[i].c < bot - .5*A : c[i].c > top + .5*A) { bad = true; break; }
        if (hit < 0 && (dir > 0 ? c[i].l <= top : c[i].h >= bot)) hit = i;
      }
      if (bad || (hit >= 0 && n - 1 - hit >= FRESH)) continue;
      const edge = dir > 0 ? top : bot, dist = Math.abs(last.c - edge) / last.c * 100;
      if (hit < 0 && Math.abs(last.c - edge) > 3 * A) continue;
      const Di = hit >= 0 ? hit : n - 1, Dp = hit >= 0 ? (dir>0 ? c[hit].l : c[hit].h) : (d1+d2)/2;
      add({ school:'harm', id:h.id, name:h.name, dir, state: hit >= 0 ? 'triggered' : 'ready', key: c[C.i].t, level: edge, stop: dir>0 ? bot : top,
        note: hit >= 0 ? 'وصل منطقة الانعكاس PRZ' : 'السعر رايح لمنطقة PRZ، باقي ' + dist.toFixed(2) + '%',
        draw:{ lines:[line(X.i,X.p,Aa.i,Aa.p), line(Aa.i,Aa.p,B.i,B.p), line(B.i,B.p,C.i,C.p), line(C.i,C.p,Di,Dp,true)],
          points:[X,Aa,B,C].map((p,j)=>({ i:p.i, p:p.p, label:'XABC'[j] })), zones:[{ i1:C.i, i2:n-1, top, bot, label:'PRZ' }] } });
      return;
    }
  }
}

/* ---------- SK System (نسخة مبسّطة) ---------- */
function sk(c, ctx, add) {
  const n = c.length, z = ctx.z5, last = c[n-1], A = ctx.atr;
  for (let k = z.length - 2; k >= 0 && k > z.length - 5; k--) {
    const O = z[k], Aa = z[k+1], dir = O.t === 'L' ? 1 : -1, leg = (Aa.p - O.p) * dir;
    if (leg < 5 * A) continue;
    const z50 = Aa.p - dir * leg * .5, z66 = Aa.p - dir * leg * .667, top = Math.max(z50,z66), bot = Math.min(z50,z66);
    let B = null, bi = -1, broke = false, brk = -1;
    for (let i = Aa.i + 1; i < n; i++) {
      const ext = dir > 0 ? c[i].l : c[i].h;
      if ((ext - O.p) * dir < 0) { broke = true; break; }
      if (B === null || (B - ext) * dir > 0) { B = ext; bi = i; }
      if ((c[i].c - Aa.p) * dir > 0) { brk = i; break; }
    }
    if (broke || B === null) continue;
    const depth = (Aa.p - B) * dir / leg;
    if (depth < .48 || depth > .80) continue;
    const st = stateOf(c, brk); if (!st) continue;
    const t1 = B + dir * leg, t2 = B + dir * leg * 1.618;
    const inZone = last.c >= bot - .5*A && last.c <= top + .5*A;
    add({ school:'sk', id:'seq', name:'تسلسل SK', dir, state: st, key: c[Aa.i].t, level: Aa.p, stop: O.p,
      note: (st === 'triggered' ? 'تفعّل التسلسل. ' : inZone ? 'السعر في منطقة التصحيح B. ' : 'تصحيح B تم، يتفعل بكسر A. ') + 'الأهداف ' + fmt(t1) + ' ثم ' + fmt(t2),
      draw:{ lines:[line(O.i,O.p,Aa.i,Aa.p), line(Aa.i,Aa.p,bi,B), line(Aa.i,Aa.p,n-1,Aa.p,true)], points:[{i:O.i,p:O.p,label:'0'},{i:Aa.i,p:Aa.p,label:'A'},{i:bi,p:B,label:'B'}],
        zones:[{ i1:Aa.i, i2:n-1, top, bot, label:'50 - 66.7%' }] } });
    return;
  }
}

/* ---------- الدايفرجنس ---------- */
function divergence(c, ctx, add) {
  const n = c.length, R = ctx.rsi;
  for (const dir of [1, -1]) {
    const P = dir > 0 ? ctx.p3.L : ctx.p3.H;
    if (P.length < 2) continue;
    const b = P[P.length-1];
    if (n - 1 - b.i > 8) continue;
    for (let k = P.length - 2; k >= 0 && k >= P.length - 4; k--) {
      const a = P[k], gap = b.i - a.i;
      if (gap < 5 || gap > 60) continue;
      const dp = (b.p - a.p) * dir, dr = (R[b.i] - R[a.i]) * dir;
      const regular = dp < 0 && dr > 3 && (dir > 0 ? R[a.i] < 40 : R[a.i] > 60);
      const hidden = dp > 0 && dr < -5 && (dir > 0 ? R[b.i] < 45 : R[b.i] > 55);
      if (!regular && !hidden) continue;
      let between = dir > 0 ? -Infinity : Infinity;
      for (let i = a.i; i <= b.i; i++) between = dir > 0 ? Math.max(between, c[i].h) : Math.min(between, c[i].l);
      if (firstBreak(c, b.i + 1, b.p, dir < 0) >= 0) continue;
      const brk = firstBreak(c, b.i + 1, between, dir > 0), st = stateOf(c, brk); if (!st) continue;
      add({ school:'div', id: regular ? 'reg' : 'hid', name: regular ? 'دايفرجنس عادي' : 'دايفرجنس مخفي', dir, state: st, key: c[b.i].t, level: between, stop: b.p,
        note: 'على RSI' + (st === 'ready' ? '، يتأكد بإقفال ' + (dir>0?'فوق ':'تحت ') + fmt(between) : '، تأكد'),
        draw:{ lines:[line(a.i,a.p,b.i,b.p)], points:[a,b], rsi:{ i1:a.i, v1:R[a.i], i2:b.i, v2:R[b.i] } } });
      break;
    }
  }
}

/* ---------- الكلاسيكي ---------- */
function classic(c, ctx, add) {
  const n = c.length, last = c[n-1], A = ctx.atr, { H, L } = ctx.p3, z = ctx.z3;
  const push = (id, name, dir, levelFn, from, key, stop, draw, what) => {
    const b = firstBreak(c, from, levelFn, dir > 0), st = stateOf(c, b); if (!st) return false;
    const lv = levelFn(n-1);
    if (st === 'ready' && Math.abs(last.c - lv) > 2.5 * A) return false;
    add({ school:'classic', id, name, dir, state: st, key, level: lv, stop,
      note: st === 'ready' ? (what || 'يتفعل') + ': إقفال ' + (dir>0?'فوق ':'تحت ') + fmt(lv) : 'تفعّل: كسر ' + (dir>0?'لفوق':'لتحت'), draw });
    return true;
  };
  /* قمم/قيعان مزدوجة وثلاثية */
  for (const dir of [1, -1]) {
    const P = dir > 0 ? L : H; if (P.length < 2) continue;
    const eq = (x, y) => Math.abs(x.p - y.p) < .6 * A;
    const p2 = P[P.length-1], p1 = P[P.length-2], p0 = P[P.length-3];
    if (!eq(p1,p2) || p2.i - p1.i < 8 || n - p2.i > 30) continue;
    const triple = p0 && eq(p0,p1) && p1.i - p0.i >= 8, first = triple ? p0 : p1;
    const seg = c.slice(first.i, p2.i+1), neck = dir>0 ? Math.max(...seg.map(x=>x.h)) : Math.min(...seg.map(x=>x.l));
    if (Math.abs(neck - p2.p) < 2.5 * A) continue;
    const ext = dir>0 ? Math.min(...seg.map(x=>x.l)) : Math.max(...seg.map(x=>x.h));
    if (Math.abs(ext - p2.p) > .8 * A || firstBreak(c, p2.i+1, ext, dir<0) >= 0) continue;
    const name = dir>0 ? (triple?'قاع ثلاثي':'قاع مزدوج') : (triple?'قمة ثلاثية':'قمة مزدوجة');
    push((dir>0?'bot':'top')+(triple?3:2), name, dir, () => neck, p2.i+1, c[p2.i].t, p2.p,
      { lines:[line(first.i,neck,n-1,neck,true)], points: triple?[p0,p1,p2]:[p1,p2] });
  }
  /* رأس وكتفين */
  if (z.length >= 5) for (let k = z.length - 5; k >= Math.max(0, z.length - 7); k--) {
    const [s1,n1,hd,n2,s2] = z.slice(k, k+5), dir = s1.t === 'H' ? -1 : 1;
    const out = (a, b) => (b.p - a.p) * dir < 0; // الرأس أبعد من الكتف
    if (!(out(s1,hd) && out(s2,hd)) || Math.abs(hd.p - s1.p) < A || Math.abs(hd.p - s2.p) < A || Math.abs(s1.p - s2.p) > 1.5*A || n - s2.i > 30) continue;
    if (firstBreak(c, s2.i+1, hd.p, dir<0) >= 0) continue;
    if (push(dir<0?'hs':'ihs', dir<0?'رأس وكتفين سلبي':'رأس وكتفين إيجابي', dir, i => at(n1,n2,i), s2.i+1, c[hd.i].t, s2.p,
      { lines:[line(n1.i,n1.p,n-1,at(n1,n2,n-1),true), line(s1.i,s1.p,n1.i,n1.p), line(n1.i,n1.p,hd.i,hd.p), line(hd.i,hd.p,n2.i,n2.p), line(n2.i,n2.p,s2.i,s2.p)], points:[s1,hd,s2] })) break;
  }
  /* الأوتاد والمثلثات والقنوات والمستطيل */
  const hs = H.slice(-3), ls = L.slice(-3);
  if (hs.length >= 2 && ls.length >= 2) {
    const h1 = hs[0], h2 = hs[hs.length-1], l1 = ls[0], l2 = ls[ls.length-1];
    const start = Math.min(h1.i, l1.i), end = Math.max(h2.i, l2.i);
    const fitted = (arr, a, b) => arr.every(p => Math.abs(p.p - at(a,b,p.i)) < .7 * A);
    if (h2.i - h1.i >= 10 && l2.i - l1.i >= 10 && n - end < 25 && fitted(hs,h1,h2) && fitted(ls,l1,l2)) {
      const sh = (h2.p - h1.p)/(h2.i - h1.i)/A, sl = (l2.p - l1.p)/(l2.i - l1.i)/A, F = .03;
      const w0 = at(h1,h2,start) - at(l1,l2,start), w1 = at(h1,h2,n-1) - at(l1,l2,n-1);
      const narrow = w1 > 0 && w1 < w0 * .75, parallel = Math.abs(w1 - w0) < w0 * .25;
      let kind = null;
      if (narrow && sh < -F && sl < -F/3) kind = ['fwedge','وتد هابط',[1]];
      else if (narrow && sl > F && sh > F/3) kind = ['rwedge','وتد صاعد',[-1]];
      else if (narrow && Math.abs(sh) <= F && sl > F) kind = ['atri','مثلث صاعد',[1]];
      else if (narrow && Math.abs(sl) <= F && sh < -F) kind = ['dtri','مثلث هابط',[-1]];
      else if (narrow && sh < -F && sl > F) kind = ['stri','مثلث متماثل',[1,-1]];
      else if (parallel && Math.abs(sh) <= F && Math.abs(sl) <= F) kind = ['rect','مستطيل',[1,-1]];
      else if (parallel && sh > F && sl > F) kind = ['upch','قناة صاعدة',[-1]];
      else if (parallel && sh < -F && sl < -F) kind = ['dnch','قناة هابطة',[1]];
      if (kind && w0 > 2*A) {
        const lines = [line(start,at(h1,h2,start),n-1,at(h1,h2,n-1)), line(start,at(l1,l2,start),n-1,at(l1,l2,n-1))];
        for (const dir of kind[2]) {
          const [a,b] = dir>0 ? [h1,h2] : [l1,l2], other = dir>0 ? l2 : h2;
          if (push(kind[0], kind[1], dir, i => at(a,b,i), end+1, c[start].t, other.p, { lines, points:[...hs,...ls] })) break;
        }
      }
    }
  }
  /* العلم والراية */
  for (let len = 8; len <= 20; len += 4) {
    const s = n - 1 - len; if (s < 14) break;
    const pole = c[s].c - c[s-10].c, dir = Math.sign(pole);
    if (Math.abs(pole) < 5*A) continue;
    const body = c.slice(s, n-1), hi = Math.max(...body.map(x=>x.h)), lo = Math.min(...body.map(x=>x.l));
    if (hi - lo > Math.abs(pole)*.5 || (dir>0 ? hi > c[s].h + A : lo < c[s].l - A)) continue;
    const half = body.length >> 1, rng = a => Math.max(...a.map(x=>x.h)) - Math.min(...a.map(x=>x.l));
    const pennant = rng(body.slice(half)) < rng(body.slice(0,half))*.65, lv = dir>0?hi:lo;
    push(pennant?'pennant':'flag', pennant?'راية':'علم', dir, () => lv, n-1, c[s].t, dir>0?lo:hi,
      { lines:[line(s-10,c[s-10].c,s,c[s].c), line(s,hi,n-1,hi,true), line(s,lo,n-1,lo,true)] });
    break;
  }
  /* كسر دعم/مقاومة + رجوع بعد الكسر */
  for (const dir of [1,-1]) {
    const P = dir>0 ? H : L;
    for (let k = P.length-1; k >= 0 && k > P.length-8; k--) {
      const s = P[k], cl = P.filter(q => Math.abs(q.p - s.p) < .5*A && n - q.i < 150);
      if (cl.length < 2) continue;
      const lv = s.p, b = firstBreak(c, s.i+1, lv, dir>0); if (b < 0) continue;
      const draw = { lines:[line(cl[0].i,lv,n-1,lv,true)], points: cl };
      const age = n-1-b;
      if (age < FRESH) { add({ school:'classic', id:'sr', name: dir>0?'كسر مقاومة':'كسر دعم', dir, state:'triggered', key:c[s.i].t, level:lv, stop: dir>0?lv-A:lv+A, note:'أقفل ' + (dir>0?'فوق ':'تحت ') + fmt(lv), draw }); break; }
      if (age < 30 && (dir>0 ? last.l <= lv + .3*A && last.c > lv : last.h >= lv - .3*A && last.c < lv)) {
        add({ school:'classic', id:'retest', name:'رجوع بعد الكسر', dir, state:'triggered', key:c[s.i].t, level:lv, stop: dir>0?lv-A:lv+A, note:'رجع يختبر المستوى ' + fmt(lv), draw }); break; }
    }
  }
  /* كسر ترند */
  for (const dir of [1,-1]) {
    const P = dir>0 ? H : L; if (P.length < 2) continue;
    const a = P[P.length-2], b = P[P.length-1];
    if ((b.p - a.p)*dir >= -A || b.i - a.i < 10) continue;
    const brk = firstBreak(c, b.i+1, i => at(a,b,i), dir>0);
    if (brk >= 0 && n-1-brk < FRESH) add({ school:'classic', id:'trend', name:'كسر ترند', dir, state:'triggered', key:c[b.i].t, level: at(a,b,brk), stop: dir>0 ? Math.min(...c.slice(b.i).map(x=>x.l)) : Math.max(...c.slice(b.i).map(x=>x.h)),
      note:'كسر خط الترند ' + (dir>0?'لفوق':'لتحت'), draw:{ lines:[line(a.i,a.p,n-1,at(a,b,n-1))], points:[a,b] } });
  }
  /* تقاطع متوسطات 20/50 */
  const ema = m => { const k = 2/(m+1); let e = c[0].c; return c.map(x => e = x.c*k + e*(1-k)); };
  const f = ema(20), s = ema(50);
  for (let i = n-1; i > n-1-FRESH; i--) if ((f[i]-s[i]) * (f[i-1]-s[i-1]) < 0) {
    const dir = f[i] > s[i] ? 1 : -1;
    add({ school:'classic', id:'ema', name:'تقاطع متوسطات', dir, state:'triggered', key:c[i].t, level:c[i].c, stop: s[i] - dir*A, note:'EMA20 قطع EMA50 ' + (dir>0?'لفوق':'لتحت'), draw:{ curves:[f,s] } });
    break;
  }
}

/* ---------- أدوات الفوليوم ---------- */
const avgVol = (c, i, n = 20) => { const a = c.slice(Math.max(0, i - n), i); return a.reduce((s, x) => s + x.v, 0) / (a.length || 1); };

/* ---------- Wyckoff: نطاق تداول وأحداثه ---------- */
function wyckoff(c, ctx, add) {
  const n = c.length, A = ctx.atr, last = c[n-1];
  for (let len = 80; len >= 40; len -= 20) {
    const from = n - len - 12; if (from < 30) continue;
    const base = c.slice(from, n - 12); // النطاق يُحسب بدون آخر 12 شمعة حتى تظهر الأحداث خارجه
    const hi = Math.max(...base.map(x => x.h)), lo = Math.min(...base.map(x => x.l)), H = hi - lo;
    if (H > 9 * A || H < 3 * A) continue;
    const touch = (arr, f) => arr.reduce((k, x, i) => f(x) && (i === 0 || !f(arr[i-1])) ? k + 1 : k, 0);
    if (touch(base, x => x.h > hi - H * .2) < 2 || touch(base, x => x.l < lo + H * .2) < 2) continue;
    const before = (c[from].c - c[from-30].c) / A;
    if (Math.abs(before) < 3) continue; // لازم اتجاه واضح قبل النطاق
    const dir = before < 0 ? 1 : -1, phase = dir > 0 ? 'تجميع' : 'تصريف';
    const edge = dir > 0 ? lo : hi, far = dir > 0 ? hi : lo;
    const draw = i => ({ vol: true, zones: [{ i1: from, i2: n-1, top: hi, bot: lo, label: 'نطاق ' + phase }], points: [{ i, p: dir > 0 ? c[i].l : c[i].h }] });
    const tag = 'مرحلة ' + phase + ' محتملة';
    const emit = (id, name, d, state, i, level, stop, note, mark) => add({ school:'wyckoff', id, name, dir: d, state, key: c[i].t, level, stop, note, tag, draw: mark });
    /* كسر النطاق مع فوليوم: SOS / SOW ثم LPS / LPSY */
    const b = firstBreak(c, n - 12, far, dir > 0);
    if (b >= 0) {
      if ((last.c - far) * dir < -.3 * A) return;
      if (n-1-b < FRESH && c[b].v > 1.3 * avgVol(c, b))
        emit(dir > 0 ? 'sos' : 'sow', dir > 0 ? 'علامة قوة SOS' : 'علامة ضعف SOW', dir, 'triggered', b, far, (hi+lo)/2, 'خرج من النطاق بفوليوم عالي', draw(b));
      else if (n-1-b >= 2 && (dir > 0 ? last.l <= far + .4*A : last.h >= far - .4*A))
        emit(dir > 0 ? 'lps' : 'lpsy', dir > 0 ? 'آخر نقطة دعم LPS' : 'آخر نقطة عرض LPSY', dir, 'triggered', b, far, far - dir*A, 'رجع يختبر حد النطاق بعد الخروج', draw(n-1));
      return;
    }
    /* Spring / Upthrust: خرج من الطرف ورجع أقفل جوّا */
    for (let i = n - 1; i >= n - 10; i--) {
      const poke = dir > 0 ? c[i].l < lo - .1*A && c[i].c > lo : c[i].h > hi + .1*A && c[i].c < hi;
      if (!poke) continue;
      const ext = dir > 0 ? c[i].l : c[i].h, trig = dir > 0 ? c[i].h : c[i].l;
      if (firstBreak(c, i + 1, ext, dir < 0) >= 0) break;
      const brk = firstBreak(c, i + 1, trig, dir > 0), st = stateOf(c, brk); if (!st) break;
      emit(dir > 0 ? 'spring' : 'utad', dir > 0 ? 'سبرنج Spring' : 'أبثرست UTAD', dir, st, i, trig, ext,
        st === 'ready' ? 'يتأكد بإقفال ' + (dir > 0 ? 'فوق ' : 'تحت ') + fmt(trig) : 'تأكد الرجوع للنطاق، الطرف المقابل ' + fmt(far), draw(i));
      return;
    }
    /* السعر داخل النطاق وقريب من الطرف الثاني: ينتظر الخروج */
    if (Math.abs(last.c - far) < A && (last.c - edge) * dir > 0) {
      emit('range', dir > 0 ? 'نطاق تجميع' : 'نطاق تصريف', dir, 'ready', from, far, edge, 'يتفعل بإقفال ' + (dir > 0 ? 'فوق ' : 'تحت ') + fmt(far) + ' بفوليوم', draw(n-1));
      return;
    }
  }
}

/* ---------- VSA: الفوليوم مع مدى الشمعة ومكان الإقفال ---------- */
function vsa(c, ctx, add) {
  const n = c.length, A = ctx.atr, done = new Set();
  for (let i = n - 1; i >= n - FRESH - 1; i--) {
    const x = c[i], av = avgVol(c, i); if (!av) continue;
    const v = x.v / av, spread = (x.h - x.l) / A, pos = (x.c - x.l) / (x.h - x.l || 1e-12);
    const down = x.c < c[i-1].c, up = x.c > c[i-1].c, trend = (c[i-1].c - c[i-10].c) / A;
    const lowVol = x.v < c[i-1].v && x.v < c[i-2].v && v < .8;
    const top20 = Math.max(...c.slice(i-20, i).map(k => k.h)), bot20 = Math.min(...c.slice(i-20, i).map(k => k.l));
    const found = [];
    if (down && trend < -2 && v > 2.2 && spread > 1.6 && pos > .35) found.push(['sc', 'ذروة بيع', 1]);
    else if (down && trend < -1.5 && v > 1.7 && pos > .5) found.push(['stopv', 'فوليوم إيقاف', 1]);
    if (up && trend > 2 && v > 2.2 && spread > 1.6 && pos < .65) found.push(['bc', 'ذروة شراء', -1]);
    if (x.h > top20 && x.c < top20 && pos < .3 && v > 1.3 && spread > 1) found.push(['ut', 'أبثرست', -1]);
    if (x.l < bot20 && x.c > bot20 && pos > .7 && v > 1.3 && spread > 1) found.push(['shake', 'هزّة Shakeout', 1]);
    if (up && trend < -1 && spread < .7 && lowVol && pos < .6) found.push(['nd', 'لا طلب No Demand', -1]);
    if (down && trend > 1 && spread < .7 && lowVol && pos > .4) found.push(['ns', 'لا عرض No Supply', 1]);
    if (v > 2 && spread < .6 && Math.abs(trend) > 2) found.push(['effort', 'جهد بلا نتيجة', trend > 0 ? -1 : 1]);
    for (const [id, name, dir] of found) {
      if (done.has(id)) continue;
      const trig = dir > 0 ? x.h : x.l, stop = dir > 0 ? x.l : x.h;
      if (firstBreak(c, i + 1, stop, dir < 0) >= 0) continue;
      const brk = firstBreak(c, i + 1, trig, dir > 0), st = stateOf(c, brk); if (!st) continue;
      done.add(id);
      add({ school:'vsa', id, name, dir, state: st, key: x.t, level: trig, stop, tag: 'فوليوم الشمعة ×' + v.toFixed(1) + ' من المتوسط',
        note: st === 'ready' ? 'يتأكد بإقفال ' + (dir > 0 ? 'فوق ' : 'تحت ') + fmt(trig) : 'تأكدت الإشارة', draw: { vol: true, zones: [{ i1: i, i2: n-1, top: x.h, bot: x.l, label: name }] } });
    }
  }
}

/* ---------- CRT: شمعة المدى، ثم سحب طرف والإقفال داخل المدى ---------- */
function crt(c, ctx, add) {
  const n = c.length, A = ctx.atr;
  for (const dir of [1, -1]) for (let i = n - 1; i >= n - FRESH - 1; i--) {
    const r = c[i-1], s = c[i]; // r شمعة المدى، s شمعة السحب
    if (r.h - r.l < A) continue;
    const swept = dir > 0 ? s.l < r.l && s.h < r.h : s.h > r.h && s.l > r.l;
    if (!swept || s.c <= r.l || s.c >= r.h) continue;
    const trig = dir > 0 ? s.h : s.l, stop = dir > 0 ? s.l : s.h, target = dir > 0 ? r.h : r.l;
    if (firstBreak(c, i + 1, stop, dir < 0) >= 0) continue;
    if (c.slice(i + 1).some(k => dir > 0 ? k.h >= target : k.l <= target)) continue; // وصل الهدف
    const brk = firstBreak(c, i + 1, trig, dir > 0), st = stateOf(c, brk); if (!st) continue;
    add({ school:'crt', id:'crt', name: dir > 0 ? 'CRT صاعد' : 'CRT هابط', dir, state: st, key: s.t, level: trig, stop,
      note: (st === 'ready' ? 'يتأكد بإقفال ' + (dir > 0 ? 'فوق ' : 'تحت ') + fmt(trig) : 'تأكد') + '. الهدف طرف المدى ' + fmt(target),
      draw: { lines: [line(i-1, r.h, n-1, r.h, true), line(i-1, r.l, n-1, r.l, true)], points: [{ i, p: stop }], zones: [{ i1: i-1, i2: i-1, top: r.h, bot: r.l, label: 'شمعة المدى' }] } });
    break;
  }
}

/* ---------- التحليل الموجي (إليوت، قراءة آلية مبسّطة) ---------- */
function elliott(c, ctx, add) {
  const n = c.length, A = ctx.atr, last = c[n-1], done = new Set();
  const marks = (P, labels) => ({ lines: P.slice(1).map((p, i) => line(P[i].i, P[i].p, p.i, p.p)), points: P.map((p, i) => ({ i: p.i, p: p.p, label: labels[i] })) });
  const emit = (id, name, dir, P, level, stop, note) => {
    if (done.has(id)) return;
    const end = P[P.length-1];
    if (n - 1 - end.i > 40 || firstBreak(c, end.i + 1, stop, dir < 0) >= 0) return;
    const brk = firstBreak(c, end.i + 1, level, dir > 0), st = stateOf(c, brk);
    if (!st || (st === 'ready' && Math.abs(last.c - level) > 5 * A)) return;
    done.add(id);
    const draw = marks(P, ['0','1','2','3','4','5']); draw.lines.push(line(end.i, level, n-1, level, true));
    add({ school:'elliott', id, name, dir, state: st, key: c[end.i].t, level, stop, tag: 'عدّ موجي محتمل', draw,
      note: (st === 'ready' ? 'يتأكد بإقفال ' + (dir > 0 ? 'فوق ' : 'تحت ') + fmt(level) : 'تأكد') + '. ' + note });
  };
  for (const z of [ctx.z5, ctx.z3]) for (const back of [0, 1]) {
    const Z = z.slice(0, z.length - back);
    /* خمس موجات مكتملة أو أربع أو موجتين */
    for (const count of [5, 4, 2]) {
      const P = Z.slice(-(count + 1)); if (P.length < count + 1) continue;
      const dir = P[0].t === 'L' ? 1 : -1, v = P.map(p => (p.p - P[0].p) * dir), w1 = v[1];
      if (w1 < 3 * A) continue;
      const r2 = (v[1] - v[2]) / w1; if (r2 < .382 || r2 > .886 || v[2] <= 0) continue;
      if (count === 2) { emit('w3', 'بداية الموجة 3', dir, P, P[1].p, P[0].p, 'هدف تقديري ' + fmt(P[2].p + dir * w1 * 1.618)); continue; }
      const w3 = v[3] - v[2]; if (v[3] <= v[1] || w3 < w1) continue;
      const r4 = (v[3] - v[4]) / w3; if (r4 < .2 || r4 > .618 || v[4] <= v[1]) continue;
      if (count === 4) { emit('w5', 'بداية الموجة 5', dir, P, P[3].p, P[1].p, 'هدف تقديري ' + fmt(P[4].p + dir * w1)); continue; }
      const w5 = v[5] - v[4]; if (v[5] <= v[3] || (w3 < w1 && w3 < w5)) continue;
      emit('abc', 'تصحيح ABC بعد 5 موجات', -dir, P, P[4].p, P[5].p, 'هدف تقديري ' + fmt(P[5].p - dir * v[5] * .5));
    }
  }
}

/* ---------- تجميع الحيتان: تقدير من تداولات المنصة، مو تتبع محافظ ---------- */
function whale(c, ctx, add) {
  const n = c.length, A = ctx.atr, W = 20;
  if (n < 140 || !c[n-1].n) return;
  const recent = c.slice(-W), base = c.slice(-W - 100, -W);
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const share = a => sum(a, x => x.tb) / (sum(a, x => x.v) || 1);          // حصة الشراء بأمر سوق
  const size = a => sum(a, x => x.v) / (sum(a, x => x.n) || 1);             // متوسط حجم الصفقة
  const buy = share(recent), shift = buy - share(base), big = size(recent) / (size(base) || 1);
  const move = (c[n-1].c - c[n-W-1].c) / A;
  const prior = c.slice(-W, -FRESH), hi = Math.max(...prior.map(x => x.h)), lo = Math.min(...prior.map(x => x.l));
  for (const dir of [1, -1]) {
    if (!((buy - .5) * dir > .02 && shift * dir > .03 && big > 1.25 && move * dir < 3)) continue;
    const level = dir > 0 ? hi : lo, stop = dir > 0 ? lo : hi;
    const brk = firstBreak(c, n - FRESH, level, dir > 0), st = stateOf(c, brk); if (!st) continue;
    add({ school:'whale', id: dir > 0 ? 'acc' : 'dist', name: dir > 0 ? 'تجميع محتمل' : 'تصريف محتمل', dir, state: st, level, stop,
      key: c[n-1].t - (c[n-1].t % ((c[n-1].t - c[n-2].t) * W)), // تنبيه واحد لكل 20 شمعة
      score: Math.abs(shift) * 100 * big,
      tag: (dir > 0 ? 'شراء' : 'بيع') + ' بأمر سوق ' + Math.round((dir > 0 ? buy : 1 - buy) * 100) + '% • حجم الصفقة ×' + big.toFixed(1),
      note: st === 'ready' ? 'السعر لسا ما خرج. يتأكد بإقفال ' + (dir > 0 ? 'فوق ' : 'تحت ') + fmt(level) : 'خرج السعر من نطاق آخر 20 شمعة',
      draw: { vol: true, zones: [{ i1: n - W, i2: n - 1, top: hi, bot: lo, label: dir > 0 ? 'تجميع' : 'تصريف' }] } });
  }
}

/* ---------- الشموع ---------- */
function candles(c, ctx, add) {
  const n = c.length, A = ctx.atr, a = c[n-3], b = c[n-2], d = c[n-1];
  const body = x => Math.abs(x.c-x.o), up = x => x.c > x.o, rng = x => x.h - x.l || 1e-12;
  const trend = (c[n-4].c - c[n-12].c) / A; // اتجاه ما قبل النمط
  const emit = (school, id, name, dir, from) => {
    const s = c.slice(from);
    add({ school, id, name, dir, state:'triggered', key:d.t, level:d.c, stop: dir>0 ? Math.min(...s.map(x=>x.l)) : Math.max(...s.map(x=>x.h)),
      note:'على آخر شمعة مقفلة', draw:{ zones:[{ i1:from, i2:n-1, top:Math.max(...s.map(x=>x.h)), bot:Math.min(...s.map(x=>x.l)), label:name }] } });
  };
  for (const dir of [1,-1]) {
    const own = x => dir>0 ? up(x) : !up(x), against = trend*dir < -1.5;
    if (against) {
      if (own(d) && !own(b) && body(d) > body(b) && body(d) > .6*A && (d.c-b.o)*dir >= 0 && (b.c-d.o)*dir >= 0) emit('rev','engulf','ابتلاع',dir,n-2);
      const tail = dir>0 ? Math.min(d.o,d.c)-d.l : d.h-Math.max(d.o,d.c), head = rng(d)-tail-body(d);
      if (tail > 2*body(d) && tail > .6*rng(d) && head < .15*rng(d) && rng(d) > .8*A) emit('rev','pin', dir>0?'مطرقة':'شهاب', dir, n-1);
      if (!own(a) && body(a) > .7*A && body(b) < .35*body(a) && own(d) && (d.c - (a.o+a.c)/2)*dir > 0) emit('rev','star', dir>0?'نجمة الصباح':'نجمة المساء', dir, n-3);
    }
    if (trend*dir > 1) {
      if (own(d) && body(d) > .85*rng(d) && body(d) > 1.5*A) emit('cont','maru','ماروبوزو',dir,n-1);
      const f = c[n-5], mid = [c[n-4], a, b];
      if (own(f) && body(f) > .9*A && mid.every(x => body(x) < .6*body(f) && x.h <= f.h + .2*A && x.l >= f.l - .2*A) && own(d) && (d.c - f.c)*dir > 0) emit('cont','three', dir>0?'الثلاث الصاعدة':'الثلاث الهابطة', dir, n-5);
      if (b.h < a.h && b.l > a.l && own(d) && (dir>0 ? d.c > a.h : d.c < a.l)) emit('cont','inside','كسر الشمعة الداخلية',dir,n-3);
    }
  }
}

function analyze(c) {
  if (!c || c.length < 80) return [];
  const p3 = pivots(c, 3), p5 = pivots(c, 5);
  const ctx = { atr: atr(c), rsi: rsi(c), p3, z3: zigzag(p3), z5: zigzag(p5) };
  if (!ctx.atr) return [];
  const out = [];
  const vols = c.slice(-21, -1).map(x => x.v), avg = vols.reduce((a,b)=>a+b,0) / vols.length;
  const vx = avg ? c[c.length-1].v / avg : 0;
  const add = s => { if ((s.stop - s.level) * s.dir >= 0) s.stop = s.level - s.dir * ctx.atr; if (s.state === 'triggered' && vx >= 2) s.vol = +vx.toFixed(1); out.push(s); };
  for (const f of [ict, harmonic, sk, divergence, classic, wyckoff, vsa, crt, elliott, whale, candles]) f(c, ctx, add);
  return out;
}

/* ---------- البيانات ---------- */
async function getJSON(url, tries = 3) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
      if (i >= tries - 1 || (r.status !== 429 && r.status < 500)) throw new Error('HTTP ' + r.status);
    } catch (e) { if (i >= tries - 1 || /HTTP 4(?!29)/.test(e.message)) throw e; }
    await new Promise(r => setTimeout(r, 800 * (i + 1)));
  }
}
const SKIP = /^(USDC|FDUSD|TUSD|USDP|DAI|BUSD|USD1|USDE|XUSD|RLUSD|BFUSD|EUR|EURI|GBP|AEUR|WBTC|WBETH|BNSOL)USDT$|(UP|DOWN|BULL|BEAR)USDT$/;
async function topSymbols(limit) {
  const t = await getJSON(API + '/ticker/24hr');
  const list = t.filter(x => x.symbol.endsWith('USDT') && (!SKIP.test(x.symbol) || x.symbol === 'JUPUSDT') && +x.count > 0)
    .sort((a,b) => +b.quoteVolume - +a.quoteVolume).slice(0, limit).map(x => x.symbol);
  if (!list.includes('PAXGUSDT')) list.push('PAXGUSDT'); // الذهب المرمّز
  return list;
}
async function klines(symbol, tf) {
  const k = await getJSON(`${API}/klines?symbol=${encodeURIComponent(symbol)}&interval=${tf}&limit=300`), now = Date.now();
  return k.filter(x => x[6] < now).map(x => ({ t:x[0], o:+x[1], h:+x[2], l:+x[3], c:+x[4], v:+x[5], n:+x[8], tb:+x[9] }));
}
async function scan(symbols, tfs, onProgress, source = klines) {
  const jobs = symbols.flatMap(s => tfs.map(tf => [s, tf])), results = []; let done = 0, failed = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let j; (j = jobs.shift()); ) {
      const [symbol, tf] = j;
      try {
        const c = await source(symbol, tf);
        /* عملة متوقفة عن التداول: آخر شمعة قديمة */
        const span = { '15m':9e5, '1h':36e5, '4h':144e5, '1d':864e5, '1w':6048e5 }[tf];
        if (c.length && Date.now() - c[c.length-1].t < span * 3)
          for (const s of analyze(c)) results.push({ ...s, symbol, coin: symbol.replace(/USDT$/,''), tf, close: c[c.length-1].c, candles: c.slice(-200), offset: Math.max(0, c.length - 200) });
      } catch (e) { failed++; }
      done++; onProgress && onProgress(done, done + jobs.length, failed);
    }
  }));
  /* توافق الفريمات وعدد النماذج المتجمعة بنفس الاتجاه */
  const m = new Map();
  for (const r of results) { const k = r.symbol + r.dir; if (!m.has(k)) m.set(k, { tfs:new Set(), n:0 }); const v = m.get(k); v.tfs.add(r.tf); v.n++; }
  for (const r of results) { const v = m.get(r.symbol + r.dir); r.agree = [...v.tfs]; r.cluster = v.n; }
  results.sort((a,b) => b.agree.length - a.agree.length || b.cluster - a.cluster || a.symbol.localeCompare(b.symbol));
  return { results, total: done, failed };
}

/* ---------- تلغرام ---------- */
async function tg(token, method, params) {
  /* للمجموعات ذات الأقسام: chat_id بصيغة -100xxxx/رقم القسم */
  const to = /^(-?\d+)\/(\d+)$/.exec(String(params?.chat_id ?? '').trim());
  if (to) params = { ...params, chat_id: to[1], message_thread_id: to[2] };
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method:'POST', body: new URLSearchParams(params || {}) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.description || 'HTTP ' + r.status);
  return j.result;
}
const sigId = s => [s.symbol, s.tf, s.school, s.id, s.dir, s.state, s.key].join('|');
/* cfg: {schools:[], tfs:[], coins:'all'|[...]} قائمة مدارس فاضية = الكل ما عدا الشموع */
function matches(s, cfg) {
  const sch = cfg.schools && cfg.schools.length ? cfg.schools : ['ict','harm','sk','div','classic','wyckoff','vsa','crt','elliott','whale'];
  return sch.includes(s.school) && (!cfg.tfs || !cfg.tfs.length || cfg.tfs.includes(s.tf)) && (!Array.isArray(cfg.coins) || cfg.coins.includes(s.symbol));
}
const oneLine = s => `${s.dir>0?'🟢':'🔴'} ${s.coin} | ${TFS[s.tf]} | ${SCHOOLS[s.school]}: ${s.name}\n${s.note}${s.vol?' (فوليوم ×'+s.vol+')':''}\nالإقفال ${fmt(s.close)} • الإلغاء ${fmt(s.stop)}`;
function chunk(head, items) {
  const out = []; let cur = head;
  for (const it of items) { if ((cur + '\n\n' + it).length > 3800) { out.push(cur); cur = head; } cur += '\n\n' + it; }
  out.push(cur); return out;
}
const alertMessages = list => chunk(`📡 ${list.length} تنبيه جديد (معلومات وليست نصيحة مالية)`, list.slice(0, 25).map(oneLine))
  .concat(list.length > 25 ? [`وفي ${list.length-25} تنبيه زيادة، افتح الموقع أو ضيّق الإعدادات.`] : []);
function summaryMessages(list) {
  const top = [], seen = new Set();
  for (const s of list) { const k = s.symbol + s.dir; if (!seen.has(k)) { seen.add(k); top.push(s); } if (top.length >= 12) break; }
  return chunk(`🗒 ملخص الرادار: ${list.length} إشارة\nأكثر العملات تجمعاً:`, top.map(s =>
    `${s.dir>0?'🟢':'🔴'} ${s.coin}: ${s.cluster} نماذج على ${s.agree.map(t=>TFS[t]).join('، ')}\nمثال: ${s.name} (${TFS[s.tf]})`));
}

g.Radar = { SCHOOLS, TFS, fmt, analyze, scan, topSymbols, klines, rsi, tg, sigId, matches, alertMessages, summaryMessages };
})(typeof globalThis !== 'undefined' ? globalThis : this);
