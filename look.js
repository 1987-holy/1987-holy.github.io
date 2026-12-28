// 꾸미기: 머리줄의 '🎨 꾸미기' 단추 → 파스텔 색과 제목·본문 글꼴을 고른다. 고른 것은 이 브라우저에만 기억한다(서버 저장 없음).
// 색은 html[data-theme]과 --bg·--accent 같은 변수, 글꼴은 html의 --lk-title(제목)·--lk-body(본문)를 바꾼다. 화면에만 적용하고, 만드는 PPT·노트에는 영향 없음.
// 이 파일을 넣은 페이지(메인, 성가대, 신문 사설, 성탄 순서지)는 같은 저장값을 읽어서 함께 바뀐다.
(function () {
  // 제미나이 키 링크: 주소 끝 #gkey=키 로 열면 이 브라우저에 키를 저장하고 주소에서는 바로 지운다.
  // '#' 뒤는 서버로 보내지지 않아 GitHub에도 남지 않는다. 키는 사이트 파일에 넣지 않는다.
  var GKEY = 'worshipGeminiKey';
  // ▼ 사이트 기본 제미나이 키: 따옴표 안에 키를 붙여 넣으면 어느 기기에서든 키를 묻지 않는다. (비워 두면 꺼짐)
  var BUILTIN_GKEY = '';
  try { if (BUILTIN_GKEY) localStorage.setItem(GKEY, BUILTIN_GKEY); } catch (e) {}
  function takeKey() { try {
    var gm = /(?:^#|[#&])gkey=([^&]+)/.exec(location.hash);
    if (gm) {
      localStorage.setItem(GKEY, decodeURIComponent(gm[1]).trim());
      history.replaceState(null, '', location.pathname + location.search);
      window.__gkeySaved = true;
      var say = function () { if (window.top === window) setTimeout(function () { window.alert('제미나이 키를 이 브라우저에 저장했어요. 이제 설교 초안·성경 퀴즈·어린이 예배 PPT에서 바로 쓸 수 있어요.'); }, 300); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', say); else say();
    }
  } catch (e) {} }
  takeKey(); window.addEventListener('hashchange', takeKey);
  function keyLink() {
    var cur = ''; try { cur = localStorage.getItem(GKEY) || ''; } catch (e) {}
    var k = window.prompt('제미나이 키를 붙여 넣으세요. (이미 이 브라우저에 있으면 그대로 확인을 누르세요)', cur);
    if (k == null) return; k = k.trim(); if (!k) return;
    try { localStorage.setItem(GKEY, k); } catch (e) {}
    var link = location.origin + '/#gkey=' + encodeURIComponent(k);
    var done = function () { window.alert('키가 들어간 링크를 복사했어요. 같이 쓸 분께만 보내 주세요.\n그분이 이 링크를 한 번 열면 그 브라우저에 키가 저장되고 주소에서는 지워져요.\n링크가 다른 사람에게 퍼지면 키를 새로 만들어 바꿔 주세요.'); };
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, function () { window.prompt('이 링크를 복사해 주세요', link); });
    else window.prompt('이 링크를 복사해 주세요', link);
  }
  // [키, 이름, 바탕, 강조색, 강조 옅은색, 글자, 흐린 글자, 선]
  var THEMES = [
    ['mint', '민트', '#F6FCF9', '#17806A', '#D9F3E8', '#1E302C', '#546962', '#D8EAE2'],
    ['paper', '종이', '#FAF9F6', '#5D4B9E', '#EFEDF5', '#26231F', '#625C54', '#E5E2DA'],
    ['p-lavender', '라벤더', '#F7F4FC', '#6B56B0', '#ECE5FA', '#342E44', '#6C6581', '#E6DDF5'],
    ['peach', '복숭아', '#FFF6F1', '#B0573A', '#FDE8DE', '#43342E', '#82685E', '#F6E0D4'],
    ['p-sky', '하늘', '#F2F7FD', '#356DAA', '#E0EDFB', '#2C3746', '#617088', '#D8E6F6'],
    ['lemon', '레몬', '#FFFCEF', '#86690E', '#FBF2CC', '#3D3A2A', '#75704E', '#F2EBC8'],
    ['p-blossom', '벚꽃', '#FFF5F8', '#B0466D', '#FCE5EE', '#44303A', '#836471', '#F7DDE6'],
    ['nightsea', '밤바다', '#1E2230', '#A6B8F0', '#333C5C', '#ECEAF4', '#A3A7BF', '#3A4058']
  ];
  var TKEY = 'church-theme', FKEY = 'church-font', DEF_T = 'mint';
  var DEF = { title: '페이퍼로지', body: '페이퍼로지' };
  // [이름, 글꼴 family, 크기 배율, 설명, 'base'(늘 받는 기본 글꼴)]
  var FONTS = [['페이퍼로지', 'Paperlogy', 1, '기본', 'base'], ['고운바탕', 'Gowun Batang', 1, '예전 제목 글꼴', 'base'], ['고운돋움', 'Gowun Dodum', 1, '예전 본문 글꼴', 'base']];
  var GOOGLE_KO = ['Noto Sans KR', 'Noto Serif KR', 'Nanum Gothic', 'Nanum Myeongjo', 'Nanum Pen Script', 'Nanum Brush Script',
    'Nanum Gothic Coding', 'IBM Plex Sans KR', 'Gothic A1', 'Hahmlet', 'Orbit', 'Black Han Sans', 'Do Hyeon', 'Jua', 'Gaegu', 'Hi Melody',
    'Gamja Flower', 'Poor Story', 'Single Day', 'Stylish', 'Sunflower', 'Yeon Sung', 'Song Myung', 'Dokdo', 'East Sea Dokdo', 'Cute Font',
    'Kirang Haerang', 'Gugi', 'Black And White Picture', 'Dongle', 'Bagel Fat One', 'Diphylleia', 'Gasoek One', 'Grandiflora One', 'Moirai One'];
  var ALL = FONTS.concat(GOOGLE_KO.map(function (g) { return [g, g, 1, '구글 폰트']; }));
  var FALLBACK = { title: ', "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', body: ', "Gowun Dodum", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif' };
  var SAMPLE = { title: '교회 도구함 · 예배 PPT', body: '주일 예배를 함께 준비해요 Aa123' };
  var root = document.documentElement;

  // 색: CSS 변수를 바로 칠한다 (페이지마다 CSS를 따로 두지 않아도 되게)
  function paint(key) {
    var t = THEMES.filter(function (x) { return x[0] === key; })[0] || THEMES[0], st = root.style;
    root.dataset.theme = t[0];
    st.setProperty('--bg', t[2]); st.setProperty('--accent', t[3]); st.setProperty('--accent-soft', t[4]);
    st.setProperty('--ink', t[5]); st.setProperty('--muted', t[6]); st.setProperty('--sub', t[6]); st.setProperty('--line', t[7]);
    var surf = t[0] === 'nightsea' ? '#282D3E' : '#FFFFFF';
    st.setProperty('--surface', surf);
    // 예배 PPT 화면이 쓰는 이름도 같이
    st.setProperty('--fg', t[5]); st.setProperty('--soft', t[4]); st.setProperty('--accent-fg', surf);
    root.style.colorScheme = t[0] === 'nightsea' ? 'dark' : 'light';
  }
  function fontOf(name) { for (var i = 0; i < ALL.length; i++) if (ALL[i][0] === name) return ALL[i]; return null; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function getTheme() { try { return localStorage.getItem(TKEY) || DEF_T; } catch (e) { return DEF_T; } }
  function setTheme(t) { paint(t); try { if (t === DEF_T) localStorage.removeItem(TKEY); else localStorage.setItem(TKEY, t); } catch (e) {} }
  function getLook() {
    var L = { title: DEF.title, body: DEF.body };
    try { var s = JSON.parse(localStorage.getItem(FKEY) || 'null'); if (s) { if (fontOf(s.title)) L.title = s.title; if (fontOf(s.body)) L.body = s.body; } } catch (e) {}
    if (L.title === L.body && L.title !== DEF.title) L = { title: DEF.title, body: DEF.body };
    return L;
  }
  function fontURL(L) {
    var fams = [];
    [L.title, L.body].forEach(function (n) { var f = fontOf(n); if (f && !f[4] && fams.indexOf(f[1]) < 0) fams.push(f[1]); });
    return fams.length ? 'https://fonts.googleapis.com/css2?' + fams.map(function (f) { return 'family=' + f.replace(/ /g, '+'); }).join('&') + '&display=swap' : '';
  }
  function applyLook(L, save) {
    var tf = fontOf(L.title), bf = fontOf(L.body), st = root.style, isDef = L.title === DEF.title && L.body === DEF.body;
    var tv = '"' + tf[1] + '"' + FALLBACK.title, bv = '"' + bf[1] + '"' + FALLBACK.body;
    st.setProperty('--lk-title', tv); st.setProperty('--lk-body', bv);
    st.setProperty('--display', tv); st.setProperty('--body', bv);   // 예배 PPT 화면이 쓰는 이름
    var url = fontURL(L), link = document.getElementById('look-font');
    if (url) {
      if (!link) { link = document.createElement('link'); link.rel = 'stylesheet'; link.id = 'look-font'; }
      if (link.getAttribute('href') !== url) link.href = url;
      document.head.appendChild(link);
    } else if (link) link.parentNode.removeChild(link);
    if (save) try { if (isDef) localStorage.removeItem(FKEY); else localStorage.setItem(FKEY, JSON.stringify(L)); } catch (e) {}
  }
  // 기본 글꼴은 늘 받는다
  (function () { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Gowun+Dodum&display=swap'; document.head.appendChild(l);
    // 페이퍼로지(무료 글꼴)는 구글 폰트에 없어서 따로 받는다. 제목은 ExtraBold(800)까지 쓴다
    var s = document.createElement('style'), b = 'https://cdn.jsdelivr.net/gh/projectnoonnu/2408-3@1.0/Paperlogy-';
    s.textContent = [['400', '4Regular'], ['500', '5Medium'], ['600', '6SemiBold'], ['700', '7Bold'], ['800 900', '8ExtraBold']].map(function (w) { return '@font-face{font-family:Paperlogy;font-weight:' + w[0] + ';font-display:swap;src:url(' + b + w[1] + '.woff2) format("woff2")}'; }).join('');
    document.head.appendChild(s); })();
  paint(getTheme()); applyLook(getLook(), false);
  // 다른 탭(같은 사이트 안의 다른 화면)에서 바꾸면 여기도 따라 바뀐다
  window.addEventListener('storage', function (e) { if (e.key === TKEY) paint(getTheme()); if (e.key === FKEY) applyLook(getLook(), false); });

  var previewLoaded = false;
  function loadPreview() {
    if (previewLoaded) return; previewLoaded = true;
    var text = encodeURIComponent(SAMPLE.title + SAMPLE.body);
    for (var i = 0; i < GOOGLE_KO.length; i += 12) {
      var l = document.createElement('link'); l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?' + GOOGLE_KO.slice(i, i + 12).map(function (f) { return 'family=' + f.replace(/ /g, '+'); }).join('&') + '&text=' + text + '&display=swap';
      document.head.appendChild(l);
    }
    var lf = document.getElementById('look-font'); if (lf) document.head.appendChild(lf);
  }

  var CSS = '.look-dlg{width:min(560px,calc(100vw - 24px));max-height:calc(100vh - 24px);margin:auto;padding:0;box-sizing:border-box;background:var(--surface,#fff);color:var(--ink);border:1px solid var(--line);border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.25);font-family:var(--lk-body);font-size:16px;overflow:hidden}' +
    '.look-dlg[open]{display:flex;flex-direction:column}@supports (height:100dvh){.look-dlg{max-height:calc(100dvh - 24px)}}.look-dlg::backdrop{background:rgba(10,14,24,.45)}' +
    '.look-head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--line)}.look-head b{font-size:1.05rem}' +
    '.look-dlg button{font:inherit;color:var(--ink);cursor:pointer}.look-x{border:0;background:none;font-size:1.1rem;padding:2px 8px;border-radius:8px;color:var(--muted)!important}' +
    '.look-dlg h3{margin:12px 16px 6px;font-size:.85rem;color:var(--muted);font-family:var(--lk-body)}' +
    '.look-sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:4px;padding:0 12px}' +
    '.look-sw button{display:flex;align-items:center;gap:8px;border:1px solid transparent;background:none;border-radius:8px;padding:6px;font-size:.86rem;text-align:left}' +
    '.look-sw button.on{border-color:var(--accent);background:var(--accent-soft)}' +
    '.look-sw .sw{width:22px;height:22px;border-radius:6px;border:2px solid;display:inline-flex;align-items:flex-end;justify-content:flex-end;overflow:hidden;flex:none}.look-sw .sw i{width:10px;height:10px;border-radius:3px 0 0 0}' +
    '.look-for{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px}.look-for button{border:1px solid var(--line);background:var(--bg);border-radius:99px;padding:4px 12px;font-size:.88rem;color:var(--muted)}' +
    '.look-for button.on{background:var(--accent);border-color:var(--accent);color:var(--surface,#fff)}' +
    '.look-q{display:block;width:calc(100% - 32px);margin:8px 16px;box-sizing:border-box;font:inherit;font-size:16px;padding:8px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink)}' +
    '.look-msg{margin:0 16px;font-size:.82rem;color:#c0392b;min-height:0}' +
    '.look-fonts{flex:1 1 auto;min-height:120px;overflow-y:auto;display:grid;gap:6px;align-content:start;padding:2px 16px 8px}' +
    '.look-fonts button{border:2px solid var(--line);border-radius:10px;padding:8px 12px;background:var(--bg);text-align:left;font-size:1.05rem;line-height:1.4;overflow-wrap:anywhere}' +
    '.look-fonts button.on{border-color:var(--accent)}.look-fonts button:disabled{opacity:.4;cursor:default}.look-fonts small{display:block;margin-top:2px;font-family:var(--lk-body);font-size:.74rem;color:var(--muted)}' +
    '.look-acts{display:flex;justify-content:flex-end;gap:8px;padding:10px 16px 12px;border-top:1px solid var(--line)}' +
    '.look-acts .look-key{margin-right:auto}.look-acts button{border:1px solid var(--line);background:var(--bg);border-radius:8px;padding:6px 14px;font-size:.9rem}.look-acts .look-close{background:var(--accent);border-color:var(--accent);color:var(--surface,#fff)}' +
    '@media (max-width:480px){.look-sw{grid-template-columns:repeat(3,minmax(0,1fr));gap:2px;padding:0 10px}.look-sw button{padding:4px;gap:5px;font-size:.78rem}.look-sw .sw{width:18px;height:18px}.look-fonts{min-height:180px}}';

  var dlg, fontFor = 'title', query = '';
  function renderSw() {
    var cur = getTheme();
    dlg.querySelector('.look-sw').innerHTML = THEMES.map(function (t) {
      return '<button type="button" data-t="' + t[0] + '" class="' + (t[0] === cur ? 'on' : '') + '"><span class="sw" style="background:' + t[2] + ';border-color:' + t[3] + '"><i style="background:' + t[3] + '"></i></span>' + esc(t[1]) + '</button>';
    }).join('');
  }
  function renderFonts() {
    var L = getLook(), q = query.trim().toLowerCase(), other = L[fontFor === 'title' ? 'body' : 'title'];
    dlg.querySelector('.look-for').innerHTML = ['title', 'body'].map(function (k) {
      return '<button type="button" data-for="' + k + '" class="' + (fontFor === k ? 'on' : '') + '">' + (k === 'title' ? '제목' : '본문') + ': ' + esc(L[k]) + '</button>';
    }).join('');
    var shown = ALL.filter(function (f) { return !q || f[0].toLowerCase().indexOf(q) >= 0 || f[1].toLowerCase().indexOf(q) >= 0 || f[3].indexOf(q) >= 0; });
    dlg.querySelector('.look-fonts').innerHTML = shown.map(function (f) {
      var same = f[0] === other && f[0] !== DEF.title;   // 페이퍼로지만 제목·본문에 같이 쓸 수 있음
      return '<button type="button" data-f="' + esc(f[0]) + '" class="' + (L[fontFor] === f[0] ? 'on' : '') + '"' + (same ? ' disabled' : '') + ' style="font-family:\'' + f[1] + '\';font-size:' + (1.05 * f[2]) + 'rem">' + SAMPLE[fontFor] +
        '<small>' + esc(f[0]) + ' · ' + (same ? (fontFor === 'title' ? '본문' : '제목') + '에 쓰는 중이라 고를 수 없어요' : esc(f[3])) + '</small></button>';
    }).join('') || '<p class="look-msg" style="color:var(--muted)">찾는 글꼴이 없어요.</p>';
  }
  function build() {
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
    dlg = document.createElement('dialog'); dlg.className = 'look-dlg'; dlg.setAttribute('aria-label', '꾸미기');
    dlg.innerHTML = '<div class="look-head"><b>꾸미기</b><button type="button" class="look-x" aria-label="닫기">✕</button></div>' +
      '<h3>색</h3><div class="look-sw"></div><h3>글꼴 <span style="font-weight:400">(페이퍼로지가 아니면 제목과 본문은 서로 다르게)</span></h3><div class="look-for"></div>' +
      '<input type="search" class="look-q" placeholder="글꼴 이름 찾기 (영어·한글)" autocomplete="off" aria-label="글꼴 이름 찾기">' +
      '<div class="look-fonts"></div><div class="look-acts"><button type="button" class="look-key">제미나이 키 링크 만들기</button><button type="button" class="look-reset">기본값으로</button><button type="button" class="look-close">닫기</button></div>';
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) { dlg.close(); return; }
      var b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.t) { setTheme(b.dataset.t); renderSw(); }
      else if (b.dataset.for) { fontFor = b.dataset.for; renderFonts(); }
      else if (b.dataset.f) { var L = getLook(); L[fontFor] = b.dataset.f; applyLook(L, true); renderFonts(); }
      else if (b.classList.contains('look-key')) keyLink();
      else if (b.classList.contains('look-reset')) { setTheme(DEF_T); applyLook({ title: DEF.title, body: DEF.body }, true); renderSw(); renderFonts(); }
      else if (b.classList.contains('look-x') || b.classList.contains('look-close')) dlg.close();
    });
    dlg.querySelector('.look-q').addEventListener('input', function (e) { query = e.target.value; renderFonts(); });
    document.body.appendChild(dlg);
  }
  window.ChurchLook = { keyLink: keyLink, open: function () { if (!dlg) build(); loadPreview(); renderSw(); renderFonts(); if (!dlg.open) dlg.showModal(); } };
})();
