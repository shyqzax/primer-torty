// Цена и описание торта. Здесь нет работы со страницей, всё проверяется тестами.
const NB = '\u00a0';
const rub = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, NB) + NB + '₽';
/** 1.3 → «1,3 кг», 0.7 бенто → «700 г» */
const kg = (w) => String(w).replace('.', ',') + NB + 'кг';

/** Все начинки по id: обычные и только для бенто */
function fillingsById(shop) {
  const all = {};
  for (const f of [...shop.fillings, ...shop.bentoOnly]) all[f.id] = f;
  return all;
}
/** Начинки, которые можно выбрать: для торта — fillings, для бенто — bentoFillings */
function fillingList(kind, shop) {
  if (kind !== 'bento') return shop.fillings;
  const all = fillingsById(shop);
  return shop.bentoFillings.map((id) => all[id]).filter(Boolean);
}

/** Надпись: без переводов строк и лишних пробелов, не длиннее textMax символов */
function cleanText(s, shop) {
  const t = String(s || '').replace(/\s+/g, ' ').trimStart();
  return Array.from(t).slice(0, shop.textMax).join('').trimEnd();
}

/**
 * Выбор гостя приводится в порядок: неизвестное заменяется значением по умолчанию.
 * @returns {{kind:'cake'|'bento', weight:number, base:string, fill:string, text:string}}
 */
function normalize(o, shop) {
  const s = shop.start;
  const kind = o && o.kind === 'bento' ? 'bento' : 'cake';
  const weight = kind === 'bento' ? shop.bento.weight / 1000 : (shop.weights.includes(Number(o && o.weight)) ? Number(o.weight) : s.weight);
  const base = shop.bases.some((b) => b.id === (o && o.base)) ? o.base : s.base;
  const list = fillingList(kind, shop);
  const fill = list.some((f) => f.id === (o && o.fill)) ? o.fill : (list.some((f) => f.id === s.fill) ? s.fill : list[0].id);
  const text = cleanText(o && o.text, shop);
  return { kind, weight, base, fill, text };
}

/** Цена: торт — за кг, бенто — своя цена. Только цены кондитерской, без доставки и оформления. */
function price(o, shop) {
  const c = normalize(o, shop);
  if (c.kind === 'bento') return shop.bento.price;
  return Math.round(c.weight * shop.pricePerKg);
}

/** «Торт 1,5 кг» или «Бенто-торт 700 г» */
function whatText(c, shop) {
  return c.kind === 'bento' ? `Бенто-торт ${shop.bento.weight}${NB}г` : `Торт ${kg(c.weight)}`;
}
/** Короткая подпись под ценой: «1,5 кг · красный бархат, клубника» */
function shortText(c, shop) {
  const b = shop.bases.find((x) => x.id === c.base), f = fillingsById(shop)[c.fill];
  const w = c.kind === 'bento' ? `бенто ${shop.bento.weight}${NB}г` : kg(c.weight);
  return `${w} · ${b.name.toLowerCase()}, ${f.id === 'none' ? 'без начинки' : f.name.toLowerCase()}`;
}



// Срез торта: из каких полос он состоит и как лечь на фото. Работает и в браузере, и в тестах.
const FW = 600, FH = 420; // плоская картинка среза до наложения на фото

/**
 * Полосы среза сверху вниз: крем сверху, коржи и между ними крем или начинка.
 * Бисквит: три толстых коржа и две полосы начинки. Тонкие коржи (девочки, медовик): n коржей,
 * между ними тонкий крем, а в двух местах — начинка. Без начинки — везде крем.
 * @returns {Array<{type:'top'|'sponge'|'cream'|'fill', y:number, h:number, tex?:string}>}
 */
function layers(base, fill) {
  const top = 22, hasFill = !!(fill && fill.tex);
  const n = base.kind === 'thin' ? base.n : 3;
  const gaps = n - 1;
  const fillAt = n === 3 ? [0, 1] : [Math.floor(gaps / 3), gaps - 1 - Math.floor(gaps / 3)];
  const fillH = base.kind === 'thin' ? 52 : 56, cream = base.kind === 'thin' ? 19 : 0;
  const gapH = (i) => (fillAt.includes(i) ? fillH : cream);
  let used = top;
  for (let i = 0; i < gaps; i++) used += gapH(i);
  const sponge = (FH - used) / n;
  const out = [{ type: 'top', y: 0, h: top }];
  let y = top;
  for (let i = 0; i < n; i++) {
    out.push({ type: 'sponge', y: Math.round(y), h: Math.round(sponge), tex: base.tex });
    y += sponge;
    if (i < gaps) {
      const h = gapH(i);
      if (h) out.push(fillAt.includes(i) && hasFill ? { type: 'fill', y: Math.round(y), h, tex: fill.tex } : { type: 'cream', y: Math.round(y), h });
      y += h;
    }
  }
  const last = out[out.length - 1]; last.h = FH - last.y; // остаток — нижнему коржу
  return out;
}

/** Четырёхугольник чуть больше: срез на фото не должен проглядывать по краю */
function grow(q, px) {
  const cx = q.reduce((a, p) => a + p[0], 0) / 4, cy = q.reduce((a, p) => a + p[1], 0) / 4;
  return q.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [x + (x - cx) / d * px, y + (y - cy) / d * px]; });
}

/** Матрица CSS, которая кладёт прямоугольник w×h на четырёхугольник q (верх-лево, верх-право, низ-право, низ-лево). */
function quadMatrix(w, h, q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den, hh = (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, f = y0;
  // из единичного квадрата; масштаб под w×h
  const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, hh / h, 0, 0, 1, 0, c, f, 0, 1];
  return 'matrix3d(' + m.map((v) => +v.toFixed(8)).join(',') + ')';
}



// Дни заказа и текст заказа. Здесь нет работы со страницей, всё проверяется тестами.
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEK = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

/** Сегодняшняя дата по времени кондитерской: часовой пояс телефона не важен */
function shopToday(nowMs, shop) {
  const d = new Date(nowMs + shop.utcOffset * 3600e3);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), day: d.getUTCDate() };
}

/**
 * Дни на выбор: с leadDays-го дня от сегодняшнего, daysAhead дней подряд.
 * Закрытые дни (closed) остаются в списке, но выбрать их нельзя.
 * @returns {Array<{key:string, label:string, closed:boolean}>}
 */
function orderDays(nowMs, shop) {
  const t = shopToday(nowMs, shop), out = [];
  for (let i = shop.leadDays; i < shop.leadDays + shop.daysAhead; i++) {
    const d = new Date(Date.UTC(t.y, t.mo, t.day + i));
    const key = d.toISOString().slice(0, 10);
    out.push({ key, label: `${WEEK[d.getUTCDay()]}, ${d.getUTCDate()}\u00a0${MONTHS[d.getUTCMonth()]}`, closed: shop.closed.includes(key) });
  }
  return out;
}
/** «Сегодня до 20:00» до закрытия по Москве, позже — «Сегодня уже закрыто, торт собрать можно» */
function openState(nowMs, shop) {
  const d = new Date(nowMs + shop.utcOffset * 3600e3);
  const min = d.getUTCHours() * 60 + d.getUTCMinutes();
  const [h, m] = shop.close.split(':').map(Number);
  const open = min < h * 60 + m;
  return { open, text: open ? shop.openText : shop.closedNowText };
}

/** Первый день, который можно выбрать */
const firstOpenDay = (days) => days.find((d) => !d.closed) || null;

/**
 * Текст заказа для Telegram.
 * @param {object} c выбор гостя после normalize, o — { delivery, day, part, wish }
 */
function orderText(c, o, shop, t) {
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const base = shop.bases.find((b) => b.id === c.base), fill = t.fillingsById(shop)[c.fill];
  return [
    'Здравствуйте! Хочу заказать торт.',
    `${t.whatText(c, shop)}.`,
    `Основа: ${base.name.toLowerCase()}.`,
    `Начинка: ${fill.id === 'none' ? 'без начинки' : fill.name.toLowerCase()}.`,
    c.text ? `Надпись: «${c.text}».` : 'Без надписи.',
    `Сумма по ценам с сайта: от ${t.rub(t.price(c, shop))}.`,
    `${o.delivery ? 'Доставка' : 'Самовывоз'}: ${o.day}, ${o.part}. Точное время уточним.`,
    o.delivery ? 'Адрес и цену доставки обсудим.' : `Заберу: ${shop.place.short}.`,
    clean(o.wish) && `Пожелание к оформлению: ${clean(o.wish)}`,
  ].filter(Boolean).join('\n');
}
const telegramUrl = (name, text) => `https://t.me/${name}?text=${encodeURIComponent(text)}`;



// Работа страницы. Ничего не сохраняет и никуда не отправляет сам.
(() => {
  const shop = JSON.parse(document.getElementById('shop').textContent);
  const geo = shop.geo;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => calm.matches;

  // ---------- выбор гостя ----------
  const st = Object.assign({}, shop.start);
  // Для картинок-примеров: адрес#t=choc,cherry,2,Текст надписи
  const m = location.hash.match(/^#t=([^,]*),([^,]*),([^,]*),?(.*)$/);
  if (m) Object.assign(st, { base: m[1], fill: m[2], kind: m[3] === 'bento' ? 'bento' : 'cake', weight: Number(m[3]) || st.weight, text: decodeURIComponent(m[4] || '') });

  // ---------- картинки ----------
  const imgs = {};
  const img = (src) => imgs[src] || (imgs[src] = new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }));

  // Плоский срез 600×420 рисуется из настоящих фото коржа, крема и начинки, потом кладётся на снимок.
  // Края слоёв неровные, крем местами толще, у краёв мягкая тень. Случайность своя для каждого торта — тот же выбор рисуется так же.
  const seeded = (str) => { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296; };
  const wave = (rnd, amp) => { const p = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3, rnd() * 6.3], f = [0.006 + rnd() * 0.006, 0.02 + rnd() * 0.012, 0.07 + rnd() * 0.04, 0.17 + rnd() * 0.08]; return (x) => amp * (0.55 * Math.sin(x * f[0] + p[0]) + 0.3 * Math.sin(x * f[1] + p[1]) + 0.2 * Math.sin(x * f[2] + p[2]) + 0.12 * Math.sin(x * f[3] + p[3])); };
  function band(x, top, bot, W) {
    x.beginPath(); x.moveTo(0, top(0));
    for (let X = 4; X <= W; X += 4) x.lineTo(X, top(X));
    for (let X = W; X >= 0; X -= 4) x.lineTo(X, bot(X));
    x.closePath();
  }
  async function paintFace(out, base, fill, side, q) {
    const [krem, fl] = await Promise.all([img('img/krem.jpg'), fill && fill.tex ? img(`img/n-${fill.tex}.webp`) : null]);
    const sp = await img(`img/s-${base.tex}.jpg`);
    const W = FW, H = FH, cv = document.createElement('canvas'), x = cv.getContext('2d');
    cv.width = W; cv.height = H;
    const rnd = seeded(base.id + '|' + (fill ? fill.id : '') + '|' + side);
    // фон — крем: он виден между коржами, его толщина меняется сама
    if (krem) { x.drawImage(krem, rnd() * 500, 0, 700, 60, 0, 0, W, H / 3); x.drawImage(krem, rnd() * 500, 0, 700, 60, 0, H / 3, W, H / 3); x.drawImage(krem, rnd() * 500, 0, 700, 60, 0, 2 * H / 3, W, H / 3); }
    else { x.fillStyle = '#f3ece2'; x.fillRect(0, 0, W, H); }
    const thin = base.kind === 'thin';
    let edgeTop = wave(rnd, 1.5);
    for (const l of layers(base, fill)) {
      if (l.type === 'top' || l.type === 'cream') { edgeTop = wave(rnd, thin ? 4.5 : 2.8); continue; }
      const t0 = edgeTop, t1 = wave(rnd, thin ? 4.5 : 3);
      if (l.type === 'sponge') {
        // корж: края неровные, крем сверху и снизу то толще, то тоньше
        const pad = thin ? 2 + rnd() * 3 : 2, padB = thin ? 2 + rnd() * 3 : 2;
        const t2 = thin ? wave(rnd, 2.2) : () => 0;
        const top = (X) => l.y + pad + t0(X) + Math.abs(t2(X)), bot = (X) => l.y + l.h - padB + t1(X);
        x.save(); band(x, top, bot, W); x.clip();
        if (sp) {
          const sx = rnd() * (sp.width - 620), flip = rnd() < 0.5;
          x.translate(flip ? W : 0, 0); x.scale(flip ? -1 : 1, 1);
          x.drawImage(sp, sx, 0, 620, sp.height, -10, l.y - 6, W + 20, l.h + 12);
        }
        x.restore();
        // корж чуть темнее у верхнего и нижнего края — объём
        x.save(); band(x, top, bot, W); x.clip();
        const k = thin ? 0.04 : 0.08;
        let g = x.createLinearGradient(0, l.y, 0, l.y + l.h);
        g.addColorStop(0, `rgba(60,30,20,${k})`); g.addColorStop(0.2, 'rgba(60,30,20,0)'); g.addColorStop(0.8, 'rgba(60,30,20,0)'); g.addColorStop(1, `rgba(60,30,20,${k * 1.3})`);
        x.fillStyle = g; x.fillRect(0, l.y - 6, W, l.h + 12); x.restore();
        edgeTop = t1;
      } else if (fl) {
        // начинка: свой кусок длинной полосы, крем вокруг неровный
        const in1 = wave(rnd, 3), in2 = wave(rnd, 3);
        const top = (X) => l.y + 5 + Math.abs(in1(X)) + t0(X), bot = (X) => l.y + l.h - 5 - Math.abs(in2(X)) + t1(X);
        x.save(); band(x, top, bot, W); x.clip();
        const sx = rnd() * (fl.width - 640), flip = rnd() < 0.5;
        x.translate(flip ? W : 0, 0); x.scale(flip ? -1 : 1, 1);
        x.drawImage(fl, sx, 0, 640, fl.height, -20, l.y - 2, W + 40, l.h + 4);
        x.restore();
        edgeTop = t1;
      }
    }
    // у тонких коржей граница мягче: крем чуть просвечивает
    if (thin) { x.fillStyle = 'rgba(250,244,234,.14)'; x.fillRect(0, 0, W, H); }
    // крем сбоку торта (внешний край среза)
    const sideW = wave(rnd, 2.5);
    x.save(); x.beginPath(); x.moveTo(0, 0);
    for (let y = 0; y <= H; y += 8) x.lineTo(14 + sideW(y * 2), y);
    x.lineTo(0, H); x.closePath(); x.clip();
    if (krem) x.drawImage(krem, 0, 0, 160, 60, 0, 0, 26, H);
    x.restore();
    // свет как на снимке: сверху и слева светлее; у краёв мягкая тень
    x.globalCompositeOperation = 'multiply';
    const lin = (x0, y0, x1, y1, stops) => { const g = x.createLinearGradient(x0, y0, x1, y1); for (const [o, c] of stops) g.addColorStop(o, c); x.fillStyle = g; x.fillRect(0, 0, W, H); };
    lin(0, 0, 0, H, [[0, '#ffffff'], [1, '#e4dbe0']]);
    if (side === 'cake') lin(0, 0, W, 0, [[0, '#b3a8b2'], [0.6, '#8d808b'], [1, '#655863']]);
    else lin(0, 0, W, 0, [[0, '#ffffff'], [0.75, '#f3edf0'], [1, '#d9d0d6']]);
    lin(0, 0, 0, H, [[0, 'rgba(255,255,255,1)'], [0.94, 'rgba(255,255,255,1)'], [1, '#b9aeb6']]); // у подложки
    lin(0, 0, 0, H, [[0, '#d8cdd3'], [0.035, '#ffffff'], [1, '#ffffff']]); // под верхним кремом
    lin(0, 0, W, 0, [[0, '#ffffff'], [0.93, '#ffffff'], [1, '#cfc4cb']]); // у дальнего края
    // зерно, как на фото
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 1400; i++) { x.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)'; x.fillRect(rnd() * W, rnd() * H, 1.5, 1.5); }
    // мягкие края: срез не должен выглядеть наклейкой
    x.globalCompositeOperation = 'destination-in';
    lin(0, 0, W, 0, [[0, 'rgba(0,0,0,.4)'], [0.008, '#000'], [0.992, '#000'], [1, 'rgba(0,0,0,.5)']]);
    lin(0, 0, 0, H, [[0, 'rgba(0,0,0,.6)'], [0.01, '#000'], [0.99, '#000'], [1, 'rgba(0,0,0,.3)']]);
    x.globalCompositeOperation = 'source-over';
    shrink(cv, out, q);
  }
  // Срез на экране мельче, чем рисуется. Уменьшаем заранее, по шагам, иначе мелкие поры коржа дают рябь «корзинкой».
  function shrink(src, out, q) {
    let c = src, w = src.width, h = src.height;
    const tw = Math.max(40, Math.round(w * q)), th = Math.max(28, Math.round(h * q));
    while (w / 2 >= tw) {
      const n = document.createElement('canvas'); n.width = Math.round(w / 2); n.height = Math.round(h / 2);
      const nx = n.getContext('2d'); nx.imageSmoothingQuality = 'high'; nx.drawImage(c, 0, 0, n.width, n.height);
      c = n; w = n.width; h = n.height;
    }
    out.width = tw; out.height = th;
    const ox = out.getContext('2d'); ox.imageSmoothingQuality = 'high'; ox.drawImage(c, 0, 0, tw, th);
  }

  // ---------- сцена: снимок, срезы, крошка, надпись ----------
  function makeStage(root) {
    const lay = $('[data-lay]', root);
    const faces = {};
    for (const f of $$('[data-face]', root)) {
      const side = f.dataset.face;
      f.style.width = FW + 'px'; f.style.height = FH + 'px';
      f.style.transform = quadMatrix(FW, FH, grow(geo[side], 4));
      const a = document.createElement('canvas'), b = document.createElement('canvas');
      b.className = 'off'; f.append(a, b);
      faces[side] = { el: f, cur: a, next: b };
    }
    const crumbBox = $('[data-crumb]', root);
    let shown = '', shownCrumb = '', turn = 0, q = 1, last = null;
    // во сколько раз срез на экране меньше рисунка 600×420 (с запасом)
    const quality = () => Math.min(1, Math.max(0.2, (root.clientWidth / geo.w) * geo.win3kg * (window.devicePixelRatio || 1) * 0.8));
    function fit() {
      const k = root.clientWidth / geo.w;
      $('[data-cake]', root).style.setProperty('--k', k);
      const nq = quality();
      if (Math.abs(nq - q) / q > 0.25) { q = nq; if (last) { shown = ''; draw(last); } }
    }
    q = quality();
    new ResizeObserver(fit).observe(root); fit();
    async function draw(c) {
      last = c;
      const base = shop.bases.find((b) => b.id === c.base);
      const fill = fillById[c.fill];
      const key = base.id + '|' + (fill ? fill.id : '');
      const my = ++turn;
      if (key !== shown) {
        await Promise.all(Object.entries(faces).map(([side, f]) => paintFace(f.next, base, fill, side, q)));
        if (my !== turn) return; // нажали быстрее, чем нарисовалось: рисуем только последнее
        for (const f of Object.values(faces)) {
          const old = f.cur; f.cur = f.next; f.next = old;
          f.cur.classList.remove('off'); f.next.classList.add('off');
        }
        // крошка сверху — от выбранной основы, у красного бархата своя на снимке
        // Крошка меняется только вместе с основой. Новая проявляется поверх старой, а старая убирается,
        // когда новая уже видна: если гасить обе сразу, на миг проступает красная крошка со снимка.
        const want = base.crumb ? `img/k-${base.crumb}.webp` : '';
        if (want !== shownCrumb) {
          const prev = $$('img', crumbBox);
          if (want) {
            await img(want);
            if (my !== turn) return;
            const i = new Image(); i.src = want; i.alt = ''; i.className = 'off'; crumbBox.append(i);
            requestAnimationFrame(() => requestAnimationFrame(() => i.classList.remove('off')));
            setTimeout(() => { for (const p of prev) if (p.isConnected && p !== crumbBox.lastElementChild) p.remove(); }, still() ? 0 : 600);
          } else for (const p of prev) { p.classList.add('off'); setTimeout(() => p.remove(), still() ? 0 : 600); }
          shownCrumb = want;
        }
        shown = key;
      }
      // вес: торт плавно растёт; бенто меньше всех
      // торт и подставка целиком в кадре при любом весе: 3 кг — самый крупный, бенто — самый маленький
      const f = c.kind === 'bento' ? 0.78 : 0.88 + (c.weight - 1) * 0.06;
      const s = geo.win3kg * f;
      lay.style.setProperty('--s', s.toFixed(3));
    }
    return { draw };
  }

  /** Надпись не вылезает за край: шрифт уменьшается, пока текст не влезет в lines строк */
  function fitText(span, box, max, lines) {
    // внутри круга: ширина — без полей, высота — не больше lines строк
    const cs = getComputedStyle(box), room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    let fs = Math.min(max, Math.round(box.clientWidth / 4.4));
    span.style.fontSize = fs + 'px';
    const lh = () => parseFloat(getComputedStyle(span).lineHeight) || fs * 1.05;
    while (fs > 9 && (span.scrollWidth > room + 1 || span.offsetHeight > lh() * lines + 2)) { fs -= 1; span.style.fontSize = fs + 'px'; }
  }

  const sent = document.querySelector('[data-sent]');
  const fillById = {};
  for (const f of [...shop.fillings, ...shop.bentoOnly]) fillById[f.id] = f;

  const stages = $$('[data-stage]').map(makeStage);
  const lenses = $$('.stage:not(.mini) [data-lens-t]');

  // ---------- сумма досчитывает ----------
  function countTo(e, to) {
    const from = Number(e.dataset.v || to);
    e.dataset.v = to;
    if (still() || from === to) { e.textContent = rub(to); return; }
    const t0 = performance.now(), dur = 350;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), q = 1 - Math.pow(1 - p, 3);
      e.textContent = rub(Math.round((from + (to - from) * q) / 10) * 10);
      if (p < 1 && e.dataset.v == to) requestAnimationFrame(step); else if (p >= 1) e.textContent = rub(to);
    };
    requestAnimationFrame(step);
  }

  // ---------- конструктор ----------
  const form = $('#build');
  function render() {
    const c = normalize(st, shop);
    Object.assign(st, c);
    for (const s of stages) s.draw(c);
    for (const e of $$('[data-sum]')) countTo(e, price(c, shop));
    for (const e of $$('[data-what],[data-what2]')) e.textContent = shortText(c, shop);
    for (const l of lenses) { l.textContent = c.text; l.parentElement.classList.toggle('off', !c.text); if (l.parentElement.clientWidth) fitText(l, l.parentElement, 24, 4); }
    for (const e of $$('[data-cap]')) e.textContent = c.kind === 'bento' ? shop.bentoNote + ' ' + shop.photoNote : shop.photoNote;
    if (sent && !sent.hidden) showOrder();
  }
  // начинки: у бенто свой список
  function fillChips() {
    const box = $('[data-fills]'); if (!box) return;
    box.textContent = '';
    for (const f of fillingList(st.kind, shop)) {
      const l = document.createElement('label'); l.className = 'chip';
      const i = document.createElement('input'); i.type = 'radio'; i.name = 'fill'; i.value = f.id; i.checked = f.id === st.fill;
      const sp = document.createElement('span');
      const sw = document.createElement('i'); sw.className = 'sw' + (f.tex ? '' : ' none'); if (f.tex) sw.style.backgroundImage = `url(img/n-${f.tex}.webp)`;
      sp.append(sw, f.name); l.append(i, sp); box.append(l);
      i.addEventListener('change', () => { st.fill = f.id; render(); });
    }
  }
  if (form) {
    for (const inp of $$('input[type=radio]', form)) {
      inp.checked = String(st[inp.name]) === inp.value;
      inp.addEventListener('change', () => {
        st[inp.name] = inp.name === 'weight' ? Number(inp.value) : inp.value;
        if (inp.name === 'kind') {
          $('[data-weights]').classList.toggle('dim', st.kind === 'bento');
          $('[data-bento-note]').hidden = st.kind !== 'bento';
          Object.assign(st, normalize(st, shop));
          fillChips();
        }
        render();
      });
    }
    const text = $('#text');
    if (text) {
      text.value = st.text;
      text.addEventListener('input', () => { st.text = cleanText(text.value, shop); $('[data-n]').textContent = Array.from(text.value).length; render(); });
    }
  }
  // ---------- открыто или уже закрыто: по московскому времени ----------
  const openChip = $('[data-open]');
  const tickOpen = () => { if (!openChip) return; const o = openState(Date.now(), shop); openChip.textContent = o.text; openChip.classList.toggle('shut', !o.open); };
  tickOpen(); setInterval(tickOpen, 60e3);

  // ---------- день, время, получение ----------
  const daySel = $('[data-day]');
  if (daySel) {
    daySel.textContent = '';
    const days = orderDays(Date.now(), shop);
    for (const d of days) {
      const o = document.createElement('option'); o.value = d.key; o.textContent = d.closed ? `${d.label} — не принимают` : d.label; o.disabled = d.closed; daySel.append(o);
    }
    const first = firstOpenDay(days); if (first) daySel.value = first.key;
  }
  const ord = { part: shop.parts[1], delivery: false };
  for (const inp of $$('#order input[type=radio]')) inp.addEventListener('change', () => {
    if (inp.name === 'part') ord.part = inp.value;
    if (inp.name === 'delivery') {
      ord.delivery = inp.value === 'del';
      $('[data-pick]').hidden = ord.delivery; $('[data-del]').hidden = !ord.delivery; $('[data-del-sum]').hidden = !ord.delivery;
    }
    if (sent && !sent.hidden) showOrder();
  });
  const T = { fillingsById, whatText, rub, price };
  function orderNow() {
    const c = normalize(st, shop), o = daySel ? daySel.options[daySel.selectedIndex] : null;
    return orderText(c, { delivery: ord.delivery, day: o ? o.textContent : '', part: ord.part, wish: ($('#wish') || {}).value }, shop, T);
  }
  function showOrder() { $('[data-text]').textContent = orderNow(); }
  const send = $('[data-send]');
  if (send) send.addEventListener('click', () => {
    const text = orderNow();
    if (shop.demo) { showOrder(); const was = sent.hidden; sent.hidden = false; if (was) $('#say').textContent = 'Это пример, заказ никуда не отправлен.'; return; }
    location.href = telegramUrl(shop.telegram, text);
  });
  for (const e of [daySel, $('#wish')]) if (e) e.addEventListener('input', () => { if (sent && !sent.hidden) showOrder(); });

  // ---------- маленький торт с ценой на телефоне, пока выбирают ----------
  const bar = $('[data-bar]'), heroStage = $('.hero .stage'), where = $('#order');
  if (bar && heroStage) {
    let past = false, end = false;
    const upd = () => bar.classList.toggle('on', past && !end);
    new IntersectionObserver((e) => { past = !e[0].isIntersecting && e[0].boundingClientRect.top < 0; upd(); }).observe(heroStage);
    if (where) new IntersectionObserver((e) => { end = e[0].isIntersecting || e[0].boundingClientRect.top < 0; upd(); }).observe(where);
  }

  for (const a of $$('[data-go]')) a.addEventListener('click', (e) => { const t = $(a.getAttribute('href')); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' }); } });
  // шрифт надписи грузится не сразу: после загрузки и при повороте экрана текст подгоняется заново
  const refit = () => { for (const l of lenses) if (l.textContent && l.parentElement.clientWidth) fitText(l, l.parentElement, 24, 4); };
  if (document.fonts) document.fonts.ready.then(refit);
  for (const l of lenses) new ResizeObserver(refit).observe(l.parentElement);

  Object.assign(st, normalize(st, shop));
  if (form) { fillChips(); $('[data-weights]').classList.toggle('dim', st.kind === 'bento'); $('[data-bento-note]').hidden = st.kind !== 'bento'; for (const inp of $$('input[type=radio]', form)) inp.checked = String(st[inp.name]) === inp.value; }
  render();

  // ---------- сахарная пудра на первом экране: единственный сказочный штрих ----------
  const show = $('.hero .stage');
  if (show && !still()) {
    const cv = document.createElement('canvas'); cv.className = 'dust'; show.append(cv);
    const x = cv.getContext('2d'); let on = true, pts = [];
    const size = () => { cv.width = show.clientWidth * 2; cv.height = show.clientHeight * 2; };
    size(); new ResizeObserver(size).observe(show);
    for (let i = 0; i < 26; i++) pts.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.6, v: 0.00025 + Math.random() * 0.0005, ph: Math.random() * 6 });
    new IntersectionObserver((e) => { on = e[0].isIntersecting; if (on) requestAnimationFrame(tick); }).observe(show);
    function tick(t) {
      if (!on || still()) { x.clearRect(0, 0, cv.width, cv.height); return; }
      x.clearRect(0, 0, cv.width, cv.height);
      for (const p of pts) {
        p.y += p.v; if (p.y > 1.02) { p.y = -0.02; p.x = Math.random(); }
        const px = (p.x + Math.sin(t / 1800 + p.ph) * 0.012) * cv.width, py = p.y * cv.height;
        x.globalAlpha = 0.55; x.fillStyle = '#fff'; x.beginPath(); x.arc(px, py, p.r * 2, 0, 7); x.fill();
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
})();
