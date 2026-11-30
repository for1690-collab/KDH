/* ====================================================================================
 * 묻기 (데이터 도우미) — v4.13.8
 * ------------------------------------------------------------------------------------
 * · 앱 오른쪽 아래 [묻기] 단추 → 아래에서 올라오는 대화 시트.
 * · 이 파일은 처음 단추를 누를 때 한 번만 받는다(첫 화면 무게 0).
 * · 질문 해석·계산은 서버(?task=ask)가 한다 — 시트에 있는 값만, 권한 안에서.
 *   여기서는 '앱이 이미 가진 자료'(레시피·공지·메뉴)를 붙이고, 숫자를 앱 규칙(박스/낱개)대로 쓴다.
 * · 대화는 이 기기(localStorage)에만 남는다. 잠그면 지운다. [지우기] 로도 지운다.
 * ================================================================================== */
(function () {
  'use strict';
  if (window.__okgilAsk) return;
  window.__okgilAsk = { v: 'v4.13.8' };

  var LS = 'okgil.ask.v1';
  var MAX_LINES = 30;
  var CHIPS0 = ['우유 얼마나 남았어?', '부족한 품목 뭐야?', '오늘 매출 얼마야?', '최근 발주 이력', '흑임자카페라떼 레시피', '최신 공지 뭐야'];

  var E = {};                 /* 화면 요소 */
  var busy = false;
  var lastQ = '';
  var built = false;

  /* ---------------- 작은 도구 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(String(v).replace(/[,\s원]/g, ''));
    return isFinite(n) ? n : null;
  }
  function fmtN(v) {
    var n = num(v);
    if (n === null) return '—';
    return (Math.round(n * 100) / 100).toLocaleString('ko-KR');
  }
  function won(v) {
    var n = num(v);
    if (n === null) return '—';
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }
  /* 앱의 박스/낱개 표기 규칙 그대로 — '7박스(112개)' */
  function qty(v, name, unit) {
    var n = num(v);
    if (n === null) return '미입력';
    try { if (typeof window.qtyNum === 'function') { var s = window.qtyNum(n, name, unit); if (s) return s; } } catch (e) {}
    var u = String(unit || '');
    return fmtN(n) + (u ? ' ' + u : '');
  }
  function srcLabel(s) {
    var v = String(s || '');
    if (v === '오픈') return '오늘 오픈';
    if (v === '이월') return '전일 마감';
    if (v === '첫적용') return '기준 재계산';
    if (v === '실사') return '현장 실사';
    return v;
  }
  function dtext(d) {
    var s = String(d || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    return (+s.slice(5, 7)) + '월 ' + (+s.slice(8, 10)) + '일';
  }
  function dowOf(d) {
    var s = String(d || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    var t = new Date(s + 'T12:00:00+09:00');
    return '일월화수목금토'.charAt(t.getUTCDay());
  }
  function hhmm(at) {
    var s = String(at || '');
    return s.length >= 16 ? s.slice(11, 16) : '';
  }
  /* 받침에 맞춰 '은/는' — '일반 물품은', '우유는' */
  function eun(word) {
    var w = String(word || '');
    var c = w.charCodeAt(w.length - 1);
    if (c < 0xac00 || c > 0xd7a3) return w + '는';
    return w + (((c - 0xac00) % 28) ? '은' : '는');
  }
  /* 매출 화면이 잠겨 있으면(4자리 암호) 묻기에서도 숫자를 꺼내 보여 주지 않는다. */
  function salesLocked() {
    try { return (typeof window.lockOn === 'function') && window.lockOn(); } catch (e) { return false; }
  }
  function authTok() { try { return (window.__okgilAuth && window.__okgilAuth.tok) || ''; } catch (e) { return ''; } }
  function appUser() { try { return window.__okgilAuth && window.__okgilAuth.user; } catch (e) { return null; } }

  /* ---------------- 캐릭터 (매장 느낌 · 컵) ---------------- */
  var CH = ''
    + '<svg class="ask-chv" viewBox="0 0 64 64" aria-hidden="true" focusable="false">'
    + '<path d="M37.5 6.5 44 4.5l3.2 9.6" fill="none" stroke="#E24E6B" stroke-width="3.2" stroke-linecap="round"/>'
    + '<rect x="9.5" y="15" width="45" height="8.5" rx="4.2" fill="#111214"/>'
    + '<path d="M14 23.5h36l-2.7 28.6A6.4 6.4 0 0 1 40.9 58H23.1a6.4 6.4 0 0 1-6.4-5.9L14 23.5Z" fill="#FFFFFF" stroke="#111214" stroke-width="2.4"/>'
    + '<path d="M15.6 36.5h32.8" stroke="#F6C9D2" stroke-width="7.5" stroke-linecap="round"/>'
    + '<g class="ask-eyes">'
    + '<ellipse cx="26" cy="45.2" rx="2.05" ry="2.55" fill="#111214"/>'
    + '<ellipse cx="38" cy="45.2" rx="2.05" ry="2.55" fill="#111214"/>'
    + '</g>'
    + '<path d="M29.2 50.6c1.7 1.7 4 1.7 5.7 0" fill="none" stroke="#111214" stroke-width="1.9" stroke-linecap="round"/>'
    + '<circle cx="20.6" cy="49.4" r="1.9" fill="#F7BBC6"/>'
    + '<circle cx="43.4" cy="49.4" r="1.9" fill="#F7BBC6"/>'
    + '</svg>';

  var FAB_IN = '<svg class="ask-fi" viewBox="0 0 24 24" aria-hidden="true">'
    + '<path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4 9.4 9.4 0 0 1-3.9-.8L3 20.5l1.3-4.5a8.3 8.3 0 0 1-1-4A8.4 8.4 0 0 1 12 3.6a8.4 8.4 0 0 1 9 7.9Z"/>'
    + '<circle class="sp" cx="9.2" cy="11.6" r="1.15"/><circle class="sp" cx="12.4" cy="11.6" r="1.15"/><circle class="sp" cx="15.6" cy="11.6" r="1.15"/></svg>'
    + '<span>묻기</span>';

  /* ---------------- 스타일 ---------------- */
  var CSS = ''
    + '#fit .ask-fab{position:fixed;right:12px;bottom:calc(64px + env(safe-area-inset-bottom));z-index:40;'
    +   'display:flex;align-items:center;gap:7px;height:46px;padding:0 15px 0 12px;border:1px solid #EFE3DE;'
    +   'border-radius:99px;background:#FFFFFF;color:#2A2523;font-size:13px;font-weight:800;letter-spacing:-.2px;'
    +   'box-shadow:0 6px 18px rgba(17,18,20,.13);-webkit-tap-highlight-color:transparent}'
    + '#fit .ask-fab:active{background:#FDF5F7;transform:scale(.97)}'
    + '#fit .ask-fab .ask-fi{width:22px;height:22px;flex:0 0 22px;fill:none;stroke:#E24E6B;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'
    + '#fit .ask-fab .ask-fi .sp{fill:#E24E6B;stroke:none}'
    + 'body.xact #fit .ask-fab{bottom:calc(134px + env(safe-area-inset-bottom))}'
    + 'body.b-addbar #fit .ask-fab{bottom:calc(132px + env(safe-area-inset-bottom))}'
    + 'body.gated #fit .ask-fab{display:none}'
    + 'body.askOn #fit .ask-fab{display:none!important}'
    + '#fit .ask-fab[hidden]{display:none}'
    /* 시트 */
    + '#fit .ask{position:fixed;inset:0;z-index:92;display:flex;flex-direction:column;justify-content:flex-end}'
    + '#fit .ask[hidden]{display:none}'
    + '#fit .ask-bg{position:absolute;inset:0;background:rgba(12,14,16,.42);opacity:0;transition:opacity .18s ease}'
    + '#fit .ask.on .ask-bg{opacity:1}'
    + '#fit .ask-sheet{position:relative;display:flex;flex-direction:column;background:#FFFFFF;'
    +   'border-radius:20px 20px 0 0;box-shadow:0 -10px 34px rgba(16,24,40,.18);'
    +   'height:88%;max-height:88%;transform:translateY(14px);transition:transform .2s ease}'
    + '#fit .ask.on .ask-sheet{transform:translateY(0)}'
    + '#fit .ask-grab{width:40px;height:4px;border-radius:99px;background:#E7E3E1;margin:8px auto 0;flex:0 0 auto}'
    + '#fit .ask-hd{display:flex;align-items:center;gap:9px;padding:6px 10px 8px 14px;flex:0 0 auto}'
    + '#fit .ask-ch{width:38px;height:38px;flex:0 0 38px;border-radius:12px;background:#FDF2F5;display:flex;align-items:center;justify-content:center}'
    + '#fit .ask-chv{width:30px;height:30px;display:block}'
    + '#fit .ask-eyes{transform-origin:32px 45px;animation:askBlink 5.6s infinite}'
    + '@keyframes askBlink{0%,93%,100%{transform:scaleY(1)}95%,97%{transform:scaleY(.12)}}'
    + '#fit .ask-hd-t{flex:1;min-width:0}'
    + '#fit .ask-hd-t b{display:block;font-size:15.5px;font-weight:800;letter-spacing:-.3px;color:#1B1A19}'
    + '#fit .ask-hd-t span{display:block;font-size:11.5px;color:#7A7573;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '#fit .ask-hb{min-width:44px;height:44px;padding:0 10px;border:0;background:none;color:#6E6A68;font-size:12px;font-weight:700;border-radius:12px}'
    + '#fit .ask-hb:active{background:#F4F2F1}'
    + '#fit .ask-hb.x{width:44px;padding:0;display:flex;align-items:center;justify-content:center}'
    + '#fit .ask-hb.x svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}'
    /* 대화 */
    + '#fit .ask-log{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;'
    +   'overscroll-behavior:contain;padding:4px 14px 8px;display:flex;flex-direction:column;gap:9px;'
    +   'border-top:1px solid #F4F1F0}'
    + '#fit .ask-m{max-width:86%;font-size:13.5px;line-height:1.55;word-break:keep-all;overflow-wrap:anywhere}'
    + '#fit .ask-m.u{align-self:flex-end;background:#E24E6B;color:#FFFFFF;border-radius:15px 15px 4px 15px;padding:9px 13px;font-weight:600}'
    + '#fit .ask-m.a{align-self:flex-start;background:#F7F6F5;color:#1B1A19;border-radius:15px 15px 15px 4px;padding:10px 13px}'
    + '#fit .ask-m.a.err{background:#FDECEE;color:#A02542}'
    + '#fit .ask-m b{font-weight:800}'
    + '#fit .ask-m .k{display:block;font-size:11.5px;font-weight:800;color:#9A9491;margin-bottom:4px;letter-spacing:-.1px}'
    + '#fit .ask-m .big{display:block;font-size:17px;font-weight:800;letter-spacing:-.4px;margin:2px 0 3px;font-variant-numeric:tabular-nums}'
    + '#fit .ask-m .li{display:flex;gap:6px;padding:3px 0;border-bottom:1px dashed #E7E2E0;font-variant-numeric:tabular-nums}'
    + '#fit .ask-m .li:last-child{border-bottom:0}'
    + '#fit .ask-m .li .nm{flex:1;min-width:0;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:keep-all;overflow-wrap:anywhere}'
    + '#fit .ask-m .li .vv{font-weight:800;color:#B23650;white-space:nowrap}'
    + '#fit .ask-m .li .vv.z{color:#C43350}'
    + '#fit .ask-m .sub{display:block;font-size:12px;color:#7A7573;margin-top:3px}'
    + '#fit .ask-m .rl{display:block;font-size:12.5px;color:#4B4746;padding:2px 0 2px 9px;position:relative}'
    + '#fit .ask-m .rl:before{content:"";position:absolute;left:0;top:9px;width:3px;height:3px;border-radius:99px;background:#C9C2BF}'
    + '#fit .ask-m .stp{display:block;font-size:12.5px;color:#3D3938;padding:1px 0}'
    + '#fit .ask-t{display:flex;align-items:center;gap:4px;align-self:flex-start;background:#F7F6F5;border-radius:15px 15px 15px 4px;padding:12px 14px}'
    + '#fit .ask-t i{width:5px;height:5px;border-radius:99px;background:#C49AA5;display:block;animation:askDot 1.1s infinite}'
    + '#fit .ask-t i:nth-child(2){animation-delay:.16s}#fit .ask-t i:nth-child(3){animation-delay:.32s}'
    + '@keyframes askDot{0%,60%,100%{opacity:.35;transform:translateY(0)}30%{opacity:1;transform:translateY(-2px)}}'
    + '#fit .ask-m .retry{margin-top:7px;height:36px;min-width:44px;padding:0 13px;border:1px solid #E8C9D0;background:#FFF;color:#B23650;border-radius:10px;font-size:12.5px;font-weight:800}'
    /* 추천 질문 */
    + '#fit .ask-chips{flex:0 0 auto;display:flex;gap:6px;overflow-x:auto;padding:7px 12px 8px;-webkit-overflow-scrolling:touch;'
    +   'scrollbar-width:none;border-top:1px solid #F4F1F0}'
    + '#fit .ask-chips::-webkit-scrollbar{display:none}'
    + '#fit .ask-chips[hidden]{display:none}'
    + '#fit .ask-chip{flex:0 0 auto;height:36px;padding:0 12px;border:1px solid #EDE7E4;border-radius:99px;background:#FFFFFF;'
    +   'color:#4B4746;font-size:12.5px;font-weight:700;white-space:nowrap}'
    + '#fit .ask-chip:active{background:#FBF6F4}'
    /* 입력 */
    + '#fit .ask-in{flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:8px 12px calc(8px + env(safe-area-inset-bottom));'
    +   'border-top:1px solid #F0ECEA;background:#FFFFFF}'
    + '#fit .ask-in input{flex:1;min-width:0;height:46px;border:1px solid #E9E3E0;border-radius:14px;background:#FBFAF9;'
    +   'padding:0 14px;font-size:16px;color:#1B1A19;outline:none}'
    + '#fit .ask-in input:focus{border-color:#E24E6B;background:#FFFFFF;box-shadow:0 0 0 3px rgba(226,78,107,.1)}'
    + '#fit .ask-send{width:46px;height:46px;flex:0 0 46px;border:0;border-radius:14px;background:#E24E6B;color:#FFFFFF;'
    +   'display:flex;align-items:center;justify-content:center}'
    + '#fit .ask-send[disabled]{background:#EFD3D9}'
    + '#fit .ask-send svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}'
    + '@media (prefers-reduced-motion: reduce){'
    +   '#fit .ask-eyes{animation:none}#fit .ask-t i{animation:none}#fit .ask-sheet,#fit .ask-bg{transition:none}'
    + '}';

  /* ---------------- 화면 만들기 ---------------- */
  function injectCss() {
    if (document.getElementById('askCss')) return;
    var s = document.createElement('style');
    s.id = 'askCss';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  function build() {
    if (built) return;
    var host = document.getElementById('fit') || document.body;
    injectCss();
    var fab = document.getElementById('askFab');
    if (!fab) {
      fab = document.createElement('button');
      fab.className = 'ask-fab';
      fab.id = 'askFab';
      fab.type = 'button';
      fab.setAttribute('aria-label', '묻기 — 재고·매출·발주 물어보기');
      fab.innerHTML = FAB_IN;
      host.appendChild(fab);
    }

    var wrap = document.createElement('div');
    wrap.className = 'ask';
    wrap.id = 'askWrap';
    wrap.hidden = true;
    wrap.innerHTML = ''
      + '<div class="ask-bg" data-ask="close"></div>'
      + '<section class="ask-sheet" role="dialog" aria-modal="true" aria-label="묻기">'
      +   '<div class="ask-grab"></div>'
      +   '<header class="ask-hd">'
      +     '<div class="ask-ch">' + CH + '</div>'
      +     '<div class="ask-hd-t"><b>묻기</b><span>재고·매출·발주·레시피, 뭐든 물어보세요</span></div>'
      +     '<button class="ask-hb" id="askClear" type="button" aria-label="대화 지우기">지우기</button>'
      +     '<button class="ask-hb x" id="askX" type="button" aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>'
      +   '</header>'
      +   '<div class="ask-log" id="askLog" role="log" aria-live="polite"></div>'
      +   '<div class="ask-chips" id="askChips"></div>'
      +   '<form class="ask-in" id="askForm" autocomplete="off">'
      +     '<input id="askQ" type="text" placeholder="예) 우유 얼마나 남았어?" enterkeyhint="send" '
      +       'autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="질문 입력">'
      +     '<button class="ask-send" id="askSend" type="submit" aria-label="보내기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg></button>'
      +   '</form>'
      + '</section>';
    host.appendChild(wrap);

    E.fab = fab; E.wrap = wrap;
    E.log = document.getElementById('askLog');
    E.chips = document.getElementById('askChips');
    E.form = document.getElementById('askForm');
    E.q = document.getElementById('askQ');
    E.send = document.getElementById('askSend');

    fab.addEventListener('click', open);
    document.getElementById('askX').addEventListener('click', function () { close(); });
    document.getElementById('askClear').addEventListener('click', clearAll);
    wrap.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t && t.getAttribute && t.getAttribute('data-ask') === 'close') close();
    });
    E.form.addEventListener('submit', function (ev) { ev.preventDefault(); send(E.q.value); });
    E.q.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); send(E.q.value); }
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !E.wrap.hidden) close();
    });
    /* 잠그면 시트를 닫고 대화를 지운다(남의 화면에 매출·재고가 남지 않게). */
    try {
      var prev = window.__okgilLockApp;
      window.__okgilLockApp = function () {
        try { close(true); clearAll(true); } catch (e) {}
        return prev && prev.apply(this, arguments);
      };
    } catch (e) {}
    built = true;
    restore();
    window.__okgilAskOpen = open;
    window.__okgilAskClose = close;
    if (window.visualViewport) {
      try { window.visualViewport.addEventListener('resize', fitViewport); } catch (e) {}
      try { window.visualViewport.addEventListener('scroll', fitViewport); } catch (e) {}
    }
  }

  /* 키보드가 올라오면 시트를 그만큼 띄운다(아이폰에서 입력창이 가려지지 않게). */
  function fitViewport() {
    if (!E.wrap || E.wrap.hidden) return;
    var vv = window.visualViewport, kb = 0;
    try { kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); } catch (e) { kb = 0; }
    E.wrap.style.paddingBottom = (kb > 60 ? kb : 0) + 'px';
  }

  /* ---------------- 열기/닫기 ---------------- */
  function open() {
    if (!authTok()) return;
    build();
    if (!E.log.childNodes.length) greet();
    E.wrap.hidden = false;
    requestAnimationFrame(function () { E.wrap.classList.add('on'); });
    document.body.classList.add('askOn');
    try { E.fab.setAttribute('aria-expanded', 'true'); } catch (e) {}
    setTimeout(function () { try { E.q.focus({ preventScroll: true }); } catch (e) {} }, 60);
    scrollEnd();
  }
  function close(silent) {
    if (!built || !E.wrap) return;
    E.wrap.classList.remove('on');
    document.body.classList.remove('askOn');
    try { E.fab.setAttribute('aria-expanded', 'false'); } catch (e) {}
    try { E.q.blur(); } catch (e2) {}
    setTimeout(function () { if (!E.wrap.classList.contains('on')) E.wrap.hidden = true; }, 180);
    if (!silent) { try { lastQ = ''; } catch (e3) {} }
  }
  function scrollEnd() {
    setTimeout(function () { try { E.log.scrollTop = E.log.scrollHeight + 200; } catch (e) {} }, 30);
  }

  /* ---------------- 대화 그리기 ---------------- */
  function bubble(role, html, cls) {
    var d = document.createElement('div');
    d.className = 'ask-m ' + role + (cls ? ' ' + cls : '');
    d.innerHTML = html;
    E.log.appendChild(d);
    scrollEnd();
    return d;
  }
  function setChips(list) {
    if (!list || !list.length) { E.chips.hidden = true; E.chips.innerHTML = ''; return; }
    E.chips.hidden = false;
    E.chips.innerHTML = list.slice(0, 6).map(function (c) {
      return '<button class="ask-chip" type="button" data-q="' + esc(c) + '">' + esc(c) + '</button>';
    }).join('');
    Array.prototype.forEach.call(E.chips.querySelectorAll('.ask-chip'), function (b) {
      b.addEventListener('click', function () { send(b.getAttribute('data-q')); });
    });
  }
  function greet() {
    bubble('a', '<span class="k">묻기</span>무엇이든 물어보세요. 재고·매출·발주·레시피·공지를 우리 장부에 있는 값으로만 답해요.');
    setChips(CHIPS0);
  }
  function typing() {
    var d = document.createElement('div');
    d.className = 'ask-t';
    d.id = 'askTyping';
    d.innerHTML = '<i></i><i></i><i></i>';
    E.log.appendChild(d);
    scrollEnd();
  }
  function untyping() {
    var t = document.getElementById('askTyping');
    if (t && t.parentNode) t.parentNode.removeChild(t);
  }

  /* ---------------- 보내기 ---------------- */
  function send(raw) {
    var q = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!q || busy) return;
    if (q.length > 200) q = q.slice(0, 200);
    build();
    if (!authTok()) { close(); return; }
    setChips(null);
    bubble('u', esc(q));
    pushHistory('u', esc(q), q);
    lastQ = q;
    E.q.value = '';
    busy = true;
    E.send.disabled = true;
    typing();
    askServer(q).then(function (res) {
      untyping();
      if (res && res.k === 'recipe') return localRecipe(res, q);
      if (res && res.k === 'notice') return localNotice(res, q);
      render(res, q);
    }).catch(function (err) {
      untyping();
      fail(err);
    }).then(function () {
      busy = false;
      E.send.disabled = false;
    });
  }
  function fail(err) {
    var m = (err && (err.message || err.details)) || String(err || '');
    m = String(m).slice(0, 80);
    var d = bubble('a', '답을 못 받았어요. 잠시 뒤 다시 해볼게요.'
      + (m ? '<span class="sub">' + esc(m) + '</span>' : '')
      + '<br><button class="retry" type="button">다시 시도</button>', 'err');
    var b = d.querySelector('.retry');
    if (b) b.addEventListener('click', function () { if (d.parentNode) d.parentNode.removeChild(d); if (lastQ) send(lastQ); });
  }

  function askServer(q) {
    /* 앱이 앱스크립트에서 직접 서빙되는 경우(롤백 경로)는 google.script.run 이 그 자리에 있다. */
    if (window.google && google.script && google.script.run) {
      return new Promise(function (res, rej) {
        google.script.run.withSuccessHandler(function (v) { res(v); })
          .withFailureHandler(function (e) { rej(e); })
          .askRpc(q, authTok());
      });
    }
    return new Promise(function (resolve, reject) {
      var EXEC = window.__okgilExec;
      if (!EXEC) { reject(new Error('서버 주소를 찾지 못했습니다')); return; }
      var cb = '__okgilAsk' + Math.floor(Math.random() * 1e8);
      var tag = document.createElement('script');
      var done = false;
      function fin(v, err) {
        if (done) return; done = true;
        try { if (tag.parentNode) tag.parentNode.removeChild(tag); } catch (e) {}
        try { delete window[cb]; } catch (e2) {}
        if (err) reject(err); else resolve(v);
      }
      window[cb] = function (v) { fin(v); };
      tag.onerror = function () { fin(null, new Error('서버에 연결하지 못했습니다')); };
      setTimeout(function () { fin(null, new Error('응답이 늦어요(20초)')); }, 20000);
      tag.async = true;
      tag.src = EXEC + '?task=ask&tok=' + encodeURIComponent(authTok())
        + '&q=' + encodeURIComponent(q) + '&cb=' + cb + '&_=' + (+new Date());
      (document.head || document.documentElement).appendChild(tag);
    });
  }

  /* ---------------- 서버 답 → 화면 ---------------- */
  function render(res, q) {
    if (!res) { fail(new Error('빈 응답')); return; }
    if (res.ok === false) {
      if (res.auth === 'login') { close(true); try { if (window.__okgilGate) window.__okgilGate.lock(); } catch (e) {} return; }
      if (res.auth === 'perm' || res.auth === 'change') { bubble('a', esc(res.error || '권한이 없습니다.'), 'err'); return; }
      bubble('a', '답을 만들지 못했어요.' + (res.error ? '<span class="sub">' + esc(res.error) + '</span>' : ''), 'err');
      return;
    }
    var k = res.k;
    if (k === 'nosheet') { renderNoPerm(res); return; }
    if ((k === 'sales' || k === 'close') && salesLocked()) { renderLocked(q); return; }
    if (k === 'hello') { greet(); return; }
    if (k === 'stock') return renderStock(res);
    if (k === 'low') return renderLow(res);
    if (k === 'sales') return renderSales(res);
    if (k === 'close') return renderClose(res);
    if (k === 'order') return renderOrder(res);
    if (k === 'itemprice') return renderItemPrice(res);
    if (k === 'menu') return renderMenu(res);
    if (k === 'menuask') { bubble('a', '어떤 메뉴인가요? 메뉴 이름을 같이 적어 주세요.'); setChips(['아메리카노 가격', '흑임자카페라떼 레시피']); return; }
    if (k === 'nt') { bubble('a', esc((res.item && res.item.n) || '그 품목') + '은(는) 발주 목록에 없어 단가를 몰라요.'); return; }
    /* 못 알아들음 */
    var d = bubble('a', '그건 못 찾았어요. 우리 장부에 있는 것만 답할 수 있어요.<span class="sub">재고·매출·발주·레시피·공지 중에서 물어봐 주세요.</span>');
    pushHistory('a', d.innerHTML, '');
    setChips(CHIPS0.slice(0, 5));
  }

  function keep(html) { pushHistory('a', html, ''); }

  function renderLocked(q) {
    var d = bubble('a', '매출은 잠겨 있어요. 홈의 매출 화면과 같은 4자리 암호로만 열려요.'
      + '<br><button class="retry" type="button">암호 입력하고 보기</button>');
    var b = d.querySelector('.retry');
    if (b) b.addEventListener('click', function () {
      try { if (typeof window.lockOpen === 'function') window.lockOpen(); } catch (e) {}
      var n = 0;
      var t = setInterval(function () {
        n++;
        if (!salesLocked() || n > 85) {
          clearInterval(t);
          if (!salesLocked() && q) send(q);
        }
      }, 700);
    });
    keep(d.innerHTML);
  }

  function renderNoPerm(res) {
    var nm = { stock: '재고', order: '발주', sales: '매출', menu: '메뉴·가격', docs: '자료' }[res.need] || '이 항목';
    bubble('a', esc(nm) + '을(를) 볼 권한이 없어요. 관리자에게 권한을 요청해 주세요.', 'err');
  }

  function renderStock(res) {
    var it = res.item || {};
    var unit = it.u || it.spec || '';
    var cur = num(it.cur);
    var html = '<span class="k">' + esc(it.c || '재고') + '</span><b>' + esc(it.n) + '</b>';
    if (cur === null) {
      html += '<span class="big">미입력</span>이 품목은 재고 수량이 아직 없어요. [재고] 탭에서 실사로 넣어 주세요.';
    } else {
      html += '<span class="big">' + esc(qty(cur, it.n, unit)) + '</span>';
      var sf = num(it.sf);
      if (sf === null) html += '안전재고가 정해져 있지 않아요.';
      else if (cur <= 0) html += '<b>다 떨어졌어요.</b> 지금 발주가 필요해요.';
      else if (cur < sf) html += '<b>' + esc(qty(sf, it.n, unit)) + '</b>보다 적어요 — 채워 두는 게 좋겠어요.';
      else html += '안전재고 ' + esc(qty(sf, it.n, unit)) + '보다 넉넉해요.';
    }
    var rows = [];
    var wk = num(it.wk);
    if (wk !== null) rows.push('주간 소진 ' + esc(qty(wk, it.n, unit)));
    if (res.auto && num(res.auto.q) !== null) rows.push('사용량 ' + esc(qty(res.auto.q, it.n, unit)) + (res.auto.s ? ' · ' + esc(srcLabel(res.auto.s)) : ''));
    if (res.theory && num(res.theory.q) !== null) rows.push('이론재고 ' + esc(qty(res.theory.q, it.n, unit)));
    if (res.rec && num(res.rec.q) !== null) rows.push('발주 추천 ' + esc(qty(res.rec.q, it.n, unit)) + (num(res.rec.price) ? ' · 단가 ' + esc(won(res.rec.price)) : ''));
    if (it.note) rows.push(esc(it.note));
    if (rows.length) html += '<span class="sub">' + rows.join(' · ') + '</span>';
    var d = bubble('a', html);
    keep(d.innerHTML);
    setChips(['부족한 품목 뭐야?', '이번 달 매출 알려줘']);
  }

  function renderLow(res) {
    var rows = res.rows || [];
    if (!rows.length) { var d0 = bubble('a', '부족한 품목이 없어요. 안전재고 아래로 내려간 품목이 하나도 없습니다.'); keep(d0.innerHTML); return; }
    var html = '<span class="k">부족 품목</span><b>' + fmtN(res.total) + '개</b>' + (res.zero ? ' · 0인 것 ' + fmtN(res.zero) + '개' : '') + '<span class="sub">안전재고보다 적거나 같은 품목이에요.</span>';
    rows.forEach(function (r) {
      var u = r.u || r.spec || '';
      var zero = num(r.cur) === 0;
      html += '<div class="li"><span class="nm">' + esc(r.n) + '</span><span class="vv' + (zero ? ' z' : '') + '">' + esc(qty(r.cur, r.n, u)) + '</span></div>';
    });
    if (res.total > rows.length) html += '<span class="sub">' + fmtN(res.total - rows.length) + '개 더 있어요. [재고] 탭의 [부족 품목]에서 전부 볼 수 있어요.</span>';
    var d = bubble('a', html);
    keep(d.innerHTML);
    setChips(['오늘 매출 얼마야?', '최근 발주 이력']);
  }

  function salesLines(o) {
    var out = '';
    out += '<span class="big">' + esc(won(o.total)) + '</span>';
    out += fmtN(o.cnt) + '건 · 객단가 ' + esc(won(o.aov));
    out += '<span class="sub">홀 ' + esc(won(o.hall)) + ' · 배달 ' + esc(won(o.delivery)) + '</span>';
    return out;
  }
  function staleNote(o) {
    if (!o || !o.gen) return '';
    var t = hhmm(o.gen) || String(o.gen).slice(0, 16);
    var age = num(o.cacheAgeMin);
    var st = o.status ? ' · ' + esc(o.status) : '';
    return '<span class="sub">' + esc(String(o.gen).slice(5, 10).replace('-', '/')) + ' ' + esc(t) + ' 수집' + st + (age > 45 ? ' (' + fmtN(Math.round(age / 6) / 10) + '시간 전)' : '') + '</span>';
  }
  function renderSales(res) {
    var html = '', d;
    if (res.scope === 'today') {
      var t = res.today;
      if (!t) { d = bubble('a', '오늘 매출 기록이 아직 없어요. 수집이 돌면 바로 알려 드릴게요.'); keep(d.innerHTML); return; }
      if (!res.isToday) {
        html = '<span class="k">오늘 매출</span>오늘(' + dtext(res.date) + ')은 아직 매출 기록이 없어요 — 영업 전이거나 수집 전이에요.';
        html += '<span class="sub">마지막 수집 ' + esc(String(t.gen).slice(5, 16).replace('-', '/')) + (t.status ? ' · ' + esc(t.status) : '') + '</span>';
        html += '<span class="sub"><b>' + dtext(t.date) + '</b>(' + dowOf(t.date) + ') 매출은 ' + esc(won(t.total)) + ' · ' + fmtN(t.cnt) + '건 · 객단가 ' + esc(won(t.aov)) + '</span>';
      } else {
        html = '<span class="k">' + esc(dtext(t.date)) + '(' + dowOf(t.date) + ') 매출 · ' + (t.status || '영업중') + '</span>' + salesLines(t) + staleNote(t);
      }
      d = bubble('a', html);
      keep(d.innerHTML);
      setChips(['이번 달 매출 알려줘', '어제 매출 얼마였어', '오늘 마감 정산']);
      return;
    }
    if (res.scope === 'day') {
      var dd = (res.days || [])[0];
      html = '<span class="k">' + esc(dtext(res.from)) + '(' + dowOf(res.from) + ') 매출</span>';
      if (!dd) {
        html += '그날은 매출 수집 기록이 없어요.';
      } else {
        html += '<span class="big">' + esc(won(dd.total)) + '</span>';
        html += (dd.cnt ? fmtN(dd.cnt) + '건 · ' : '') + '객단가 ' + esc(won(dd.aov));
        html += '<span class="sub">홀 ' + esc(won(dd.hall)) + ' · 배달 ' + esc(won(dd.delivery)) + '</span>';
        if (!dd.complete) html += '<span class="sub">그날 수집이 ' + esc(dd.atHm || '') + '에 끊겨 중간값이에요 — 마감값이 아니에요.</span>';
        else html += '<span class="sub">' + esc(dd.atHm || '') + ' 수집 기준</span>';
      }
      d = bubble('a', html);
      keep(d.innerHTML);
      setChips(['이번 달 매출 알려줘', '지난달 매출']);
      return;
    }
    /* 기간 */
    var sum = res.sum || { total: 0, cnt: 0, aov: 0, hall: 0, delivery: 0, days: 0 };
    var label = (res.scope === 'month' ? '월 매출' : res.scope === 'week' ? '주 매출' : '기간 매출');
    html = '<span class="k">' + esc(label) + ' · ' + esc(dtext(res.from)) + '~' + esc(dtext(res.to)) + '</span>';
    if (!sum.days) {
      html += '이 기간에는 수집이 끝까지 된 날이 없어요.';
      if (res.prev && res.prev.sum && res.prev.sum.days) {
        var pv = res.prev.sum;
        html += '<span class="sub"><b>' + esc(dtext(res.prev.from)) + '~' + esc(dtext(res.prev.to)) + '</b> 매출은 ' + esc(won(pv.total)) + ' · ' + fmtN(pv.cnt) + '건 · 객단가 ' + esc(won(pv.aov)) + ' (수집이 끝까지 된 ' + fmtN(pv.days) + '일)</span>';
      } else if (res.today && res.today.date) {
        html += '<span class="sub">마지막 수집 ' + dtext(res.today.date) + ' · ' + esc(won(res.today.total)) + '</span>';
      }
      d = bubble('a', html);
      keep(d.innerHTML);
      return;
    }
    html += '<span class="big">' + esc(won(sum.total)) + '</span>';
    html += fmtN(sum.cnt) + '건 · 객단가 ' + esc(won(sum.aov)) + ' · 수집이 끝까지 된 ' + fmtN(sum.days) + '일';
    html += '<span class="sub">홀 ' + esc(won(sum.hall)) + ' · 배달 ' + esc(won(sum.delivery)) + '</span>';
    var days = (res.days || []).slice(-6).reverse();
    days.forEach(function (r) {
      html += '<div class="li"><span class="nm">' + esc(dtext(r.d)) + '(' + dowOf(r.d) + ')' + (r.complete ? '' : ' · 중간') + '</span><span class="vv">' + esc(won(r.total)) + (r.cnt ? ' · ' + fmtN(r.cnt) + '건' : '') + '</span></div>';
    });
    if ((res.partial || []).length) {
      html += '<span class="sub">수집이 중간에 끊긴 ' + fmtN(res.partial.length) + '일(' + esc(res.partial.map(function (x) { return dtext(x); }).slice(0, 4).join('·')) + (res.partial.length > 4 ? ' 등' : '') + ')은 합계에서 뺐어요. 그날 값은 ' + esc(won(res.partialTotal)) + '까지 모였지만 마감값이 아니에요.</span>';
    }
    d = bubble('a', html);
    keep(d.innerHTML);
    setChips(['이번 달 매출 알려줘', '부족한 품목 뭐야?']);
  }

  function renderClose(res) {
    var html = '<span class="k">' + esc(dtext(res.date)) + '(' + dowOf(res.date) + ') 마감 정산</span>';
    if (!res.today) html += '매출 기록이 아직 없어요.';
    else {
      var t = res.today;
      if (String(t.date) === String(res.date)) html += salesLines(t) + staleNote(t);
      else {
        html += '오늘 매출 기록은 아직 없어요.<span class="sub">마지막 수집 ' + dtext(t.date) + ' · ' + esc(won(t.total)) + ' · ' + fmtN(t.cnt) + '건</span>';
      }
    }
    if (res.next) html += nextLine(res.next.milk || {}) + nextLine(res.next.gen || {});
    if (res.low) html += '<span class="sub">부족 품목 ' + fmtN(res.low.total) + '개' + (res.low.zero ? ' (0인 것 ' + fmtN(res.low.zero) + '개)' : '') + '</span>';
    if (!res.salesPerm) html += '<span class="sub">매출은 권한이 없어 빠졌어요.</span>';
    var d = bubble('a', html);
    keep(d.innerHTML);
    setChips(['부족한 품목 뭐야?', '최근 발주 이력', '오늘 매출 얼마야?']);
  }

  function nextLine(n, label) {
    if (!n) return '';
    var nm = label || (n.kind === 'milk' ? '우유' : '일반 물품');
    var t = '';
    if (n.state === 'open') {
      var lm = num(n.leftMin);
      t = eun(nm) + ' 오늘 ' + esc(n.cutText || '') + '까지 (' + (lm >= 60 ? Math.floor(lm / 60) + '시간 ' + (lm % 60) + '분' : lm + '분') + ' 남았어요) — 넣으면 ' + esc(n.eta || '') + '(' + esc(n.etaDow || '') + ') 입고예요.';
    } else if (n.state === 'closed') {
      t = eun(nm) + ' 오늘 ' + esc(n.cutText || '') + ' 마감이 지났어요. 다음 발주 ' + esc(n.accept || '') + ' → ' + esc(n.eta || '') + '(' + esc(n.etaDow || '') + ') 입고예요.';
    } else {
      t = eun(nm) + ' 오늘 발주일이 아니에요(' + esc(n.daysText || '') + '). 다음 발주 ' + esc(n.accept || '') + ' → ' + esc(n.eta || '') + '(' + esc(n.etaDow || '') + ') 입고예요.';
    }
    return '<span class="sub">' + t + '</span>';
  }

  function renderOrder(res) {
    var html = '', d;
    if (res.item) {
      html = '<span class="k">' + esc(res.item.n) + ' 발주</span>';
      if (!res.cnt) html += '최근 발주 기록에서 이 품목을 찾지 못했어요.';
      else html += '최근 발주 <b>' + fmtN(res.cnt) + '번</b> · 합계 <b>' + esc(qty(res.qty, res.item.n, res.item.u || res.item.spec)) + '</b>';
      if (res.lastAt) html += '<span class="sub">마지막 발주 ' + esc(String(res.lastAt).slice(5, 16).replace('-', '/')) + '</span>';
    } else {
      html = '<span class="k">최근 발주</span>';
      var os = res.orders || [];
      if (!os.length) html += '발주 기록이 없어요.';
      os.forEach(function (o) {
        html += '<div class="li"><span class="nm">' + esc(String(o.at).slice(5, 16).replace('-', '/')) + ' · ' + fmtN(o.count) + '품목</span><span class="vv">' + esc(won(o.amount)) + '</span></div>';
        if (o.eta) html += '<span class="sub" style="margin:0 0 2px">입고 예정 ' + esc(dtext(o.eta)) + '(' + dowOf(o.eta) + ') · ' + (o.kind === 'milk' ? '우유' : '일반') + '</span>';
      });
    }
    if (res.next) html += nextLine(res.next.gen || {});
    d = bubble('a', html);
    keep(d.innerHTML);
    setChips(['부족한 품목 뭐야?', '오늘 매출 얼마야?']);
  }

  function renderItemPrice(res) {
    var it = res.item || {};
    var html = '<span class="k">' + esc(it.n) + ' 단가</span>';
    html += '<span class="big">' + esc(won(res.price)) + '</span>';
    html += '1' + esc(it.spec || it.u || '') + ' 기준 매입단가예요.';
    if (num(res.rec) !== null && num(res.rec) > 0) html += '<span class="sub">지금 발주 추천 ' + esc(qty(res.rec, it.n, it.u || it.spec)) + ' → ' + esc(won(res.amt)) + '</span>';
    var d = bubble('a', html);
    keep(d.innerHTML);
  }

  function renderMenu(res) {
    var html = '<span class="k">판매메뉴' + (res.cat ? ' · ' + esc(res.cat) : '') + '</span><b>' + esc(res.name) + '</b>';
    html += '<span class="big">' + esc(won(res.price)) + '</span>';
    var meta = [];
    if (res.temp) meta.push(res.temp);
    if (res.size) meta.push(res.size);
    if (res.only) meta.push(res.only + ' 전용');
    if (num(res.listPrice) !== null && num(res.price) !== null && num(res.listPrice) > num(res.price)) meta.push('정가 ' + won(res.listPrice));
    if (meta.length) html += '<span class="sub">' + esc(meta.join(' · ')) + '</span>';
    if (res.desc) html += '<span class="sub">' + esc(res.desc) + '</span>';
    var d = bubble('a', html);
    keep(d.innerHTML);
    setChips([res.name + ' 레시피', '아메리카노 가격']);
  }

  /* ---------------- 앱이 가진 자료로 답하는 두 가지 ---------------- */
  function ensureAppBody(cb) {
    if (typeof window.qtyNum === 'function' && window.S) { cb(); return; }
    try { if (window.__okgilLoadApp) { window.__okgilLoadApp(cb); return; } } catch (e) {}
    cb();
  }

  function localRecipe(res, q) {
    ensureAppBody(function () {
      var name = String(res.name || '').trim();
      try {
        if (!Object.keys(((window.RECIPE_DATA || {}).recipes) || {}).length && window.ensureRecipes) window.ensureRecipes();
      } catch (e) {}
      var tries = 0;
      (function wait() {
        var recipes = ((window.RECIPE_DATA || {}).recipes) || {};
        if (!Object.keys(recipes).length && tries < 10) { tries++; setTimeout(wait, 400); return; }
        var pick = name;
        if (!pick || !recipes[pick]) {
          var qq = String(q || '').replace(/\s+/g, '');
          var best = '', score = 0;
          Object.keys(recipes).forEach(function (k) {
            var kk = k.replace(/\([^)]*\)/g, '').replace(/\s+/g, '');
            if (!kk) return;
            if (qq.indexOf(kk) >= 0 && kk.length > score) { best = k; score = kk.length; }
          });
          pick = best;
        }
        if (!pick || !recipes[pick]) {
          var d0 = bubble('a', '레시피 자료에서 그 메뉴를 찾지 못했어요.<span class="sub">[자료] 탭 → 레시피에서 메뉴 이름으로 찾아보세요.</span>');
          keep(d0.innerHTML);
          setChips(['흑임자카페라떼 레시피', '아메리카노 가격']);
          return;
        }
        renderRecipe(pick);
      })();
    });
  }

  function renderRecipe(name) {
    var sheets = ((window.RECIPE_DATA || {}).recipes || {})[name] || [];
    if (!sheets.length) {
      bubble('a', '레시피 자료를 아직 받지 못했어요. 잠시 뒤 다시 물어봐 주세요.', 'err');
      return;
    }
    var s = sheets[0] || {};
    var html = '<span class="k">레시피' + (s.s ? ' · ' + esc(s.s) : '') + '</span><b>' + esc(name) + '</b>';
    if (s.d) html += '<span class="sub">' + esc(s.d) + '</span>';
    var vs = s.v || {};
    var temps = Object.keys(vs);
    if (!temps.length) html += '<span class="sub">레시피 자료에 재료가 비어 있어요.</span>';
    temps.slice(0, 2).forEach(function (t) {
      var v = vs[t] || {};
      html += '<span class="sub" style="font-weight:800;color:#1B1A19;margin-top:5px">' + esc(t) + (v.c ? ' · ' + esc(v.c) : '') + '</span>';
      (v.i || []).forEach(function (pair) {
        html += '<div class="li"><span class="nm">' + esc(pair[0]) + '</span><span class="vv">' + esc(pair[1]) + '</span></div>';
      });
      (v.st || []).slice(0, 5).forEach(function (line, i) {
        html += '<span class="stp">' + (i + 1) + '. ' + esc(line) + '</span>';
      });
      if ((v.st || []).length > 5) html += '<span class="sub">… 순서 ' + fmtN(v.st.length) + '단계까지 있어요(자료 탭 원본).</span>';
    });
    html += '<span class="sub">[자료] 탭 → 레시피에서 사진으로 된 원본을 볼 수 있어요.</span>';
    var d = bubble('a', html);
    keep(d.innerHTML);
    setChips([name + ' 가격', '최신 공지 뭐야']);
  }

  function localNotice(res, q) {
    ensureAppBody(function () {
      try { if ((!window.S || !(window.S.notices || []).length) && window.ensureDocs) window.ensureDocs(); } catch (e) {}
      var tries = 0;
      (function wait() {
        var list = (window.S && window.S.notices) || [];
        if (!list.length && tries < 6) { tries++; setTimeout(wait, 500); return; }
        renderNotices(list, q);
      })();
    });
  }

  function renderNotices(list, q) {
    if (!list || !list.length) {
      var d0 = bubble('a', '공지 자료를 아직 받지 못했어요. 잠시 뒤 다시 물어봐 주세요.', 'err');
      keep(d0.innerHTML);
      return;
    }
    var qq = String(q || '').replace(/\s+/g, '');
    var hits = list.filter(function (d) {
      var t = String(d.title || '').replace(/\s+/g, '');
      if (!t) return false;
      return qq.indexOf(t.slice(0, 8)) >= 0 || (t.indexOf('본사') < 0 && qq.indexOf(String(d.id || '')) >= 0);
    });
    /* 질문에 공지 제목 조각이 있으면 그 공지 본문 요약을 보여 준다 */
    var target = null;
    list.forEach(function (d) {
      if (target) return;
      var words = String(d.title || '').replace(/[\[\]()·]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 2; });
      var hit = 0;
      words.forEach(function (w) { if (qq.indexOf(w) >= 0) hit++; });
      if (hit >= 2) target = d;
    });
    var html = '';
    if (target) {
      html = '<span class="k">공지 · ' + esc(String(target.date || '').slice(5).replace('-', '/')) + '</span><b>' + esc(target.title) + '</b>';
      var body = String(target.content || '').split('\n').filter(function (l) { return l.trim(); }).slice(0, 6);
      body.forEach(function (l) { html += '<span class="stp">' + esc(l.length > 90 ? l.slice(0, 90) + '…' : l) + '</span>'; });
      html += '<span class="sub">[자료] 탭 → 공지에서 원문·첨부를 볼 수 있어요.</span>';
    } else {
      html = '<span class="k">최신 공지</span>';
      list.slice(0, 4).forEach(function (d) {
        html += '<div class="li"><span class="nm">' + esc(d.title || '') + '</span><span class="vv" style="color:#7A7573;font-weight:700">' + esc(String(d.date || '').slice(5).replace('-', '/')) + '</span></div>';
      });
      html += '<span class="sub">[자료] 탭 → 공지에서 원문을 볼 수 있어요.</span>';
    }
    var d = bubble('a', html);
    keep(d.innerHTML);
    setChips(['최신 공지 뭐야', '부족한 품목 뭐야?']);
  }

  /* ---------------- 대화 저장 ---------------- */
  function readStore() {
    try { var raw = localStorage.getItem(LS); if (!raw) return []; var o = JSON.parse(raw); return Array.isArray(o) ? o : []; } catch (e) { return []; }
  }
  function saveStore(arr) {
    try { localStorage.setItem(LS, JSON.stringify(arr.slice(-MAX_LINES))); } catch (e) {}
  }
  function pushHistory(role, html, plain) {
    var arr = readStore();
    arr.push({ r: role, h: html, t: plain || '', at: Date.now() });
    saveStore(arr);
  }
  function restore() {
    var arr = readStore();
    if (!arr.length) return;
    arr.forEach(function (m) {
      var d = document.createElement('div');
      d.className = 'ask-m ' + (m.r === 'u' ? 'u' : 'a');
      d.innerHTML = m.h || esc(m.t || '');
      E.log.appendChild(d);
    });
    setChips(CHIPS0);
    scrollEnd();
  }
  function clearAll(quiet) {
    try { localStorage.removeItem(LS); } catch (e) {}
    if (built && E.log) {
      E.log.innerHTML = '';
      if (!quiet) greet();
    }
  }

  /* ---------------- 시작 ---------------- */
  build();
})();
