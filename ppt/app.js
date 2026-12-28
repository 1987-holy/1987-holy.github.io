// 주일예배 PPT 만들기 — 브라우저에서 PPT를 조립하는 코드 (구글 서버 없이 이 사이트 안에서 만든다)
// 예배 PPT 조립 핵심 코드. 구글 앱스 스크립트(core.gs)와 브라우저 시험 페이지에서 같은 코드를 쓴다.
// 압축 파일은 어댑터로 다룬다: { names(), has(n), text(n), data(n), putText(n, s), putData(n, d), del(n) }
var WorshipCore = (function () {
  'use strict';

  var NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var T = { slide: NS_REL + '/slide', layout: NS_REL + '/slideLayout', notes: NS_REL + '/notesSlide', image: NS_REL + '/image',
    master: NS_REL + '/slideMaster', theme: NS_REL + '/theme', font: NS_REL + '/font' };
  var CT_SLIDE = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml';
  var MEDIA_CT = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp',
    emf: 'image/x-emf', wmf: 'image/x-wmf', tif: 'image/tiff', tiff: 'image/tiff', svg: 'image/svg+xml', wdp: 'image/vnd.ms-photo',
    mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', wmv: 'video/x-ms-wmv', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', fntdata: 'application/x-fontdata' };

  // 메모에 "역할: …"이 없는 테마는 슬라이드 순서로 역할을 정한다
  var LORDS_PRAYER = ['하늘에 계신 우리 아버지여, 이름이 거룩히 여김을 받으시오며, 나라이 임하옵시며, 뜻이 하늘에서 이룬 것 같이 땅에서도 이루어지이다.',
    '오늘날 우리에게 일용할 양식을 주옵시고, 우리가 우리에게 죄지은 자를 사하여 준 것 같이 우리 죄를 사하여 주옵시고, 우리를 시험에 들게 하지 마옵시고, 다만 악에서 구하옵소서. 대개 나라와 권세와 영광이 아버지께 영원히 있사옵나이다. 아멘'];
  var ROLE_ORDER = ['표지', '강조', '순서', '말씀', '설교', '신앙고백', '빈배경'];
  var ROLE_FALLBACK = { 순서단독: '순서', 말씀제목: '순서', 강조: '순서', 교독제목: '순서', 찬송제목: '순서', 축도: '강조', 교독인도: '말씀', 교독회중: '교독인도' };

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function unesc(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
  function dir(p) { return p.slice(0, p.lastIndexOf('/') + 1); }
  function resolve(base, target) {
    if (target.charAt(0) === '/') return target.slice(1);
    var parts = (dir(base) + target).split('/'), out = [];
    parts.forEach(function (p) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); });
    return out.join('/');
  }
  function relPath(fromDir, to) {
    var a = fromDir.split('/').filter(Boolean), b = to.split('/'), i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return new Array(a.length - i + 1).join('../') + b.slice(i).join('/');
  }
  function relsPathOf(p) { return dir(p) + '_rels/' + p.slice(p.lastIndexOf('/') + 1) + '.rels'; }
  function parseRels(xml) {
    var rels = [], re = /<Relationship\b([^>]*)\/?>/g, m;
    while ((m = re.exec(xml))) {
      var a = m[1];
      var g = function (k) { var r = new RegExp('\\b' + k + '="([^"]*)"').exec(a); return r ? unesc(r[1]) : null; };
      rels.push({ id: g('Id'), type: g('Type'), target: g('Target'), mode: g('TargetMode') });
    }
    return rels;
  }
  function relsXml(rels) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      rels.map(function (r) { return '<Relationship Id="' + r.id + '" Type="' + r.type + '" Target="' + esc(r.target) + '"' + (r.mode ? ' TargetMode="' + r.mode + '"' : '') + '/>'; }).join('') +
      '</Relationships>';
  }
  function readRels(z, path) { var p = relsPathOf(path); return z.has(p) ? parseRels(z.text(p)) : []; }
  function readPres(z) {
    var pres = z.text('ppt/presentation.xml');
    var prels = parseRels(z.text('ppt/_rels/presentation.xml.rels'));
    var sz = /<p:sldSz\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/.exec(pres);
    var slides = [], re = /<p:sldId\b[^>]*r:id="([^"]+)"/g, m;
    while ((m = re.exec(pres))) {
      var id = m[1];
      var rel = prels.filter(function (r) { return r.id === id; })[0];
      slides.push(resolve('ppt/presentation.xml', rel.target));
    }
    return { pres: pres, prels: prels, cx: +sz[1], cy: +sz[2], slides: slides };
  }
  function notesText(z, path) {
    var nrel = readRels(z, path).filter(function (r) { return r.type === T.notes; })[0];
    if (!nrel) return '';
    var np = resolve(path, nrel.target); if (!z.has(np)) return '';
    var out = [], re = /<a:t>([\s\S]*?)<\/a:t>/g, m, x = z.text(np);
    while ((m = re.exec(x))) out.push(unesc(m[1]));
    return out.join('');
  }
  function roleOf(z, path, i) {
    var m = /역할\s*[:：]\s*([가-힣0-9]+)/.exec(notesText(z, path));
    return m ? m[1] : ROLE_ORDER[i];
  }

  // ---------- 글자 채우기 ----------
  // 문단 단위로 run 글자를 합쳐 {{토큰}}을 찾는다. 토큰만 있는 문단에 여러 줄 값이 들어가면 줄마다 문단을 복제한다.
  // 한 줄에 들어가야 하는 값(제목 등)이 상자보다 길면 글자 크기를 줄인다
  var ONE_LINE = { 장: 1, 라벨: 1, 제목: 1, 부제: 1, 구절: 1, 설교자: 1, 구절표시: 1, 표지구절표시: 1, 날짜: 1 };
  function textWidthEm(s) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      w += c === 32 ? 0.3 : (c >= 0x1100 ? 1.0 : (/[A-Z0-9]/.test(s[i]) ? 0.62 : 0.5));
    }
    return w;
  }
  function shrinkToFit(p, text, boxCx) {
    var m = /\bsz="(\d+)"/.exec(p);
    if (!m || !boxCx) return p;
    var sz = +m[1], widthEmu = textWidthEm(text) * sz / 100 * 12700, room = boxCx * 0.92;
    if (widthEmu <= room) return p;
    var nsz = Math.max(Math.round(sz * 0.45 / 100) * 100, Math.floor(sz * room / widthEmu / 100) * 100);
    return p.replace(/\bsz="\d+"/g, 'sz="' + nsz + '"');
  }
  var AREA_FIT = { 본문: 1, 말씀: 1, 표지말씀: 1 };
  // 상자 넓이·높이 안에 들어가도록 글자 크기를 정한다 (줄바꿈 포함)
  function fitArea(p, text, boxCx, boxCy) {
    var m = /\bsz="(\d+)"/.exec(p);
    if (!m || !boxCx || !boxCy) return p;
    var sz = +m[1], minSz = Math.round(sz * 0.5);
    var need = function (z) {
      var em = z / 100 * 12700, perLine = Math.max(1, Math.floor(boxCx * 0.94 / em));
      var lines = 0; text.split('\n').forEach(function (l) { lines += Math.max(1, Math.ceil(textWidthEm(l) / perLine)); });
      return lines * em * 1.3;
    };
    var z = sz; while (z > minSz && need(z) > boxCy * 0.95) z -= 100;
    return z === sz ? p : p.replace(/\bsz="\d+"/g, 'sz="' + z + '"');
  }
  function fillParagraphs(xml, values, boxCx, boxCy) {
    return xml.replace(/<a:p>[\s\S]*?<\/a:p>|<a:p [\s\S]*?<\/a:p>/g, function (p) {
      var runs = p.match(/<a:r>[\s\S]*?<\/a:r>/g);
      if (!runs) return p;
      var joined = runs.map(function (r) { var t = /<a:t>([\s\S]*?)<\/a:t>/.exec(r); return t ? unesc(t[1]) : ''; }).join('');
      if (!/\{\{[^}]+\}\}/.test(joined)) return p;
      var valueOf = function (k) { var v = values[k.trim()]; return v == null ? '' : String(v); };
      var setText = function (text) {
        var first = true;
        return p.replace(/<a:r>[\s\S]*?<\/a:r>/g, function (r) {
          if (!first) return '';
          first = false;
          return r.replace(/<a:t>[\s\S]*?<\/a:t>|<a:t\/>/, '<a:t>' + esc(text) + '</a:t>');
        });
      };
      var only = /^\s*\{\{([^}]+)\}\}\s*$/.exec(joined);
      if (only) {
        var key = only[1].trim(), whole = valueOf(key);
        return whole.split('\n').map(function (line) {
          var q = setText(line);
          if (ONE_LINE[key]) return shrinkToFit(q, line, boxCx);
          if (AREA_FIT[key]) return fitArea(q, whole, boxCx, boxCy);
          return q;
        }).join('');
      }
      var text = joined.replace(/\{\{([^}]+)\}\}/g, function (_, k) { return valueOf(k).replace(/\n/g, ' '); });
      return shrinkToFit(setText(text), text, boxCx);
    });
  }
  // 테마 표지에 표지 말씀 자리가 없으면 날짜 칸을 본떠 그 밑에 말씀·[구절] 칸을 하나 더 만든다
  // 표지 글씨(그림 빼고)를 d만큼 아래로 내린다
  function moveCover(xml, d) {
    if (!d) return xml;
    return xml.replace(/<p:(sp|cxnSp|pic)>[\s\S]*?<\/p:\1>/g, function (s, tag) {
      if (tag === 'pic' && !/<p:cNvPr\b[^>]*name="Script"/.test(s)) return s;   // 배경 그림은 두고 'Merry Christmas' 같은 장식 글씨만 같이 내린다
      return s.replace(/<a:off x="(-?\d+)" y="(-?\d+)"\/>/, function (m, x, y) { return '<a:off x="' + x + '" y="' + (+y + d) + '"/>'; });
    });
  }
  // 제목과 날짜 사이 선을 빼고, 빈 만큼 날짜를 up만큼 올려 붙인다
  function dropCoverLine(xml, up) {
    xml = xml.replace(/<p:cxnSp>[\s\S]*?<\/p:cxnSp>/g, '');
    return !up ? xml : xml.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, function (s) { return s.indexOf('{{날짜}}') < 0 ? s : moveCover(s, -up); });
  }
  function addCoverVerse(xml, values, down) {
    var date = (xml.match(/<p:sp>[\s\S]*?<\/p:sp>/g) || []).filter(function (s) { return s.indexOf('{{날짜}}') >= 0; })[0];
    if (!date) return xml;
    var off = /<a:off x="(-?\d+)" y="(-?\d+)"\/>/.exec(date), ext = /<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(date);
    var para = /<a:p>[\s\S]*?<\/a:p>|<a:p [\s\S]*?<\/a:p>/.exec(date);
    if (!off || !ext || !para || para[0].indexOf('{{날짜}}') < 0) return xml;
    var sz = +((/\bsz="(\d+)"/.exec(para[0]) || [0, 2800])[1]);
    // 말씀 길이에 맞춰 글자 크기를 정한다: 날짜 밑부터 슬라이드 아래 82% 선 안에 말씀과 [구절]이 다 들어가게
    var y = +off[2] + +ext[2] + 100000, x = +off[1], cx = +ext[1], avail = Math.max(600000, Math.round(6858000 * 0.82) - y);
    var text = String(values && values.표지말씀 || ''), MIN = 1800, start = Math.round(sz * 0.7 / 100) * 100, vs;
    var height = function (z) { var em = z / 100 * 12700, lines = Math.max(1, Math.ceil(textWidthEm(text) / (cx * 0.9 / em))); return (lines + 0.85) * em * 1.45; };
    var fit = function () { vs = start; while (vs > MIN && height(vs) > avail) vs -= 100; return height(vs) <= avail; };
    var centered = Math.abs(x + cx / 2 - 4572000) < 400000;
    fit();
    if (centered && cx < 7300000) {   // 가운데 테마는 칸을 넓혀서 글씨가 더 커지면 넓힌다
      var cx0 = cx, vs0 = vs; cx = 7300000;
      if (fit() && vs > vs0) x = 4572000 - cx / 2; else { cx = cx0; fit(); }
    }
    if (height(vs) > avail) {   // 18pt로도 안 들어가면 옆 그림 테마(오른쪽 칸)는 아래로 더 쓰고, 그래도 안 되면 14pt까지
      if (!centered) avail = Math.max(avail, Math.round(6858000 * 0.92) - y);
      if (!fit()) { MIN = 1400; fit(); }
    }
    var resize = function (p, z) { return p.replace(/\bsz="\d+"/g, 'sz="' + z + '"').replace(/\bb="1"/g, 'b="0"'); };
    var p1 = resize(para[0].replace('{{날짜}}', '{{표지말씀}}'), vs), p2 = resize(para[0].replace('{{날짜}}', '{{표지구절표시}}'), Math.max(1100, Math.round(vs * 0.85 / 100) * 100));
    var d = Math.round(Math.min(down || 0, Math.max(0, (avail - height(vs)) / 2)));   // 말씀까지 합쳐서 가운데로: 남는 높이의 반만큼만 내린다
    var sp = date.replace(para[0], p1 + p2)
      .replace(/<p:cNvPr id="\d+" name="[^"]*"/, '<p:cNvPr id="990" name="Cover Verse"')
      .replace(off[0], '<a:off x="' + Math.round(x) + '" y="' + (y + d) + '"/>')
      .replace(ext[0], '<a:ext cx="' + cx + '" cy="' + (avail - d) + '"/>');
    return moveCover(xml, d).replace('</p:spTree>', glowText(sp) + '</p:spTree>');   // 그림 위에 놓일 수 있어서 글자 둘레에 흰 빛
  }
  // 글자를 한국어로 표시한다: PowerPoint가 한글을 낱말 중간에서 끊지 않고 띄어쓰기에서 줄을 바꾼다 (lang이 없으면 글자 단위로 끊음)
  function koreanText(xml) {
    return xml.replace(/<a:(rPr|endParaRPr|defRPr)\b([^>]*?)(\/?)>/g, function (m, tag, attrs, close) {
      attrs = attrs.replace(/\s(lang|altLang)="[^"]*"/g, '');
      return '<a:' + tag + ' lang="ko-KR" altLang="en-US"' + attrs + close + '>';
    });
  }
  // 그림 위 글씨가 잘 보이게 글자 둘레에만 흰 빛을 준다 (바탕을 깔지 않음)
  function glowText(xml) {
    var glow = '<a:effectLst><a:glow rad="101600"><a:srgbClr val="FFFFFF"><a:alpha val="100000"/></a:srgbClr></a:glow></a:effectLst>';
    return xml.replace(/<a:rPr\b([^>]*?)\/>/g, '<a:rPr$1>' + glow + '</a:rPr>').replace(/<a:rPr\b([^>]*)>([\s\S]*?)<\/a:rPr>/g, function (m, attrs, inner) {
      if (/<a:effectLst|<a:effectDag/.test(inner)) return m;
      var at = inner.search(/<a:(highlight|uLnTx|uLn|uFillTx|uFill|latin|ea|cs|sym|hlinkClick|hlinkMouseOver|rtl|extLst)\b/);
      return '<a:rPr' + attrs + '>' + (at < 0 ? inner + glow : inner.slice(0, at) + glow + inner.slice(at)) + '</a:rPr>';
    });
  }
  function fillTokens(xml, values) {
    return xml.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, function (sp) {
      if (sp.indexOf('{{') < 0) return sp;
      var ext = /<a:xfrm\b[\s\S]*?<a:ext\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/.exec(sp);
      return fillParagraphs(sp, values, ext ? +ext[1] : 0, ext ? +ext[2] : 0);
    });
  }

  // ---------- 가져온 슬라이드를 테마 크기에 맞추기 ----------
  function scaleSlide(xml, k, dx, dy) {
    var num = function (v) { return Math.round(+v * k); };
    // <a:off .../> 와 <a:off ...></a:off> 두 모양 모두 (파이디온 PPT는 뒤쪽 모양을 섞어 쓴다)
    xml = xml.replace(/<a:(off|chOff)\b([^>]*?)(\/>|><\/a:(?:off|chOff)>)/g, function (m, tag, a, end) {
      return '<a:' + tag + a.replace(/\bx="(-?\d+)"/, function (_, v) { return 'x="' + Math.round(+v * k + dx) + '"'; })
        .replace(/\by="(-?\d+)"/, function (_, v) { return 'y="' + Math.round(+v * k + dy) + '"'; }) + end;
    });
    xml = xml.replace(/<a:(ext|chExt)\b([^>]*\bcx="[^"]*"[^>]*?)(\/>|><\/a:(?:ext|chExt)>)/g, function (m, tag, a, end) {
      return '<a:' + tag + a.replace(/\bcx="(\d+)"/, function (_, v) { return 'cx="' + num(v) + '"'; })
        .replace(/\bcy="(\d+)"/, function (_, v) { return 'cy="' + num(v) + '"'; }) + end;
    });
    xml = xml.replace(/<a:(rPr|defRPr|endParaRPr)\b([^>]*)\bsz="(\d+)"/g, function (m, tag, a, v) {
      return '<a:' + tag + a + 'sz="' + Math.max(100, Math.round(+v * k / 100) * 100) + '"';
    });
    xml = xml.replace(/<a:ln\b([^>]*)\bw="(\d+)"/g, function (m, a, v) { return '<a:ln' + a + 'w="' + num(v) + '"'; });
    return xml;
  }

  // 버린 연결(다른 슬라이드로 가는 링크, 개체 등)을 가리키는 요소를 지운다
  function dropRefs(xml, ids) {
    ids.forEach(function (id) {
      var ref = 'r:(?:id|embed|link|pict)="' + id + '"';
      xml = xml.replace(new RegExp('<a:hlink(?:Click|Hover)\\b[^>]*' + ref + '[^>]*?(?:/>|>[\\s\\S]*?</a:hlink(?:Click|Hover)>)', 'g'), '');
      xml = xml.replace(new RegExp('<p:graphicFrame>(?:(?!</p:graphicFrame>)[\\s\\S])*?' + ref + '[\\s\\S]*?</p:graphicFrame>', 'g'), '');
      xml = xml.replace(new RegExp('\\s' + ref, 'g'), '');
    });
    return xml.replace(/<p:custDataLst>[\s\S]*?<\/p:custDataLst>/g, '').replace(/<p:custDataLst\/>/g, '');
  }

  // ---------- 다른 PPT를 원래 모습 그대로 옮기기 (파이디온 설교 PPT) ----------
  // 레이아웃·마스터는 우리 테마의 빈 장으로 바뀌므로, 원래 테마의 색·글꼴·배경을 슬라이드 안에 직접 적어 둔다
  var CLR_NAMES = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
  function relOf(z, path, type) { var r = readRels(z, path).filter(function (x) { return x.type === type; })[0]; return r ? resolve(path, r.target) : null; }
  function clrMapOf(xml, tag) {
    var m = new RegExp('<' + tag + '\\b([^>]*)').exec(xml || ''), map = null;
    if (m) { map = {}; m[1].replace(/(\w+)="(\w+)"/g, function (_, k, v) { map[k] = v; }); }
    return map;
  }
  function srcLook(src, path) {
    src._look = src._look || {};
    var lp = relOf(src, path, T.layout), mp = lp ? relOf(src, lp, T.master) : null, key = (lp || '') + '|' + (mp || '');
    if (src._look[key]) return src._look[key];
    var tp = mp ? relOf(src, mp, T.theme) : null, th = tp && src.has(tp) ? src.text(tp) : '', colors = {};
    CLR_NAMES.forEach(function (n) {
      var m = new RegExp('<a:' + n + '>\\s*<a:(?:srgbClr val="([0-9A-Fa-f]{6})"|sysClr\\b[^>]*lastClr="([0-9A-Fa-f]{6})")').exec(th);
      if (m) colors[n] = (m[1] || m[2]).toUpperCase();
    });
    var font = function (kind, script) {
      var blk = (new RegExp('<a:' + kind + 'Font>([\\s\\S]*?)</a:' + kind + 'Font>').exec(th) || [, ''])[1];
      var f = (new RegExp('<a:' + script + ' typeface="([^"]*)"').exec(blk) || [, ''])[1];
      if (!f && script === 'ea') f = (/<a:font script="Hang" typeface="([^"]*)"/.exec(blk) || [, ''])[1];
      return f;
    };
    var fonts = { '+mn-lt': font('minor', 'latin'), '+mn-ea': font('minor', 'ea'), '+mn-cs': font('minor', 'cs'), '+mj-lt': font('major', 'latin'), '+mj-ea': font('major', 'ea'), '+mj-cs': font('major', 'cs') };
    var lx = lp && src.has(lp) ? src.text(lp) : '', mx = mp && src.has(mp) ? src.text(mp) : '';
    var clrMap = clrMapOf(lx, 'a:overrideClrMapping') || clrMapOf(mx, 'p:clrMap') || { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
    return (src._look[key] = { colors: colors, fonts: fonts, clrMap: clrMap, layout: lp, master: mp, layoutXml: lx, masterXml: mx });
  }
  function hexOf(look, name) { var n = look.clrMap[name] || name; return look.colors[n] || null; }
  function solidColors(xml, look) {
    return xml.replace(/<a:schemeClr val="(\w+)"\s*(?:\/>|>([\s\S]*?)<\/a:schemeClr>)/g, function (m, name, inner) {
      var hex = hexOf(look, name); if (!hex) return m;
      return inner ? '<a:srgbClr val="' + hex + '">' + inner + '</a:srgbClr>' : '<a:srgbClr val="' + hex + '"/>';
    });
  }
  // 글꼴·글자색을 적지 않은 글자는 원래 마스터(테마 본문 글꼴, tx1 색)를 따랐으므로 그 값을 적어 준다
  function explicitText(xml, look) {
    var lt = look.fonts['+mn-lt'], ea = look.fonts['+mn-ea'] || lt, tx = hexOf(look, 'tx1');
    xml = xml.replace(/typeface="(\+m[nj]-(?:lt|ea|cs))"/g, function (m, k) { return look.fonts[k] ? 'typeface="' + esc(look.fonts[k]) + '"' : m; });
    if (!lt && !ea && !tx) return xml;
    return xml.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, function (sp) {
      var styled = /<a:fontRef\b/.test(sp);   // 도형 스타일 글자색을 쓰는 도형은 색을 건드리지 않는다
      sp = sp.replace(/<a:r>(\s*)<a:t>/g, '<a:r>$1<a:rPr/><a:t>');
      return sp.replace(/<a:rPr\b([^>]*?)\/>|<a:rPr\b([^>]*)>([\s\S]*?)<\/a:rPr>/g, function (m, a1, a2, inner) {
        var attrs = a1 != null ? a1 : a2; inner = inner || '';
        var add = '';
        if (!styled && tx && !/Fill>|<a:noFill/.test(inner)) inner = (/^\s*<a:ln\b/.test(inner) ? inner.replace(/(<a:ln\b[\s\S]*?(?:\/>|<\/a:ln>))/, '$1<a:solidFill><a:srgbClr val="' + tx + '"/></a:solidFill>') : '<a:solidFill><a:srgbClr val="' + tx + '"/></a:solidFill>' + inner);
        if (lt && !/<a:latin\b/.test(inner)) add += '<a:latin typeface="' + esc(lt) + '"/>';
        if (ea && !/<a:ea\b/.test(inner)) add += '<a:ea typeface="' + esc(ea) + '"/>';
        if (add) {
          var at = /<a:latin\b[^>]*?(?:\/>|>[\s\S]*?<\/a:latin>)/.exec(inner);
          if (at && add.indexOf('<a:latin') < 0) inner = inner.slice(0, at.index + at[0].length) + add + inner.slice(at.index + at[0].length);
          else {
            var cut = inner.search(/<a:(?:ea|cs|sym|hlinkClick|hlinkMouseOver|rtl|extLst)\b/);
            inner = cut < 0 ? inner + add : inner.slice(0, cut) + add + inner.slice(cut);
          }
        }
        return '<a:rPr' + attrs + '>' + inner + '</a:rPr>';
      });
    });
  }

  // ---------- 조립 ----------
  // out: 테마 파일 어댑터 (여기에 결과를 쓴다)
  // plan: [{template: '역할', values: {...}} | {source: 어댑터, skipFirst: bool}]
  function build(out, plan, fonts) {
    var P = readPres(out);
    var ct = out.text('[Content_Types].xml');

    var templates = {};
    P.slides.forEach(function (path, i) {
      var role = roleOf(out, path, i);
      if (role && !templates[role]) templates[role] = { path: path, xml: out.text(path), rels: readRels(out, path) };
    });
    var pick = function (role) { return templates[role] || templates[ROLE_FALLBACK[role]] || templates['순서']; };
    var blank = templates['빈배경'] || templates['순서'];
    var blankLayout = blank.rels.filter(function (r) { return r.type === T.layout; })[0];
    var blankBg = (/<p:bg>[\s\S]*?<\/p:bg>/.exec(blank.xml) || [''])[0];

    // 원래 슬라이드는 모두 뺀다 (틀은 위에서 읽어 둠)
    var pres = P.pres.replace(/<p:sldIdLst>[\s\S]*?<\/p:sldIdLst>|<p:sldIdLst\/>/, '<p:sldIdLst></p:sldIdLst>');
    var prels = P.prels.filter(function (r) { return r.type !== T.slide; });
    var dropOverride = function (path) { ct = ct.replace(new RegExp('<Override PartName="/' + path.replace(/[.]/g, '\\.') + '"[^>]*/>'), ''); };
    P.slides.forEach(function (path) {
      readRels(out, path).forEach(function (r) {
        if (r.type !== T.notes) return;
        var np = resolve(path, r.target);
        out.del(np); out.del(relsPathOf(np)); dropOverride(np);
      });
      out.del(path); out.del(relsPathOf(path)); dropOverride(path);
    });

    var n = 0, mediaN = 0, nextId = 256;
    var ridN = 1000;
    var sldIds = [];
    var seenExt = {};
    (ct.match(/<Default Extension="[^"]+"/g) || []).forEach(function (m) { seenExt[/"([^"]+)"/.exec(m)[1].toLowerCase()] = true; });
    var addSlide = function (xml, rels) {
      n++;
      var path = 'ppt/slides/slide' + n + '.xml';
      out.putText(path, xml);
      out.putText(relsPathOf(path), relsXml(rels));
      ct = ct.replace('</Types>', '<Override PartName="/' + path + '" ContentType="' + CT_SLIDE + '"/></Types>');
      var rid = 'rId' + (++ridN);
      prels.push({ id: rid, type: T.slide, target: 'slides/slide' + n + '.xml' });
      sldIds.push('<p:sldId id="' + (nextId++) + '" r:id="' + rid + '"/>');
    };

    // 원래 PPT에 심어 둔 글꼴(나눔고딕 등)을 같이 심는다. 교회 PC에 글꼴이 없어도 그대로 보이게
    var fontEntries = [], fontSeen = {}, fontN = 0;
    (pres.match(/<p:font typeface="([^"]*)"/g) || []).forEach(function (m) { fontSeen[/"([^"]*)"/.exec(m)[1]] = true; });
    var embedFonts = function (src) {
      var sp = src.text('ppt/presentation.xml'), lst = /<p:embeddedFontLst>([\s\S]*?)<\/p:embeddedFontLst>/.exec(sp);
      if (!lst) return;
      var srels = parseRels(src.text('ppt/_rels/presentation.xml.rels'));
      (lst[1].match(/<p:embeddedFont>[\s\S]*?<\/p:embeddedFont>/g) || []).forEach(function (ef) {
        var face = (/<p:font typeface="([^"]*)"/.exec(ef) || [])[1];
        if (!face || fontSeen[face]) return;
        var ok = true;
        ef = ef.replace(/r:id="([^"]+)"/g, function (m, id) {
          var r = srels.filter(function (x) { return x.id === id; })[0], from = r ? resolve('ppt/presentation.xml', r.target) : null;
          if (!from || !src.has(from)) { ok = false; return m; }
          var to = 'ppt/fonts/imp' + (++fontN) + '.fntdata', rid = 'rId' + (++ridN);
          out.putData(to, src.data(from));
          prels.push({ id: rid, type: T.font, target: 'fonts/imp' + fontN + '.fntdata' });
          return 'r:id="' + rid + '"';
        });
        if (!ok) return;
        fontSeen[face] = true; fontEntries.push(ef);
        if (!seenExt.fntdata) { ct = ct.replace('</Types>', '<Default Extension="fntdata" ContentType="application/x-fontdata"/></Types>'); seenExt.fntdata = true; }
      });
    };

    plan.forEach(function (step) {
      if (step.template) {
        var t = step.optional ? templates[step.template] : pick(step.template);
        if (!t) return;
        var rels = t.rels.filter(function (r) { return r.type !== T.notes; }).map(function (r) {
          return r.mode === 'External' ? r : { id: r.id, type: r.type, target: relPath('ppt/slides/', resolve(t.path, r.target)) };
        });
        if (step.plainBg) {   // 어린이 말씀 장: 흐리게 만든 배경 그림 대신 순서 장과 같은 또렷한 배경
          var isImg = function (r) { return /\/image$/.test(r.type); }, base = pick('순서');
          var baseImgs = base.rels.filter(isImg).map(function (r) { return relPath('ppt/slides/', resolve(base.path, r.target)); });
          var mine = rels.filter(isImg).map(function (r) { return r.target; });
          var plain = baseImgs.filter(function (x) { return mine.indexOf(x) < 0; }), faded = mine.filter(function (x) { return baseImgs.indexOf(x) < 0; });
          if (plain.length === 1 && faded.length === 1) { rels = rels.map(function (r) { return r.target === faded[0] ? { id: r.id, type: r.type, target: plain[0] } : r; }); step.glow = true; }
        }
        var tx = t.xml;
        if (step.template === '표지') tx = dropCoverLine(tx, step.tight);
        if (step.template === '표지' && step.values && step.values.표지말씀 && tx.indexOf('{{표지말씀}}') < 0) tx = addCoverVerse(tx, step.values, step.down);
        else if (step.template === '표지' && step.down) tx = moveCover(tx, step.down);
        var sx = fillTokens(tx, step.values || {});
        if (step.center) sx = sx.replace(/<a:pPr\b([^>]*?)(\/?)>/g, function (m, at, c) { return '<a:pPr' + at.replace(/\salgn="[^"]*"/, '') + ' algn="ctr"' + c + '>'; }).replace(/<a:p>(?!<a:pPr)/g, '<a:p><a:pPr algn="ctr"/>');   // 가사는 가운데
        sx = koreanText(sx);
        if (step.glow) sx = glowText(sx);
        if (/^교독(인도|회중)$/.test(step.template)) sx = whiteText(sx);
        if (step.template === '표지') sx = sx.replace(/<p:sp>(?:(?!<\/p:sp>)[\s\S])*?Sunday\s*Worship[\s\S]*?<\/p:sp>/gi, '');   // 표지의 Sunday Worship 글귀는 뺀다
        addSlide(sx, rels);
        return;
      }
      if (!step.source) return;
      var src = step.source, S = readPres(src), copied = {};
      var copyPart = function (from) {   // 같은 그림은 한 번만 옮긴다
        if (copied[from]) return copied[from];
        var ext = from.slice(from.lastIndexOf('.') + 1).toLowerCase();
        var to = 'ppt/media/imp' + (++mediaN) + '.' + ext;
        out.putData(to, src.data(from));
        if (!seenExt[ext] && MEDIA_CT[ext]) { ct = ct.replace('</Types>', '<Default Extension="' + ext + '" ContentType="' + MEDIA_CT[ext] + '"/></Types>'); seenExt[ext] = true; }
        return (copied[from] = to);
      };
      if (step.keep) embedFonts(src);
      var k = Math.min(P.cx / S.cx, P.cy / S.cy);
      var dx = Math.round((P.cx - S.cx * k) / 2), dy = Math.round((P.cy - S.cy * k) / 2);
      for (var i = step.skipFirst ? 1 : 0; i < S.slides.length; i++) {
        var path = S.slides[i];
        var xml = src.text(path);
        var srels = readRels(src, path), rels = [], dropped = [];
        srels.forEach(function (r) {
          if (r.type === T.notes) return;
          if (r.type === T.layout) { rels.push({ id: r.id, type: T.layout, target: relPath('ppt/slides/', resolve(blank.path, blankLayout.target)) }); return; }
          if (r.mode === 'External') { rels.push(r); return; }
          var from = resolve(path, r.target);
          if (r.type === T.image || (step.keep && /^ppt\/media\//.test(from))) {   // 그림 (원래 모습 옮기기면 동영상·소리·HD 사진도)
            if (!src.has(from)) { dropped.push(r.id); return; }
            rels.push({ id: r.id, type: r.type, target: relPath('ppt/slides/', copyPart(from)) });
            return;
          }
          dropped.push(r.id);
        });
        xml = dropRefs(xml, dropped);
        if (step.keep) {
          var look = srcLook(src, path);
          if (!/<p:bg>/.test(xml)) {   // 배경을 레이아웃·마스터에서 가져온다
            var owner = /<p:bg>/.test(look.layoutXml) ? look.layout : /<p:bg>/.test(look.masterXml) ? look.master : null;
            var bg = owner ? /<p:bg>[\s\S]*?<\/p:bg>/.exec(owner === look.layout ? look.layoutXml : look.masterXml)[0] : '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>';
            bg = bg.replace(/r:embed="([^"]+)"/g, function (m, id) {
              var br = readRels(src, owner).filter(function (x) { return x.id === id; })[0], bf = br ? resolve(owner, br.target) : null;
              if (!bf || !src.has(bf)) return '';
              var nid = 'rIdBg' + (rels.length + 1);
              rels.push({ id: nid, type: br.type, target: relPath('ppt/slides/', copyPart(bf)) });
              return 'r:embed="' + nid + '"';
            });
            bg = bg.replace(/<p:bgRef\b[^>]*>([\s\S]*?)<\/p:bgRef>/, '<p:bgPr><a:solidFill>$1</a:solidFill><a:effectLst/></p:bgPr>');
            xml = xml.replace(/<p:cSld\b([^>]*)>/, '<p:cSld$1>' + bg);
          }
          xml = explicitText(solidColors(xml, look), look);
          xml = xml.replace(/<p:clrMapOvr>[\s\S]*?<\/p:clrMapOvr>/, '');
          if (dx > 0 || dy > 0) {   // 화면 비율이 다르면: 원래 배경은 슬라이드 크기 그림으로 깔고, 남는 위아래(양옆)는 검게
            var bgx = /<p:bg>[\s\S]*?<\/p:bg>/.exec(xml)[0];
            var fill = (/<p:bgPr>([\s\S]*?)(?:<a:effectLst\/>|<a:effectLst>[\s\S]*?<\/a:effectLst>|<a:effectLst><\/a:effectLst>)?\s*<\/p:bgPr>/.exec(bgx) || [, '<a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>'])[1];
            var sp = '<p:sp><p:nvSpPr><p:cNvPr id="31999" name="원래 배경"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + S.cx + '" cy="' + S.cy + '"/></a:xfrm>' +
              '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' + fill + '<a:ln><a:noFill/></a:ln></p:spPr></p:sp>';
            xml = xml.replace(bgx, '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>');
            xml = xml.replace(/(<p:spTree>[\s\S]*?(?:<\/p:grpSpPr>|<p:grpSpPr\/>))/, '$1' + sp);
          }
        }
        xml = scaleSlide(xml, k, dx, dy);
        if (!/<p:bg>/.test(xml) && blankBg) xml = xml.replace(/<p:cSld\b([^>]*)>/, '<p:cSld$1>' + blankBg);
        addSlide(xml, rels);
        if (step.keep) { out._keep = out._keep || {}; out._keep['ppt/slides/slide' + n + '.xml'] = 1; }
      }
    });

    pres = pres.replace('<p:sldIdLst></p:sldIdLst>', '<p:sldIdLst>' + sldIds.join('') + '</p:sldIdLst>');
    if (fontEntries.length) {
      if (/<\/p:embeddedFontLst>/.test(pres)) pres = pres.replace('</p:embeddedFontLst>', fontEntries.join('') + '</p:embeddedFontLst>');
      else pres = pres.replace(/(<p:notesSz\b[^>]*?(?:\/>|>[\s\S]*?<\/p:notesSz>))/, '$1<p:embeddedFontLst>' + fontEntries.join('') + '</p:embeddedFontLst>');
      var ptag = /<p:presentation\b[^>]*>/.exec(pres)[0], ntag = ptag.replace(/\s(embedTrueTypeFonts|saveSubsetFonts)="[^"]*"/g, '');
      pres = pres.replace(ptag, ntag.replace(/<p:presentation\b/, '<p:presentation embedTrueTypeFonts="1" saveSubsetFonts="1"'));
    }
    out.putText('ppt/presentation.xml', pres);
    out.putText('ppt/_rels/presentation.xml.rels', relsXml(prels));
    out.putText('[Content_Types].xml', ct);
    if (out.has('docProps/app.xml')) out.putText('docProps/app.xml', out.text('docProps/app.xml').replace(/<Slides>\d+<\/Slides>/, '<Slides>' + n + '</Slides>'));
    if (fonts !== 'none') useGoogleFonts(out, fonts);
    return n;
  }

  // 글꼴은 사이트에서 고른 세 가지로 바꾼다: 제목(테마의 고운바탕 자리), 본문(테마의 나눔고딕 자리), 악보(찬송가·교독문 파일의 나머지 한글 글꼴)
  // 기본값은 김정철 명조·고딕 Bold, HY헤드라인M. 고른 글꼴은 PPT를 띄울 컴퓨터에 설치되어 있어야 한다
  // 윈도우 PowerPoint는 김정철체를 굵기마다 따로 된 이름('... Bold')으로만 찾는다. 'Kim jung chul Gothic'이라고 쓰면 맑은 고딕으로 바뀐다
  var KEEP_FONTS = /^(\+m[nj]-(lt|ea|cs)|Arial|Arial Black|Calibri|Cambria|Times New Roman|Symbol|Wingdings.*|Great Vibes)$/i;
  var HYMN_FONT = 'HY헤드라인M';
  var KJC_MYUNGJO = 'Kim jung chul Myungjo Bold', KJC_GOTHIC = 'Kim jung chul Gothic Bold';
  // PDF는 구글 슬라이드를 거쳐 만들어서 구글 글꼴만 쓸 수 있다: 제목 나눔명조, 본문·악보 나눔고딕, 모두 굵게
  var PDF_FONTS = { title: { face: 'Nanum Myeongjo', bold: true }, body: { face: 'Nanum Gothic', bold: true }, hymn: { face: 'Nanum Gothic', bold: true } };
  var DEFAULT_FONTS = { title: { face: KJC_MYUNGJO, bold: false }, body: { face: KJC_GOTHIC, bold: false }, hymn: { face: HYMN_FONT, bold: false } };
  function fontSlot(name) {
    if (/^(Gowun Batang|Kim ?jung ?chul ?Myungjo.*)$/i.test(name)) return 'title';
    if (/^(Nanum Gothic|Gowun Dodum|Kim ?jung ?chul ?Gothic.*)$/i.test(name)) return 'body';
    if (KEEP_FONTS.test(name)) return null;
    return 'hymn';
  }
  function useGoogleFonts(z, fonts) {
    var F = {};
    ['title', 'body', 'hymn'].forEach(function (k) {
      var c = fonts && fonts[k], face = c && String(c.face || '').replace(/["<>&]/g, '').trim().slice(0, 64);
      F[k] = face ? { face: face, bold: !!c.bold } : DEFAULT_FONTS[k];
    });
    var swap = function (f) { var k = fontSlot(f); return k ? F[k].face : f; };
    z.names().forEach(function (n) {
      if (!/^ppt\/(slides|slideLayouts|slideMasters|theme)\/[^/]+\.xml$/.test(n)) return;
      if (z._keep && z._keep[n]) return;   // 원래 모습대로 옮긴 슬라이드(파이디온)는 글꼴을 그대로 둔다
      var x = z.text(n);
      // 글자 묶음(rPr)마다 글꼴을 바꾸고 굵게를 맞춘다. 묶음 밖(테마 글꼴 목록 등)은 이름만 바꾼다
      var y = x.replace(/<a:(rPr|defRPr|endParaRPr)\b([^>]*)(?<!\/)>([\s\S]*?)<\/a:\1>|\btypeface="([^"]*)"/g, function (m, tag, attrs, inner, tf) {
        if (!tag) return tf ? 'typeface="' + esc(swap(unesc(tf))) + '"' : m;
        var slot = null;
        inner = inner.replace(/\btypeface="([^"]*)"/g, function (mm, f) {
          if (!f) return mm;
          var k = fontSlot(unesc(f)); if (k && !slot) slot = k;
          return 'typeface="' + esc(swap(unesc(f))) + '"';
        });
        if (slot && (slot !== 'hymn' || F.hymn.bold)) attrs = ' b="' + (F[slot].bold ? 1 : 0) + '"' + attrs.replace(/\sb="[^"]*"/, '');
        return '<a:' + tag + attrs + '>' + inner + '</a:' + tag + '>';
      });
      if (y !== x) z.putText(n, y);
    });
  }

  // 교독문 글자는 인도·회중 모두 흰색으로
  function whiteText(xml) {
    return xml.replace(/<a:(rPr|defRPr|endParaRPr)\b[^>]*(?<!\/)>[\s\S]*?<\/a:\1>/g, function (m) {
      return m.replace(/<a:srgbClr val="[0-9A-Fa-f]{6}"/g, '<a:srgbClr val="FFFFFF"');
    });
  }

  function themeRoles(z) {
    var P = readPres(z);
    return P.slides.map(function (path, i) { return roleOf(z, path, i); });
  }

  // 찬송 파일 첫 장에서 1절 첫 줄을 뽑는다 (제목 후보)
  function hymnFirstLine(z) {
    var P = readPres(z), xml = z.text(P.slides[0]);
    var paras = (xml.match(/<a:p>[\s\S]*?<\/a:p>/g) || []).map(function (p) {
      return (p.match(/<a:t>[\s\S]*?<\/a:t>/g) || []).map(function (t) { return unesc(t.slice(5, -6)); }).join('');
    });
    var line = paras.filter(function (t) { return /^\s*1\s*[.．]/.test(t); })[0] || '';
    return line.replace(/^\s*1\s*[.．]\s*/, '').replace(/[-–~]/g, '').replace(/\s+/g, ' ').trim();
  }

  // ---------- 성경 ----------
  var BOOKS = [
    ['창세기', '창'], ['출애굽기', '출'], ['레위기', '레'], ['민수기', '민'], ['신명기', '신'], ['여호수아', '수'], ['사사기', '삿'], ['룻기', '룻'],
    ['사무엘상', '삼상'], ['사무엘하', '삼하'], ['열왕기상', '왕상'], ['열왕기하', '왕하'], ['역대상', '대상'], ['역대하', '대하'], ['에스라', '스'],
    ['느헤미야', '느'], ['에스더', '에'], ['욥기', '욥'], ['시편', '시'], ['잠언', '잠'], ['전도서', '전'], ['아가', '아'], ['이사야', '사'],
    ['예레미야', '렘'], ['예레미야애가', '애'], ['에스겔', '겔'], ['다니엘', '단'], ['호세아', '호'], ['요엘', '욜'], ['아모스', '암'], ['오바댜', '옵'],
    ['요나', '욘'], ['미가', '미'], ['나훔', '나'], ['하박국', '합'], ['스바냐', '습'], ['학개', '학'], ['스가랴', '슥'], ['말라기', '말'],
    ['마태복음', '마'], ['마가복음', '막'], ['누가복음', '눅'], ['요한복음', '요'], ['사도행전', '행'], ['로마서', '롬'], ['고린도전서', '고전'],
    ['고린도후서', '고후'], ['갈라디아서', '갈'], ['에베소서', '엡'], ['빌립보서', '빌'], ['골로새서', '골'], ['데살로니가전서', '살전'],
    ['데살로니가후서', '살후'], ['디모데전서', '딤전'], ['디모데후서', '딤후'], ['디도서', '딛'], ['빌레몬서', '몬'], ['히브리서', '히'],
    ['야고보서', '약'], ['베드로전서', '벧전'], ['베드로후서', '벧후'], ['요한일서', '요일'], ['요한이서', '요이'], ['요한삼서', '요삼'],
    ['유다서', '유'], ['요한계시록', '계']
  ];
  // "사도행전 10장 44~48절", "행 10:44-48", "시편 23편", "요 3:16" → {book, abbr, file, c1, v1, c2, v2}
  // "행 13:12~15, 22~28"처럼 중간을 건너뛴 구절: 쉼표(,·;)로 나눠 앞 장을 이어받는다
  function parseRef(s) {
    var segs = String(s || '').replace(/[，､、]/g, ',').replace(/；/g, ';').split(/[,;]/), first = parseOne_(segs[0]);
    if (!first || segs.length < 2) return first;
    var parts = [{ c1: first.c1, v1: first.v1, c2: first.c2, v2: first.v2 }], lastC = first.c2;
    for (var i = 1; i < segs.length; i++) {
      var t = segs[i].replace(/[∼～〜]/g, '~').replace(/[：]/g, ':').replace(/[‐‑–—−]/g, '-').replace(/\s+/g, '').replace(/[.．]$/, '');
      if (!t) continue;
      var m = /^(?:(\d+)(?:장|편|:))?(\d+)절?(?:[-~](?:(\d+)(?:장|편|:))?(\d+)절?)?$/.exec(t);
      if (!m) return null;
      var c1 = m[1] ? +m[1] : lastC, v1 = +m[2], c2 = m[3] ? +m[3] : c1, v2 = m[4] ? +m[4] : v1;
      parts.push({ c1: c1, v1: v1, c2: c2, v2: v2 }); lastC = c2;
    }
    first.parts = parts; first.c2 = parts[parts.length - 1].c2; first.v2 = parts[parts.length - 1].v2;
    return first;
  }
  function parseOne_(s) {
    s = String(s || '').replace(/[∼～〜]/g, '~').replace(/[：]/g, ':').replace(/[‐‑–—−]/g, '-').replace(/[.．]\s*$/, '').replace(/\s+/g, ' ').trim();
    var m = /^([가-힣]+(?:\s?[0-9]서)?)\s*(\d+)\s*(?:장|편|:)?\s*(?:(\d+)\s*절?)?\s*(?:[-~–]\s*(?:(\d+)\s*(?:장|편|:)\s*)?(\d+)\s*절?)?$/.exec(s);
    if (!m) return null;
    var name = m[1].replace(/\s/g, ''), idx = -1;
    for (var i = 0; i < BOOKS.length; i++) if (BOOKS[i][0] === name || BOOKS[i][1] === name) { idx = i; break; }
    if (idx < 0) for (var j = 0; j < BOOKS.length; j++) if (BOOKS[j][0].indexOf(name) === 0) { idx = j; break; }
    if (idx < 0) return null;
    var c1 = +m[2], v1 = m[3] ? +m[3] : null, c2 = m[4] ? +m[4] : c1, v2 = m[5] ? +m[5] : v1;
    var file = (idx < 39 ? '1-' + ('0' + (idx + 1)).slice(-2) : '2-' + ('0' + (idx - 38)).slice(-2)) + BOOKS[idx][0] + '.txt';
    return { book: BOOKS[idx][0], abbr: BOOKS[idx][1], file: file, c1: c1, v1: v1, c2: c2, v2: v2 };
  }
  // 개역개정 txt("행10:44 <소제목> 본문") → [{c, v, text}]
  function pickVerses(txt, ref) {
    var out = [], re = /^(\S+?)(\d+):(\d+)\s+(.*)$/;
    txt.split(/\r?\n/).forEach(function (line) {
      var m = re.exec(line.trim()); if (!m) return;
      var c = +m[2], v = +m[3];
      if (ref.parts) { if (ref.parts.some(function (p) { return (c > p.c1 || (c === p.c1 && v >= p.v1)) && (c < p.c2 || (c === p.c2 && v <= p.v2)); })) out.push({ c: c, v: v, text: m[4].replace(/^<[^>]*>\s*/, '').trim() }); return; }
      var after = c > ref.c1 || (c === ref.c1 && (ref.v1 == null || v >= ref.v1));
      var before = c < ref.c2 || (c === ref.c2 && (ref.v2 == null || v <= ref.v2));
      if (after && before) out.push({ c: c, v: v, text: m[4].replace(/^<[^>]*>\s*/, '').trim() });
    });
    return out;
  }
  function refLabel(ref) {
    if (!ref) return '';
    var u = ref.book === '시편' ? '편' : '장';   // 시편은 '편'
    if (ref.parts) {   // 사도행전 13장 12~15절, 22~28절 / 다른 장으로 넘어가면 14장 1~3절
      var prevC = null;
      return ref.book + ' ' + ref.parts.map(function (p) {
        var r = (p.c1 !== prevC ? p.c1 + u + ' ' : '') + p.v1 + (p.c2 !== p.c1 ? '절~' + p.c2 + u + ' ' + p.v2 : p.v2 !== p.v1 ? '~' + p.v2 : '') + '절';
        prevC = p.c2; return r;
      }).join(', ');
    }
    if (ref.v1 == null) return ref.book + ' ' + ref.c1 + u;
    if (ref.c1 === ref.c2) return ref.book + ' ' + ref.c1 + u + ' ' + ref.v1 + (ref.v2 !== ref.v1 ? '~' + ref.v2 : '') + '절';
    return ref.book + ' ' + ref.c1 + u + ' ' + ref.v1 + '절~' + ref.c2 + u + ' ' + ref.v2 + '절';
  }


  // 교독문.txt ("[81] 에베소서 4장" / "인도: …" / "회중: …" / "다같이: …") → {번호: {title, lines}}
  function parseReadings(txt) {
    var out = {}, cur = null;
    String(txt || '').split(/\r?\n/).forEach(function (line) {
      var h = /^\s*\[(\d+)\]\s*(.*)$/.exec(line);
      if (h) { cur = out[+h[1]] = { title: h[2].trim(), lines: [] }; return; }
      var m = /^\s*(인도|회중|다같이)\s*[:：]\s*(.+)$/.exec(line);
      if (m && cur) cur.lines.push({ who: m[1], text: m[2].trim() });
    });
    return out;
  }

  // ---------- 예배 순서 → 조립 계획 ----------
  // lib: { hymn(no) → 어댑터|null, reading(no) → 어댑터|null, bible(file) → 문자열|null }
  // 반환: { plan, problems: [문장…] }
  // 가사를 장으로 나눈다: 빈 줄마다 한 장, 한 덩이가 6줄을 넘으면 4줄씩
  function lyricPages(text) {
    var out = [];
    String(text || '').replace(/\r\n?/g, '\n').split(/\n[ \t\u3000]*\n+/).forEach(function (b) {
      var ls = b.split('\n').map(function (l) { return l.trim(); }).filter(Boolean), per = ls.length > 6 ? 4 : 6;
      for (var i = 0; i < ls.length; i += per) out.push(ls.slice(i, i + per).join('\n'));
    });
    return out;
  }
  function planFromOrder(order, lib) {
    var plan = [], problems = [];
    var bibleCache = {};
    var lesson = null, lessonDone = false;
    if (order.lessonId && lib.lesson) { lesson = lib.lesson(order.lessonId); if (!lesson) problems.push('고른 파이디온 설교 PPT를 찾지 못했어요. 빼고 만들었어요.'); }
    var verses = function (refText) {
      var ref = parseRef(refText);
      if (!ref) { problems.push('성경 구절을 알아볼 수 없어요: ' + refText); return { ref: null, list: [] }; }
      if (!(ref.file in bibleCache)) bibleCache[ref.file] = lib.bible(ref.file);
      var txt = bibleCache[ref.file];
      if (!txt) { problems.push(ref.book + ' 본문 파일을 찾지 못했어요.'); return { ref: ref, list: [] }; }
      var list = pickVerses(txt, ref);
      if (!list.length) problems.push(refLabel(ref) + ' 본문을 찾지 못했어요.');
      return { ref: ref, list: list };
    };
    var bracket = function (s) { return s ? '[' + s + ']' : ''; };
    var shortRef = function (ref) { if (ref && ref.parts) { var pc = null; return ref.abbr + ' ' + ref.parts.map(function (p) { var r = (p.c1 !== pc ? p.c1 + ':' : '') + p.v1 + (p.c2 !== p.c1 ? '~' + p.c2 + ':' + p.v2 : p.v2 !== p.v1 ? '~' + p.v2 : ''); pc = p.c2; return r; }).join(', '); } return ref ? ref.abbr + ' ' + ref.c1 + (ref.v1 != null ? ':' + ref.v1 + (ref.v2 !== ref.v1 || ref.c2 !== ref.c1 ? '~' + (ref.c2 !== ref.c1 ? ref.c2 + ':' : '') + ref.v2 : '') : '') : ''; };

    if (order.cover !== false) {
      var cv = order.coverRef ? verses(order.coverRef) : { list: [] };
      plan.push({ template: '표지', values: {
        날짜: (order.church ? order.church + '  ·  ' : '') + (order.dateLabel || ''), 표지말씀: cv.list.map(function (v) { return v.text; }).join(' '),
        표지구절: shortRef(cv.ref), 표지구절표시: bracket(shortRef(cv.ref)) } });
    }
    var lessonAfterWord = false;   // 설교 제목 바로 뒤가 성경 봉독이면 파이디온 PPT는 말씀 뒤에 (어린이 예배 순서)
    (order.items || []).forEach(function (it, idx, all) {
      switch (it.type) {
        case '주기도문': {   // 어린이 예배 끝: 주기도문 제목 장 + 글 두 장
          plan.push({ template: '순서단독', values: { 제목: '주기도문', 부제: '' } });
          LORDS_PRAYER.forEach(function (t) { plan.push({ template: '말씀', values: { 구절: '주기도문', 본문: t } }); });
          break;
        }
        case '묵도': plan.push({ template: '순서단독', values: { 제목: '묵도', 부제: '' } }); break;   // 묵도는 제목만
        case '축도': {
          var mv = it.ref ? verses(it.ref) : { list: [] };
          plan.push({ template: it.type === '축도' ? '축도' : '강조', values: { 제목: it.type,
            말씀: mv.list.map(function (v) { return v.text; }).join(' '), 구절: shortRef(mv.ref), 구절표시: bracket(shortRef(mv.ref)) } });
          break;
        }
        case '찬송': {
          if (it.book && it.book !== '새찬송가') {   // 어린이 찬송가·금란 찬양집·기타 찬양: 제목 장만 (위에 크게 '190장', 밑에 '엉금엉금 뽕나무 위에')
            var kl = it.label || '찬양', kt = String(it.title || '').trim();
            plan.push({ template: '찬송제목', values: it.no ? { 제목: kl, 부제: kt, 라벨: kl, 장: it.no + '장' } : { 제목: kl, 부제: '', 라벨: kl, 장: kt } });   // 번호 없는 기타 찬양은 제목을 크게
            var ltop = (kt + (it.no ? ' (' + it.no + '장)' : '')).trim();
            var lps = lyricPages(it.lyrics), sco = !lps.length && it.no && lib.score ? lib.score(it.book, +it.no) : null;
            if (sco && sco.lyrics) lps = lyricPages(sco.lyrics);   // 글자만 있는 파일은 테마 배경에 가사로
            else if (sco && sco.names) plan.push(sco.keep ? { source: sco, keep: true } : { source: sco });   // 악보 (가사를 적어 두면 악보 대신 가사)
            else if (sco && sco.failed) problems.push(it.book + ' ' + it.no + '장 악보를 불러오지 못해서 제목만 넣었어요. 잠시 후 다시 만들어 보세요.');
            lps.forEach(function (t) { plan.push({ template: '말씀', center: true, values: { 구절: ltop, 본문: t } }); });
            break;
          }
          var label = it.label || '찬송';
          var withNo = label === '찬송' ? { 제목: '찬송 ' + it.no + '장', 부제: it.title || '' } : { 제목: label, 부제: it.no + '장 | ' + (it.title || '') };
          withNo.라벨 = label; withNo.장 = it.no ? it.no + '장' : ''; if (label !== '찬송') withNo.부제 = it.title || '';
          plan.push({ template: '찬송제목', values: withNo });
          var h = it.no ? lib.hymn(+it.no) : null;
          if (h) plan.push({ source: h }); else problems.push('찬송 ' + it.no + '장 파일을 찾지 못했어요. 제목 장만 넣었어요.');
          break;
        }
        case '교독문': {
          plan.push({ template: '교독제목', values: { 제목: '교독문 ' + it.no + '번', 부제: it.title || '' } });
          var rt = it.no && lib.readingText ? lib.readingText(+it.no) : null;
          if (rt && rt.lines.length) {
            var head = '교독문 ' + it.no + '번' + ((it.title || rt.title) ? ' · ' + (it.title || rt.title) : '');
            rt.lines.forEach(function (ln) {
              plan.push({ template: ln.who === '인도' ? '교독인도' : '교독회중', values: { 구절: head, 누구: ln.who === '인도' ? '인도자' : ln.who, 본문: ln.text } });
            });
          } else {
            var r = it.no ? lib.reading(+it.no) : null;
            if (r) plan.push({ source: r, skipFirst: true }); else problems.push('교독문 ' + it.no + '번 파일을 찾지 못했어요.');
          }
          break;
        }
        case '신앙고백': plan.push({ template: '신앙고백', values: {} }); plan.push({ template: '신앙고백2', values: {}, optional: true }); plan.push({ template: '신앙고백3', values: {}, optional: true }); break;
        case '기도': plan.push({ template: '순서', values: { 제목: it.label || '대표 기도', 부제: it.name || '' } }); break;
        case '찬양대': plan.push({ template: '순서', values: { 제목: it.name || '찬양대', 부제: it.song || '' } }); break;
        case '성경봉독': {
          var sv = verses(it.ref);
          var lbl = refLabel(sv.ref) || it.ref;
          plan.push({ template: '말씀제목', values: { 제목: '성경 봉독', 부제: lbl } });
          var per = Math.max(1, +it.perSlide || 2);
          var multi = sv.list.length && sv.list[0].c !== sv.list[sv.list.length - 1].c;
          for (var i = 0; i < sv.list.length; i += per) {
            plan.push({ template: '말씀', values: { 구절: lbl, 본문: sv.list.slice(i, i + per).map(function (v) {
              return (multi ? v.c + ':' : '') + v.v + ' ' + v.text; }).join('\n') } });
          }
          if (lessonAfterWord && lesson && !lessonDone) { plan.push({ source: lesson, keep: true }); lessonDone = true; lessonAfterWord = false; }
          break;
        }
        case '설교': {
          var pr = parseRef(it.ref);
          plan.push({ template: '설교', values: { 제목: it.title || '', 설교제목: it.title || '', 구절: pr ? refLabel(pr) : (it.ref || ''), 설교자: it.preacher || '' } });
          if (lesson && !lessonDone) {   // 파이디온 설교 PPT는 설교 제목 장 바로 뒤에 (바로 뒤가 성경 봉독이면 말씀 뒤에)
            if (all[idx + 1] && all[idx + 1].type === '성경봉독') lessonAfterWord = true;
            else { plan.push({ source: lesson, keep: true }); lessonDone = true; }
          }
          break;
        }
        case '제목': plan.push({ template: '순서단독', values: { 제목: it.text || '', 부제: '' } }); break;
        case '예식': {
          plan.push({ template: '순서', values: { 제목: it.name || '', 부제: it.sub || '' } });
          if (it.ref) {
            var ev = verses(it.ref), el = refLabel(ev.ref) || it.ref;
            for (var ei = 0; ei < ev.list.length; ei += 2) {
              plan.push({ template: '말씀', values: { 구절: el, 본문: ev.list.slice(ei, ei + 2).map(function (v) { return v.v + ' ' + v.text; }).join('\n') } });
            }
          }
          break;
        }
        case '광고': {
          plan.push({ template: '순서단독', values: { 제목: it.title || '교회 소식', 부제: '' } });
          String(it.body || '').split(/\n\s*\n/).map(function (b) { return b.trim(); }).filter(Boolean).forEach(function (b) {
            plan.push({ template: '말씀', values: { 구절: it.title || '교회 소식', 본문: b } });
          });
          break;
        }
      }
    });
    if (lesson && !lessonDone) { plan.push({ source: lesson, keep: true }); problems.push('예배 순서에 설교가 없어서 파이디온 설교 PPT를 맨 뒤에 붙였어요.'); }
    // 퀴즈 타임: 맨 뒤에. 문제를 모두 낸 다음, 정답은 '정답 확인' 장 뒤에 한꺼번에
    if (order.quiz && order.quiz.length) {
      plan.push({ template: '순서단독', values: { 제목: '퀴즈 타임', 부제: order.quiz.length + '문제' } });
      order.quiz.forEach(function (x, i) { plan.push({ template: '말씀', values: { 구절: (i + 1) + '번 문제', 본문: x.q } }); });
      plan.push({ template: '순서단독', values: { 제목: '정답 확인', 부제: '' } });
      order.quiz.forEach(function (x, i) { plan.push({ template: '말씀', values: { 구절: (i + 1) + '번 정답', 본문: x.a } }); });
    }
    return { plan: plan, problems: problems };
  }

  return { build: build, themeRoles: themeRoles, hymnFirstLine: hymnFirstLine, fillTokens: fillTokens,
    parseRef: parseRef, pickVerses: pickVerses, refLabel: refLabel, planFromOrder: planFromOrder, parseReadings: parseReadings, BOOKS: BOOKS, PDF_FONTS: PDF_FONTS, applyFonts: useGoogleFonts };
})();
if (typeof window !== 'undefined') window.WorshipCore = WorshipCore;



// ---------- 브라우저용 서버 대신 ----------
// 자료는 이 폴더에 있다: themes/tNN.pptx, hymn/020.pptx, reading/81.pptx, bible/2-05.txt, reading.txt
(function () {
  var BASE = new URL('.', document.currentScript.src).href;
  var PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  function get(p, kind, again) {   // 인터넷이 잠깐 끊긴 것이면 한 번 더 받는다
    return fetch(BASE + p, again ? { cache: 'reload' } : {}).then(function (r) { if (!r.ok) { var e = new Error(p + ' 파일이 없어요'); e.missing = r.status === 404; throw e; } return r[kind](); })
      .catch(function (e) { if (again || e.missing) throw e; return new Promise(function (ok) { setTimeout(ok, 800); }).then(function () { return get(p, kind, true); }); });
  }
  function adapter(m) {
    var td = new TextDecoder('utf-8');
    return {
      names: function () { return Object.keys(m); },
      has: function (n) { return Object.prototype.hasOwnProperty.call(m, n); },
      text: function (n) { var v = m[n]; return typeof v === 'string' ? v : td.decode(v); },
      data: function (n) { return m[n]; },
      putText: function (n, s) { m[n] = s; },
      putData: function (n, d) { m[n] = d; },
      del: function (n) { delete m[n]; },
      toBase64: function () {
        var z = new JSZip(), ct = '[Content_Types].xml';
        if (m[ct] != null) z.file(ct, m[ct]);
        Object.keys(m).forEach(function (n) { if (n !== ct) z.file(n, m[n]); });
        return z.generateAsync({ type: 'base64', compression: 'DEFLATE', compressionOptions: { level: 6 }, mimeType: PPTX });
      }
    };
  }
  var zipCache = {};
  function unzipMap(buf) {
    return JSZip.loadAsync(buf).then(function (z) {
      var names = Object.keys(z.files).filter(function (n) { return !z.files[n].dir; });
      return Promise.all(names.map(function (n) { return z.files[n].async('uint8array'); })).then(function (arr) {
        var m = {}; names.forEach(function (n, i) { m[n] = arr[i]; }); return m;
      });
    });
  }
  function zipOf(p) {
    if (!zipCache[p]) zipCache[p] = get(p, 'arrayBuffer').then(unzipMap);
    zipCache[p].catch(function () { delete zipCache[p]; });
    return zipCache[p].then(function (m) { var c = {}; Object.keys(m).forEach(function (n) { c[n] = m[n]; }); return adapter(c); });   // 매번 새 사본
  }
  function pad3(n) { return ('00' + n).slice(-3); }
  var themesP = null;
  function themes() { return themesP || (themesP = get('themes.json', 'json')); }

  function getSetup() {
    return themes().then(function (list) {
      var ORDER = ['신년주일', '봄', '부활절', '여름', '가을', '추수감사절', '겨울', '성탄절', '송년주일'];
      var rank = function (n) { for (var i = 0; i < ORDER.length; i++) if (n.indexOf(ORDER[i]) === 0) return i; return 99; };
      var key = function (n) { return n.replace(/\((\d+)\)/, function (m, d) { return '(' + ('000' + d).slice(-3) + ')'; }); };
      var out = list.map(function (t) {
        var th = (window.THEME_THUMBS || {})[t.name];
        return { id: t.id, name: t.name, preview: th ? '' : BASE + 'themes/' + t.id + '.jpg', cover: t.cover || null };
      });
      out.sort(function (a, b) { return rank(a.name) - rank(b.name) || (key(a.name) < key(b.name) ? -1 : 1); });
      return { themes: out, bibles: ['개역개정'], lastOrder: null };
    });
  }
  function hymnTitle(no) {
    no = parseInt(no, 10); if (!no) return Promise.resolve('');
    if (window.HYMN_TITLES && HYMN_TITLES[no - 1]) return Promise.resolve(HYMN_TITLES[no - 1]);
    return zipOf('hymn/' + pad3(no) + '.pptx').then(function (z) { return WorshipCore.hymnFirstLine(z); }, function () { return ''; });
  }

  // 어린이 악보: 교회 드라이브 '어린이 악보' 폴더에서 중계 서버로 받는다 (저작권 때문에 GitHub에는 올리지 않음)
  var SCORE_KEY = { '찬양의 이유': 'reason', '어린이 찬송가': 'kids' }, scoreListP = null, scoreCache = {};
  // 어린이 찬송가와 같은 곡: h = 새찬송가 장, r = 찬양의 이유 번호 (드라이브에 어린이 찬송가 악보가 있으면 그것이 먼저)
  var KIDS_SAME = {'1':'h1','2':'h4','3':'h5','4':'h2','15':'h626','16':'h19','17':'h29','18':'h629','19':'h79','20':'h64','21':'h21','25':'h15','26':'h32','27':'h28','28':'h27','29':'h37','30':'h31','32':'h35','33':'h10','41':'r41','48':'h18','49':'r193','51':'h623','57':'h48','58':'h46','62':'h55','63':'h53','64':'h54','73':'h77','83':'h566','101':'h90','102':'h89','104':'h94','105':'h95','106':'h85','111':'h84','113':'h576','121':'h115','122':'h109','125':'h121','126':'h111','127':'h114','135':'h110','136':'h119','137':'h140','138':'h137','139':'h144','140':'h151','145':'r168','146':'h149','147':'h233','148':'h161','149':'h159','158':'h185','159':'h196','163':'h195','177':'h200','180':'h203','203':'h208','204':'h210','224':'h550','225':'h438','227':'h496','235':'h524','236':'h526','248':'h264','252':'h250','253':'h263','256':'h288','257':'h287','258':'h285','261':'h420','262':'h286','270':'h564','272':'h225','288':'h226','289':'h562','292':'h305','297':'r86','298':'h330','299':'h204','303':'h585','304':'h351','305':'h352','307':'h364','308':'h369','318':'h569','319':'h393','320':'h405','321':'h570','322':'h222','324':'h430','328':'h567','329':'h60','332':'h412','333':'h417','334':'h410','335':'h404','362':'h436','368':'h315','381':'h314','384':'h621','396':'h478','400':'h568','418':'r59','425':'h213','426':'h216','427':'h214','428':'h325','431':'h559','457':'h579','461':'h588','462':'h589','465':'h593','470':'h631','471':'h630'};
  function sameSong(book, no) { return book === '어린이 찬송가' && KIDS_SAME[+no] || ''; }
  function relayFile(id, v, fresh) {
    return fetch(GEMINI_PROXY + '/lesson-file?id=' + id + '&v=' + v, fresh ? { cache: 'reload' } : {}).then(function (r) { return r.text(); }).then(function (t) {
      var j = JSON.parse(t); if (!j || j.error) throw new Error('악보를 받지 못했어요'); return j;
    }).catch(function (e) { if (fresh) throw e; return relayFile(id, v, true); });
  }
  function scoreList() {
    if (!scoreListP) { scoreListP = relayFile('score-list', Math.floor(Date.now() / 600000)).then(function (j) { return j.scores; }); scoreListP.catch(function () { scoreListP = null; }); }
    return scoreListP;
  }
  window.kidsScoreList = function () { return scoreList().then(function (l) { return function (book, no) { return (l[SCORE_KEY[book]] || []).indexOf(+no) >= 0 || !!sameSong(book, no); }; }); };
  function scoreZip(k) {
    if (!scoreCache[k]) {
      scoreCache[k] = relayFile('score-' + k, 1).then(function (j) { return unzipMap(Uint8Array.from(atob(j.b64), function (c) { return c.charCodeAt(0); })); });
      scoreCache[k].catch(function () { delete scoreCache[k]; });
    }
    return scoreCache[k].then(function (m) { return adapter(Object.assign({}, m)); });
  }
  function buildDeck(order) {
    if (order && order.action === 'coverBg') return themes().then(function (list) {
      var t = list.filter(function (x) { return x.name === order.name; })[0]; return t && t.hasCover ? BASE + 'themes/' + t.id + '_cover.jpg' : '';
    });
    if (order && order.action === 'lessons') return Promise.resolve({ lessons: [], error: '' });
    if (order && order.action === 'lessonInfo') return Promise.resolve(null);
    var started = Date.now();
    var lessonBuf = order.lessonFile && window.WORSHIP_LESSON ? window.WORSHIP_LESSON.buf : null;
    order.lessonId = lessonBuf ? 'file' : ''; order.quizCount = 0;
    order.quiz = (order.quiz || []).filter(function (x) { return x && String(x.q || '').trim() && String(x.a || '').trim(); });
    (order.items || []).forEach(function (it) {
      if (it.type !== '찬송' || !it.no || String(it.title || '').trim()) return;
      if (!it.book || it.book === '새찬송가') { if (window.HYMN_TITLES) it.title = HYMN_TITLES[+it.no - 1] || ''; }   // 어른 찬송가 제목은 새찬송가일 때만
      else if (typeof window.bookTitle === 'function') it.title = window.bookTitle(it.book, +it.no) || '';   // 어린이 찬송가·찬양의 이유는 그 책 제목으로
    });
    var have = { hymn: {}, reading: {}, bible: {}, score: {} }, want = { hymn: {}, reading: {}, bible: {}, score: {} }, readings = {};
    var lib = {
      hymn: function (no) { want.hymn[no] = 1; return have.hymn[no] || null; },
      reading: function (no) { want.reading[no] = 1; return have.reading[no] || null; },
      bible: function (file) { want.bible[file] = 1; return have.bible[file] || null; },
      score: function (book, no) {
        var k = SCORE_KEY[book]; if (!k) return null; k += '-' + no; want.score[k] = 1;
        var own = have.score[k] || null, same = sameSong(book, no), alt = null;
        if (own && own.lyrics) return own;
        if (own && own.names) { if (book === '어린이 찬송가') own.keep = true; return own; }   // 그림이 있는 악보라 원래 모습 그대로
        if (same.charAt(0) === 'r') { want.score['reason-' + same.slice(1)] = 1; alt = have.score['reason-' + same.slice(1)] || null; }
        else if (same) { want.hymn[same.slice(1)] = 1; alt = have.hymn[same.slice(1)] || null; }
        return alt || own;
      },
      readingText: function (no) { return readings[no] || null; },
      lesson: function () { return have.lesson || null; }
    };
    var themeName = '', coverDown = 0, coverTight = 0;
    return Promise.all([
      themes().then(function (list) { var t = list.filter(function (x) { return x.id === order.themeId; })[0]; if (!t) throw new Error('테마를 찾지 못했어요.'); themeName = t.name; coverDown = Math.round((t.down || 0) * 6858000); coverTight = Math.round((t.tight || 0) * 6858000); }),
      get('reading.txt', 'text').then(function (t) { readings = WorshipCore.parseReadings(t); }, function () {})
    ]).then(function () {
      WorshipCore.planFromOrder(JSON.parse(JSON.stringify(order)), lib);   // 1차: 어떤 파일이 필요한지만 알아본다
      var jobs = [];
      Object.keys(want.hymn).forEach(function (no) { jobs.push(zipOf('hymn/' + pad3(no) + '.pptx').then(function (z) { have.hymn[no] = z; }, function () {})); });
      Object.keys(want.reading).forEach(function (no) { jobs.push(zipOf('reading/' + no + '.pptx').then(function (z) { have.reading[no] = z; }, function () {})); });
      Object.keys(want.bible).forEach(function (f) { jobs.push(get('bible/' + f.slice(0, 4) + '.txt', 'text').then(function (t) { have.bible[f] = t; }, function () {})); });
      var sc = Object.keys(want.score);
      if (sc.length) jobs.push(scoreList().then(function (list) {
        return Promise.all(sc.map(function (k) {
          var p = k.split('-'); if ((list[p[0]] || []).indexOf(+p[1]) < 0) return;   // 악보가 없는 곡은 제목만
          return scoreZip(k).then(function (z) {
            var pics = z.names().some(function (n) { return /^ppt\/media\//.test(n); }), txt = pics ? '' : slideTexts(z, true).join('\n\n');
            have.score[k] = txt.trim() ? { lyrics: txt } : z;
          }, function () { have.score[k] = { failed: true }; });
        }));
      }, function () { sc.forEach(function (k) { have.score[k] = { failed: true }; }); }));
      jobs.push(zipOf('themes/' + order.themeId + '.pptx').then(function (z) { have.theme = z; }));
      if (lessonBuf) jobs.push(unzipMap(lessonBuf).then(function (m) { have.lesson = adapter(m); }, function () {}));
      return Promise.all(jobs);
    }).then(function () {
      var out = have.theme;
      var r = WorshipCore.planFromOrder(order, lib);
      r.plan.forEach(function (s) { if (s.template === '말씀') s.plainBg = true; });   // 말씀 장은 연한 바탕 없이 (어린이·어른 모두)
      r.plan.forEach(function (p) { if (p.template === '표지') { p.down = coverDown; p.tight = coverTight; } });   // 빈 공간 가운데로 내릴 만큼 (themes.json의 down)
      var n = WorshipCore.build(out, r.plan, 'none');
      var kids = /^어린이/.test(themeName);
      WorshipCore.applyFonts(out, kids ? { title: { face: 'Jua', bold: false } } : null);   // 김정철 명조·고딕, 찬송가 HY헤드라인M (어린이 제목은 주아체)
      var base = order.fileName || 'PPT';
      return out.toBase64().then(function (b64) {
        return { name: base, slides: n, problems: r.problems, quiz: order.quiz.length ? order.quiz : null, seconds: Math.round((Date.now() - started) / 1000), pptx: b64, pdf: '', pdfError: '' };
      });
    });
  }

  // ---------- 파이디온 설교 PPT: 내 컴퓨터에서 고른 파일 ----------
  // 슬라이드 순서대로 글자를 모으고, '읽을 말씀 ○○ 1:2-3'을 찾아 본문으로 쓴다
  function slideTexts(z, br) {   // br: 줄바꿈(<a:br>)도 줄로 나눈다
    var pres = z.text('ppt/presentation.xml'), rels = z.text('ppt/_rels/presentation.xml.rels'), re = /<p:sldId\b[^>]*r:id="([^"]+)"/g, m, out = [];
    while ((m = re.exec(pres))) {
      var t = (new RegExp('Id="' + m[1] + '"[^>]*Target="([^"]+)"').exec(rels) || new RegExp('Target="([^"]+)"[^>]*Id="' + m[1] + '"').exec(rels) || [])[1];
      if (!t) continue;
      var path = t.charAt(0) === '/' ? t.slice(1) : 'ppt/' + t;
      var x = z.has(path) ? z.text(path) : '';
      var paras = (x.match(/<a:p>[\s\S]*?<\/a:p>/g) || []).map(function (p) {
        return (p.match(/<a:t>[^<]*<\/a:t>|<a:br\b/g) || []).map(function (s) { return s === '<a:br' ? (br ? '\n' : '') : s.slice(5, -6); }).join('');
      }).filter(function (s) { return s.trim(); });
      out.push(paras.join('\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'));
    }
    return out;
  }
  function lessonInfo(buf) {   // 앱스크립트 lessonInfo_와 같은 방법 (드라이브 50MB 넘는 파일은 앱스크립트가 못 열어서 사이트가 직접 찾는다)
    return unzipMap(buf).then(function (m) {
      var z = adapter(m), texts = slideTexts(z), raw = '', fallback = '';
      var pres = z.text('ppt/presentation.xml'), rels = z.text('ppt/_rels/presentation.xml.rels'), re = /<p:sldId\b[^>]*r:id="([^"]+)"/g, mm;
      while (!raw && (mm = re.exec(pres))) {
        var t = (new RegExp('Id="' + mm[1] + '"[^>]*Target="([^"]+)"').exec(rels) || new RegExp('Target="([^"]+)"[^>]*Id="' + mm[1] + '"').exec(rels) || [])[1];
        if (!t) continue;
        var path = t.charAt(0) === '/' ? t.slice(1) : 'ppt/' + t, x = z.has(path) ? z.text(path) : '';
        var runs = (x.match(/<a:t>[^<]*<\/a:t>/g) || []).map(function (q) { return q.slice(5, -6); });
        var txt = runs.join(''), txtSp = runs.join(' ');
        var r = /읽을\s*말씀\s*([가-힣]+\s*\d+\s*(?:장|편)?\s*:?\s*\d+(?:\s*[-~]\s*\d+)?\s*절?)/.exec(txt);
        if (r) raw = r[1].trim();
        if (!fallback && /\d+\s*과/.test(txt)) {   // '읽을 말씀' 장이 없으면 'N과 제목 + 본문' 표지 장에서
          var f2 = /([가-힣]+\s*\d+\s*장\s*\d+(?:\s*[-~]\s*\d+)?\s*절?)/.exec(txt.replace(/^[\s\S]*?\d+\s*과/, ''));
          if (f2) fallback = f2[1].trim();
          var re3 = /([가-힣]{1,8})\s*(\d+)\s*(?:(?:장|편)\s*|[:：]\s*)(\d+(?:\s*[-~]\s*\d+)?)/g, m3;
          while (!fallback && (m3 = re3.exec(txtSp))) { var c3 = m3[1] + ' ' + m3[2] + ':' + m3[3].replace(/\s+/g, ''); if (WorshipCore.parseRef(c3)) fallback = c3; }
        }
      }
      if (!raw) raw = fallback;
      var ref = '';
      if (raw) {
        var pr = WorshipCore.parseRef(raw);
        while (!pr && /^[가-힣]{2,}/.test(raw) && raw.length > 4) { raw = raw.slice(1); pr = WorshipCore.parseRef(raw); }   // 제목 글자가 책 이름 앞에 붙은 경우
        ref = pr ? WorshipCore.refLabel(pr) : raw;
      }
      return { ref: ref, slides: texts.length, text: texts.join('\n\n').slice(0, 30000) };
    });
  }


  // ---------- 퀴즈 타임: 제미나이로 문제 만들기 (키는 중계 서버에만 있음) ----------
  var GEMINI_PROXY = 'https://church-gemini.1987-holy.workers.dev'; // 제미나이 중계 서버 (키는 클라우드플레어에만 있음)
  var QUIZ_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen'];
  function makeQuiz(o) {
    var count = Math.max(1, Math.min(15, parseInt(o.count, 10) || 5));
    var items = o.items || [];
    var sermon = items.filter(function (it) { return it.type === '설교'; })[0] || {};
    var refText = sermon.ref || (items.filter(function (it) { return it.type === '성경봉독'; })[0] || {}).ref || '';
    var pr = refText ? WorshipCore.parseRef(refText) : null;
    var passageP = pr ? get('bible/' + pr.file.slice(0, 4) + '.txt', 'text').then(function (bt) {
      return WorshipCore.refLabel(pr) + '\n' + WorshipCore.pickVerses(bt, pr).map(function (v) { return v.v + ' ' + v.text; }).join('\n');
    }, function () { return ''; }) : Promise.resolve('');
    var lessonP = window.WORSHIP_LESSON ? lessonInfo(window.WORSHIP_LESSON.buf).then(function (i) { return i.text; }, function () { return ''; }) : Promise.resolve('');
    return Promise.all([passageP, lessonP]).then(function (got) {
      var passage = got[0], lessonText = got[1], script = o.script || null;   // script: {mime, b64} 설교 대본 PDF
      if (!passage && !lessonText && !script) throw new Error('퀴즈를 만들 성경 본문이나 설교 PPT가 없어요. 설교 본문을 적거나 설교 PPT를 골라 주세요.');
      var parts = [];
      if (script) parts.push({ inline_data: { mime_type: script.mime || 'application/pdf', data: script.b64 } });
      parts.push({ text: [
        '초등학교 5~6학년 어린이 예배 마지막 "퀴즈 타임"에 낼 문제를 ' + count + '개 만들어 줘.',
        '설교 제목: ' + (sermon.title || ''),
        passage ? '성경 본문 (개역개정):\n' + passage : '',
        lessonText ? '이번 주 설교 PPT에 적힌 글:\n' + lessonText : '',
        script ? '첨부한 파일은 이번 주 설교 대본이야.' : '',
        '규칙:',
        '- 모두 단답형. 정답은 한 단어나 짧은 말(1~6글자 정도, 길어도 한 구절).',
        '- 설교 내용과 성경 본문 내용을 섞어서 내.',
        '- 1번은 아주 쉬운 문제부터 시작해서 뒤로 갈수록 어렵게. 마지막 두세 문제는 본문을 잘 들어야 맞힐 수 있는 문제.',
        '- 어린이가 읽기 쉬운 말로, 한 문제는 한두 문장. "~은 무엇일까요?", "~은 누구일까요?"처럼 끝내.',
        '- 설교나 성경에 없는 내용은 묻지 마. 정답이 여러 개로 갈리는 문제는 피해.',
        '- 숫자, 사람 이름, 장소, 핵심 단어를 골고루.',
        'JSON으로만 답해: {"quiz":[{"q":"문제","a":"정답"}]}'
      ].filter(Boolean).join('\n') });
      var body = JSON.stringify({ contents: [{ role: 'user', parts: parts }], generationConfig: { temperature: 0.7, maxOutputTokens: 12000, responseMimeType: 'application/json' } });
      var lastErr = '';
      function attempt(i, t) {
        if (i >= QUIZ_MODELS.length) return Promise.reject(new Error('퀴즈를 만들지 못했어요: ' + lastErr));
        return fetch(GEMINI_PROXY + '/v1beta/models/' + QUIZ_MODELS[i] + ':generateContent', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body
        }).then(function (res) {
          return res.text().then(function (raw) {
            if (res.ok) {
              var cand = ((JSON.parse(raw).candidates) || [])[0];
              var text = cand && cand.content ? (cand.content.parts || []).filter(function (p) { return p.text && !p.thought; }).map(function (p) { return p.text; }).join('') : '';
              try {
                var a = text.indexOf('{'), b = text.lastIndexOf('}'), q = JSON.parse(text.slice(a, b + 1)).quiz || [];
                q = q.filter(function (x) { return x && x.q && x.a; }).slice(0, count).map(function (x) { return { q: String(x.q).trim(), a: String(x.a).trim() }; });
                if (q.length) return q;
              } catch (e) {}
              lastErr = '답을 읽지 못했어요'; return attempt(i + 1, 0);
            }
            var msg = ''; try { msg = JSON.parse(raw).error.message; } catch (e) { msg = raw.slice(0, 150); }
            lastErr = res.status + ' ' + msg;
            if (res.status === 401 || res.status === 403 || (res.status === 400 && /API key/i.test(msg))) throw new Error('중계 서버의 제미나이 키가 막혔어요. 클라우드플레어 워커의 GEMINI_KEY를 새 키로 바꿔야 해요.');
            if ((res.status === 429 || res.status >= 500) && t < 1) return new Promise(function (ok) { setTimeout(ok, 3000); }).then(function () { return attempt(i, t + 1); });
            return attempt(i + 1, 0);
          });
        }, function (e) { lastErr = String(e && e.message || e); return attempt(i + 1, 0); });
      }
      return attempt(0, 0);
    });
  }

  // 원래 화면 코드가 부르던 google.script.run 모양을 그대로 흉내 낸다
  var API = { getSetup: getSetup, hymnTitle: hymnTitle, buildDeck: buildDeck, lessonInfo: lessonInfo, makeQuiz: makeQuiz };
  function runner(ok, fail) {
    var r = { withSuccessHandler: function (f) { return runner(f, fail); }, withFailureHandler: function (f) { return runner(ok, f); } };
    Object.keys(API).forEach(function (k) {
      r[k] = function (arg) {
        Promise.resolve().then(function () { return API[k](arg); })
          .then(function (v) { if (ok) ok(v); }, function (e) { console.error(e); if (fail) fail(e); });
      };
    });
    return r;
  }
  window.google = window.google || {}; window.google.script = { run: runner(null, null) };
})();
