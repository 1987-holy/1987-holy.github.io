// 만든 PPT(pptx)를 브라우저 안에서 슬라이드마다 그림으로 그려 PDF로 묶는다. 서버 없이.
// PDF는 글자가 그림으로 들어가서 어느 컴퓨터에서 열어도 글씨체가 바뀌지 않는다 (대신 글자를 고칠 수는 없다).
(function () {
  var EMU = 914400, W = 1920;   // 슬라이드 한 장을 가로 1920px로 그린다
  var FONT_CSS = 'https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Jua&family=Nanum+Myeongjo:wght@400;700;800&family=Nanum+Gothic:wght@400;700;800&display=swap';

  // 화면에서 고른 PDF 글꼴 (제목·본문·찬송가 악보). 주지 않으면 PPT 글꼴 이름을 비슷한 웹 글꼴로 바꾼다
  var CHOSEN = null;
  function slotOf(n) {   // 사이트 PPT 글꼴 자리: 제목(주아·명조), 악보(헤드라인), 나머지(김정철 고딕·나눔고딕·파이디온 글꼴 등)는 본문
    if (/jua|주아|명조|myung|myeong|batang|바탕|궁서/i.test(n)) return 'title';
    if (/헤드라인|headline|black han|견고딕|태고딕/i.test(n)) return 'hymn';
    return 'body';
  }
  function face(name, bold) {   // PPT 글꼴 이름 → 웹 글꼴
    var n = String(name || '');
    if (CHOSEN) { var c = CHOSEN[slotOf(n)]; if (c && c.face) return c.face; }
    if (/jua|주아/i.test(n)) return 'Jua';
    if (/헤드라인|headline|black han|견고딕|태고딕/i.test(n)) return 'Black Han Sans';
    if (/명조|myung|myeong|batang|바탕|serif|궁서/i.test(n)) return 'Nanum Myeongjo';
    return 'Nanum Gothic';
  }
  function weight(name, bold) {   // 고른 글꼴을 굵게로 했거나 PPT 글자가 굵으면 700, ExtraBold 글꼴은 800
    var n = String(name || ''), c = CHOSEN && CHOSEN[slotOf(n)];
    if (/extra\s*bold|heavy|black/i.test(n) && !/black han/i.test(n)) return '800 ';
    return (bold || (c && c.bold)) ? '700 ' : '400 ';
  }
  function loadFonts(sample) {   // sample: PPT에 실제로 나오는 글자. 구글 글꼴은 글자 묶음별로 나뉘어 있어서 쓸 글자를 다 알려 줘야 그 묶음까지 받아 온다
    var want = ['Jua', 'Black Han Sans', 'Nanum Myeongjo', 'Nanum Gothic'];
    if (CHOSEN) ['title', 'body', 'hymn'].forEach(function (k) { var f = CHOSEN[k] && CHOSEN[k].face; if (f && want.indexOf(f) < 0) want.push(f); });
    var href = 'https://fonts.googleapis.com/css2?' + want.map(function (f) { return 'family=' + f.replace(/ /g, '+') + (/^Nanum (Myeongjo|Gothic)$/.test(f) ? ':wght@400;700;800' : ''); }).join('&') + '&display=swap';
    if (!document.querySelector('link[data-pdf-fonts="' + href + '"]')) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.setAttribute('data-pdf-fonts', href); document.head.appendChild(l);
    }
    var jobs = [];
    want.forEach(function (f) { ['400', '700', '800'].forEach(function (w) { jobs.push(document.fonts.load(w + ' 40px "' + f + '"', sample || '가나다ABC').catch(function () {})); }); });
    return Promise.race([Promise.all(jobs), new Promise(function (r) { setTimeout(r, 15000); })]).then(function () { return document.fonts.ready; });
  }

  // ---------- 작은 XML 도우미 ----------
  function parse(s) { return new DOMParser().parseFromString(s, 'application/xml'); }
  function kids(el, name) { var out = []; if (!el) return out; for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) out.push(c); return out; }
  function kid(el, name) { return kids(el, name)[0] || null; }
  function path(el) { for (var i = 1; i < arguments.length && el; i++) el = kid(el, arguments[i]); return el || null; }
  function attr(el, a) { return el ? el.getAttribute(a) : null; }
  function resolve(base, t) {
    if (t.charAt(0) === '/') return t.slice(1);
    var parts = base.split('/'); parts.pop();
    t.split('/').forEach(function (p) { if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); });
    return parts.join('/');
  }

  function Deck(files) { this.f = files; this.img = {}; this.xml = {}; }
  Deck.prototype.text = function (p) { var b = this.f[p]; return b == null ? null : (typeof b === 'string' ? b : new TextDecoder().decode(b)); };
  Deck.prototype.doc = function (p) { if (!(p in this.xml)) { var t = this.text(p); this.xml[p] = t ? parse(t) : null; } return this.xml[p]; };
  Deck.prototype.rels = function (p) {
    var rp = p.replace(/([^/]+)$/, '_rels/$1.rels'), d = this.doc(rp), m = {};
    if (d) kids(d.documentElement, 'Relationship').forEach(function (r) { m[attr(r, 'Id')] = { target: attr(r, 'TargetMode') === 'External' ? null : resolve(p, attr(r, 'Target')), type: attr(r, 'Type') }; });
    return m;
  };
  Deck.prototype.image = function (p) {
    var self = this;
    if (!this.img[p]) this.img[p] = new Promise(function (ok) {
      var b = self.f[p]; if (!b || typeof b === 'string') return ok(null);
      var ext = (p.split('.').pop() || '').toLowerCase();
      if (/^(emf|wmf|tif|tiff)$/.test(ext)) return ok(null);
      var mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : ext === 'gif' ? 'image/gif' : 'image/png';
      var url = URL.createObjectURL(new Blob([b], { type: mime })), im = new Image();
      im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = url;
    });
    return this.img[p];
  };

  // ---------- 색 ----------
  function themeColors(deck, masterPath) {
    var rels = deck.rels(masterPath), tp = null;
    Object.keys(rels).forEach(function (k) { if (/theme$/.test(rels[k].type)) tp = rels[k].target; });
    var d = tp && deck.doc(tp), out = {};
    var cs = d && d.getElementsByTagNameNS('*', 'clrScheme')[0];
    kids(cs).forEach(function (c) {
      var v = kid(c, 'srgbClr') ? attr(kid(c, 'srgbClr'), 'val') : kid(c, 'sysClr') ? attr(kid(c, 'sysClr'), 'lastClr') : null;
      if (v) out[c.localName] = v;
    });
    var fonts = {};
    var fs = d && d.getElementsByTagNameNS('*', 'fontScheme')[0];
    if (fs) ['majorFont', 'minorFont'].forEach(function (k) {
      var f = kid(fs, k); if (!f) return;
      var hang = kids(f, 'font').filter(function (x) { return attr(x, 'script') === 'Hang'; })[0];
      fonts[k] = attr(kid(f, 'ea'), 'typeface') || (hang && attr(hang, 'typeface')) || attr(kid(f, 'latin'), 'typeface') || '';
    });
    return { clr: out, fonts: fonts };
  }
  function color(el, ctx) {   // solidFill / 색 원소 → [r,g,b,a]
    if (!el) return null;
    var c = kid(el, 'srgbClr') || kid(el, 'schemeClr') || kid(el, 'sysClr') || kid(el, 'prstClr');
    if (!c) return null;
    var hex;
    if (c.localName === 'srgbClr') hex = attr(c, 'val');
    else if (c.localName === 'sysClr') hex = attr(c, 'lastClr') || '000000';
    else if (c.localName === 'prstClr') hex = { black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '008000', yellow: 'FFFF00' }[attr(c, 'val')] || '000000';
    else {
      var v = attr(c, 'val'), map = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
      if (v === 'phClr' && ctx.ph) return ctx.ph;
      hex = ctx.theme.clr[map[v] || v] || '000000';
    }
    var r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16), a = 1;
    kids(c).forEach(function (m) {
      var val = +attr(m, 'val') / 100000;
      if (m.localName === 'alpha') a = val;
      else if (m.localName === 'lumMod') { r *= val; g *= val; b *= val; }
      else if (m.localName === 'lumOff') { r += 255 * val; g += 255 * val; b += 255 * val; }
      else if (m.localName === 'tint') { r = 255 - (255 - r) * val; g = 255 - (255 - g) * val; b = 255 - (255 - b) * val; }
      else if (m.localName === 'shade') { r *= val; g *= val; b *= val; }
    });
    return [Math.min(255, Math.round(r)), Math.min(255, Math.round(g)), Math.min(255, Math.round(b)), a];
  }
  function css(c) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + c[3] + ')'; }

  // ---------- 자리(placeholder) 찾기 ----------
  function phOf(sp) { var nv = kid(sp, 'nvSpPr') || kid(sp, 'nvPicPr'); return nv ? path(nv, 'nvPr', 'ph') : null; }
  function phKey(ph) { return { type: attr(ph, 'type') || 'body', idx: attr(ph, 'idx') }; }
  function findPh(doc, key) {
    if (!doc) return null;
    var all = Array.prototype.slice.call(doc.getElementsByTagNameNS('*', 'sp'));
    var withPh = all.map(function (s) { return { s: s, p: phOf(s) }; }).filter(function (x) { return x.p; });
    var norm = function (t) { return t === 'ctrTitle' ? 'title' : t === 'subTitle' ? 'body' : t; };
    var hit = key.idx != null ? withPh.filter(function (x) { return attr(x.p, 'idx') === key.idx; })[0] : null;
    if (!hit) hit = withPh.filter(function (x) { return (attr(x.p, 'type') || 'body') === key.type; })[0];
    if (!hit) hit = withPh.filter(function (x) { return norm(attr(x.p, 'type') || 'body') === norm(key.type); })[0];
    return hit ? hit.s : null;
  }
  function xfrmOf(sp) {
    var x = path(sp, 'spPr', 'xfrm') || path(sp, 'xfrm');
    if (!x) return null;
    var o = kid(x, 'off'), e = kid(x, 'ext');
    if (!o || !e) return null;
    return { x: +attr(o, 'x'), y: +attr(o, 'y'), w: +attr(e, 'cx'), h: +attr(e, 'cy'), rot: +(attr(x, 'rot') || 0) / 60000, flipH: attr(x, 'flipH') === '1', flipV: attr(x, 'flipV') === '1' };
  }

  // ---------- 글자 모양 ----------
  function lvlStyle(list, lvl) { return list ? kid(list, 'lvl' + (lvl + 1) + 'pPr') : null; }
  function textDefaults(ctx, sp, lvl, ph) {   // 낮은 우선순위부터 차례로 모은 pPr 목록
    var chain = [];
    var masterTx = path(ctx.master, 'txStyles');
    var kind = ph ? (/title|ctrTitle/.test(attr(ph, 'type') || '') ? 'titleStyle' : (attr(ph, 'type') || 'body') === 'body' || attr(ph, 'type') === 'subTitle' || attr(ph, 'type') === 'obj' ? 'bodyStyle' : 'otherStyle') : 'otherStyle';
    if (masterTx) chain.push(lvlStyle(kid(masterTx, kind), lvl));
    if (ph) {
      var key = phKey(ph);
      var ms = findPh(ctx.masterDoc, key), ls = findPh(ctx.layoutDoc, key);
      if (ms) chain.push(lvlStyle(path(ms, 'txBody', 'lstStyle'), lvl));
      if (ls) chain.push(lvlStyle(path(ls, 'txBody', 'lstStyle'), lvl));
    }
    chain.push(lvlStyle(path(sp, 'txBody', 'lstStyle'), lvl));
    return chain.filter(Boolean);
  }
  function runStyle(ctx, chain, pPr, rPr) {
    var st = { sz: 1800, b: false, i: false, color: null, font: '' };
    var apply = function (r) {
      if (!r) return;
      if (attr(r, 'sz')) st.sz = +attr(r, 'sz');
      if (attr(r, 'b') != null) st.b = attr(r, 'b') === '1' || attr(r, 'b') === 'true';
      if (attr(r, 'i') != null) st.i = attr(r, 'i') === '1';
      var f = kid(r, 'solidFill'); if (f) st.color = color(f, ctx) || st.color;
      var ea = kid(r, 'ea') || kid(r, 'latin'); if (ea && attr(ea, 'typeface')) st.font = attr(ea, 'typeface');
      var gl = kid(r, 'effectLst') && kid(kid(r, 'effectLst'), 'glow');   // 글자 둘레 빛 (그림 위 글씨를 또렷하게)
      if (gl) { var gc = kid(gl, 'srgbClr'), ga = gc && kid(gc, 'alpha'); st.glow = { rad: +(attr(gl, 'rad') || 0), hex: gc ? attr(gc, 'val') : 'FFFFFF', a: ga ? +attr(ga, 'val') / 100000 : 1 }; }
    };
    chain.forEach(function (p) { apply(kid(p, 'defRPr')); });
    if (pPr) apply(kid(pPr, 'defRPr'));
    apply(rPr);
    if (/^\+mj/.test(st.font)) st.font = ctx.theme.fonts.majorFont; else if (/^\+mn/.test(st.font) || !st.font) st.font = st.font ? ctx.theme.fonts.minorFont : (ctx.isTitle ? ctx.theme.fonts.majorFont : ctx.theme.fonts.minorFont);
    if (!st.color) st.color = color(kid(ctx.master, 'clrMap') ? null : null, ctx) || (function () { var c = ctx.theme.clr.dk1 || '000000'; return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16), 1]; })();
    return st;
  }
  function pick(chain, pPr, name) { var v = pPr && attr(pPr, name); for (var i = chain.length - 1; v == null && i >= 0; i--) v = attr(chain[i], name); return v; }
  function lineSpacing(chain, pPr) {
    var els = chain.concat(pPr ? [pPr] : []);
    for (var i = els.length - 1; i >= 0; i--) { var ls = kid(els[i], 'lnSpc'); if (ls) { var p = path(ls, 'spcPct'); if (p) return { pct: +attr(p, 'val') / 100000 }; var q = path(ls, 'spcPts'); if (q) return { pts: +attr(q, 'val') / 100 }; } }
    return { pct: 1 };
  }
  function spaceBefore(chain, pPr, name) {
    var els = chain.concat(pPr ? [pPr] : []);
    for (var i = els.length - 1; i >= 0; i--) { var s = kid(els[i], name); if (s) { var q = path(s, 'spcPts'); if (q) return +attr(q, 'val') / 100; var p = path(s, 'spcPct'); if (p) return { pct: +attr(p, 'val') / 100000 }; } }
    return 0;
  }

  function drawText(g, ctx, sp, box, k) {
    var body = kid(sp, 'txBody'); if (!body) return;
    var ph = phOf(sp);
    ctx.isTitle = ph && /title|ctrTitle/i.test(attr(ph, 'type') || '');
    var bp = kid(body, 'bodyPr');
    var key = ph ? phKey(ph) : null;
    var inh = key ? [findPh(ctx.masterDoc, key), findPh(ctx.layoutDoc, key)].map(function (s) { return s && path(s, 'txBody', 'bodyPr'); }) : [];
    var bpv = function (a, d) { var v = attr(bp, a); for (var i = inh.length - 1; v == null && i >= 0; i--) v = attr(inh[i], a); return v == null ? d : v; };
    var ins = { l: +bpv('lIns', 91440) * k, r: +bpv('rIns', 91440) * k, t: +bpv('tIns', 45720) * k, b: +bpv('bIns', 45720) * k };
    var anchor = bpv('anchor', ctx.isTitle ? 'ctr' : 't');
    var wrap = bpv('wrap', 'square') !== 'none';
    var vert = bpv('vert', 'horz');
    var fit = bp && kid(bp, 'normAutofit'), scale = fit && attr(fit, 'fontScale') ? +attr(fit, 'fontScale') / 100000 : 1;
    var lnRed = fit && attr(fit, 'lnSpcReduction') ? +attr(fit, 'lnSpcReduction') / 100000 : 0;
    var maxW = box.w - ins.l - ins.r;
    var lines = [], total = 0;
    kids(body, 'p').forEach(function (p, pi) {
      var pPr = kid(p, 'pPr'), lvl = +(attr(pPr, 'lvl') || 0);
      var chain = textDefaults(ctx, sp, lvl, ph);
      var algn = pick(chain, pPr, 'algn') || 'l';
      var marL = +(pick(chain, pPr, 'marL') || 0) * k, indent = +(pick(chain, pPr, 'indent') || 0) * k;
      var ls = lineSpacing(chain, pPr);
      var runs = [];
      kids(p).forEach(function (r) {
        if (r.localName === 'r' || r.localName === 'fld') { var t = kid(r, 't'); runs.push({ t: t ? t.textContent : '', s: runStyle(ctx, chain, pPr, kid(r, 'rPr')) }); }
        else if (r.localName === 'br') runs.push({ br: true, s: runStyle(ctx, chain, pPr, kid(r, 'rPr')) });
      });
      var endSt = runStyle(ctx, chain, pPr, kid(p, 'endParaRPr'));
      // 줄 나누기: 글자 단위로 재며 넘치면 다음 줄로 (영어는 띄어쓰기에서 끊는다)
      var cur = { segs: [], w: 0, h: 0, algn: algn, x0: marL + (lines.length && lines[lines.length - 1].p === pi ? 0 : indent) };
      var pl = [];
      var push = function () { pl.push(cur); cur = { segs: [], w: 0, h: 0, algn: algn, x0: marL }; };
      var fontOf = function (s) { var px = s.sz / 100 * scale * 12700 * k; return { css: (s.i ? 'italic ' : '') + weight(s.font, s.b) + px + 'px "' + face(s.font, s.b) + '"', px: px }; };
      runs.forEach(function (r) {
        var f = fontOf(r.s); cur.h = Math.max(cur.h, f.px);
        if (r.br) { push(); cur.h = f.px; return; }
        g.font = f.css;
        var tokens = [];   // 한글도 띄어쓰기 단위로 끊는다 (한 줄보다 긴 낱말만 글자 단위로)
        (r.t.match(/\S+\s*|\s+/g) || []).forEach(function (w) {
          if (wrap && g.measureText(w.trim()).width > maxW - marL) tokens.push.apply(tokens, w.match(/[A-Za-z0-9'’.,!?:;()\-]+\s*|\s+|[^\sA-Za-z0-9]\s*/g) || [w]);
          else tokens.push(w);
        });
        tokens.forEach(function (tk) {
          var tw = g.measureText(tk).width;
          if (wrap && cur.segs.length && cur.x0 + cur.w + g.measureText(tk.replace(/\s+$/, '')).width > maxW + 1 && tk.trim()) {
            push(); cur.h = f.px;
          }
          if (!cur.segs.length && !tk.trim() && pl.length) return;   // 줄 첫머리 빈칸은 버린다
          var last = cur.segs[cur.segs.length - 1];
          if (last && last.f === f.css && last.c === r.s.color) { last.t += tk; last.w += tw; }
          else cur.segs.push({ t: tk, w: tw, f: f.css, c: r.s.color, gl: r.s.glow });
          cur.w += tw; cur.h = Math.max(cur.h, f.px);
        });
      });
      if (!cur.h) cur.h = fontOf(endSt).px;
      push();
      var before = spaceBefore(chain, pPr, 'spcBef'), after = spaceBefore(chain, pPr, 'spcAft');
      pl.forEach(function (l, i) {
        var lh = ls.pts ? ls.pts * 12700 * k : l.h * 1.2 * ls.pct * (1 - lnRed);
        l.lh = lh; l.p = pi;
        l.before = i === 0 ? (typeof before === 'number' ? before * 12700 * k : before.pct * l.h) : 0;
        l.after = i === pl.length - 1 ? (typeof after === 'number' ? after * 12700 * k : after.pct * l.h) : 0;
        total += l.before + lh + l.after; lines.push(l);
      });
    });
    var y = box.y + ins.t, inner = box.h - ins.t - ins.b;
    if (anchor === 'ctr') y += (inner - total) / 2; else if (anchor === 'b') y += inner - total;
    g.save();
    if (vert !== 'horz') { g.restore(); return; }
    g.textBaseline = 'alphabetic';
    lines.forEach(function (l) {
      y += l.before;
      var x = box.x + ins.l + l.x0, room = maxW - l.x0;
      if (l.algn === 'ctr') x += (room - l.w) / 2; else if (l.algn === 'r') x += room - l.w;
      var base = y + l.lh * 0.5 + l.h * 0.36;
      l.segs.forEach(function (s) {
        g.font = s.f;
        if (s.gl && s.gl.rad) {   // 빛: 같은 색 그림자를 흐리게 몇 번 겹쳐 그린다
          var h = s.gl.hex; g.save(); g.shadowColor = 'rgba(' + parseInt(h.slice(0, 2), 16) + ',' + parseInt(h.slice(2, 4), 16) + ',' + parseInt(h.slice(4, 6), 16) + ',' + s.gl.a + ')';
          g.shadowBlur = s.gl.rad * k; g.fillStyle = css(s.c); for (var n = 0; n < 3; n++) g.fillText(s.t, x, base); g.restore();
        }
        g.fillStyle = css(s.c); g.fillText(s.t, x, base); x += s.w;
      });
      y += l.lh + l.after;
    });
    g.restore();
  }

  // ---------- 도형 ----------
  function drawFill(g, ctx, spPr, box) {
    if (!spPr) return;
    var f = kid(spPr, 'solidFill'), geom = attr(kid(spPr, 'prstGeom'), 'prst') || 'rect';
    if (kid(spPr, 'noFill')) return;
    if (!f && !kid(spPr, 'blipFill') && !kid(spPr, 'gradFill')) {   // 채우기가 없으면 도형 스타일(fillRef) 색으로 (파이디온 두루마리 등)
      var st = spPr.parentNode && kid(spPr.parentNode, 'style'), fr = st && kid(st, 'fillRef');
      if (fr && +attr(fr, 'idx') > 0) f = fr;
    }
    if (!f) return;
    var c = color(f, ctx); if (!c) return;
    g.fillStyle = css(c);
    g.beginPath();
    if (geom === 'ellipse') g.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2);
    else if (geom === 'roundRect' && g.roundRect) g.roundRect(box.x, box.y, box.w, box.h, Math.min(box.w, box.h) * 0.1667);
    else g.rect(box.x, box.y, box.w, box.h);
    g.fill();
    var ln = kid(spPr, 'ln');
    if (ln && kid(ln, 'solidFill')) { var lc = color(kid(ln, 'solidFill'), ctx); if (lc) { g.strokeStyle = css(lc); g.lineWidth = Math.max(1, +(attr(ln, 'w') || 12700) * ctx.k); g.stroke(); } }
  }
  function drawPic(g, ctx, el, box, partPath) {
    var blip = el.getElementsByTagNameNS('*', 'blip')[0], id = blip && (blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || attr(blip, 'r:embed'));
    var rel = id && ctx.relsOf(partPath)[id];
    if (!rel || !rel.target) return Promise.resolve();
    return ctx.deck.image(rel.target).then(function (im) {
      if (!im) return;
      var src = el.getElementsByTagNameNS('*', 'srcRect')[0], sx = 0, sy = 0, sw = im.naturalWidth, sh = im.naturalHeight;
      if (src) {
        var l = +(attr(src, 'l') || 0) / 100000, t = +(attr(src, 't') || 0) / 100000, r = +(attr(src, 'r') || 0) / 100000, b = +(attr(src, 'b') || 0) / 100000;
        sx = l * sw; sy = t * sh; sw = sw * (1 - l - r); sh = sh * (1 - t - b);
      }
      var alpha = blip && kid(blip, 'alphaModFix');
      g.save(); if (alpha) g.globalAlpha = +attr(alpha, 'amt') / 100000;
      try { g.drawImage(im, sx, sy, sw, sh, box.x, box.y, box.w, box.h); } catch (e) {}
      g.restore();
    });
  }
  function boxOf(ctx, el, xf) {
    var k = ctx.k;
    if (!xf) {
      var ph = phOf(el); if (!ph) return null;
      var key = phKey(ph), s = findPh(ctx.layoutDoc, key), x = s && xfrmOf(s);
      if (!x) { s = findPh(ctx.masterDoc, key); x = s && xfrmOf(s); }
      xf = x; if (!xf) return null;
    }
    var p = ctx.grp ? ctx.grp(xf) : xf;
    return { x: p.x * k, y: p.y * k, w: p.w * k, h: p.h * k, rot: xf.rot, flipH: xf.flipH, flipV: xf.flipV };
  }
  function withRot(g, box, fn) {
    if (!box.rot && !box.flipH && !box.flipV) return fn();
    g.save(); g.translate(box.x + box.w / 2, box.y + box.h / 2);
    if (box.rot) g.rotate(box.rot * Math.PI / 180);
    g.scale(box.flipH ? -1 : 1, box.flipV ? -1 : 1);
    g.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));
    var r = fn();
    if (r && r.then) return r.then(function (v) { g.restore(); return v; }, function () { g.restore(); });   // 그림은 다 그린 뒤에 회전을 푼다
    g.restore(); return r;
  }
  function drawTree(g, ctx, tree, partPath, skipPh) {
    var chain = Promise.resolve();
    kids(tree).forEach(function (el) {
      chain = chain.then(function () {
        var n = el.localName;
        if (n === 'sp' || n === 'cxnSp') {
          var ph = phOf(el);
          if (skipPh && ph) return;   // 마스터·레이아웃의 빈 자리는 그리지 않는다
          var box = boxOf(ctx, el, xfrmOf(el)); if (!box) return;
          // 그림으로 채운 도형(파이디온 '원래 배경' 등)은 그림을 다 그린 뒤에 글자를 쓴다. 기다리지 않으면 검은 화면으로 찍힌다
          return Promise.resolve(withRot(g, box, function () {
            drawFill(g, ctx, kid(el, 'spPr'), box);
            var bf = path(el, 'spPr', 'blipFill');
            if (bf) return drawPic(g, ctx, bf, box, partPath);
          })).then(function () {
            if (n === 'sp') withRot(g, box, function () { drawText(g, ctx, el, box, ctx.k); });
          });
        }
        if (n === 'pic') { var b = boxOf(ctx, el, xfrmOf(el)); if (b) return withRot(g, b, function () { return drawPic(g, ctx, kid(el, 'blipFill'), b, partPath); }); return; }
        if (n === 'grpSp') {
          var gx = path(el, 'grpSpPr', 'xfrm'); if (!gx) return;
          var o = kid(gx, 'off'), e = kid(gx, 'ext'), co = kid(gx, 'chOff'), ce = kid(gx, 'chExt');
          var outer = ctx.grp, sx = +attr(ce, 'cx') ? +attr(e, 'cx') / +attr(ce, 'cx') : 1, sy = +attr(ce, 'cy') ? +attr(e, 'cy') / +attr(ce, 'cy') : 1;
          var map = function (xf) {
            var r = { x: +attr(o, 'x') + (xf.x - +attr(co, 'x')) * sx, y: +attr(o, 'y') + (xf.y - +attr(co, 'y')) * sy, w: xf.w * sx, h: xf.h * sy };
            return outer ? outer(r) : r;
          };
          ctx.grp = map;
          return drawTree(g, ctx, el, partPath, skipPh).then(function () { ctx.grp = outer; });
        }
        if (n === 'graphicFrame') return;   // 표·차트는 건너뛴다
        if (n === 'AlternateContent') { var fb = kid(el, 'Fallback'); if (fb) return drawTree(g, ctx, fb, partPath, skipPh); }
      });
    });
    return chain;
  }
  function drawBg(g, ctx, docs, W, H) {
    for (var i = 0; i < docs.length; i++) {
      var d = docs[i].doc, bg = d && d.getElementsByTagNameNS('*', 'bg')[0];
      if (!bg) continue;
      var pr = kid(bg, 'bgPr'), ref = kid(bg, 'bgRef');
      if (pr) {
        var f = kid(pr, 'solidFill'); if (f) { g.fillStyle = css(color(f, ctx) || [255, 255, 255, 1]); g.fillRect(0, 0, W, H); }
        var gr = kid(pr, 'gradFill');
        if (gr) { var gs = gr.getElementsByTagNameNS('*', 'gs'), lg = g.createLinearGradient(0, 0, 0, H); for (var j = 0; j < gs.length; j++) { var c = color(gs[j], ctx); if (c) lg.addColorStop(+attr(gs[j], 'pos') / 100000, css(c)); } g.fillStyle = lg; g.fillRect(0, 0, W, H); }
        var bf = kid(pr, 'blipFill');
        if (bf) { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); return drawPic(g, ctx, bf, { x: 0, y: 0, w: W, h: H }, docs[i].path); }
        return Promise.resolve();
      }
      if (ref) { var c2 = color(ref, ctx); g.fillStyle = css(c2 || [255, 255, 255, 1]); g.fillRect(0, 0, W, H); return Promise.resolve(); }
    }
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    return Promise.resolve();
  }

  function renderSlide(deck, sp, cx, cy, canvas) {
    var W2 = canvas.width, H2 = canvas.height, g = canvas.getContext('2d'), k = W2 / cx;
    var srels = deck.rels(sp), lp = null;
    Object.keys(srels).forEach(function (i) { if (/slideLayout$/.test(srels[i].type)) lp = srels[i].target; });
    var lrels = lp ? deck.rels(lp) : {}, mp = null;
    Object.keys(lrels).forEach(function (i) { if (/slideMaster$/.test(lrels[i].type)) mp = lrels[i].target; });
    var sd = deck.doc(sp), ld = lp && deck.doc(lp), md = mp && deck.doc(mp);
    var ctx = { deck: deck, k: k, theme: mp ? themeColors(deck, mp) : { clr: {}, fonts: {} }, masterDoc: md, layoutDoc: ld, master: md && md.documentElement,
      relsOf: function (p) { return deck.rels(p); } };
    g.clearRect(0, 0, W2, H2);
    var bgDocs = [{ doc: sd, path: sp }, { doc: ld, path: lp }, { doc: md, path: mp }];
    var showM = function (d) { return !d || attr(d.documentElement, 'showMasterSp') !== '0'; };
    return drawBg(g, ctx, bgDocs, W2, H2).then(function () {
      if (md && showM(ld) && showM(sd)) return drawTree(g, ctx, md.getElementsByTagNameNS('*', 'spTree')[0], mp, true);
    }).then(function () {
      if (ld && showM(sd)) return drawTree(g, ctx, ld.getElementsByTagNameNS('*', 'spTree')[0], lp, true);
    }).then(function () {
      return drawTree(g, ctx, sd.getElementsByTagNameNS('*', 'spTree')[0], sp, false);
    });
  }

  // ---------- 아주 작은 PDF 만들기: 쪽마다 JPEG 한 장 ----------
  function pdfFromJpegs(pages, pw, ph) {
    var enc = new TextEncoder(), parts = [], offs = [], len = 0;
    var add = function (x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    var n = pages.length, objs = 2 + n * 3;
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'.replace(/[\u0080-ÿ]/g, ''));
    var obj = function (i, body) { offs[i] = len; add(i + ' 0 obj\n'); body(); add('\nendobj\n'); };
    obj(1, function () { add('<< /Type /Catalog /Pages 2 0 R >>'); });
    obj(2, function () { var ks = []; for (var i = 0; i < n; i++) ks.push((3 + i * 3) + ' 0 R'); add('<< /Type /Pages /Count ' + n + ' /Kids [' + ks.join(' ') + '] >>'); });
    pages.forEach(function (p, i) {
      var po = 3 + i * 3, io = po + 1, co = po + 2, content = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
      obj(po, function () { add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 ' + io + ' 0 R >> >> /Contents ' + co + ' 0 R >>'); });
      obj(io, function () { add('<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.data.length + ' >>\nstream\n'); add(p.data); add('\nendstream'); });
      obj(co, function () { add('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'); });
    });
    var xref = len, x = 'xref\n0 ' + (objs + 1) + '\n0000000000 65535 f \n';
    for (var i = 1; i <= objs; i++) x += ('000000000' + offs[i]).slice(-10) + ' 00000 n \n';
    add(x + 'trailer\n<< /Size ' + (objs + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
    var out = new Uint8Array(len), o = 0; parts.forEach(function (b) { out.set(b, o); o += b.length; });
    return out;
  }
  function canvasJpeg(c) {
    return new Promise(function (ok) { c.toBlob(function (b) { b.arrayBuffer().then(function (a) { ok(new Uint8Array(a)); }); }, 'image/jpeg', 0.9); });
  }

  // pptx(base64 또는 ArrayBuffer) → PDF Blob. onProgress(i, n)
  function toPdf(pptx, onProgress, fonts) {
    CHOSEN = fonts || null;
    var buf = typeof pptx === 'string' ? Uint8Array.from(atob(pptx), function (c) { return c.charCodeAt(0); }) : pptx;
    return JSZip.loadAsync(buf).then(function (z) {
      var names = Object.keys(z.files).filter(function (n) { return !z.files[n].dir; });
      return Promise.all(names.map(function (n) { return z.files[n].async(/\.(xml|rels)$/.test(n) ? 'string' : 'uint8array'); })).then(function (arr) {
        var files = {}, seen = {}, sample = '가나다ABC';
        names.forEach(function (n, i) {
          files[n] = arr[i];
          if (/^ppt\/(slides|slideLayouts|slideMasters)\/[^\/]+\.xml$/.test(n)) (arr[i].match(/<a:t>[^<]*<\/a:t>/g) || []).forEach(function (t) {
            parse('<x>' + t.slice(5, -6) + '</x>').documentElement.textContent.replace(/\s/g, '').split('').forEach(function (c) { if (!seen[c]) { seen[c] = 1; sample += c; } });
          });
        });
        return loadFonts(sample).then(function () { return new Deck(files); });
      });
    }).then(function (deck) {
      var pres = deck.doc('ppt/presentation.xml').documentElement, sz = path(pres, 'sldSz');
      var cx = +attr(sz, 'cx'), cy = +attr(sz, 'cy'), prel = deck.rels('ppt/presentation.xml');
      var ids = kids(path(pres, 'sldIdLst'), 'sldId').map(function (s) { var id = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'); return prel[id] && prel[id].target; }).filter(Boolean);
      var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = Math.round(W * cy / cx);
      var pages = [], chain = Promise.resolve();
      ids.forEach(function (sp, i) {
        chain = chain.then(function () { return renderSlide(deck, sp, cx, cy, canvas); })
          .then(function () { return canvasJpeg(canvas); })
          .then(function (d) { pages.push({ data: d, w: canvas.width, h: canvas.height }); if (onProgress) onProgress(i + 1, ids.length); });
      });
      return chain.then(function () {
        var pw = Math.round(cx / EMU * 72), ph = Math.round(cy / EMU * 72);
        return new Blob([pdfFromJpegs(pages, pw, ph)], { type: 'application/pdf' });
      });
    });
  }
  window.PptPdf = { toPdf: toPdf, renderSlide: renderSlide, _Deck: Deck };
})();
