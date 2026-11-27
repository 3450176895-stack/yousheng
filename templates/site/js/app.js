/* 永世爱恋 · 格芮芙陪伴终端 */
(function () {
  'use strict';

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var STORE_KEY = 'ys.' + ((window.GF && GF.P && GF.P.name) || 'char');

  // 皮肤从 persona 读。表情映射的键固定，值对应 assets/char 里的文件名。
  var SKINS = {};
  (GF.P.skins || []).forEach(function (s) {
    if (!s || !s.key) return;
    SKINS[s.key] = {
      name: s.name || s.key,
      short: s.short || s.name || s.key,
      face: s.face || 'assets/char/avatar.png',
      thumb: s.thumb || 'assets/char/idle.png',
      line: s.line || '',
      exp: s.exp || {}
    };
  });
  if (!Object.keys(SKINS).length) {
    SKINS.main = { name: '常服', short: '常服', face: 'assets/char/avatar.png',
      thumb: 'assets/char/idle.png', exp: {} };
  }
  var SKIN_KEYS = Object.keys(SKINS);

  var IDLE_LINES = (GF.P.idleLines && GF.P.idleLines.length) ? GF.P.idleLines
    : ['她安静地待着，等你先开口。'];

  var state = load();
  GF.state.aff = state.aff;
  GF.state.pats = state.pats || 0;

  var logEl = $('#log');
  var inputEl = $('#input');
  var modal = $('#modal');
  var modalCard = $('#modalCard');
  var typingEl = $('#typing');
  var currentSkin = SKINS[state.skin] ? state.skin : SKIN_KEYS[0];
  var lastActivity = Date.now();
  var speaking = false;

  /* ---------------- 存储 ---------------- */

  function load() {
    var base = {
      skin: SKIN_KEYS[0], aff: 30, pats: 0, visits: 0, lastVisit: 0,
      tts: false, reminders: [], log: [],
      llm: { on: false, base: 'https://api.openai.com/v1', key: '', model: 'gpt-4o-mini' },
      touches: {}, skinSeen: {}, lastGreetDay: '', lastIdleVoice: 0
    };
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return base;
      var data = JSON.parse(raw);
      return Object.assign(base, data);
    } catch (e) { return base; }
  }

  function save() {
    state.aff = GF.state.aff;
    state.pats = GF.state.pats;
    state.lastVisit = Date.now();
    if (state.log.length > 80) state.log = state.log.slice(-80);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---------------- 时间 ---------------- */

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function hhmm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dateLine(d) {
    var week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 · 星期' + week;
  }
  function periodOf(d) {
    var h = d.getHours();
    if (h < 5) return '深夜';
    if (h < 9) return '清晨';
    if (h < 12) return '上午';
    if (h < 14) return '正午';
    if (h < 18) return '午后';
    if (h < 23) return '入夜';
    return '夜深';
  }

  /* ---------------- 场景 ---------------- */

  var currentPose = '';
  var alphaMap = null, alphaW = 0, alphaH = 0;

  function loadAlphaMap(name) {
    var im = new Image();
    im.onload = function () {
      var w = 72;
      var h = Math.max(1, Math.round(w * im.height / im.width));
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var ctx = c.getContext('2d');
      ctx.drawImage(im, 0, 0, w, h);
      alphaMap = ctx.getImageData(0, 0, w, h).data;
      alphaW = w; alphaH = h;
    };
    im.src = 'assets/char/' + name + '.png';
  }

  function setPose(name) {
    var img = $('#actor');
    if (!img || !name || currentPose === name) return;
    currentPose = name;
    img.src = 'assets/char/' + name + '.png';
    loadAlphaMap(name);
  }

  function applySkin(key, silent) {
    currentSkin = key;
    state.skin = key;
    var s = SKINS[key];
    document.body.dataset.skin = key;
    $('#faceImg').src = s.face;
    var wrap = $('#actorWrap');
    if (wrap) wrap.hidden = !s.actor;
    document.body.classList.remove('frenzy');
    currentPose = '';
    if (s.actor) setPose(s.exp.calm);
    document.querySelectorAll('.skin-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.skin === key);
    });
    $('#idleLine').textContent = s.line;
    save();
    if (!silent) toast('换上了「' + s.name + '」');
  }

  function buildSkins() {
    var box = $('#skins');
    box.innerHTML = '';
    Object.keys(SKINS).forEach(function (key) {
      var s = SKINS[key];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'skin-btn';
      b.dataset.skin = key;
      b.style.backgroundImage = 'url("' + s.thumb + '")';
      b.title = s.name;
      b.setAttribute('aria-label', s.name);
      var label = document.createElement('span');
      label.textContent = s.short;
      b.appendChild(label);
      b.addEventListener('click', function () {
        if (currentSkin === key) return;
        applySkin(key);
        var first = !state.skinSeen[key];
        state.skinSeen[key] = true;
        var own = GF.P.voice[key] && GF.P.voice[key].acquire;
        herSay((first && own) ? own : '……这件啊。你觉得合适吗。', { exp: 'soft' });
        save();
      });
      box.appendChild(b);
    });
  }

  function buildPetals() {
    var box = $('#petals');
    for (var i = 0; i < 18; i++) {
      var p = document.createElement('i');
      p.className = 'petal';
      var size = 6 + Math.random() * 9;
      p.style.width = size + 'px';
      p.style.height = size * 0.82 + 'px';
      p.style.left = (Math.random() * 100) + '%';
      p.style.opacity = (0.22 + Math.random() * 0.4).toFixed(2);
      p.style.animationDuration = (16 + Math.random() * 16).toFixed(1) + 's';
      p.style.animationDelay = (-Math.random() * 26).toFixed(1) + 's';
      p.style.setProperty('--drift', (Math.random() * 160 - 80).toFixed(0) + 'px');
      box.appendChild(p);
    }
  }

  /* ---------------- 消息 ---------------- */

  function addMsg(who, text, opts) {
    opts = opts || {};
    var wrap = document.createElement('div');
    wrap.className = 'msg ' + who;
    if (who === 'system') {
      wrap.textContent = text;
    } else {
      var bubble = document.createElement('div');
      bubble.className = 'bubble';
      bubble.textContent = text;
      wrap.appendChild(bubble);
    }
    logEl.appendChild(wrap);
    scrollLog();
    updateChips();
    if (!opts.noStore && text) {
      state.log.push({ who: who, text: text, ts: Date.now() });
    }
    return wrap;
  }

  function updateChips() {
    var n = state.log.filter(function (m) { return m.who !== 'system'; }).length;
    var chips = $('#chips');
    if (chips) chips.hidden = n > 4;
  }

  function scrollLog() {
    requestAnimationFrame(function () { logEl.scrollTop = logEl.scrollHeight; });
  }

  function typeIn(el, text) {
    return new Promise(function (resolve) {
      var i = 0;
      var timer = setInterval(function () {
        i += 2;
        el.textContent = text.slice(0, i);
        scrollLog();
        if (i >= text.length) {
          clearInterval(timer);
          el.textContent = text;
          resolve();
        }
      }, 26);
    });
  }

  function updateMeta() {
    var aff = GF.state.aff;
    var bar = $('#affBar');
    if (!bar) return;
    bar.style.width = aff + '%';
    $('#affNum').textContent = aff;
    $('#visitNum').textContent = '第 ' + state.visits + ' 次见面';
    $('#remindNum').textContent = state.reminders.length + ' 个约定';
  }

  function setFace(exp) {
    var chip = $('#faceChip');
    chip.dataset.exp = exp || 'soft';
    var s = SKINS[currentSkin];
    if (s && s.actor && s.exp) setPose(s.exp[exp] || s.exp.calm);
  }

  function setMood(mood) {
    var el = $('#moodText');
    el.textContent = (GF.P.moods && GF.P.moods[mood]) || '她正看着你';
  }

  function herSay(text, opts) {
    opts = opts || {};
    setFace(opts.exp || GF.state.exp);
    setMood(opts.mood || GF.state.mood);
    if (opts.instant) {
      addMsg('her', text, opts);
      return Promise.resolve();
    }
    var wrap = addMsg('her', '', { noStore: true });
    var bubble = wrap.querySelector('.bubble');
    return typeIn(bubble, text).then(function () {
      state.log.push({ who: 'her', text: text, ts: Date.now() });
      updateChips();
      save();
    });
  }

  function meSay(text) {
    addMsg('me', text);
  }

  function sysSay(text) {
    addMsg('system', text);
  }

  var HURT = /怪物|讨厌你|滚开|恨你|离开我|消失吧/;

  async function hurt() {
    var s = SKINS[currentSkin];
    if (s && s.actor && s.exp.frenzy) {
      setPose(s.exp.frenzy);
      document.body.classList.add('frenzy');
      sysSay('她的眼睛变了颜色。');
    }
    GF.state.aff = Math.max(0, GF.state.aff - 4);
    await wait(2400);
    document.body.classList.remove('frenzy');
    await herSay('……你刚才，说我是怪物。', { exp: 'sad', mood: 'sad' });
    await wait(600);
    await herSay('对不起。我不该让你看见那个样子。', { exp: 'sad', mood: 'sad' });
    updateMeta();
    save();
  }

  async function respond(text) {
    meSay(text);
    lastActivity = Date.now();
    if (HURT.test(text)) { await hurt(); return; }
    typingEl.hidden = false;

    if (state.llm && state.llm.on && state.llm.key && state.llm.base && state.llm.model) {
      try {
        var answer = await llmReply(text);
        if (answer) {
          typingEl.hidden = true;
          GF.state.aff = Math.min(100, GF.state.aff + 1);
          state.aff = GF.state.aff;
          await herSay(answer, { exp: 'soft', mood: 'calm' });
          updateMeta();
          save();
          return;
        }
      } catch (err) {
        typingEl.hidden = true;
        toast('模型没有回应，先用她自己的话。');
      }
    }

    var res = GF.reply(text, currentSkin);
    await wait(520 + Math.random() * 420);
    typingEl.hidden = true;

    var before = state.aff;
    state.aff = GF.state.aff;
    await herSay(res.text, { exp: res.exp, mood: res.mood });

    checkThreshold(before, state.aff);
    updateMeta();
    save();
  }

  function checkThreshold(before, after) {
    [50, 70, 90].forEach(function (mark) {
      if (before < mark && after >= mark) {
        var line = GF.P.thresholds[mark];
        if (mark === 70) line = GF.voiceLine(currentSkin, 'focus') || line;
        if (mark === 90) line = GF.voiceLine(currentSkin, 'max') || line;
        if (line) setTimeout(function () { herSay(line, { exp: 'shy', mood: 'shy' }); }, 900);
      }
    });
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------------- 语音输入 ---------------- */

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null;
  var listening = false;

  function initVoice() {
    var mic = $('#micBtn');
    if (!SR) {
      mic.addEventListener('click', function () {
        toast('这个浏览器不支持语音输入。换 Chrome 或 Edge 打开。');
      });
      $('#hint').textContent = '当前浏览器不支持语音输入，直接打字也可以。';
      return;
    }
    rec = new SR();
    rec.lang = 'zh-CN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onstart = function () { listening = true; mic.classList.add('is-listening'); };
    rec.onend = function () { listening = false; mic.classList.remove('is-listening'); };
    rec.onerror = function (e) {
      listening = false;
      mic.classList.remove('is-listening');
      if (e.error === 'not-allowed') toast('麦克风被拦住了。地址栏里允许一下。');
      else if (e.error !== 'aborted') toast('没有听清，再说一次。');
    };
    rec.onresult = function (e) {
      var transcript = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript;
      }
      inputEl.value = transcript;
      var last = e.results[e.results.length - 1];
      if (last.isFinal && transcript.trim()) {
        var text = transcript.trim();
        inputEl.value = '';
        setTimeout(function () { respond(text); }, 220);
      }
    };

    mic.addEventListener('click', function () {
      if (listening) { rec.stop(); return; }
      try { rec.start(); } catch (err) { rec.stop(); }
    });
  }

  /* ---------------- 她读出来 ---------------- */

  var voices = [];

  function loadVoices() {
    if (!window.speechSynthesis) return;
    voices = window.speechSynthesis.getVoices() || [];
  }
  if (window.speechSynthesis) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }



  /* ---------------- 弹层 ---------------- */

  function openModal(html, opts) {
    opts = opts || {};
    modalCard.className = 'modal-card' + (opts.cls ? ' ' + opts.cls : '');
    modalCard.innerHTML = html;
    modal.hidden = false;
    var x = modalCard.querySelector('[data-close]');
    if (x) x.addEventListener('click', closeModal);
  }

  var closeHooks = [];

  function closeModal() {
    closeHooks.splice(0).forEach(function (fn) {
      try { fn(); } catch (e) {}
    });
    stopRadio();
    modal.hidden = true;
    modalCard.innerHTML = '';
  }

  modal.addEventListener('click', function (e) {
    var hot = e.target.closest ? e.target.closest('[data-z]') : null;
    if (hot) { closeModal(); touchZone(hot.dataset.z); return; }
    if (e.target === modal) closeModal();
    if (e.target.matches('[data-close]')) closeModal();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !modal.hidden) closeModal();
    if (e.key === 'Escape' && !$('#focus').hidden) closeFocus();
  });

  var toastTimer = null;
  function toast(text) {
    var t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  /* ---------------- 摸头 ---------------- */

  async function pat() {
    sysSay('你伸出手，轻轻摸了摸她的头。');
    lastActivity = Date.now();
    typingEl.hidden = false;
    await wait(480);
    typingEl.hidden = true;
    await herSay(GF.patLine(), { exp: 'shy', mood: 'shy' });
    state.pats = GF.state.pats;
    updateMeta();
    save();
  }


  /* ---------------- 触碰 ---------------- */

  var TOUCH_ZONES = [
    ['head', '头', 50, 8],
    ['face', '脸', 50, 20],
    ['ear', '耳', 63, 20],
    ['chest', '胸', 50, 36],
    ['waist', '腹', 50, 49],
    ['hand', '手', 34, 52],
    ['leg', '腿', 50, 74],
    ['foot', '脚', 50, 90]
  ];

  var REACT = {
    head: 'react-head', face: 'react-face', ear: 'react-ear', hand: 'react-hand',
    waist: 'react-waist', chest: 'react-chest', leg: 'react-leg', foot: 'react-foot'
  };

  function react(zone) {
    var img = $('#actor');
    if (!img) return;
    Object.keys(REACT).forEach(function (k) { img.classList.remove(REACT[k]); });
    void img.offsetWidth;
    var cls = REACT[zone] || REACT.head;
    img.classList.add(cls);
    setTimeout(function () { img.classList.remove(cls); }, 680);
  }

  function touchZone(zone) {
    lastActivity = Date.now();
    var n = (state.touches[zone] || 0) + 1;
    state.touches[zone] = n;
    var res = null;

    var own = GF.P.voice[currentSkin];
    if (own && own.touch && n % 4 === 0) {
      res = { text: GF.pick(own.touch), exp: 'shy', mood: 'shy' };
    }
    if (!res && zone === 'head' && n >= 3 && Math.random() < 0.35) {
      var pat = GF.voiceLine(currentSkin, 'pat');
      if (pat) res = { text: pat, exp: 'shy', mood: 'shy' };
    }
    if (!res) res = GF.touch(zone, n, GF.state.aff);

    GF.state.aff = Math.min(100, GF.state.aff + 1);
    react(zone);
    herSay(res.text, { exp: res.exp, mood: res.mood }).then(function () {
      updateMeta();
      save();
    });
    updateMeta();
    save();
  }

  var SIT_POSES = { sit: 1, pj_pillow: 1 };
  var LIE_POSES = { pj_sleep: 1 };

  function zoneFromPoint(x, y) {
    if (LIE_POSES[currentPose]) {
      if (x < 0.34) return 'head';
      if (x < 0.55) return 'chest';
      if (x < 0.72) return 'waist';
      if (x < 0.90) return 'leg';
      return 'foot';
    }
    if (SIT_POSES[currentPose]) {
      if (y < 0.12) return 'head';
      if (y < 0.34) return (x < 0.32 || x > 0.68) ? 'ear' : 'face';
      if (y < 0.50) return 'chest';
      if (y < 0.66) return 'waist';
      if (y < 0.88) return 'leg';
      return 'foot';
    }
    if (y < 0.11) return 'head';
    if (y < 0.32) return (x < 0.33 || x > 0.67) ? 'ear' : 'face';
    if (y < 0.45) return 'chest';
    if (y < 0.58) return (x < 0.36 || x > 0.64) ? 'hand' : 'waist';
    if (y < 0.88) return 'leg';
    return 'foot';
  }

  function openTouch() {
    var s = SKINS[currentSkin];
    var html = '<button class="x-btn" data-close type="button">×</button>' +
      '<h3>触碰</h3>' +
      '<p class="sub">点她身上你想碰的地方。她会告诉你她的感觉。</p>';
    if (s.actor) {
      var pose = s.exp.calm || 'idle';
      html += '<div class="touch-figure"><img src="assets/char/' + pose + '.png" alt="格芮芙">';
      TOUCH_ZONES.forEach(function (z) {
        html += '<button class="hot" type="button" data-z="' + z[0] + '" style="left:' + z[2] + '%;top:' + z[3] + '%">' + z[1] + '</button>';
      });
      html += '</div>';
    } else {
      html += '<div class="touch-grid">';
      TOUCH_ZONES.forEach(function (z) {
        html += '<button type="button" data-z="' + z[0] + '">' + z[1] + '</button>';
      });
      html += '</div>';
    }
    openModal(html);
  }

  /* ---------------- 弹奏 ---------------- */

  var actx = null;
  var MENDE = [
    { t: 0.00, d: 0.18, ns: [60] },
    { t: 0.18, d: 0.18, ns: [60] },
    { t: 0.36, d: 0.18, ns: [60] },
    { t: 0.54, d: 1.61, ns: [60] },
    { t: 2.14, d: 0.18, ns: [60] },
    { t: 2.32, d: 0.18, ns: [60] },
    { t: 2.50, d: 0.18, ns: [60] },
    { t: 2.68, d: 1.61, ns: [60] },
    { t: 4.29, d: 0.18, ns: [60] },
    { t: 4.46, d: 0.18, ns: [60] },
    { t: 4.64, d: 0.18, ns: [60] },
    { t: 4.82, d: 0.54, ns: [60, 64] },
    { t: 5.36, d: 0.18, ns: [60, 64] },
    { t: 5.54, d: 0.18, ns: [60, 64] },
    { t: 5.72, d: 0.18, ns: [60, 64] },
    { t: 5.90, d: 0.54, ns: [60, 64] },
    { t: 6.44, d: 0.18, ns: [60, 64] },
    { t: 6.62, d: 0.18, ns: [60, 64] },
    { t: 6.80, d: 0.18, ns: [60, 64] },
    { t: 6.98, d: 0.55, ns: [60, 64, 67] },
    { t: 7.53, d: 0.18, ns: [60, 64, 67] },
    { t: 7.71, d: 0.18, ns: [60, 64, 67] },
    { t: 7.89, d: 0.18, ns: [60, 64, 67] },
    { t: 8.07, d: 0.55, ns: [60, 64, 67] },
    { t: 8.62, d: 0.55, ns: [60, 64, 67] },
    { t: 9.17, d: 1.07, ns: [45, 57, 76, 78, 84] },
    { t: 10.24, d: 1.07, ns: [47, 59, 75, 78, 83] },
    { t: 11.04, d: 0.27, ns: [71, 75, 78] },
    { t: 11.31, d: 0.54, ns: [40, 52, 71, 78, 81] },
    { t: 11.84, d: 0.54, ns: [40, 52, 71, 76, 79] },
    { t: 12.38, d: 0.54, ns: [41, 53, 69, 74, 77] },
    { t: 12.92, d: 0.54, ns: [41, 53, 65, 69, 74] },
    { t: 13.45, d: 1.07, ns: [43, 55, 72] },
    { t: 13.55, d: 0.12, ns: [74] }
  ];

  // 进行曲式：C 大调，4/4 附点节奏，音高与时长由曲目配置给
  var MARCH = [
    { f: 392.00, d: 0.5 }, { f: 523.25, d: 1.5 }, { f: 523.25, d: 0.5 },
    { f: 587.33, d: 0.5 }, { f: 523.25, d: 0.5 }, { f: 659.25, d: 1.5 }, { f: 587.33, d: 2.0 },
    { f: 392.00, d: 0.5 }, { f: 523.25, d: 1.5 }, { f: 523.25, d: 0.5 },
    { f: 587.33, d: 0.5 }, { f: 523.25, d: 0.5 }, { f: 698.46, d: 1.5 }, { f: 659.25, d: 2.0 },
    { f: 392.00, d: 0.5 }, { f: 523.25, d: 1.5 }, { f: 523.25, d: 0.5 },
    { f: 587.33, d: 0.5 }, { f: 523.25, d: 0.5 }, { f: 659.25, d: 1.5 }, { f: 587.33, d: 2.0 },
    { f: 523.25, d: 1.0 }, { f: 440.00, d: 1.0 }, { f: 349.23, d: 1.0 },
    { f: 329.63, d: 1.0 }, { f: 293.66, d: 1.0 }, { f: 261.63, d: 2.0 }
  ];
  var MARCH_BEAT = 0.5;

  function tone(freq, dur, when, vol) {
    if (!freq) return;
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    var t0 = actx.currentTime + (when || 0);
    var osc = actx.createOscillator();
    var osc2 = actx.createOscillator();
    var gain = actx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    osc2.type = 'triangle';
    osc2.frequency.value = freq * 2;
    var g2 = actx.createGain();
    g2.gain.value = 0.12;
    var level = vol || 0.22;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(level, t0 + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (dur || 0.5));
    osc.connect(gain);
    osc2.connect(g2);
    g2.connect(gain);
    gain.connect(actx.destination);
    osc.start(t0); osc2.start(t0);
    osc.stop(t0 + (dur || 0.5) + 0.05);
    osc2.stop(t0 + (dur || 0.5) + 0.05);
  }

  function midiFreq(n) {
    return 440 * Math.pow(2, (n - 69) / 12);
  }

  function playMendelssohn() {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    MENDE.forEach(function (g) {
      var top = Math.max.apply(null, g.ns);
      g.ns.forEach(function (n) {
        tone(midiFreq(n), g.d, g.t, n === top ? 0.10 : 0.055);
      });
    });
  }

  function playWeddingMarch() {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    var beat = MARCH_BEAT;
    var t = 0;
    MARCH.forEach(function (n) {
      tone(n.f, n.d * beat, t, 0.20);
      t += n.d * beat;
    });
    // 低音踏板，撑住低频
    var starts = [];
    var acc = 0;
    MARCH.forEach(function (n) { starts.push(acc); acc += n.d * beat; });
    tone(130.81, 3.4, starts[0], 0.06);
    tone(130.81, 3.4, starts[7], 0.06);
    tone(130.81, 3.4, starts[14], 0.06);
    tone(174.61, 1.6, starts[21], 0.06);
    tone(130.81, 3.2, starts[21] + 3 * beat, 0.06);
  }

  function openInstrument(cfg) {
    var whites = [
      { n: 'C4', f: 261.63 }, { n: 'D4', f: 293.66 }, { n: 'E4', f: 329.63 },
      { n: 'F4', f: 349.23 }, { n: 'G4', f: 392.00 }, { n: 'A4', f: 440.00 },
      { n: 'B4', f: 493.88 }, { n: 'C5', f: 523.25 }
    ];
    var blacks = [
      { i: 0, f: 277.18 }, { i: 1, f: 311.13 }, { i: 3, f: 369.99 },
      { i: 4, f: 415.30 }, { i: 5, f: 466.16 }
    ];
    var tracks = cfg.tracks || [];
    var html = '<button class="x-btn" data-close type="button">×</button>' +
      '<h3>' + escapeHtml(cfg.title || '琴') + '</h3>' +
      '<p class="sub">' + escapeHtml(cfg.sub || '') + '</p>' +
      '<div class="organ"><div class="organ-keys" id="organKeys">';
    whites.forEach(function (w) {
      html += '<button type="button" data-f="' + w.f + '" aria-label="' + w.n + '"></button>';
    });
    blacks.forEach(function (b2) {
      html += '<button type="button" class="black" data-f="' + b2.f + '" style="position:absolute;left:' +
        ((b2.i + 1) * 12.5) + '%;width:7.2%;transform:translateX(-50%);" aria-label="black"></button>';
    });
    html += '</div><div class="btn-row">';
    tracks.forEach(function (t, i) {
      html += '<button class="btn ' + (i === 0 ? 'primary' : '') + '" data-track="' + i + '" type="button">' +
        escapeHtml(t.name) + '</button>';
    });
    html += '<button class="btn" data-close type="button">合上</button></div></div>';
    openModal(html);
    $('#organKeys').addEventListener('click', function (e) {
      var b2 = e.target.closest('button[data-f]');
      if (!b2) return;
      tone(parseFloat(b2.dataset.f), 0.7, 0);
      b2.classList.add('hit');
      setTimeout(function () { b2.classList.remove('hit'); }, 180);
    });
    modalCard.querySelectorAll('[data-track]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = tracks[parseInt(btn.dataset.track, 10)] || {};
        if (t.kind === 'march') { playMendelssohn(); }
        else if (t.kind === 'chorus') { playWeddingMarch(); }
        else { tone(392, 1.2, 0); }
        if (t.line) herSay(t.line, { exp: 'joy', mood: 'joy' });
      });
    });
  }

  /* ---------------- 邀约 ---------------- */

  function pickOne(arr) { return (arr && arr.length) ? arr[Math.floor(Math.random() * arr.length)] : ''; }

  function openLetter(cfg) {
    var d = new Date();
    var time = pickOne(cfg.times) || '傍晚六点';
    var place = pickOne(cfg.places) || '';
    var act = pickOne(cfg.acts) || '';
    var text = '谨 邀\n' + (cfg.to || '') + '\n于 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + time +
      '\n' + place + '\n' + act;
    var html = '<div class="invite">' +
      (cfg.kicker ? '<div class="kicker">' + escapeHtml(cfg.kicker) + '</div>' : '') +
      '<p class="inv-line">' + escapeHtml(text).replace(/\n/g, '<br>') + '</p>' +
      '<div class="sign">' + escapeHtml(cfg.sign || '') + '</div>' +
      '<div class="wax">' + escapeHtml(cfg.sealed || '') + '</div></div>' +
      '<div class="btn-row"><button class="btn primary" data-close type="button">收下</button></div>';
    openModal(html);
    if (cfg.line) herSay(cfg.line, { exp: 'smile', mood: 'smile' });
  }

  /* 电台：白噪与粉噪，两个滑块调音量与厚度 */
  var radioCtx = null, radioSrc = null, radioGain = null, radioFilter = null;

  function stopRadio() {
    if (radioSrc) { try { radioSrc.stop(); } catch (e) {} radioSrc = null; }
  }

  function startRadio(noise) {
    stopRadio();
    if (!radioCtx) radioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (radioCtx.state === 'suspended') radioCtx.resume();
    var len = Math.floor(radioCtx.sampleRate * 2);
    var buf = radioCtx.createBuffer(1, len, radioCtx.sampleRate);
    var data = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {
      var w = Math.random() * 2 - 1;
      if (noise === 'brown') { last = (last + 0.02 * w) / 1.02; data[i] = last * 3.2; }
      else if (noise === 'pink') { last = 0.98 * last + 0.02 * w; data[i] = w * 0.4 + last * 1.6; }
      else { data[i] = w * 0.6; }
    }
    var src = radioCtx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    var filt = radioCtx.createBiquadFilter();
    filt.type = 'lowpass';
    var lowEl = modalCard.querySelector('#rLow');
    filt.frequency.value = 300 + (lowEl ? +lowEl.value * 20 : 1000);
    var gain = radioCtx.createGain();
    var gainEl = modalCard.querySelector('#rGain');
    gain.gain.value = 0.05 + (gainEl ? +gainEl.value : 45) / 100 * 0.45;
    src.connect(filt); filt.connect(gain); gain.connect(radioCtx.destination);
    src.start();
    radioSrc = src; radioGain = gain; radioFilter = filt;
  }

  function openRadio(cfg) {
    var stations = cfg.stations || [{ name: cfg.title || '电台', noise: 'pink' }];
    var html = '<button class="x-btn" data-close type="button">×</button>' +
      '<h3>' + escapeHtml(cfg.title || '电台') + '</h3>' +
      '<p class="sub">' + escapeHtml(cfg.sub || '') + '</p>' +
      '<div class="stations" id="radioStations">';
    stations.forEach(function (s, i) {
      html += '<button type="button" data-station="' + i + '" class="' + (i === 0 ? 'on' : '') + '">' +
        escapeHtml(s.name) + '</button>';
    });
    html += '</div>' +
      '<label class="radio-row"><span>音量</span><input id="rGain" type="range" min="0" max="100" value="45"></label>' +
      '<label class="radio-row"><span>厚度</span><input id="rLow" type="range" min="0" max="100" value="50"></label>' +
      '<div class="btn-row"><button class="btn primary" id="rPlay" type="button">开始收听</button>' +
      '<button class="btn" id="rStop" type="button">停一下</button>' +
      '<button class="btn" data-close type="button">关掉</button></div>';
    openModal(html);
    var now = 0;
    var stEls = modalCard.querySelectorAll('[data-station]');
    stEls.forEach(function (el) {
      el.addEventListener('click', function () {
        stEls.forEach(function (o) { o.classList.remove('on'); });
        el.classList.add('on');
        now = parseInt(el.dataset.station, 10);
        if (radioSrc) { startRadio((stations[now] || {}).noise || 'pink'); }
      });
    });
    modalCard.querySelector('#rPlay').addEventListener('click', function () {
      startRadio((stations[now] || {}).noise || 'pink');
      if (cfg.line) herSay(cfg.line, { exp: 'soft', mood: 'calm' });
    });
    modalCard.querySelector('#rStop').addEventListener('click', function () { stopRadio(); });
    var g = modalCard.querySelector('#rGain');
    var l = modalCard.querySelector('#rLow');
    if (g) g.addEventListener('input', function () { if (radioGain) radioGain.gain.value = 0.05 + (+g.value / 100) * 0.45; });
    if (l) l.addEventListener('input', function () { if (radioFilter) radioFilter.frequency.value = 300 + (+l.value) * 20; });
    if (cfg.line) herSay(cfg.line, { exp: 'soft', mood: 'calm' });
  }

  function openCards(cfg) {
    var cards = cfg.cards || [];
    var html = '<button class="x-btn" data-close type="button">×</button>' +
      '<h3>' + escapeHtml(cfg.title || '抽一张') + '</h3>' +
      '<p class="sub">' + escapeHtml(cfg.sub || '') + '</p>' +
      '<div class="card-stage" id="cardStage"><div class="card-back">' + escapeHtml(cfg.back || '牌背') + '</div></div>' +
      '<div class="btn-row"><button class="btn primary" id="drawCard" type="button">抽一张</button>' +
      '<button class="btn" data-close type="button">收起</button></div>';
    openModal(html);
    modalCard.querySelector('#drawCard').addEventListener('click', function () {
      if (!cards.length) return;
      var c = cards[Math.floor(Math.random() * cards.length)];
      modalCard.querySelector('#cardStage').innerHTML = '<div class="card-face"><b>' +
        escapeHtml(c.title || '') + '</b><p>' + escapeHtml(c.text || '') + '</p></div>';
      if (c.line) herSay(c.line, { exp: 'smile', mood: 'smile' });
    });
  }

  /* 通用小游戏积木：给文案就变成她的专属玩法，不绑定任何角色设定。 */

  function openMemory(cfg) {
    var pairs = cfg.pairs || [];
    if (!pairs.length) {
      return openModal('<button class="x-btn" data-close type="button">×</button><h3>' +
        escapeHtml(cfg.name || '配对') + '</h3><p class="sub">这个互动还没配成对的词。</p>');
    }
    var deck = [];
    pairs.forEach(function (p, idx) {
      deck.push({ id: String(idx), face: p.a || '' });
      deck.push({ id: String(idx), face: p.b || '' });
    });
    deck.sort(function () { return Math.random() - 0.5; });
    openModal('<button class="x-btn" data-close type="button">×</button>' +
      '<h3>' + escapeHtml(cfg.title || cfg.name || '') + '</h3>' +
      '<p class="sub">' + escapeHtml(cfg.sub || '') + '</p>' +
      '<div class="mem-grid" id="memGrid"></div>' +
      '<div class="btn-row"><button class="btn" data-close type="button">收起</button></div>');
    var grid = modalCard.querySelector('#memGrid');
    var open = [], lock = false, left = pairs.length;
    deck.forEach(function (d) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mem-card';
      b.dataset.id = d.id;
      b.innerHTML = '<span>' + escapeHtml(d.face || '') + '</span>';
      b.addEventListener('click', function () {
        if (lock || b.classList.contains('is-open') || b.classList.contains('is-done')) return;
        b.classList.add('is-open');
        open.push(b);
        if (open.length < 2) return;
        lock = true;
        var a = open[0], c = open[1];
        if (a.dataset.id === c.dataset.id) {
          setTimeout(function () {
            a.classList.add('is-done');
            c.classList.add('is-done');
            open = [];
            lock = false;
            left -= 1;
            if (!left) herSay(cfg.done || '收完了。', { exp: 'smile', mood: 'smile' });
          }, 300);
        } else {
          setTimeout(function () {
            a.classList.remove('is-open');
            c.classList.remove('is-open');
            open = [];
            lock = false;
          }, 680);
        }
      });
      grid.appendChild(b);
    });
  }

  function openRhythm(cfg) {
    var dots = cfg.dots || 4;
    var rounds = cfg.rounds || 6;
    var tempo = cfg.tempo || 900;
    var html = '<button class="x-btn" data-close type="button">×</button>' +
      '<h3>' + escapeHtml(cfg.title || cfg.name || '') + '</h3>' +
      '<p class="sub">' + escapeHtml(cfg.sub || '灯亮的时候点它。') + '</p>' +
      '<div class="rhythm-grid" id="rhythmGrid"></div>' +
      '<p class="rhythm-note" id="rhythmNote">还没开始</p>' +
      '<div class="btn-row"><button class="btn primary" id="rhythmStart" type="button">开始</button>' +
      '<button class="btn" data-close type="button">收起</button></div>';
    openModal(html);
    var grid = modalCard.querySelector('#rhythmGrid');
    var note = modalCard.querySelector('#rhythmNote');
    var nodes = [];
    for (var i = 0; i < dots; i++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'rhythm-dot';
      b.dataset.i = String(i);
      grid.appendChild(b);
      nodes.push(b);
    }
    var hit = 0, done = 0, timer = null, live = null, running = false;
    nodes.forEach(function (b) {
      b.addEventListener('click', function () {
        if (!running || !live) return;
        if (b === live) {
          b.classList.remove('is-lit');
          hit += 1;
          live = null;
          note.textContent = '中了 ' + hit + ' 个';
        } else {
          hit = Math.max(0, hit - 1);
          note.textContent = '点错了，现在是 ' + hit + ' 个';
        }
      });
    });
    function step() {
      if (!running) return;
      if (done >= rounds) {
        running = false;
        note.textContent = '结束，中了 ' + hit + ' 个';
        herSay(hit >= Math.ceil(rounds / 2) ? (cfg.good || '节奏对上了。') : (cfg.miss || '再慢一点点。'),
          { exp: hit >= Math.ceil(rounds / 2) ? 'joy' : 'soft', mood: 'smile' });
        return;
      }
      done += 1;
      var pick = nodes[Math.floor(Math.random() * nodes.length)];
      live = pick;
      pick.classList.add('is-lit');
      setTimeout(function () { pick.classList.remove('is-lit'); if (live === pick) live = null; }, 260);
      timer = setTimeout(step, tempo);
    }
    modalCard.querySelector('#rhythmStart').addEventListener('click', function () {
      if (running) return;
      running = true; hit = 0; done = 0;
      note.textContent = '开始';
      step();
    });
    closeHooks.push(function () { running = false; clearTimeout(timer); });
  }

  function openSort(cfg) {
    var items = (cfg.items || []).slice();
    if (!items.length) {
      return openModal('<button class="x-btn" data-close type="button">×</button><h3>' +
        escapeHtml(cfg.name || '排序') + '</h3><p class="sub">这个互动还没配顺序。</p>');
    }
    var shown = items.slice().sort(function () { return Math.random() - 0.5; });
    openModal('<button class="x-btn" data-close type="button">×</button>' +
      '<h3>' + escapeHtml(cfg.title || cfg.name || '') + '</h3>' +
      '<p class="sub">' + escapeHtml(cfg.sub || '按顺序点过去。点错就从头再来。') + '</p>' +
      '<div class="sort-row" id="sortRow"></div>' +
      '<p class="rhythm-note" id="sortNote">0 / ' + items.length + '</p>' +
      '<div class="btn-row"><button class="btn" data-close type="button">收起</button></div>');
    var row = modalCard.querySelector('#sortRow');
    var note = modalCard.querySelector('#sortNote');
    var expect = 0, btns = [];
    shown.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sort-chip';
      b.textContent = t;
      b.dataset.key = String(items.indexOf(t));
      b.addEventListener('click', function () {
        if (b.classList.contains('is-done')) return;
        if (b.dataset.key !== String(expect)) {
          expect = 0;
          btns.forEach(function (x) { x.classList.remove('is-done'); x.classList.remove('is-next'); });
          note.textContent = '断了。从头来。';
          return;
        }
        b.classList.add('is-done');
        expect += 1;
        note.textContent = expect + ' / ' + items.length;
        btns.forEach(function (x) {
          x.classList.toggle('is-next', x.dataset.key === String(expect));
        });
        if (expect === items.length) {
          herSay(cfg.done || '对上了。', { exp: 'smile', mood: 'smile' });
        }
      });
      btns.push(b);
      row.appendChild(b);
    });
    btns.forEach(function (x) { x.classList.toggle('is-next', x.dataset.key === '0'); });
  }

  function getModules() { return (GF.P && GF.P.modules) || []; }

  function openModule(i) {
    var m = getModules()[i];
    if (!m) return;
    if (m.type === 'instrument') return openInstrument(m);
    if (m.type === 'letter') return openLetter(m);
    if (m.type === 'radio') return openRadio(m);
    if (m.type === 'cards') return openCards(m);
    if (m.type === 'memory') return openMemory(m);
    if (m.type === 'rhythm') return openRhythm(m);
    if (m.type === 'sort') return openSort(m);
    openModal('<button class="x-btn" data-close type="button">×</button><h3>' +
      escapeHtml(m.name || '专属') + '</h3><p class="sub">' + escapeHtml(m.sub || m.line || '') + '</p>');
    if (m.line) herSay(m.line, { exp: 'smile', mood: 'smile' });
  }

  function renderCustomActs() {
    var box = $('#customActs');
    if (!box) return;
    var list = getModules();
    if (!list.length) {
      box.innerHTML = '<button type="button" disabled><b>专属互动</b><i>还没配</i></button>';
      return;
    }
    box.innerHTML = list.map(function (m, i) {
      return '<button type="button" data-module="' + i + '"><b>' + escapeHtml(m.name || '专属') +
        '</b><i>' + escapeHtml(m.short || '') + '</i></button>';
    }).join('');
  }

  /* ---------------- 提醒 ---------------- */

  function renderReminders() {
    var list = $('#remindList');
    if (!list) return;
    if (!state.reminders.length) {
      list.innerHTML = '<li style="justify-content:center;color:rgba(255,255,255,.32)">还没有约定。</li>';
      return;
    }
    list.innerHTML = '';
    state.reminders.slice().sort(function (a, b) { return a.time < b.time ? -1 : 1; }).forEach(function (r) {
      var li = document.createElement('li');
      li.innerHTML = '<time>' + r.time + '</time><span>' + escapeHtml(r.text) + '</span>' +
        '<button type="button" data-del="' + r.id + '" aria-label="删除">×</button>';
      list.appendChild(li);
    });
    list.querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.reminders = state.reminders.filter(function (r) { return r.id !== b.dataset.del; });
        save();
        renderReminders();
        updateMeta();
        updateMeta();
      });
    });
  }

  function openRemind() {
    var d = new Date();
    var def = pad(Math.min(23, d.getHours() + 1)) + ':00';
    var html = '<button class="x-btn" data-close type="button">×</button>' +
      '<h3>约定</h3><p class="sub">到点了，我会准时来找你。</p>' +
      '<ul class="remind-list" id="remindList"></ul>' +
      '<div class="field"><label>时间</label><input id="rTime" type="time" value="' + def + '"></div>' +
      '<div class="field"><label>要提醒你的事</label><input id="rText" type="text" maxlength="40" placeholder="喝水、吃药、去开会……"></div>' +
      '<div class="field"><label>重复</label><select id="rRepeat"><option value="daily">每天</option><option value="once">只这一次</option></select></div>' +
      '<div class="btn-row"><button class="btn primary" id="rAdd" type="button">交给她</button><button class="btn" data-close type="button">算了</button></div>';
    openModal(html);
    renderReminders();

    $('#rAdd').addEventListener('click', function () {
      var time = $('#rTime').value;
      var text = $('#rText').value.trim();
      if (!time || !text) { toast('时间和事都写一下。'); return; }
      state.reminders.push({
        id: 'r' + Date.now(), time: time, text: text,
        repeat: $('#rRepeat').value, fired: ''
      });
      save();
      renderReminders();
      $('#rText').value = '';
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
      }
      herSay('记住了。' + time + '，我会来提醒你。', { exp: 'soft', mood: 'calm' });
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function checkReminders() {
    var now = new Date();
    var hm = hhmm(now);
    var key = dayKey(now) + ' ' + hm;
    var due = [];
    state.reminders.forEach(function (r) {
      if (r.time === hm && r.fired !== key) {
        r.fired = key;
        due.push(r);
      }
    });
    if (!due.length) return;
    updateMeta();
    due.forEach(function (r) {
      herSay(GF.reminderLine(r.time, r.text), { exp: 'soft', mood: 'calm' });
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification(GF.P.name, { body: r.time + ' · ' + r.text }); } catch (e) {}
      }
      if (r.repeat === 'once') {
        state.reminders = state.reminders.filter(function (x) { return x.id !== r.id; });
      }
    });
    save();
  }



  /* ---------------- 陪伴 / 专注 ---------------- */

  var focusState = {
    mode: 'up', running: false, elapsed: 0,
    total: 25 * 60, remaining: 25 * 60, interval: 25,
    lastPlace: 0, done: false
  };
  var focusBubbleTimer = null;
  var sceneKey = 'main';
  var sceneSkin = 'main';

  var SCENES = {};
  (GF.P.scenes || []).forEach(function (t) {
    if (!t || !t.key) return;
    SCENES[t.key] = {
      type: t.type || 'art',
      img: t.img || 'assets/scenes/portrait.jpg',
      skin: t.skin || SKIN_KEYS[0],
      label: t.label || t.key,
      painted: !!t.painted
    };
  });
  if (!Object.keys(SCENES).length) {
    SCENES.main = { type: 'art', img: 'assets/scenes/portrait.jpg', skin: SKIN_KEYS[0], label: '近景' };
  }
  var SCENE_KEYS = Object.keys(SCENES);
  sceneKey = SCENE_KEYS[0];
  sceneSkin = SCENES[sceneKey].skin;

  var skinChoice = SKIN_KEYS[0];

  function setActorPose(exp) {
    var s = SKINS[skinChoice] || SKINS[SKIN_KEYS[0]];
    var file = (s.exp && s.exp[exp]) || (s.exp && s.exp.calm) || 'idle';
    $('#sceneActor').src = 'assets/char/' + file + '.png';
  }

  function renderDateSkins() {
    var box = $('#dateSkins');
    box.innerHTML = '';
    SKIN_KEYS.forEach(function (key) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.skin = key;
      b.title = SKINS[key].name;
      b.style.backgroundImage = 'url("' + SKINS[key].thumb + '")';
      b.classList.toggle('is-on', key === skinChoice);
      box.appendChild(b);
    });
  }

  function setScene(key) {
    if (!SCENES[key]) key = SCENE_KEYS[0];
    sceneKey = key;
    var def = SCENES[key];
    var room = def.type === 'room';
    sceneSkin = room ? skinChoice : def.skin;
    $('#focus').dataset.scene = key;
    $('#focus').classList.toggle('is-painted', !!def.painted);
    $('#stageImg').src = def.img + '?v=14';
    $('#sceneActor').hidden = !room;
    $('#dateSkins').hidden = !room;
    var sf = $('#stageFore');
    if (sf) { sf.hidden = !(room && def.painted); if (def.painted) sf.src = def.img + '?v=14'; }
    var tf = $('#tableFg'); if (tf) tf.hidden = !room || !!def.painted;
    var tp = $('#tableProps'); if (tp) tp.hidden = !room;
    if (room) {
      setActorPose('calm');
      renderDateSkins();
    }
    document.querySelectorAll('#sceneTabs button').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.scene === key);
    });
  }

  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    return h > 0 ? (pad(h) + ':' + pad(m) + ':' + pad(s)) : (pad(m) + ':' + pad(s));
  }

  function ensureAudio() {
    if (!window.AudioContext && !window.webkitAudioContext) return;
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  }

  function chime(big) {
    ensureAudio();
    tone(659.25, 0.6, 0);
    tone(987.77, 0.7, 0.18);
    if (big) tone(1318.5, 0.9, 0.38);
  }

  function notifyFocus(title) {
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification(title, { body: '她在等你抬头。', tag: 'focus' }); } catch (e) {}
    }
    if (document.hidden) flashTitle(title);
  }

  function showFocusBubble(text) {
    var b = $('#focusBubble');
    b.textContent = text;
    b.hidden = false;
    clearTimeout(focusBubbleTimer);
    focusBubbleTimer = setTimeout(function () { b.hidden = true; }, 30000);
  }

  function renderFocusOpts() {
    var box = $('#focusOpts');
    box.innerHTML = '';
    if (focusState.mode === 'up') {
      box.innerHTML = '<span>从零开始，看看能坐多久。</span>';
      return;
    }
    var presets = focusState.mode === 'down' ? [15, 25, 45, 60] : [15, 25, 45];
    presets.forEach(function (min) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = min + ' 分';
      var cur = focusState.mode === 'down' ? Math.round(focusState.total / 60) : focusState.interval;
      b.classList.toggle('is-on', cur === min);
      b.addEventListener('click', function () {
        if (focusState.mode === 'down') {
          focusState.total = min * 60;
          focusState.remaining = min * 60;
        } else {
          focusState.interval = min;
        }
        resetFocus();
      });
      box.appendChild(b);
    });
    var label = document.createElement('label');
    var cur2 = focusState.mode === 'down' ? Math.round(focusState.total / 60) : focusState.interval;
    label.innerHTML = '自定义 <input type="number" min="1" max="180" value="' + cur2 + '"> 分';
    var input = label.querySelector('input');
    input.addEventListener('change', function () {
      var v = parseInt(input.value, 10);
      if (!v || v < 1) v = 1;
      if (v > 180) v = 180;
      if (focusState.mode === 'down') {
        focusState.total = v * 60;
        focusState.remaining = focusState.total;
      } else {
        focusState.interval = v;
      }
      resetFocus();
    });
    box.appendChild(label);
  }

  function updateFocusUI() {
    var t = focusState.mode === 'down' ? focusState.remaining : focusState.elapsed;
    $('#focusClock').textContent = fmtClock(t);
    var label = focusState.mode === 'up'
      ? '正向计时'
      : focusState.mode === 'down'
        ? '倒计时 · ' + Math.round(focusState.total / 60) + ' 分钟'
        : '间隔 · 每 ' + focusState.interval + ' 分钟';
    $('#focusModeLabel').textContent = label;
    document.querySelectorAll('#focusTabs button').forEach(function (b) {
      b.classList.toggle('is-on', b.dataset.mode === focusState.mode);
    });
  }

  function resetFocus() {
    focusState.running = false;
    focusState.elapsed = 0;
    focusState.remaining = focusState.total;
    focusState.done = false;
    document.body.classList.remove('focus-done');
    $('#focus').classList.remove('celebrate');
    $('#focusDoneBanner').hidden = true;
    $('#endImg').hidden = true;
    $('#focusStart').textContent = '开始';
    $('#focusBubble').hidden = true;
    if (SCENES[sceneKey] && SCENES[sceneKey].type === 'room') setActorPose('calm');
    renderFocusOpts();
    updateFocusUI();
  }

  function openFocus() {
    $('#focus').hidden = false;
    $('#focusName').textContent = (GF.P.name || '她') + ' · 陪着你';
    focusState.lastPlace = Date.now();
    setScene(sceneKey);
    resetFocus();
    if (SCENES[sceneKey] && SCENES[sceneKey].type === 'room') {
      setActorPose('wave');
      setTimeout(function () {
        if (!$('#focus').hidden && SCENES[sceneKey].type === 'room') setActorPose('calm');
      }, 2600);
    }
    ensureAudio();
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }

  function closeFocus() {
    $('#focus').hidden = true;
    focusState.running = false;
    $('#focusBubble').hidden = true;
    $('#focus').classList.remove('celebrate');
    $('#focusDoneBanner').hidden = true;
    $('#endImg').hidden = true;
    document.body.classList.remove('focus-done');
  }

  function toggleFocusTimer() {
    if (focusState.running) {
      focusState.running = false;
      $('#focusStart').textContent = '继续';
      return;
    }
    if (focusState.mode === 'down' && focusState.remaining <= 0) focusState.remaining = focusState.total;
    focusState.running = true;
    focusState.done = false;
    document.body.classList.remove('focus-done');
    $('#focus').classList.remove('celebrate');
    $('#focusDoneBanner').hidden = true;
    $('#endImg').hidden = true;
    $('#focusStart').textContent = '暂停';
    focusState.lastPlace = Date.now();
  }

  function finishFocus() {
    focusState.running = false;
    focusState.done = true;
    $('#focusStart').textContent = '再来一次';
    document.body.classList.add('focus-done');
    $('#focus').classList.add('celebrate');
    $('#focusDoneBanner').hidden = false;
    if (SCENES[sceneKey] && SCENES[sceneKey].type === 'room') {
      setActorPose('joy');
    } else {
      var chibiSkin = (SKINS[sceneSkin] && SKINS[sceneSkin].actor) ? sceneSkin : SKIN_KEYS[0];
      var file = (SKINS[chibiSkin].exp && SKINS[chibiSkin].exp.joy) || 'happy';
      $('#endImg').src = 'assets/char/' + file + '.png';
      $('#endImg').hidden = false;
    }
    showFocusBubble('时间到。你做到了。');
    chime(true);
    notifyFocus('时间到');
    setTimeout(function () {
      $('#focusDoneBanner').hidden = true;
      $('#endImg').hidden = true;
      document.body.classList.remove('focus-done');
    }, 6000);
  }

  function dateZoneFromPoint(x, y) {
    if (y < 0.2) return 'head';
    if (y < 0.34) return (x < 0.3 || x > 0.7) ? 'ear' : 'face';
    if (y < 0.52) return 'chest';
    if (y < 0.66) return (x < 0.38 || x > 0.62) ? 'hand' : 'waist';
    return 'waist';
  }

  function chibiZoneFromPoint(x, y) {
    if (y < 0.12) return 'head';
    if (y < 0.32) return (x < 0.32 || x > 0.68) ? 'ear' : 'face';
    if (y < 0.45) return 'chest';
    if (y < 0.58) return (x < 0.36 || x > 0.64) ? 'hand' : 'waist';
    if (y < 0.72) return 'waist';
    if (y < 0.9) return 'leg';
    return 'foot';
  }

  function dateTouch(zone) {
    lastActivity = Date.now();
    var key = 'date_' + zone;
    var n = (state.touches[key] || 0) + 1;
    state.touches[key] = n;
    var res;
    if (Math.random() < 0.48) {
      res = { text: GF.pick(GF.P.dateTouch[zone] || GF.P.dateTouch.head), exp: 'shy', mood: 'shy' };
    } else {
      res = GF.touch(zone, n, GF.state.aff);
    }
    GF.state.aff = Math.min(100, GF.state.aff + 1);
    var img = $('#stageImg');
    img.classList.remove('pulse');
    void img.offsetWidth;
    img.classList.add('pulse');
    setTimeout(function () { img.classList.remove('pulse'); }, 600);
    showFocusBubble(res.text);
    updateMeta();
    save();
  }

  setInterval(function () {
    if ($('#focus').hidden) return;
    if (Date.now() - focusState.lastPlace > 300000) {
      focusState.lastPlace = Date.now();
      showFocusBubble(GF.placeLine(sceneSkin));
      if (SCENES[sceneKey] && SCENES[sceneKey].type === 'room' && Math.random() < 0.4) {
        setActorPose(Math.random() < 0.5 ? 'doze' : 'pray');
      }
    }
    if (!focusState.running) return;
    focusState.elapsed += 1;
    if (focusState.mode === 'down') {
      focusState.remaining -= 1;
      if (focusState.remaining <= 0) {
        focusState.remaining = 0;
        finishFocus();
        updateFocusUI();
        return;
      }
    }
    if (focusState.mode === 'interval' && focusState.elapsed % (focusState.interval * 60) === 0) {
      showFocusBubble('到点了。站起来走两步。');
      chime(false);
      notifyFocus('该歇一下了');
    }
    updateFocusUI();
  }, 1000);

  /* ---------------- 可选：大模型 ---------------- */

  function buildLLMPrompt() {
    var s = SKINS[currentSkin];
    var P = GF.P || {};
    var voice = (P.llmVoice || '').trim() ||
      '说话按她本人的习惯，句子长短和停顿都要像她，不要写成客服语气。';
    return [
      '你在扮演《' + (P.ip || '') + '》的' + (P.name || '') +
        (P.code ? '，' + P.code : '') + (P.title ? '，' + P.title : '') + '。',
      voice,
      '称呼对方为' + (P.user || '你') + '。不用网络梗，不写露骨内容。亲密的话按好感分层。',
      '现在穿着「' + s.name + '」，亲密度 ' + GF.state.aff + '。',
      '只回一到三句话，用中文，不要解释设定，不要出戏。'
    ].join('\n');
  }

  async function llmReply(text) {
    var cfg = state.llm;
    var url = String(cfg.base || '').replace(/\/+$/, '');
    if (!/\/chat\/completions$/.test(url)) url += '/chat/completions';
    var history = state.log.filter(function (m) { return m.who !== 'system'; }).slice(-10)
      .map(function (m) { return { role: m.who === 'me' ? 'user' : 'assistant', content: m.text }; });
    var body = {
      model: cfg.model,
      temperature: 0.9,
      max_tokens: 300,
      messages: [{ role: 'system', content: buildLLMPrompt() }]
        .concat(history)
        .concat([{ role: 'user', content: text }])
    };
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 20000);
    try {
      var res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json();
      var msg = data.choices && data.choices[0] && data.choices[0].message;
      return msg && msg.content ? String(msg.content).trim() : '';
    } finally {
      clearTimeout(timer);
    }
  }

  function openLLM() {
    var c = state.llm || {};
    var html = '<button class="x-btn" data-close type="button">×</button>' +
      '<h3>对话模型</h3>' +
      '<p class="sub">填一个 OpenAI 兼容接口。留空就用本地台词库。</p>' +
      '<div class="field"><label>接口地址</label><input id="llmBase" type="text" placeholder="https://api.openai.com/v1"></div>' +
      '<div class="field"><label>密钥</label><input id="llmKey" type="password" placeholder="sk-..."></div>' +
      '<div class="field"><label>模型</label><input id="llmModel" type="text" placeholder="gpt-4o-mini"></div>' +
      '<div class="field"><label style="display:flex;align-items:center;gap:8px;font-size:12px;letter-spacing:0">' +
      '<input id="llmOn" type="checkbox" style="width:auto"> 使用大模型</label></div>' +
      '<p class="study-note">密钥只存在这台电脑的浏览器里。请求直接发给你填的接口，不经过别处。</p>' +
      '<div class="btn-row"><button class="btn primary" id="llmSave" type="button">保存</button>' +
      '<button class="btn" data-close type="button">取消</button></div>';
    openModal(html);
    $('#llmBase').value = c.base || '';
    $('#llmKey').value = c.key || '';
    $('#llmModel').value = c.model || '';
    $('#llmOn').checked = !!c.on;
    $('#llmSave').addEventListener('click', function () {
      state.llm = {
        on: $('#llmOn').checked,
        base: $('#llmBase').value.trim(),
        key: $('#llmKey').value.trim(),
        model: $('#llmModel').value.trim()
      };
      save();
      closeModal();
      toast(state.llm.on ? '大模型已接上。' : '先用本地台词库。');
    });
  }

  /* ---------------- 界面按人设填 ---------------- */

  function paintIdentity() {
    var P = GF.P || {};
    var title = P.appName || (P.name ? P.name + ' · 陪伴' : '');
    if (title) document.title = title;
    var h1 = document.querySelector('.brand-text h1');
    if (h1) h1.textContent = title || P.name || '';
    var sub = document.querySelector('.brand-text p');
    if (sub) sub.textContent = [P.name, P.code].filter(Boolean).join(' · ');
    var nameEl = document.querySelector('.plate-text .name');
    if (nameEl) nameEl.textContent = P.name || '';
    var tagEl = document.querySelector('.plate-text .tag');
    if (tagEl) tagEl.textContent = [P.title, P.stage].filter(Boolean).join(' · ');
    var chatStrong = document.querySelector('.chat-title strong');
    if (chatStrong) chatStrong.textContent = P.stage || title;
    var focusName = $('#focusName');
    if (focusName) focusName.textContent = (P.name || '') + ' · 陪着你';
    var seal = document.querySelector('.seal');
    if (seal) seal.dataset.mark = (P.name || '').slice(0, 1);
  }

  function renderChips() {
    var box = $('#chips');
    if (!box) return;
    box.innerHTML = '';
    var list = (GF.P.chips && GF.P.chips.length) ? GF.P.chips : ['在吗', '今天怎么样'];
    list.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = t;
      box.appendChild(b);
    });
  }

  function buildSceneTabs() {
    var box = $('#sceneTabs');
    if (!box) return;
    box.innerHTML = '';
    SCENE_KEYS.forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.scene = k;
      b.textContent = SCENES[k].label;
      b.classList.toggle('is-on', k === sceneKey);
      box.appendChild(b);
    });
  }

  /* ---------------- 启动 ---------------- */

  function boot() {
    paintIdentity();
    buildSkins();
    renderChips();
    buildSceneTabs();
    renderCustomActs();
    if (GF.P.petals === true) buildPetals();
    var urlSkin = new URLSearchParams(location.search).get('skin');
    if (urlSkin && SKINS[urlSkin]) { state.skin = urlSkin; currentSkin = urlSkin; }
    applySkin(currentSkin, true);

    var now = new Date();
    var gapH = state.lastVisit ? (now.getTime() - state.lastVisit) / 3600000 : 999;

    if (state.log.length) {
      state.log.forEach(function (m) {
        var node = addMsg(m.who, m.text, { noStore: true });
        node.classList.add('no-anim');
      });
      if (gapH > 6) {
        var greet = '';
        if (state.lastGreetDay !== dayKey(now)) {
          state.lastGreetDay = dayKey(now);
          greet = GF.voiceLine(currentSkin, 'greet');
        }
        herSay(greet || GF.awayLine(gapH), { exp: 'soft', mood: 'calm' });
      }
    } else {
      sysSay(dateLine(now) + ' · ' + periodOf(now));
      sysSay((GF.P.stage || GF.P.ip || '') + ' · 登场：' + GF.P.name);
      setTimeout(function () {
        var own = GF.P.voice[currentSkin] && GF.P.voice[currentSkin].acquire;
        herSay(own || GF.opening(now), { exp: 'soft', mood: 'calm' });
      }, 600);
    }

    setInterval(function () {
      if (Date.now() - lastActivity < 60000) return;
      var sk = SKINS[currentSkin];
      if (sk && sk.actor && Date.now() - lastActivity > 150000) {
        var hr = new Date().getHours();
        var idleExp = ((hr >= 23 || hr < 5) && sk.exp.sit) ? 'sit' : 'sleepy';
        setPose(sk.exp[idleExp]);
      }
      if (Date.now() - lastActivity > 360000 && Date.now() - (state.lastIdleVoice || 0) > 3600000) {
        state.lastIdleVoice = Date.now();
        var idleVoice = GF.voiceLine(currentSkin, 'idle');
        if (idleVoice) herSay(idleVoice, { exp: 'sleepy', mood: 'sleepy' });
      }
      var el = $('#idleLine');
      el.style.opacity = '0';
      setTimeout(function () {
        el.textContent = IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)];
        el.style.opacity = '1';
      }, 500);
    }, 42000);

    setInterval(checkReminders, 15000);
    setTimeout(checkReminders, 1200);

    $('#idleSub').textContent = dateLine(now) + ' · ' + periodOf(now) + ' · 第 ' + (state.visits + 1) + ' 次见面';
    state.visits += 1;
    updateMeta();

    initVoice();
  }

  /* ---------------- 事件 ---------------- */

  $('#composer').addEventListener('submit', function (e) {
    e.preventDefault();
    var text = inputEl.value.trim();
    if (!text) { inputEl.focus(); return; }
    inputEl.value = '';
    respond(text);
  });

  $('#llmBtn').addEventListener('click', openLLM);


  $('#rituals').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var act = b.dataset.act;
    if (act === 'touch') openTouch();
    if (act === 'companion') openFocus();
    if (b.dataset.module !== undefined) openModule(parseInt(b.dataset.module, 10));
    if (act === 'remind') openRemind();
  });

  $('#focusClose').addEventListener('click', closeFocus);
  $('#focusStart').addEventListener('click', toggleFocusTimer);
  $('#focusReset').addEventListener('click', resetFocus);
  $('#focusTabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-mode]');
    if (!b) return;
    focusState.mode = b.dataset.mode;
    resetFocus();
  });

  $('#sceneTabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-scene]');
    if (!b) return;
    setScene(b.dataset.scene);
  });

  $('#stageImg').addEventListener('click', function (e) {
    if (SCENES[sceneKey] && SCENES[sceneKey].type === 'room') return;
    var r = this.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width;
    var y = (e.clientY - r.top) / r.height;
    dateTouch(dateZoneFromPoint(x, y));
  });

  $('#sceneActor').addEventListener('click', function (e) {
    var r = this.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width;
    var y = (e.clientY - r.top) / r.height;
    dateTouch(chibiZoneFromPoint(x, y));
  });

  $('#tableProps').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-prop]');
    if (!b) return;
    var d = GF.P.tableTouch[b.dataset.prop];
    if (!d) return;
    setActorPose(d.exp);
    showFocusBubble(GF.pick(d.lines));
    GF.state.aff = Math.min(100, GF.state.aff + 1);
    updateMeta();
    save();
  });

  $('#dateSkins').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-skin]');
    if (!b) return;
    skinChoice = b.dataset.skin;
    sceneSkin = skinChoice;
    setActorPose('calm');
    renderDateSkins();
  });

  $('#actor').addEventListener('click', function (e) {
    var r = this.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width;
    var y = (e.clientY - r.top) / r.height;
    if (alphaMap && alphaW) {
      var px = Math.min(alphaW - 1, Math.max(0, Math.floor(x * alphaW)));
      var py = Math.min(alphaH - 1, Math.max(0, Math.floor(y * alphaH)));
      if (alphaMap[(py * alphaW + px) * 4 + 3] < 24) return;
    }
    touchZone(zoneFromPoint(x, y));
  });

  $('#chips').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    respond(b.textContent);
  });


  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) checkReminders();
  });

  window.addEventListener('beforeunload', save);

  boot();

})();
