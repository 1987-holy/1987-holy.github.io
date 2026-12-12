// 글꼴 고르기 — 예배 PPT와 같은 구글 글꼴 목록. 사설 노트와 성탄 순서지가 같이 씀
// 사용: FontPicker(상자, { key: '저장 이름', rows: [{ id:'t', label:'제목', face:'Nanum Myeongjo', bold:true, sample:'...' }, ...], onChange: fn })
// 고른 글꼴은 :root 의 --f{id} (글꼴), --f{id}w (굵기) 로 들어감. 예) --ft, --ftw
(function () {
  var LIST = [
    ['Nanum Myeongjo', '나눔명조'], ['Nanum Gothic', '나눔고딕'], ['Noto Serif KR', '본명조'], ['Noto Sans KR', '본고딕'],
    ['Gowun Batang', '고운바탕'], ['Gowun Dodum', '고운돋움'], ['Gothic A1', '고딕 A1'], ['IBM Plex Sans KR', 'IBM 플렉스 산스'],
    ['Hahmlet', '함렛'], ['Song Myung', '송명'], ['Do Hyeon', '배민 도현체'], ['Jua', '배민 주아체'], ['Black Han Sans', '검은고딕'],
    ['Sunflower', '해바라기'], ['Gaegu', '개구쟁이'], ['Gamja Flower', '감자꽃'], ['Hi Melody', '하이멜로디'], ['Poor Story', '푸어스토리'],
    ['Cute Font', '귀여운 글씨'], ['Dongle', '동글'], ['Orbit', '오르빗'], ['Nanum Pen Script', '나눔손글씨 펜'], ['Nanum Brush Script', '나눔손글씨 붓'],
    ['Yeon Sung', '연성'], ['Gugi', '구기'], ['Stylish', '스타일리시'], ['Single Day', '싱글데이'], ['Bagel Fat One', '베이글']
  ];
  var link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Nanum+Myeongjo:wght@400;700;800&family=Nanum+Gothic:wght@400;700;800&family=Noto+Serif+KR:wght@400;700&family=Noto+Sans+KR:wght@400;700&family=Gowun+Batang:wght@400;700&family=Gowun+Dodum&family=Gothic+A1:wght@400;700&family=IBM+Plex+Sans+KR:wght@400;700&family=Hahmlet:wght@400;700&family=Song+Myung&family=Do+Hyeon&family=Jua&family=Black+Han+Sans&family=Sunflower:wght@300;700&family=Gaegu:wght@400;700&family=Gamja+Flower&family=Hi+Melody&family=Poor+Story&family=Cute+Font&family=Dongle:wght@400;700&family=Orbit&family=Nanum+Pen+Script&family=Nanum+Brush+Script&family=Yeon+Sung&family=Gugi&family=Stylish&family=Single+Day&family=Bagel+Fat+One&display=swap';
  document.head.appendChild(link);
  var css = document.createElement('style');
  css.textContent = '.fp{display:grid;gap:10px}.fp .r{display:grid;grid-template-columns:64px 1fr auto;gap:8px;align-items:center}.fp .r b{font-size:13px}' +
    '.fp select{width:100%;font:inherit;font-size:15px;padding:7px 9px;border:1px solid #e6dfd6;border-radius:9px;background:#fff}.fp label{font-size:13px;white-space:nowrap;display:flex;gap:4px;align-items:center}' +
    '.fp .pv{grid-column:2/4;font-size:21px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#2b2622;margin-top:-4px}';
  document.head.appendChild(css);

  window.FontPicker = function (box, o) {
    var saved = {}; try { saved = JSON.parse(localStorage.getItem(o.key) || '{}') || {}; } catch (e) {}
    var root = document.documentElement.style, cur = {};
    var opts = LIST.map(function (f) { return '<option value="' + f[0] + '">' + f[1] + '</option>'; }).join('');
    box.className = (box.className + ' fp').trim(); box.innerHTML = '';
    function apply(r) {
      var c = cur[r.id];
      root.setProperty('--f' + r.id, "'" + c.face + "'");
      root.setProperty('--f' + r.id + 'w', c.bold ? 700 : 400);
      var pv = box.querySelector('[data-pv="' + r.id + '"]');
      pv.style.fontFamily = "'" + c.face + "'"; pv.style.fontWeight = c.bold ? 700 : 400;
    }
    o.rows.forEach(function (r) {
      cur[r.id] = saved[r.id] || { face: r.face, bold: r.bold !== false };
      var row = document.createElement('div'); row.className = 'r';
      row.innerHTML = '<b>' + r.label + '</b><select>' + opts + '</select><label><input type="checkbox"> 굵게</label><div class="pv" data-pv="' + r.id + '">' + (r.sample || '가나다 신문 사설 노트') + '</div>';
      var sel = row.querySelector('select'), cb = row.querySelector('input');
      sel.value = cur[r.id].face; if (sel.value !== cur[r.id].face) { sel.value = r.face; cur[r.id].face = r.face; }
      cb.checked = cur[r.id].bold;
      function ch() {
        cur[r.id] = { face: sel.value, bold: cb.checked };
        try { localStorage.setItem(o.key, JSON.stringify(cur)); } catch (e) {}
        apply(r);
        document.fonts.load('700 20px "' + sel.value + '"').then(function () { if (o.onChange) o.onChange(cur); }, function () { if (o.onChange) o.onChange(cur); });
      }
      sel.onchange = ch; cb.onchange = ch;
      box.appendChild(row); apply(r);
    });
    return cur;
  };
})();
