/* ============================================================
   game3d.js — 夢幻飲料店 3D 版 遊戲規則
   ============================================================ */
(function () {
  'use strict';

  var C = window.Cafe3D;
  var ITEMS = C.ITEMS;
  var SLOT_X = [-1.65, 1.65];
  /* 手機版：兩位客人改成上下站（前後排），先服務離櫃台最近的那位 */
  var MOB_SLOT = [
    { x: -0.62, z: -0.52, by: 2.62, ps: 1.42, bw: 1.95 },
    { x: 0.92, z: -1.5, by: 4.05, ps: 1.35, bw: 1.85 }
  ];
  var MOBILE = false;
  /* 四間店沿同一條長吧台的座標（縮放 0.8 後每間寬約 3.92，幾乎連成一條長桌） */
  var UNIT_X = [-6, -2, 2, 6];
  var UNIT_SCALE = 0.8;

  /* ---------------- 存檔 ---------------- */
  var SAVE_KEY = 'coffee3d_save_v1';
  var save = {
    money: 1500, games: 0, rank: 0, dev: 0, immortalSince: 0, mobile: 0,
    ui: { money: 1, served: 1 },
    inv: { angel: 0, timecard: 0, slot1: 0, slot2: 0, autoStir: 0, autocraft: 0, aiPause: 0, gambleCheat: 0, noElec: 0, noTax: 0, noAll: 0 }
  };
  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      var d = JSON.parse(raw);
      if (d && typeof d.money === 'number') {
        save.money = d.money; save.games = d.games || 0; save.rank = d.rank || 0;
        save.dev = d.dev || 0;
        save.mobile = d.mobile || 0;
        save.immortalSince = d.immortalSince || 0;
        if (d.ui) {
          if (typeof d.ui.money === 'number') save.ui.money = d.ui.money;
          if (typeof d.ui.served === 'number') save.ui.served = d.ui.served;
        }
        for (var k in save.inv) if (d.inv && typeof d.inv[k] === 'number') save.inv[k] = d.inv[k];
      }
    } catch (e) { }
  }
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { }
  }

  /* ---------------- 音效 ---------------- */
  var actx = null, sfxOn = true;
  function ac() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { }
    }
    return actx;
  }
  function tone(freq, dur, type, vol, slideTo) {
    if (!sfxOn) return;
    var a = ac(); if (!a) return;
    var o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, a.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.06, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination);
    o.start(); o.stop(a.currentTime + dur + 0.02);
  }
  function sfx(kind) {
    switch (kind) {
      case 'click': tone(520, 0.07, 'square', 0.03); break;
      case 'brew': tone(320, 0.16, 'sine', 0.05, 520); break;
      case 'done': tone(760, 0.1, 'triangle', 0.05); setTimeout(function () { tone(1040, 0.12, 'triangle', 0.045); }, 90); break;
      case 'serve': tone(660, 0.09, 'sine', 0.06); setTimeout(function () { tone(990, 0.14, 'sine', 0.05); }, 80); break;
      case 'coin': tone(1200, 0.05, 'square', 0.035); setTimeout(function () { tone(1600, 0.07, 'square', 0.03); }, 55); break;
      case 'stir': tone(240, 0.12, 'sawtooth', 0.03, 300); break;
      case 'angry': tone(200, 0.22, 'sawtooth', 0.05, 90); break;
      case 'win': [520, 660, 780, 1040].forEach(function (f, i) { setTimeout(function () { tone(f, 0.16, 'triangle', 0.05); }, i * 110); }); break;
      case 'lose': [440, 380, 300].forEach(function (f, i) { setTimeout(function () { tone(f, 0.2, 'sine', 0.05); }, i * 130); }); break;
    }
  }

  /* ---------------- 遊戲狀態 ---------------- */
  var G = {
    mode: 'menu', playing: false, paused: false,
    timeLeft: 0, duration: 0, revenue: 0,
    queueMax: 2, timeReduce: 0, snacks: 2, angelUsed: false, served: 0,
    customers: [], nextLetter: 65,
    equip: { angel: false, timecard: false, slot: 0, autoStir: false, aiPause: false, gambleCheat: false },
    player: null, aiUnit: null, ai: null,
    aiCount: 1, gambleCount: 2, betIdx: 0,
    hudTimer: 0, recipeHits: 0
  };

  /* ---------------- DOM ---------------- */
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('scene');
  var elToast = $('toast');
  var toastTimer = null;
  function toast(msg, kind) {
    elToast.textContent = msg;
    elToast.className = 'show ' + (kind || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { elToast.className = ''; }, 1400);
  }

  /* ---------------- 初始化 ---------------- */
  C.init(canvas);
  C.loadImages();
  loadSave();

  var playerUnit = C.createCafe({ x: 0, isPlayer: true, scale: UNIT_SCALE });
  /* 電腦店：最多 4 間，全部擺在同一個場地（長吧台後方），靠座標並排 */
  var aiPool = [];
  function aiUnitAt(i) {
    while (aiPool.length <= i) {
      var u = C.createCafe({ x: UNIT_X[i + 1] || 2, isPlayer: false, scale: UNIT_SCALE });
      u.root.visible = false;
      if (u.menuGroup) u.menuGroup.visible = false;
      aiPool.push(u);
    }
    return aiPool[i];
  }
  function hideAllAi() { aiPool.forEach(function (u) { u.root.visible = false; }); }
  G.player = playerUnit;
  G.rivals = []; G.focus = 0;

  var bgm = $('bgm');
  var bgmOn = true;
  function tryBgm() {
    if (!bgm || !bgmOn) return;
    bgm.volume = 0.35;
    var p = bgm.play();
    if (p && p.catch) p.catch(function () { });
  }

  /* ---------------- 排位 / 金錢顯示 ---------------- */
  var IMMORTAL_DAYS = 20;
  /* 排位階級與對手強度（依附圖規則）：
     青銅 5 分升（正常電腦）／黃金 7 分升（對手套用產線 -2 秒）／
     鑽石 8 分升（對手 +1 格）／大師 9 分升（對手 +2 格）／不朽（同大師，維持 20 天降回鑽石） */
  function rankTierInfo(score) {
    if (score < 5) return { name: '🥉 青銅', base: 0, need: 5, aiSlots: 2, aiMinus: 0, aiDesc: '正常電腦' };
    if (score < 12) return { name: '🥇 黃金', base: 5, need: 7, aiSlots: 2, aiMinus: 2, aiDesc: '套用產線 -2 秒' };
    if (score < 20) return { name: '💎 鑽石', base: 12, need: 8, aiSlots: 3, aiMinus: 0, aiDesc: '套用升級格數 +1 格' };
    if (score < 29) return { name: '👑 大師', base: 20, need: 9, aiSlots: 4, aiMinus: 0, aiDesc: '套用升級格數 +2 格' };
    return { name: '🌟 不朽', base: 29, need: '∞', aiSlots: 4, aiMinus: 0, aiDesc: '同大師（+2 格）' };
  }
  function rankInfo(score) {
    var t = rankTierInfo(score);
    var curr = t.need === '∞' ? (score - 29) : (score - t.base);
    return { name: t.name, curr: curr, max: t.need, tier: t };
  }
  /* 不朽維持 20 天後降回鑽石（rank 20 = 鑽石起點） */
  function checkImmortal() {
    if (save.rank < 29) { if (save.immortalSince) { save.immortalSince = 0; persist(); } return; }
    if (!save.immortalSince) { save.immortalSince = Date.now(); persist(); return; }
    if (Date.now() - save.immortalSince >= IMMORTAL_DAYS * 86400000) {
      save.rank = 20; save.immortalSince = 0; persist();
      toast('🌟 不朽已維持滿 ' + IMMORTAL_DAYS + ' 天，降回鑽石等級', 'warn');
    }
  }
  function immortalLeftDays() {
    if (save.rank < 29 || !save.immortalSince) return 0;
    var left = IMMORTAL_DAYS - (Date.now() - save.immortalSince) / 86400000;
    return Math.max(0, Math.ceil(left));
  }
  function refreshHome() {
    checkImmortal();
    $('home-money').textContent = save.money.toLocaleString();
    $('home-games').textContent = save.games;
    var r = rankInfo(save.rank);
    $('home-rank').textContent = r.name + ' (' + r.curr + '/' + r.max + ')' +
      (save.rank >= 29 ? '　剩 ' + immortalLeftDays() + ' 天' : '');
    var inf = !!save.dev;
    ['angel', 'timecard', 'autoStir', 'autocraft', 'aiPause', 'gambleCheat'].forEach(function (k) {
      var cb = $('eq-' + k);
      var stock = $('eq-stock-' + k);
      var wrap = $('eq-wrap-' + k);
      if (stock) stock.textContent = inf ? '∞' : save.inv[k];
      if (cb) {
        cb.disabled = !inf && save.inv[k] <= 0;
        if (!inf && save.inv[k] <= 0) cb.checked = false;
        if (inf) cb.checked = true;
      }
      if (wrap) wrap.classList.toggle('off', !inf && save.inv[k] <= 0);
    });
    $('eq-stock-slot1').textContent = inf ? '∞' : save.inv.slot1;
    $('eq-stock-slot2').textContent = inf ? '∞' : save.inv.slot2;
    $('slot1').disabled = !inf && save.inv.slot1 <= 0;
    $('slot2').disabled = !inf && save.inv.slot2 <= 0;
    if (!inf && save.inv.slot1 <= 0 && $('slot1').checked) { $('slot0').checked = true; }
    if (!inf && save.inv.slot2 <= 0 && $('slot2').checked) { $('slot0').checked = true; }
    $('home-guard').textContent = inf ? '∞ / ∞ / ∞' : (save.inv.noAll + ' / ' + save.inv.noElec + ' / ' + save.inv.noTax);
  }

  /* ---------------- 商店 ---------------- */
  var SHOP = [
    { key: 'angel', img: 'c1', name: '👼 天使卡', desc: '抵免 1 次顧客生氣扣款 $150', price: 250 },
    { key: 'timecard', img: 'c2', name: '⏳ 產線減 2 秒卡', desc: '本局所有飲品製作時間 -2 秒', price: 250 },
    { key: 'autocraft', img: 'c3', name: '🤖 自動製餐卡', desc: '開局自動替前 2 位客人製作並出餐', price: 500 },
    { key: 'autoStir', img: 'c4', name: '🌪️ 自動攪拌卡', desc: '飲品出爐即完成攪拌，不必手動點', price: 2500 },
    { key: 'aiPause', img: 'c5', name: '🛑 電腦暫停卡', desc: '對戰時對手開局停擺 6 秒（組隊模式只停敵方）', price: 300 },
    { key: 'gambleCheat', img: 'c6', name: '🎲 賭局作弊卡', desc: '賭局模式押注隊伍結算時額外 +2 分', price: 1000 },
    { key: 'slot1', img: 'c7', name: '⚡ 產線 +1 格卡', desc: '本局製作格數 2 → 3', price: 2000 },
    { key: 'slot2', img: 'c8', name: '🚀 產線 +2 格卡', desc: '本局製作格數 2 → 4', price: 3000 },
    { key: 'noElec', img: 'c9', name: '🔌 免扣電費卡', desc: '每 5 局結算免扣電費 $400', price: 300 },
    { key: 'noTax', img: 'c10', name: '🧾 免扣營業稅卡', desc: '每 5 局結算免扣稅金 $600', price: 400 },
    { key: 'noAll', img: 'c11', name: '🌟 免扣所有費卡', desc: '每 5 局結算免扣 $1000', price: 800 }
  ];
  function shopName(key) {
    for (var i = 0; i < SHOP.length; i++) if (SHOP[i].key === key) return SHOP[i].name;
    return key;
  }
  function grantCards(n) {
    var pool = ['angel', 'timecard', 'autocraft', 'autoStir', 'aiPause', 'gambleCheat', 'slot1', 'slot2', 'noElec', 'noTax', 'noAll'];
    var out = [];
    for (var i = 0; i < n; i++) {
      var k = pool[Math.floor(Math.random() * pool.length)];
      save.inv[k] = (save.inv[k] || 0) + 1;
      out.push(shopName(k));
    }
    persist();
    return out;
  }
  function renderShop() {
    $('shop-money').textContent = save.money.toLocaleString();
    var box = $('shop-grid');
    box.innerHTML = '';
    SHOP.forEach(function (s) {
      var d = document.createElement('div');
      d.className = 'shop-card';
      d.innerHTML =
        '<img class="shop-img" src="' + (window.cardImg ? window.cardImg(s.img) : ('img/cards/' + s.img + '.jpg')) + '" alt="">' +
        '<div class="shop-name">' + s.name + '</div>' +
        '<div class="shop-desc">' + s.desc + '</div>' +
        '<div class="shop-stock">庫存 ' + save.inv[s.key] + '</div>' +
        '<button class="btn small" data-buy="' + s.key + '">$' + s.price + ' 購買</button>';
      box.appendChild(d);
    });
    box.querySelectorAll('[data-buy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-buy');
        var item = SHOP.filter(function (s) { return s.key === key; })[0];
        if (save.money < item.price) { toast('金額不足！先去營業賺錢吧', 'bad'); sfx('angry'); return; }
        save.money -= item.price;
        save.inv[key]++;
        persist(); renderShop(); refreshHome();
        toast('購買成功：' + item.name, 'good'); sfx('coin');
      });
    });
  }

  /* ---------------- 開發者模式 ---------------- */
  var DEV_PASS = '8888';

  function devRank(delta) {
    if (!save.dev) { toast('開發者模式未開啟，開發者功能已停用', 'bad'); sfx('angry'); return; }
    var was = save.rank;
    save.rank = Math.max(0, save.rank + delta);
    if (delta > 0 && was < 29 && save.rank >= 29) save.immortalSince = Date.now();
    if (save.rank < 29) save.immortalSince = 0;
    persist(); refreshHome(); sfx('coin');
    toast('牌位 ' + (delta > 0 ? '+1' : '-1') + '：' + rankInfo(save.rank).name +
      '（' + save.rank + ' 分）', delta > 0 ? 'good' : 'warn');
  }

  function askDevPass(anchor) {
    if ($('dev-pass-row')) { var old = $('dev-pass'); if (old) old.focus(); return; }
    var row = document.createElement('div');
    row.className = 'pick-row';
    row.id = 'dev-pass-row';
    var inp = document.createElement('input');
    inp.id = 'dev-pass';
    inp.type = 'password';
    inp.inputMode = 'numeric';
    inp.placeholder = '請輸入開發者密碼';
    inp.style.cssText = 'flex:1;min-width:0;padding:11px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.28);' +
      'background:rgba(0,0,0,.38);color:#fff;font-weight:800;font-size:16px;letter-spacing:2px';
    var ok = document.createElement('button');
    ok.className = 'pick-btn';
    ok.style.flex = '0 0 104px';
    ok.innerHTML = '確認開啟';
    function submit() {
      var v = (inp.value || '').trim();
      if (v !== DEV_PASS) {
        toast('密碼錯誤，無法開啟開發者模式', 'bad'); sfx('angry');
        inp.value = ''; inp.focus(); return;
      }
      save.dev = 1; persist();
      sfx('coin'); renderDev(); refreshHome(); updateDevBtn();
      toast('開發者模式已開啟：卡片無限、耐心無限、製餐 1 秒', 'good');
    }
    ok.addEventListener('click', submit);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    row.appendChild(inp);
    row.appendChild(ok);
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(row, anchor.nextSibling);
    setTimeout(function () { if (inp) inp.focus(); }, 60);
  }

  function renderDev() {
    var b = $('dev-body');
    if (!b) return;
    b.innerHTML = '';

    var t = document.createElement('button');
    t.className = 'pick-btn' + (save.dev ? ' sel' : '');
    t.innerHTML = (save.dev ? '🧪 開發者模式：<b>已開啟</b>' : '🧪 開發者模式：<b>關閉中</b>') +
      '<div style="font-size:12px;font-weight:700;opacity:.8">' +
      (save.dev
        ? '道具卡全部無限、客人耐心無限、製餐固定 1 秒、結算可 ±1 分｜點一下關閉'
        : '需輸入密碼 8888 才能開啟｜開啟後道具卡無限、耐心無限、製餐 1 秒') +
      '</div>';
    t.addEventListener('click', function () {
      sfx('click');
      if (save.dev) {
        save.dev = 0; persist(); renderDev(); refreshHome(); updateDevBtn();
        toast('開發者模式已關閉：牌位 ±1、資金、卡片、立即結束本局全部停用', 'warn');
        return;
      }
      askDevPass(t);
    });
    b.appendChild(t);

    /* 開發者模式關閉時：所有開發者功能一律停用（不顯示、不可用） */
    if (!save.dev) {
      var lock = document.createElement('div');
      lock.className = 'pick-note';
      lock.innerHTML = '🔒 <b>開發者功能已全部停用</b>：牌位 +1／-1、資金 +$1000、全部卡片 +1、立即結束本局並結算 皆無法使用。' +
        '<br>需重新輸入密碼 <b>8888</b> 開啟後才會恢復。' +
        '<br>目前排位：<b>' + rankInfo(save.rank).name + '</b>（' + save.rank + ' 分）　資金：<b>$' + save.money.toLocaleString() + '</b>';
      b.appendChild(lock);
      return;
    }

    var row1 = document.createElement('div');
    row1.className = 'pick-row';
    var addRank = document.createElement('button');
    addRank.className = 'pick-btn';
    addRank.innerHTML = '🏅 牌位 +1<br><span style="font-size:12px;font-weight:700;opacity:.75">強制加分</span>';
    addRank.addEventListener('click', function () { devRank(1); });
    row1.appendChild(addRank);

    var subRank = document.createElement('button');
    subRank.className = 'pick-btn';
    subRank.innerHTML = '🔻 牌位 -1<br><span style="font-size:12px;font-weight:700;opacity:.75">強制扣分</span>';
    subRank.addEventListener('click', function () { devRank(-1); });
    row1.appendChild(subRank);

    var addMoney = document.createElement('button');
    addMoney.className = 'pick-btn';
    addMoney.innerHTML = '💰 資金 +$1000<br><span style="font-size:12px;font-weight:700;opacity:.75">測試用</span>';
    addMoney.addEventListener('click', function () {
      if (!save.dev) { toast('開發者模式未開啟，開發者功能已停用', 'bad'); return; }
      save.money += 1000; persist(); refreshHome(); sfx('coin');
      toast('資金 +$1000', 'good');
    });
    row1.appendChild(addMoney);
    b.appendChild(row1);

    var row2 = document.createElement('div');
    row2.className = 'pick-row';
    var allCards = document.createElement('button');
    allCards.className = 'pick-btn';
    allCards.innerHTML = '🎒 全部卡片 +1<br><span style="font-size:12px;font-weight:700;opacity:.75">11 種各補 1 張</span>';
    allCards.addEventListener('click', function () {
      if (!save.dev) { toast('開發者模式未開啟，開發者功能已停用', 'bad'); return; }
      for (var k in save.inv) save.inv[k] = (save.inv[k] || 0) + 1;
      persist(); refreshHome(); sfx('coin');
      toast('已補滿 11 種卡片各 ×1', 'good');
    });
    row2.appendChild(allCards);
    b.appendChild(row2);

    var note = document.createElement('div');
    note.className = 'pick-note';
    note.innerHTML = '目前排位：<b>' + rankInfo(save.rank).name + '</b>（' + save.rank + ' 分）　資金：<b>$' + save.money.toLocaleString() + '</b>' +
      '<br>密碼：<b>8888</b>（開啟用）。開啟後道具卡不消耗（顯示 ∞）、客人耐心不扣、製餐固定 1 秒。' +
      '<br>「⏹ 立即結束本局並結算」已移到遊戲中 <b>⏸ 暫停鍵的右側</b>，只有開發者模式開啟時才會出現。' +
      '<br>提示：網址加上 <b>?debug=1</b> 會開啟除錯資訊，且回合縮短為 20 秒。';
    b.appendChild(note);
  }

  /* ---------------- 畫面切換 ---------------- */
  function show(id) {
    ['home-screen', 'shop-screen', 'result-screen', 'pause-screen', 'help-screen', 'pick-screen', 'dev-screen'].forEach(function (k) {
      var el = $(k);
      if (el) el.classList.toggle('hidden', k !== id);
    });
    $('hud').classList.toggle('hidden', id !== 'hud');
  }

  /* ---------------- 模式選擇 / 押注面板 ---------------- */
  function pickPanel(title, desc, buildBody) {
    $('pick-title').textContent = title;
    $('pick-desc').textContent = desc;
    var box = $('pick-body');
    box.innerHTML = '';
    buildBody(box);
    show('pick-screen');
  }

  function pickVs() {
    pickPanel('⚔️ 與電腦對戰', '選擇要同時對戰幾名電腦玩家（各自的店獨立接單，最後比營業額）。金額記得帶夠。', function (box) {
      var row = document.createElement('div');
      row.className = 'pick-row';
      [1, 2, 3].forEach(function (n) {
        var b = document.createElement('button');
        b.className = 'pick-btn' + (G.aiCount === n ? ' sel' : '');
        b.innerHTML = n + ' 名電腦<br><span style="font-size:12px;font-weight:700;opacity:.75">' + (n === 1 ? '經典 1v1' : (n === 2 ? '1v2 挑戰' : '1v3 極限')) + '</span>';
        b.addEventListener('click', function () {
          G.aiCount = n; sfx('click'); startRound('vs');
        });
        row.appendChild(b);
      });
      box.appendChild(row);
    });
  }

  function pickGamble() {
    pickPanel('🎲 賭局模式', '花 $1200 進場觀戰。選 2 位或 4 位電腦互打，固定打滿 3 分鐘；開賽前押注你覺得會贏的隊伍，過程中上方會即時顯示你押的隊伍是否領先。押中可獲得卡片（2 人 1 張、4 人 2 張）。', function (box) {
      var row = document.createElement('div');
      row.className = 'pick-row';
      [2, 4].forEach(function (n) {
        var b = document.createElement('button');
        b.className = 'pick-btn' + (G.gambleCount === n ? ' sel' : '');
        b.innerHTML = n + ' 位電腦<br><span style="font-size:12px;font-weight:700;opacity:.75">' + (n === 2 ? '一般獎勵 1 張' : '雙倍獎勵 2 張') + '</span>';
        b.addEventListener('click', function () {
          G.gambleCount = n; sfx('click');
          pickBet();
        });
        row.appendChild(b);
      });
      box.appendChild(row);
      var note = document.createElement('div');
      note.className = 'pick-note';
      note.innerHTML = '目前資金：$' + save.money.toLocaleString() +
        (save.inv.gambleCheat > 0 ? '　🎲 作弊卡 ×' + save.inv.gambleCheat + '（押注隊伍結算 +2 分，進場自動使用 1 張）' : '');
      box.appendChild(note);
    });
  }

  function pickBet() {
    var n = G.gambleCount;
    pickPanel('🎲 押注 ' + n + ' 位電腦', '選一位你認為會服務最多客人的選手，押中才拿得到卡片。', function (box) {
      var row = document.createElement('div');
      row.className = 'pick-row';
      for (var i = 0; i < n; i++) {
        (function (idx) {
          var b = document.createElement('button');
          b.className = 'pick-btn';
          b.innerHTML = '賭場 ' + (idx + 1) + ' 號<br><span style="font-size:12px;font-weight:700;opacity:.75">押這家</span>';
          b.addEventListener('click', function () {
            G.betIdx = idx; sfx('coin'); startRound('gamble');
          });
          row.appendChild(b);
        })(i);
      }
      box.appendChild(row);
      var back = document.createElement('button');
      back.className = 'btn ghost';
      back.textContent = '↩ 重新選擇人數';
      back.addEventListener('click', pickGamble);
      box.appendChild(back);
    });
  }

  function pickRank() {
    var t = rankTierInfo(save.rank);
    var prog = '目前：<b>' + t.name + '</b>　（' +
      (t.need === '∞' ? '已達最高階，維持 ' + immortalLeftDays() + ' 天後降回鑽石' : (save.rank - t.base) + ' / ' + t.need + ' 分') + '）';
    pickPanel('🏅 排位賽 1v1', '挑戰自我極限，與 1 位專屬電腦進行 1v1 對戰。獲勝 +1 分，落敗 -1 分；遊戲途中按「重新開始」或中途離場，直接判定落敗並扣分。', function (box) {
      var n1 = document.createElement('div');
      n1.className = 'pick-note';
      n1.innerHTML = prog + '<br>本場對手強度：<b style="color:#ffd54f">' + t.aiDesc + '</b>';
      box.appendChild(n1);

      var table = document.createElement('div');
      table.className = 'pick-note';
      table.style.lineHeight = '1.9';
      table.innerHTML =
        '🥉 青銅：初始階級，滿 <b>5</b> 分升階（對手：正常電腦）<br>' +
        '🥇 黃金：滿 <b>7</b> 分升階（對手：套用產線 -2 秒）<br>' +
        '💎 鑽石：滿 <b>8</b> 分升階（對手：套用升級格數 +1 格）<br>' +
        '👑 大師：滿 <b>9</b> 分升階（對手：套用升級格數 +2 格）<br>' +
        '🌟 不朽：最高榮耀，維持 20 天後降回鑽石（對手：同大師）';
      box.appendChild(table);

      var go = document.createElement('button');
      go.className = 'btn rank';
      go.style.width = '100%';
      go.textContent = '▶ 開始 1v1 排位戰';
      go.addEventListener('click', function () { sfx('click'); startRound('rank'); });
      box.appendChild(go);
    });
  }

  function pickTeam() {
    pickPanel('🤝 電腦組隊模式', '你和 1 位電腦隊友合作，對抗 2 位敵方電腦。雙方比「服務的總顧客數」，我方總數較多就獲勝，勝利隨機獲得 1 張卡片。', function (box) {
      var note = document.createElement('div');
      note.className = 'pick-note';
      note.innerHTML = '🛑 電腦暫停卡在這個模式只會暫停敵方，隊友不會被影響。';
      box.appendChild(note);
      var go = document.createElement('button');
      go.className = 'btn primary';
      go.textContent = '▶ 開始 2 打 2';
      go.addEventListener('click', function () { sfx('click'); startRound('team'); });
      box.appendChild(go);
    });
  }
  function toHome() {
    G.playing = false; G.paused = false; G.mode = 'menu';
    C.bigOrder = false;
    document.body.classList.remove('vs-mode', 'gamble-mode');
    G.customers.forEach(function (c) { playerUnit.removeCustomer(c); });
    G.customers = [];
    playerUnit.trayCups.slice().forEach(function (c) { playerUnit.removeCup(c); });
    playerUnit.setSlots(2);
    playerUnit.root.position.x = 0;
    playerUnit.root.visible = true;
    playerUnit.setLabel('');
    hideAllAi();
    aiPool.forEach(function (u) {
      u.setLabel('');
      u.customers.slice().forEach(function (c) { u.removeCustomer(c); });
      u.trayCups.slice().forEach(function (c) { u.removeCup(c); });
    });
    G.rivals = [];
    updateDevBtn();
    $('cam-dock').classList.add('hidden');
    $('cam-dock').innerHTML = '';
    $('drink-dock').classList.add('hidden');
    $('btn-restart').classList.add('hidden');
    C.setView('menu');
    C.setSplit(false);
    refreshHome();
    show('home-screen');
    spawnDemoCustomer();
  }

  /* 首頁示範客人 */
  function spawnDemoCustomer() {
    var p = slotPos(0);
    var demo = playerUnit.spawnCustomer({
      name: '客人 A', reqs: (function () { var o = {}; o[2] = 1; o[5] = 1; return o; })(),
      slotX: p.x, slotZ: p.z, bubbleY: p.by, personScale: p.ps, bubbleWidth: p.bw
    });
    demo.bar.userData.set(0.8, 0x66bb6a);
    demo.holder.userData.demo = true;
  }

  /* ---------------- 客人／訂單 ---------------- */
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = (Math.random() * (i + 1)) | 0; var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function genOrder(maxN) {
    var pool = shuffle(ITEMS);
    var n = 1 + ((Math.random() * (maxN || 3)) | 0);
    var reqs = {};
    for (var i = 0; i < n; i++) reqs[pool[i].id] = 1 + ((Math.random() * 2) | 0);
    var ids = Object.keys(reqs);
    var stirId = Math.random() < 0.45 ? parseInt(ids[(Math.random() * ids.length) | 0], 10) : null;
    /* 耐心＝每一杯 7~13 秒逐杯累加，需攪拌再多 5 秒 */
    var cups = 0;
    for (var k in reqs) cups += reqs[k];
    var pat = 0;
    for (var c2 = 0; c2 < cups; c2++) pat += 7 + Math.random() * 6;
    if (stirId) pat += 5;
    return { reqs: reqs, stirId: stirId, patience: Math.round(pat) };
  }

  function custName() {
    var s = '客人' + String.fromCharCode(G.nextLetter++);
    if (G.nextLetter > 90) G.nextLetter = 65;
    return s;
  }

  /* 客人站位：電腦版左右各一，手機版前後各一（靠櫃台＝第一順位） */
  function slotPos(slot) {
    if (MOBILE) {
      var m = MOB_SLOT[slot] || MOB_SLOT[1];
      return { x: m.x, z: m.z, by: m.by, ps: m.ps, bw: m.bw };
    }
    return { x: (SLOT_X[slot] !== undefined ? SLOT_X[slot] : SLOT_X[1]), z: -0.9, by: 2.2, ps: 1.15, bw: 1.62 };
  }

  function spawnCustomer(slot) {
    var order = genOrder();
    var name = custName();
    var p = slotPos(slot);
    var cust = playerUnit.spawnCustomer({
      name: name, reqs: order.reqs, stirId: order.stirId,
      slotX: p.x, slotZ: p.z, bubbleY: p.by, personScale: p.ps, bubbleWidth: p.bw
    });
    cust.patience = order.patience;
    cust.ptotal = order.patience;
    cust.stirId = order.stirId;
    cust.slot = slot;
    cust.bar.userData.set(1, 0x66bb6a);
    cust.bubble.material.opacity = slot === 0 ? 1 : 0.5;
    cust.bar.visible = slot === 0;
    cust.holder.scale.setScalar(0.001);
    G.customers.push(cust);
    return cust;
  }

  /* 依站位調整訂單泡泡、耐心條、倒數秒數的高度（上下站時後排要抬高） */
  function slotLook(c, i) {
    var p = slotPos(i);
    c.slot = i;
    c.bubbleY = p.by;
    if (p.bw && c.bubbleW !== p.bw) { c.bubbleW = p.bw; c.bubbleKey = ''; }
    if (c.bubble) { c.bubble.position.y = p.by; c.bubble.material.opacity = i === 0 ? 1 : 0.5; }
    var bh = c.bubbleH || 0.6;
    if (c.bar) { c.bar.position.y = p.by + bh / 2 + 0.16; c.bar.visible = i === 0; }
    if (c.timer) c.timer.sprite.position.y = p.by + bh / 2 + 0.4;
    if (c.mark) c.mark.position.y = p.by - bh / 2 - 0.16;
    if (c.person && p.ps) c.person.scale.setScalar(p.ps);
  }

  /* 切換電腦版／手機版後，把已站在檯前的客人重新排到新站位 */
  function layoutSlots() {
    for (var i = 0; i < G.customers.length; i++) {
      var c = G.customers[i], p = slotPos(i);
      c.holder.position.set(p.x, 0, p.z);
      slotLook(c, i);
    }
    if (playerUnit.refreshBubbles) playerUnit.refreshBubbles();
  }

  function tween(cust, x, z) {
    var fromX = cust.holder.position.x, fromZ = cust.holder.position.z, t = 0, dur = 0.5;
    C.updaters.push(function (dt) {
      t += dt;
      var k = Math.min(1, t / dur);
      var e = 1 - Math.pow(1 - k, 3);
      cust.holder.position.x = fromX + (x - fromX) * e;
      if (typeof z === 'number') cust.holder.position.z = fromZ + (z - fromZ) * e;
      return k < 1;
    });
  }

  function removeCustomerSoft(cust, angry, dir) {
    cust.leaving = true;
    cust.leaveDir = dir || (Math.random() < 0.5 ? 1 : -1);
    cust.leaveT = 0;
    cust.bubble.visible = false;
    cust.bar.visible = false;
    cust.mark.visible = false;
    if (cust.hidePatience) cust.hidePatience();
    cust.person.userData.bob.children.forEach(function (m) {
      if (m.material && m.material.color) m.material.color.offsetHSL(0, 0, 0);
    });
    var i = G.customers.indexOf(cust);
    if (i >= 0) G.customers.splice(i, 1);
  }

  function promoteQueue() {
    for (var i = 0; i < G.customers.length; i++) {
      var c = G.customers[i], p = slotPos(i);
      tween(c, p.x, p.z);
      slotLook(c, i);
    }
    if (playerUnit.refreshBubbles) playerUnit.refreshBubbles();
    while (G.customers.length < 2) spawnCustomer(G.customers.length);
  }

  /* ---------------- 出杯 ---------------- */
  function brewItem(item) {
    if (!G.playing || G.paused) return;
    if (viewSide === 'rival' && G.mode !== 'gamble') setSide('self'); // 按製餐鍵就自動回自己的吧檯
    var slot = playerUnit.firstFreeSlot();
    if (slot < 0) { toast('產線已滿！等杯子出爐吧', 'bad'); sfx('click'); return; }
    var dur = save.dev ? 1 : Math.max(1, item.time - G.timeReduce);
    var c0 = G.customers[0];
    var stirNeeded = !!(c0 && c0.stirId === item.id && !G.equip.autoStir);
    itemTimers[slot] = item;
    playerUnit.startBrew(slot, item, dur, function () {
      if (!G.playing) return;
      var cup = playerUnit.addCup(item.id, stirNeeded);
      C.steamBurst({ x: playerUnit.root.position.x + slotXOf(slot), y: 1.45, z: -0.22 }, 0xffe0b8);
      sfx(stirNeeded ? 'stir' : 'done');
      if (stirNeeded) toast('出爐！杯子已送到攪拌台，點一下杯子完成攪拌', 'warn');
    }, stirNeeded);
    sfx('brew');
  }
  var itemTimers = {};
  function slotXOf(idx) {
    var n = playerUnit.slotCount;
    return n === 1 ? 0 : -1.15 + idx * (2.3 / (n - 1));
  }

  /* ---------------- 出餐 ---------------- */
  function requiredCounts(cust) { return cust.reqs; }

  function cupsFor(id) {
    return playerUnit.trayCups.filter(function (c) { return c.userData.itemId === id; });
  }

  function canServe(cust) {
    var need = requiredCounts(cust);
    for (var id in need) {
      var list = cupsFor(parseInt(id, 10));
      if (list.length < need[id]) return false;
      for (var i = 0; i < need[id]; i++) if (list[i].userData.needsStir) return false;
    }
    return true;
  }

  function tryServe(auto) {
    if (!G.playing || G.paused) return;
    var cust = G.customers[0];
    if (!cust) return;
    if (auto && !canServe(cust)) return;
    var need = requiredCounts(cust);
    var used = [];
    for (var id in need) {
      var list = cupsFor(parseInt(id, 10));
      if (list.length < need[id]) {
        toast('備餐還沒齊全，備齊後會自動出餐', 'bad'); sfx('click'); return;
      }
      for (var i = 0; i < need[id]; i++) {
        if (list[i].userData.needsStir) { toast('這杯要先攪拌，畫面上點冒煙的杯子', 'warn'); sfx('click'); return; }
        used.push(list[i]);
      }
    }
    var profit = 0;
    for (var id2 in need) {
      var it = C.itemById(parseInt(id2, 10));
      profit += it.price * need[id2];
    }
    var wp = new THREE.Vector3();
    cust.holder.getWorldPosition(wp);
    wp.y += 1.2;

    used.forEach(function (cup, idx) {
      playerUnit.removeCup(cup);
      C.updaters.push(function () { });
      setTimeout(function () { C.steamBurst({ x: wp.x, y: wp.y, z: wp.z }, 0xfff0d0); }, idx * 60);
    });

    G.revenue += profit;
    G.served++;
    C.floatText('+$' + profit, wp, '#ffd54f', 1.0);
    C.coins(wp, 10);
    sfx('serve'); sfx('coin');
    updateHUD(true);

    removeCustomerSoft(cust, false, 1);
    setTimeout(promoteQueue, 260);
  }

  /* ---------------- 攪拌 ---------------- */
  function stirCup(cup) {
    if (!cup.userData.needsStir || cup.userData.stirring > 0) return;
    var wp = new THREE.Vector3(); cup.getWorldPosition(wp); wp.y += 0.4;
    playerUnit.stirCup(cup, 1.5, function () {
      C.steamBurst(wp, 0xffe0b8);
      toast('攪拌完成！', 'good');
      sfx('done');
    });
    sfx('stir');
  }

  /* ---------------- 安撫 ---------------- */
  function useSnack() {
    if (!G.playing || G.paused) return;
    var cust = G.customers[0];
    if (!cust) return;
    if (G.snacks <= 0) { toast('餅乾用完了', 'bad'); return; }
    if (cust.snackUsed) { toast('這位客人已經安撫過了', 'warn'); return; }
    G.snacks--;
    cust.snackUsed = true;
    cust.patience = cust.ptotal;
    var wp = new THREE.Vector3(); cust.holder.getWorldPosition(wp); wp.y += 1.6;
    C.floatText('🍪 耐心回復', wp, '#81d4fa', 0.9);
    sfx('click');
    updateHUD(true);
  }

  /* ---------------- 對戰 AI（可多位） ---------------- */
  function aiSpawn(r) {
    var ai = r.ai, unit = r.unit;
    var order = genOrder(2);
    /* 每間電腦店自己的客人編號，也從客人A開始 */
    r.letterCount = (r.letterCount || 0);
    var aName = '客人' + String.fromCharCode(65 + (r.letterCount % 26));
    r.letterCount++;
    var isGamble = (G.mode === 'gamble');
    var cust = unit.spawnCustomer({
      name: aName, reqs: order.reqs, stirId: isGamble ? order.stirId : null, slotX: 0
    });
    cust.patience = order.patience * 1.15; cust.ptotal = cust.patience;
    /* 賭局：電腦店的客人也會要求攪拌，電腦店必須真的攪拌完才能出餐 */
    cust.stirId = isGamble ? (order.stirId || 0) : null;
    cust.bar.userData.set(1, 0x64b5f6);
    cust.bubble.material.opacity = 1;
    ai.cust = cust;
    // 清掉上一單用不到的剩杯，避免托盤被卡死
    unit.trayCups.slice().forEach(function (c) {
      if (!order.reqs[c.userData.itemId]) unit.removeCup(c);
    });
  }
  function aiServe(r) {
    var ai = r.ai, unit = r.unit, cust = ai.cust;
    if (!cust) return;
    var need = cust.reqs, profit = 0, used = [];
    for (var id in need) {
      var list = unit.trayCups.filter(function (c) { return c.userData.itemId === parseInt(id, 10) && !c.userData.needsStir; });
      for (var i = 0; i < need[id] && i < list.length; i++) used.push(list[i]);
      profit += C.itemById(parseInt(id, 10)).price * need[id];
    }
    used.forEach(function (c) { unit.removeCup(c); });
    ai.revenue += profit;
    ai.served += 1;
    var wp = new THREE.Vector3(); cust.holder.getWorldPosition(wp); wp.y += 1.2;
    C.floatText('+$' + profit, wp, r.role === 'mate' ? '#a5d6a7' : '#90caf9', 0.85);
    cust.leaving = true; cust.leaveDir = -1;
    cust.bubble.visible = false; cust.bar.visible = false;
    ai.cust = null;
    ai.nextSpawn = 1.4;
    updateHUD(true);
  }
  function aiTickOne(r, dt) {
    var ai = r.ai, unit = r.unit;
    if (r.role === 'mate' && ai.cust) {
      // 隊友保持運作
    }
    if (ai.pauseLeft > 0) { ai.pauseLeft -= dt; return; }
    if (!ai.cust) {
      ai.nextSpawn -= dt;
      if (ai.nextSpawn <= 0) aiSpawn(r);
      return;
    }
    var cust = ai.cust;
    cust.patience -= dt;
    var ratio = Math.max(0, cust.patience / cust.ptotal);
    cust.bar.userData.set(ratio, ratio > 0.5 ? 0x64b5f6 : (ratio > 0.25 ? 0xffb74d : 0xef5350));
    if (cust.patience <= 0) {
      cust.leaving = true; cust.leaveDir = -1;
      cust.bubble.visible = false; cust.bar.visible = false;
      ai.cust = null; ai.nextSpawn = 1.8;
      return;
    }
    ai.think -= dt;
    if (ai.think > 0) return;

    /* 杯子要求攪拌時，電腦店先停下攪拌，攪完才繼續備餐／出餐（賭局客人會出這種單） */
    for (var si = 0; si < unit.trayCups.length; si++) {
      var sc = unit.trayCups[si];
      if (sc.userData.needsStir && !(sc.userData.stirring > 0)) {
        unit.stirCup(sc, 1.2);
        return;
      }
    }

    ai.think = (G.mode === 'gamble') ? 0.3 + Math.random() * 0.25 : 0.45 + Math.random() * 0.4;

    // 可以出餐？（需要攪拌的杯子不算備齊）
    var ok = true;
    for (var id in cust.reqs) {
      var have = unit.trayCups.filter(function (c) { return c.userData.itemId === parseInt(id, 10) && !c.userData.needsStir; }).length;
      if (have < cust.reqs[id]) { ok = false; break; }
    }
    if (ok) { aiServe(r); return; }

    // 缺什麼做什麼
    var slot = unit.firstFreeSlot();
    if (slot < 0) return;
    if (unit.trayCups.length >= 6) return;
    for (var id2 in cust.reqs) {
      var iid = parseInt(id2, 10);
      var have2 = unit.trayCups.filter(function (c) { return c.userData.itemId === iid; }).length;
      var brewing = unit.stations.filter(function (s) { return s.state === 'brewing' && s.item && s.item.id === iid; }).length;
      if (have2 + brewing < cust.reqs[id2]) {
        var item = C.itemById(iid);
        var stirNeed = !!(G.mode === 'gamble' && cust.stirId === iid);
        (function (it, needStir) {
          var bt = Math.max(1.2, it.time * 0.82 - (r.aiTimeMinus || 0));
          unit.startBrew(slot, it, bt, function () {
            if (!G.playing) return;
            unit.addCup(it.id, needStir);
          });
        })(item, stirNeed);
        return;
      }
    }
  }
  function aiTick(dt) {
    for (var i = 0; i < G.rivals.length; i++) aiTickOne(G.rivals[i], dt);
  }

  /* ---------------- 回合流程 ---------------- */
  var itemTimersReset = function () { itemTimers = {}; };

  /* ---------------- 對戰：鏡頭切換（右下角快捷鍵） ---------------- */
  var viewSide = 'self', peekT = 0;

  function rivalX(i) {
    var r = G.rivals[i || 0];
    return r ? r.unit.root.position.x : UNIT_X[1];
  }

  function focusRival(i) {
    var n = G.rivals.length, k;
    if (!n) return;
    G.focus = Math.max(0, Math.min(n - 1, i));
    /* 四間店全在同一個場地：不再切換顯示，只切換鏡頭 */
    for (k = 0; k < n; k++) G.rivals[k].unit.root.visible = true;
    var r = G.rivals[G.focus];
    var srEl = $('side-rival');
    if (srEl) srEl.textContent = '🤖 ' + (r ? r.name : '電腦店');
    if (r) {
      var x = r.unit.root.position.x;
      C.want2Pos.set(x, 2.95, 8.9);
      C.want2Target.set(x, 1.3, -0.7);
    }
    updateSplitTags();
    updateCamDockSel();
    updateHUD(true);
  }

  function updateSplitTags() {
    var tl = $('tag-left'), tr = $('tag-right');
    if (!tl || !tr) return;
    if (G.mode === 'gamble') {
      var a = G.rivals[G.focus];
      tl.textContent = '🎲 ' + (a ? a.name : '—');
      tr.innerHTML = '<span class="tip">右下角可切換賭場視角</span>';
    } else {
      tl.textContent = G.mode === 'team' ? '🧑‍🍳 我＋隊友' : '🧑‍🍳 我的店';
      var rv = G.rivals[G.focus];
      tr.innerHTML = '🤖 ' + (rv ? rv.name : '電腦店') + ' <span class="tip">點此切換</span>';
    }
  }

  function setSide(s, keep) {
    viewSide = s;
    var hasRival = G.rivals.length > 0;
    /* 四間店都在同一個場地，採單一全螢幕鏡頭，不做左右分割 */
    C.setSplit(false);
    if (s === 'self' || s === 'solo') {
      peekT = 0;
      if (G.mode === 'solo' || G.mode === 'menu' || !hasRival) C.setView('solo');
      else C.setView('self', playerUnit.root.position.x);
    } else {
      C.setView('rival', rivalX(G.focus));
      peekT = keep ? 0 : 6.5;
      if (!keep) {
        var r = G.rivals[G.focus];
        toast((r ? r.name : '電腦店') + '視角 · 點右下角回自己的店', 'warn');
      }
    }
    $('split-ui').classList.add('hidden');
    var ss = $('side-self'), sr = $('side-rival');
    if (ss) ss.classList.toggle('on', s === 'self');
    if (sr) sr.classList.toggle('on', s === 'rival');
    if (sr && G.rivals[G.focus]) sr.textContent = '🤖 ' + G.rivals[G.focus].name;
    updateCamDockSel();
  }

  /* 右下角鏡頭快捷鍵（手機版只留圖示，縮小不擋製餐） */
  function buildCamDock() {
    var d = $('cam-dock');
    if (!d) return;
    d.innerHTML = '';
    var mini = !!MOBILE;
    function mkBtn(cls, cam, html, title, fn) {
      var b = document.createElement('button');
      b.className = cls;
      b.setAttribute('data-cam', cam);
      if (title) b.title = title;
      b.innerHTML = html;
      b.addEventListener('click', function () { sfx('click'); fn(); });
      d.appendChild(b);
    }
    if (G.mode === 'gamble') {
      G.rivals.forEach(function (r, i) {
        mkBtn('cam-btn', 'r' + i, '<span class="dot"></span>🎲' + (mini ? (i + 1) : ' ' + r.name), r.name,
          function () { focusRival(i); setSide('rival', true); });
      });
    } else if (G.mode !== 'solo' && G.mode !== 'menu') {
      mkBtn('cam-btn me on', 'me', '<span class="dot"></span>' + (mini ? '🍳' : '🧑‍🍳 我的店'), '我的店',
        function () { setSide('self'); });
      G.rivals.forEach(function (r, i) {
        mkBtn('cam-btn' + (r.role === 'mate' ? ' mate' : ''), 'r' + i,
          '<span class="dot"></span>🤖' + (mini ? (i + 1) : ' ' + r.name), r.name,
          function () { focusRival(i); setSide('rival', true); });
      });
    }
    d.classList.toggle('hidden', d.children.length === 0);
    updateCamDockSel();
  }

  function updateCamDockSel() {
    var d = $('cam-dock');
    if (!d || !d.children.length) return;
    for (var i = 0; i < d.children.length; i++) {
      var b = d.children[i];
      var key = b.getAttribute('data-cam');
      var on = false;
      if (key === 'me') on = (viewSide === 'self');
      else if (key && key.charAt(0) === 'r') on = (viewSide === 'rival' && G.focus === parseInt(key.slice(1), 10));
      b.classList.toggle('on', on);
    }
  }

  function buildDock() {
    var d = $('drink-dock');
    d.innerHTML = '';
    ITEMS.forEach(function (it, i) {
      var b = document.createElement('button');
      b.className = 'drink-btn';
      b.innerHTML = '<span class="dk">' + (i + 1) + '</span>' +
        '<img class="di" src="' + C.DRINK_IMGS[i] + '" alt="">' +
        '<span class="dn">' + it.name + '</span>' +
        '<span class="dp">$' + it.price + ' · ' + (save.dev ? 1 : Math.max(1, it.time - G.timeReduce)) + 's</span>';
      b.addEventListener('click', function () { brewItem(it); });
      d.appendChild(b);
    });
  }

  /* ---------------- 道具卡消耗（每局實際用到的卡結算時各扣 1 張） ---------------- */
  var CARD_NAMES = {
    angel: '👼 天使卡', timecard: '⏳ 產線 -2 秒', autoStir: '🌪️ 自動攪拌',
    autocraft: '🤖 自動製餐', aiPause: '🛑 電腦暫停', gambleCheat: '🎲 賭局作弊',
    slot1: '⚡ +1 製餐格', slot2: '⚡ +2 製餐格', noElec: '🔌 免電費', noTax: '🧾 免稅金', noAll: '🛡️ 免所有費'
  };
  var usedCards = {};
  function markCard(k) {
    if (save.dev) return;
    if ((save.inv[k] || 0) > 0) usedCards[k] = (usedCards[k] || 0) + 1;
  }
  /* 扣掉本局使用的卡，回傳扣了哪些（含張數）；同一張卡一局只扣 1 張 */
  function consumeUsedCards() {
    var out = [];
    for (var k in usedCards) {
      if (save.dev) break;
      if ((save.inv[k] || 0) <= 0) continue;
      save.inv[k] -= 1;
      out.push((CARD_NAMES[k] || k) + ' ×1');
    }
    usedCards = {};
    return out;
  }

  function startRound(mode) {
    tryBgm();
    sfx('click');
    // 賭局模式：先收入場費
    if (mode === 'gamble') {
      var fee = 1200;
      if (save.money < fee) { toast('資金不足 $1200，無法進入賭局', 'bad'); sfx('angry'); return; }
      save.money -= fee;
      persist();
    }
    G.mode = mode;
    G.playing = true; G.paused = false;
    stopHold();
    /* 每局時間 1 分 50 秒 ~ 2 分 50 秒隨機；賭局固定 3 分鐘 */
    G.timeLeft = G.duration = (mode === 'gamble') ? 180 : (DBG ? 20 : 110 + Math.random() * 60);
    G.revenue = 0; G.served = 0; G.snacks = 2; G.angelUsed = false;
    G.customers = []; G.nextLetter = 65;
    itemTimersReset();

    // 裝備
    var inf = !!save.dev;
    G.equip.angel = $('eq-angel').checked || inf;
    G.equip.timecard = $('eq-timecard').checked || inf;
    G.equip.autoStir = $('eq-autoStir').checked || inf;
    G.equip.autocraft = $('eq-autocraft').checked && (inf || save.inv.autocraft > 0);
    G.autoLeft = G.equip.autocraft ? 2 : 0;
    G.equip.aiPause = $('eq-aiPause').checked;
    G.equip.gambleCheat = !!((inf || save.inv.gambleCheat > 0) && ($('eq-gambleCheat').checked || inf) && mode === 'gamble');
    if (G.equip.gambleCheat && !inf) {
      save.inv.gambleCheat--; persist(); refreshHome();
      G.costNotes.push('🎲 賭局作弊 ×1（進場已消耗）');
    }
    var slotPick = $('slot1').checked ? 1 : ($('slot2').checked ? 2 : 0);
    if (inf && slotPick === 0) slotPick = 2;
    G.timeReduce = G.equip.timecard ? 2 : 0;

    var qmax = 2;
    if (slotPick === 1 && (inf || save.inv.slot1 > 0)) qmax = 3;
    if (slotPick === 2 && (inf || save.inv.slot2 > 0)) qmax = 4;
    G.queueMax = qmax;

    /* 本局使用的道具卡：每局結束時各消耗 1 張（開發者模式不扣） */
    usedCards = {};
    G.costNotes = [];
    if (G.equip.timecard) markCard('timecard');
    if (G.equip.autoStir) markCard('autoStir');
    if (G.equip.autocraft) markCard('autocraft');
    if (G.equip.aiPause) markCard('aiPause');
    if (qmax === 3) markCard('slot1');
    if (qmax === 4) markCard('slot2');

    var vs = (mode !== 'solo');
    var gamble = (mode === 'gamble');
    /* 賭局只能看別人店、鏡頭更遠：手機版的訂單文字再放大一級 */
    C.bigOrder = !!gamble;
    /* 四間店沿同一條長吧台：玩家佔第 1 個位置 */
    playerUnit.root.position.x = vs ? UNIT_X[0] : 0;
    playerUnit.root.visible = !gamble;
    if (!gamble) playerUnit.setLabel((vs && !MOBILE) ? '我的店' : '', '#ffb74d');
    playerUnit.setSlots(qmax);
    playerUnit.trayCups.slice().forEach(function (c) { playerUnit.removeCup(c); });
    playerUnit.customers.slice().forEach(function (c) { playerUnit.removeCustomer(c); });
    playerUnit.menuGroup.visible = (!vs && !gamble);
    $('hud').classList.toggle('vs', vs);
    document.body.classList.toggle('vs-mode', vs);
    document.body.classList.toggle('gamble-mode', gamble);
    $('drink-dock').classList.toggle('hidden', !((vs || MOBILE) && !gamble));
    $('btn-restart').classList.toggle('hidden', !vs);
    if (vs || MOBILE) buildDock();

    /* ---- 組出這局的電腦名單 ---- */
    hideAllAi();
    G.rivals = []; G.focus = 0;
    var roster = [];
    var tier = rankTierInfo(save.rank);
    var i;
    if (mode === 'vs') {
      for (i = 0; i < (G.aiCount || 1); i++) roster.push({ name: '電腦' + (i + 1) + '店', role: 'enemy' });
    } else if (mode === 'rank') {
      roster.push({ name: '電腦1店（' + tier.name.replace(/^\S+\s/, '') + '級）', role: 'enemy' });
    } else if (mode === 'team') {
      roster.push({ name: '隊友', role: 'mate' });
      roster.push({ name: '敵方1店', role: 'enemy' });
      roster.push({ name: '敵方2店', role: 'enemy' });
    } else if (gamble) {
      for (i = 0; i < (G.gambleCount || 2); i++) roster.push({ name: '賭場' + (i + 1) + '號', role: 'entry' });
    }
    /* 四間店的位置：同一場地同一條吧台，賭局看不到玩家店時四間賭場用滿四個位 */
    var slots = gamble
      ? ((G.gambleCount >= 4) ? [0, 1, 2, 3] : [1, 2])
      : [1, 2, 3];
    roster.forEach(function (r, idx) {
      var unit = aiUnitAt(idx);
      unit.customers.slice().forEach(function (c) { unit.removeCustomer(c); });
      unit.trayCups.slice().forEach(function (c) { unit.removeCup(c); });
      /* 排位賽：對手依照階級套用格數強化 */
      unit.setSlots(mode === 'rank' ? tier.aiSlots : 2);
      unit.root.position.x = UNIT_X[slots[idx] !== undefined ? slots[idx] : 3];
      unit.root.visible = true;
      unit.setLabel(MOBILE ? '' : r.name, r.role === 'mate' ? '#a5d6a7' : '#90caf9');
      if (unit.menuGroup) unit.menuGroup.visible = false;
      var pause = G.equip.aiPause ? 6 : 0;
      if (mode === 'team' && r.role === 'mate') pause = 0; // 暫停卡只對敵方
      /* 賭局：開局所有電腦店立刻開始做餐，不等冷卻 */
      var warm = gamble;
      G.rivals.push({
        idx: idx, name: r.name, role: r.role, unit: unit,
        aiTimeMinus: (mode === 'rank' ? tier.aiMinus : 0),
        ai: {
          revenue: 0, served: 0, cust: null,
          think: warm ? 0 : 0.6 + Math.random() * 0.3,
          nextSpawn: warm ? 0 : 0.6, pauseLeft: pause
        }
      });
    });
    focusRival(mode === 'team' ? 1 : 0);
    buildCamDock();
    /* 賭局看不到自己的店，預設直接看押注那間賭場 */
    setSide(gamble ? 'rival' : (vs ? 'self' : 'solo'), gamble);

    if (vs) {
      G.ai = G.rivals[0] ? G.rivals[0].ai : null;
      $('hud-vs').classList.remove('hidden');
      buildVsRow();
    } else {
      G.ai = null;
      $('hud-vs').classList.add('hidden');
    }

    if (!gamble) {
      spawnCustomer(0);
      spawnCustomer(1);
    }
    show('hud');
    updateDevBtn();
    updateHUD(true);
    toast(gamble ? '賭局開始！押注 ' + G.rivals[G.betIdx].name + '，觀戰中…'
      : (mode === 'team' ? '組隊開打！和隊友一起比服務客數'
        : (vs ? '對手就位，開店！下方按鈕製作，備齊會自動出餐' : '開始營業！點菜單卡片製作，備齊會自動出餐')), 'good');
  }

  function tick(dt) {
    G.timeLeft -= dt;
    if (G.timeLeft <= 0) { G.timeLeft = 0; endRound(); return; }
    if (peekT > 0) { peekT -= dt; if (peekT <= 0 && viewSide === 'rival') setSide('self'); }

    for (var i = 0; i < G.customers.length; i++) {
      var c = G.customers[i];
      if (i === 0 && !c.snackUsed) { /* 只扣前台 */ }
      if (i === 0) {
        if (!save.dev) c.patience -= dt;
        var ratio = Math.max(0, c.patience / c.ptotal);
        c.bar.userData.set(save.dev ? 1 : ratio, save.dev ? 0x66bb6a : (ratio > 0.55 ? 0x66bb6a : (ratio > 0.28 ? 0xffb74d : 0xef5350)));
        if (c.setPatience) c.setPatience(Math.max(0, Math.ceil(c.patience)), ratio, save.dev);
        if (c.patience <= 0) { angry(c); }
      } else if (c.hidePatience) {
        c.hidePatience();
      }
    }
    // 可出餐提示 + 自動出餐
    var front = G.customers[0];
    if (front) {
      // 自動製餐卡：開局替前 2 位客人自動備餐
      if (G.autoLeft > 0 && !front.autoCraft) {
        front.autoCraft = 1.2;
        G.autoLeft -= 1;
        markCard('autocraft');
        toast('🤖 自動製餐啟動：' + front.name, 'good');
      }
      if (front.autoCraft > 0) {
        front.autoCraft -= dt;
        if (front.autoCraft <= 0) {
          front.autoCraft = 0;
          var need0 = requiredCounts(front);
          for (var aid in need0) {
            var ai2 = parseInt(aid, 10);
            var have0 = cupsFor(ai2).filter(function (c) { return !c.userData.needsStir; }).length;
            for (var k = have0; k < need0[aid]; k++) playerUnit.addCup(ai2, false);
          }
        }
      }
      front.ready = canServe(front);
      if (front.ready) {
        front.autoT = (front.autoT || 0) + dt;
        if (front.autoT >= 0.45) { front.autoT = 0; tryServe(true); }
      } else {
        front.autoT = 0;
      }
    }

    if (G.rivals.length) aiTick(dt);

    G.hudTimer += dt;
    if (G.hudTimer > 0.1) { G.hudTimer = 0; updateHUD(); }
  }

  function angry(cust) {
    var wp = new THREE.Vector3();
    cust.holder.getWorldPosition(wp); wp.y += 1.5;
    if (G.equip.angel && !G.angelUsed) {
      G.angelUsed = true;
      markCard('angel');
      C.floatText('👼 天使卡抵免', wp, '#ffe082', 0.9);
      cust.patience = cust.ptotal * 0.6;
      toast('天使卡生效，抵掉一次扣款！', 'good');
      sfx('click');
      return;
    }
    var loss = Math.min(150, G.revenue);
    G.revenue = Math.max(0, G.revenue - 150);
    C.floatText('-$150', wp, '#ff8a80', 1.0);
    if (cust.holder) cust.angryShake = 0.6;
    sfx('angry');
    toast(cust.name + ' 等太久生氣走了！', 'bad');
    removeCustomerSoft(cust, true, -1);
    updateHUD(true);
    setTimeout(promoteQueue, 300);
  }

  function endRound() {
    G.playing = false;
    updateDevBtn();
    C.setSplit(false);
    $('split-ui').classList.add('hidden');
    sfx('win');
    var mode = G.mode;
    var win = true, extra = [], rewardMsg = '';

    function rivalsByRole(role) {
      return G.rivals.filter(function (r) { return r.role === role; });
    }

    if (mode === 'vs' || mode === 'rank') {
      var best = 0;
      G.rivals.forEach(function (r) { best = Math.max(best, r.ai.revenue); });
      win = G.revenue > best;
    } else if (mode === 'team') {
      var mate = rivalsByRole('mate')[0];
      var mates = rivalsByRole('enemy');
      var myTotal = G.served + (mate ? mate.ai.served : 0);
      var foeTotal = mates.reduce(function (s, r) { return s + r.ai.served; }, 0);
      win = myTotal > foeTotal;
      extra.push('我方（我 ' + G.served + ' + 隊友 ' + (mate ? mate.ai.served : 0) + '）共 <b>' + myTotal + '</b> 位');
      extra.push('敵方（' + mates.map(function (r) { return r.name + ' ' + r.ai.served; }).join('、') + '）共 <b>' + foeTotal + '</b> 位');
      if (win) rewardMsg = '隨機卡片 ×1';
    } else if (mode === 'gamble') {
      // 賭局：以服務客數排名，作弊卡給押注隊伍 +2
      var cheat = G.equip.gambleCheat;
      var rank2 = G.rivals.map(function (r, i) {
        var sc = r.ai.served + (cheat && i === G.betIdx ? 2 : 0);
        return { i: i, r: r, score: sc };
      }).sort(function (a, b) {
        return (b.score - a.score) || (b.r.ai.revenue - a.r.ai.revenue);
      });
      var champion = rank2[0];
      win = (champion.i === G.betIdx);
      extra.push('押注：<b>' + G.rivals[G.betIdx].name + '</b>' + (cheat ? '（作弊卡 +2 分）' : ''));
      extra.push('冠軍：<b>' + champion.r.name + '</b>（' + champion.score + ' 位）');
      G.rivals.forEach(function (r) { extra.push(r.name + '：' + r.ai.served + ' 位 · $' + r.ai.revenue); });
      if (win) rewardMsg = '隨機卡片 ×' + (G.gambleCount >= 4 ? 2 : 1);
    }

    if (rewardMsg && win) {
      var n = (mode === 'gamble' && G.gambleCount >= 4) ? 2 : 1;
      var got = grantCards(n);
      extra.push('<span style="color:#ffd54f">🎁 獲得卡片：' + got.join('、') + '</span>');
    }

    // 收入結算（賭局只有押注，不計營業額）
    if (mode !== 'gamble') save.money += G.revenue;
    save.games += 1;
    var billMsg = '';
    if (save.games >= 5) {
      var bill = 0;
      if (save.dev) {
        billMsg = '開發者模式：本輪免扣電費與稅金';
      } else if (save.inv.noAll > 0) {
        save.inv.noAll--; billMsg = '免扣所有費卡生效，免扣 $1000';
      } else {
        if (save.inv.noElec > 0) { save.inv.noElec--; } else bill += 400;
        if (save.inv.noTax > 0) { save.inv.noTax--; } else bill += 600;
        if (bill > 0) { save.money = Math.max(0, save.money - bill); billMsg = '第 5 局結算：扣除電費與稅金 $' + bill; }
        else billMsg = '保險卡全部生效，本輪免扣費';
      }
      /* 扣費後累積局數歸 0，首頁重新從 0 起算 */
      save.games = 0;
      billMsg += '（累積局數已歸 0）';
    }

    // 本局使用的道具卡：各消耗 1 張（開發者模式不扣）
    var costList = consumeUsedCards();
    if (G.costNotes && G.costNotes.length) costList = G.costNotes.concat(costList);

    // 排位：勝 +1、敗 -1
    var rankChange = 0;
    if (G.mode === 'rank') {
      var before = save.rank;
      rankChange = win ? 1 : -1;
      save.rank = Math.max(0, save.rank + rankChange);
      if (before < 29 && save.rank >= 29) { save.immortalSince = Date.now(); }
      if (save.rank < 29) save.immortalSince = 0;
    }

    persist();

    $('result-title').textContent = (mode === 'solo' ? '營業結束' : (mode === 'gamble' ? (win ? '🎉 押中了！' : '💸 押錯了…') : (win ? '🏆 勝利！' : '💧 落敗…')));
    var lines = [];
    if (mode !== 'gamble') {
      lines.push('本局營業額：<b>$' + G.revenue.toLocaleString() + '</b>');
      lines.push('成功出餐：<b>' + G.served + '</b> 位客人');
    }
    extra.forEach(function (l) { lines.push(l); });
    if (mode === 'vs' || mode === 'rank') {
      G.rivals.forEach(function (r) {
        lines.push(r.name + '營業額：<b>$' + r.ai.revenue.toLocaleString() + '</b>（' + r.ai.served + ' 位）');
      });
    }
    if (rankChange) {
      var ri2 = rankInfo(save.rank);
      lines.push('排位積分：<b style="color:' + (rankChange > 0 ? '#66bb6a' : '#ef5350') + '">' + (rankChange > 0 ? '+1' : '-1') + '</b> → ' + ri2.name + '（' + ri2.curr + '/' + ri2.max + '）');
      if (save.rank >= 29) lines.push('<span style="color:#ffe082">🌟 不朽維持 ' + immortalLeftDays() + ' 天後降回鑽石</span>');
    }
    if (billMsg) lines.push('<span style="color:#ffb74d">' + billMsg + '</span>');
    if (costList && costList.length) {
      lines.push('<span style="color:#ffb74d">🎒 本局卡片消耗：' + costList.join('、') + '</span>');
    } else if (!save.dev) {
      lines.push('<span style="color:#8d6e63">🎒 本局未使用道具卡，無卡片消耗</span>');
    }
    lines.push('目前總資金：<b>$' + save.money.toLocaleString() + '</b>');
    if (save.dev) lines.push('<div style="display:flex;gap:8px;margin-top:8px">' +
      '<button class="btn small" id="dev-rank-add" style="flex:1;background:linear-gradient(180deg,#a06bff,#6a3fd6)">🧪 牌位 +1（開發者）</button>' +
      '<button class="btn small" id="dev-rank-sub" style="flex:1;background:linear-gradient(180deg,#ef7c74,#b71c1c)">🧪 牌位 -1（開發者）</button>' +
      '</div>');
    $('result-body').innerHTML = lines.map(function (l) { return '<div>' + l + '</div>'; }).join('');
    var dadd = $('dev-rank-add');
    if (dadd) {
      dadd.addEventListener('click', function () {
        devRank(1); sfx('coin');
        dadd.textContent = '🧪 +1 → ' + rankInfo(save.rank).name;
      });
    }
    var dsub = $('dev-rank-sub');
    if (dsub) {
      dsub.addEventListener('click', function () {
        devRank(-1); sfx('coin');
        dsub.textContent = '🧪 -1 → ' + rankInfo(save.rank).name;
      });
    }
    show('result-screen');
    refreshHome();
  }

  /* ---------------- HUD ---------------- */
  /* ---------------- 對戰：店面資訊列 ---------------- */
  var VS_CHIPS = [];

  function shopList() {
    var arr = [];
    if (G.mode !== 'gamble') {
      arr.push({ key: 'me', name: (G.mode === 'team' ? '我' : '自己店'), isPlayer: true });
    }
    G.rivals.forEach(function (r, i) {
      arr.push({ key: 'r' + i, name: r.name, isPlayer: false, rival: r, ri: i });
    });
    return arr;
  }

  function buildVsRow() {
    var row = $('vs-row');
    if (!row) return;
    row.innerHTML = '';
    VS_CHIPS = [];
    shopList().forEach(function (s, i) {
      if (i) {
        var sep = document.createElement('span');
        sep.className = 'vs-sep';
        sep.textContent = 'VS';
        row.appendChild(sep);
      }
      var chip = document.createElement('div');
      chip.className = 'shop-chip ' + (s.isPlayer ? 'me' : (s.rival && s.rival.role === 'mate' ? 'mate' : 'ai'));
      chip.innerHTML = '<span class="sc-name">' + s.name + '</span>' +
        '<span class="sc-cust">—</span>' +
        '<span class="sc-money">$0</span>' +
        '<span class="sc-served">0 位</span>';
      chip.addEventListener('click', function () {
        if (G.mode === 'solo') return;
        if (s.isPlayer) { setSide('self'); return; }
        focusRival(s.ri);
        setSide('rival', true);
      });
      row.appendChild(chip);
      VS_CHIPS.push({
        def: s, el: chip,
        cust: chip.querySelector('.sc-cust'),
        money: chip.querySelector('.sc-money'),
        served: chip.querySelector('.sc-served')
      });
    });
    applyUi();
  }

  function updateVsRow() {
    VS_CHIPS.forEach(function (x) {
      var d = x.def, cust, money, served;
      if (d.isPlayer) {
        cust = G.customers[0]; money = G.revenue; served = G.served;
      } else {
        var a = d.rival.ai;
        cust = a.cust; money = a.revenue; served = a.served;
      }
      var label = cust ? cust.name : '—';
      if (x.cust.textContent !== label) x.cust.textContent = label;
      x.money.textContent = '$' + money.toLocaleString();
      x.served.textContent = served + ' 位';
      x.el.classList.toggle('bet', G.mode === 'gamble' && d.ri === G.betIdx);
    });
  }

  /* 賭局：押注隊伍是否處於優勢（每 0.1 秒跟著 HUD 更新） */
  var _glCache = '';
  function updateGambleLive() {
    var el = $('gamble-live');
    if (!el) return;
    var on = (G.mode === 'gamble' && G.playing && G.rivals.length > 0 && !!G.rivals[G.betIdx]);
    el.classList.toggle('hidden', !on);
    if (!on) { _glCache = ''; return; }
    var cheat = G.equip.gambleCheat ? 2 : 0;
    var rows = G.rivals.map(function (r, i) {
      return { i: i, name: r.name, sc: r.ai.served + (cheat && i === G.betIdx ? cheat : 0), bet: i === G.betIdx };
    });
    var mine = rows[G.betIdx], bestOther = 0;
    rows.forEach(function (r) { if (!r.bet) bestOther = Math.max(bestOther, r.sc); });
    var d = mine.sc - bestOther;
    var state = d > 0 ? 'lead' : (d < 0 ? 'behind' : 'tie');
    var leadTxt = d > 0 ? ('▲ 領先 ' + d + ' 客') : (d < 0 ? ('▼ 落後 ' + (-d) + ' 客') : '＝ 平手');
    if (cheat) leadTxt += '（含作弊 +' + cheat + '）';
    var sorted = rows.slice().sort(function (a, b) { return b.sc - a.sc; });
    var nm = function (s) { return MOBILE ? s.replace(/^賭場/, '') : s; };
    var board = sorted.map(function (r) { return (r.bet ? '★' : '') + nm(r.name) + ' ' + r.sc; }).join(' · ');
    var key = state + '|' + leadTxt + '|' + board;
    if (key === _glCache) return;
    _glCache = key;
    el.classList.toggle('lead', state === 'lead');
    el.classList.toggle('behind', state === 'behind');
    el.classList.toggle('tie', state === 'tie');
    el.querySelector('.gl-team').textContent = '🎲 押注 ' + nm(mine.name);
    el.querySelector('.gl-lead').textContent = leadTxt;
    el.querySelector('.gl-board').textContent = board;
  }

  function applyUi() {
    var m = !!save.ui.money, s = !!save.ui.served;
    $('hud-vs').classList.toggle('no-money', !m);
    $('hud-vs').classList.toggle('no-served', !s);
    $('tog-money').classList.toggle('on', m);
    $('tog-served').classList.toggle('on', s);
  }

  function fmtTime(s) {
    s = Math.max(0, Math.floor(s));
    return ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + (s % 60)).slice(-2);
  }
  function updateHUD(force) {
    $('hud-money').textContent = G.revenue.toLocaleString();
    $('hud-time').textContent = fmtTime(G.timeLeft);
    $('hud-time').classList.toggle('low', G.timeLeft < 30);
    $('snack-count').textContent = G.snacks;
    $('btn-snack').disabled = G.snacks <= 0;
    if (G.rivals.length) {
      updateVsRow();
    }
    updateGambleLive();
    var front = G.customers[0];
    $('serve-hint').textContent = G.mode === 'gamble'
      ? ('🎲 押注 ' + (G.rivals[G.betIdx] ? G.rivals[G.betIdx].name : '') + ' · 觀戰中')
      : (front ? (canServe(front) ? '✓ 備齊了，自動出餐中…' : (G.mode === 'solo' && !MOBILE ? '點菜單製餐 · 備齊自動出餐' : '點下方按鈕製餐 · 備齊自動出餐')) : '');
    $('serve-hint').classList.toggle('ready', !!(front && canServe(front)));

    if (DBG) {
      var d = $('dbg');
      d.style.display = 'block';
      d.textContent =
        'money=' + G.revenue + ' t=' + G.timeLeft.toFixed(1) +
        '\nstations=' + playerUnit.stations.map(function (s) { return s.state + (s.item ? ':' + s.item.id : ''); }).join(',') +
        '\ntray=' + playerUnit.trayCups.map(function (c) { return c.userData.itemId + (c.userData.needsStir ? '*' : ''); }).join(',') +
        '\ncust=' + G.customers.map(function (c) {
          return c.name + '{' + Object.keys(c.reqs).map(function (k) { return k + 'x' + c.reqs[k]; }).join('/') + '} p=' + c.patience.toFixed(0) + ' stir=' + (c.stirId || '-') +
            ' @' + c.holder.position.x.toFixed(2) + ',' + c.holder.position.z.toFixed(2) + ',by' + (c.bubbleY || 0).toFixed(2) + ',bub' + (c.bubble ? c.bubble.position.y.toFixed(2) : '-') + ',sc' + (c.person ? c.person.scale.x.toFixed(2) : '-');
        }).join(' | ') +
        '\nserved=' + G.served + ' slots=' + playerUnit.slotCount + ' rivals=' + G.rivals.length + ' focus=' + G.focus +
        '\n' + G.rivals.map(function (r) {
          return r.name + ' rev=' + r.ai.revenue + ' srv=' + r.ai.served + ' cust=' + (r.ai.cust ? JSON.stringify(r.ai.cust.reqs) : '-') +
            ' stir=' + (r.ai.cust && r.ai.cust.stirId ? r.ai.cust.stirId : '-') +
            ' tray=' + r.unit.trayCups.map(function (c) { return c.userData.itemId + (c.userData.needsStir ? '*' : ''); }).join(',') +
            ' pause=' + r.ai.pauseLeft.toFixed(1) + ' vis=' + r.unit.root.visible;
        }).join('\n');
    }
  }
  var DBG = location.search.indexOf('debug') >= 0;

  /* ---------------- 互動 ---------------- */
  var hovered = null;
  /* 手機版：杯子在畫面上很小，點在杯子附近也算點到那杯 */
  var _projV = null;
  function cupNearPoint(cx, cy, maxPx) {
    if (!C.camera || !window.THREE) return null;
    if (!_projV) _projV = new THREE.Vector3();
    var r = canvas.getBoundingClientRect(), best = null, bd = maxPx * maxPx;
    playerUnit.trayCups.forEach(function (c) {
      c.getWorldPosition(_projV);
      _projV.project(C.camera);
      if (_projV.z > 1) return;
      var x = r.left + (_projV.x + 1) / 2 * r.width;
      var y = r.top + (1 - _projV.y) / 2 * r.height;
      var d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < bd) { bd = d; best = c; }
    });
    return best;
  }
  /* ---------------- 長按倒數框 2 秒 → 撤銷製作中的這一杯 ---------------- */
  var HOLD_SEC = 2, holdState = null;
  var _stV = null, _stW = null, _stC = null;

  /* 把某一格倒數框投影到螢幕：中心點與概略半寬/半高（px） */
  function stationScreenRect(idx) {
    if (!C.camera || !window.THREE) return null;
    var st = playerUnit.stations[idx];
    if (!st || !st.count || !st.count.sprite) return null;
    var s = st.count.sprite;
    if (!_stV) { _stV = new THREE.Vector3(); _stW = new THREE.Vector3(); }
    s.getWorldPosition(_stV);
    _stW.set(0.5 * s.scale.x, 0, 0).applyQuaternion(C.camera.quaternion).add(_stV);
    _stV.project(C.camera);
    _stW.project(C.camera);
    if (_stV.z > 1) return null;
    var rc = canvas.getBoundingClientRect();
    var hw = Math.abs(_stW.x - _stV.x) / 2 * rc.width;
    return {
      x: rc.left + (_stV.x + 1) / 2 * rc.width,
      y: rc.top + (1 - _stV.y) / 2 * rc.height,
      hw: Math.max(16, hw),
      hh: Math.max(14, hw * (s.scale.y / s.scale.x))
    };
  }

  function stationAtPoint(cx, cy) {
    var pad = MOBILE ? 26 : 14, best = -1, bd = 1e9;
    for (var i = 0; i < playerUnit.stations.length; i++) {
      var st = playerUnit.stations[i];
      if (st.state !== 'brewing' || !st.count || !st.count.sprite.visible) continue;
      var r = stationScreenRect(i);
      if (!r) continue;
      var sc = Math.max(Math.abs(cx - r.x) / (r.hw + pad), Math.abs(cy - r.y) / (r.hh + pad));
      if (sc <= 1 && sc < bd) { bd = sc; best = i; }
    }
    return best;
  }

  function drawHoldRing() {
    if (!holdState) return;
    var el = $('hold-ring');
    var r = el ? stationScreenRect(holdState.idx) : null;
    if (!r) return;
    el.style.left = r.x + 'px';
    el.style.top = r.y + 'px';
  }

  function startHold(idx) {
    var st = playerUnit.stations[idx];
    if (!st || st.state !== 'brewing') return false;
    holdState = { idx: idx, t: 0 };
    var el = $('hold-ring');
    if (el) { el.classList.add('on'); el.style.setProperty('--p', '0'); }
    drawHoldRing();
    return true;
  }
  function stopHold() {
    if (!holdState) return;
    holdState = null;
    var el = $('hold-ring');
    if (el) el.classList.remove('on');
  }
  function updateHold(dt) {
    if (!holdState) return;
    var st = playerUnit.stations[holdState.idx];
    if (!st || st.state !== 'brewing') { stopHold(); return; }
    holdState.t += dt;
    var p = Math.min(1, holdState.t / HOLD_SEC);
    var el = $('hold-ring');
    if (el) el.style.setProperty('--p', p.toFixed(3));
    drawHoldRing();
    if (p >= 1) { var i = holdState.idx; stopHold(); cancelBrew(i); }
  }
  function cancelBrew(idx) {
    var st = playerUnit.stations[idx];
    if (!st || st.state !== 'brewing') return;
    var nm = st.item ? st.item.name : '飲料';
    playerUnit.finishBrew(idx);
    delete itemTimers[idx];
    sfx('click');
    toast('已撤銷製作中的「' + nm + '」，這杯不做了', 'warn');
  }

  function toNDC(e) {
    var r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 2 - 1,
      y: -((e.clientY - r.top) / r.height) * 2 + 1
    };
  }
  canvas.addEventListener('pointermove', function (e) {
    var p = toNDC(e);
    C.setMouse(p.x, p.y);
    var hit = C.pickAt(p.x, p.y);
    var card = hit && hit.kind === 'menu' ? hit.item : null;
    if (hovered && hovered !== card) { /* 還原 */ }
    playerUnit.menuCards.forEach(function (m) {
      var isHover = card && m.userData.pick.item.id === card.id;
      var target = isHover ? 1.06 : 1;
      m.scale.x += (target - m.scale.x) * 0.2;
      m.scale.y += (target - m.scale.y) * 0.2;
    });
    canvas.style.cursor = hit ? 'pointer' : 'default';
    hovered = card;
  });

  canvas.addEventListener('pointerdown', function (e) {
    if (!G.playing || G.paused) return;
    var p = toNDC(e);
    var hit = C.pickAt(p.x, p.y);
    if (MOBILE && (!hit || hit.kind !== 'cup')) {
      var nearCup = cupNearPoint(e.clientX, e.clientY, 44);
      if (nearCup) hit = { kind: 'cup', cup: nearCup };
    }
    /* 按住倒數框開始計時，2 秒後撤銷這杯（杯子本身不觸發，避免誤點） */
    if (!hit || hit.kind !== 'cup') {
      var hs = stationAtPoint(e.clientX, e.clientY);
      if (hs >= 0) { startHold(hs); return; }
    }
    // 單一鏡頭：看別人店時，點自己店內的東西一律先跳回自己的店
    if (viewSide === 'rival' && G.mode !== 'gamble') {
      if (!hit) return;
      setSide('self');
    }
    if (!hit) return;
    if (hit.kind === 'menu') {
      if (viewSide === 'rival') return;
      brewItem(hit.item);
    } else if (hit.kind === 'cup') {
      var cup = hit.cup;
      if (playerUnit.trayCups.indexOf(cup) < 0) return;
      /* 點杯子先告訴玩家這是什麼品項；要攪拌的順手攪拌 */
      playerUnit.showCupLabel(cup);
      if (cup.userData.needsStir) stirCup(cup);
    } else if (hit.kind === 'customer') {
      var cust = hit.customer;
      if (G.customers.indexOf(cust) < 0) return;
      if (cust !== G.customers[0]) { toast('先服務前面的客人', 'warn'); return; }
      tryServe();
    }
  });

  /* 放開手指／滑開就取消長按 */
  function holdAbort() { stopHold(); }
  canvas.addEventListener('pointerup', holdAbort);
  canvas.addEventListener('pointercancel', holdAbort);
  canvas.addEventListener('pointerleave', holdAbort);
  window.addEventListener('blur', holdAbort);
  canvas.addEventListener('pointermove', function (e) {
    if (!holdState) return;
    var r = stationScreenRect(holdState.idx);
    if (!r) { stopHold(); return; }
    var pad = MOBILE ? 40 : 24;
    if (Math.abs(e.clientX - r.x) > r.hw + pad || Math.abs(e.clientY - r.y) > r.hh + pad) stopHold();
  });

  window.addEventListener('keydown', function (e) {
    if (!G.playing) return;
    if (e.key >= '1' && e.key <= '6') {
      var it = ITEMS[parseInt(e.key, 10) - 1];
      if (it) brewItem(it);
    } else if (e.key === 's' || e.key === 'S') {
      tryServe();
    } else if (e.key === ' ' || e.key === 'Space') {
      e.preventDefault();
      var c = playerUnit.trayCups.filter(function (x) { return x.userData.needsStir; })[0];
      if (c) stirCup(c); else tryServe();
    } else if (e.key === 'Escape') {
      togglePause();
    }
  });

  /* ---------------- 手機版切換 ---------------- */
  function applyMobile(on, silent) {
    MOBILE = !!on;
    document.body.classList.toggle('mobile', MOBILE);
    if (!silent) { save.mobile = MOBILE ? 1 : 0; persist(); }
    C.setMobile(MOBILE);
    var b = $('btn-mobile');
    if (b) b.innerHTML = MOBILE ? '🖥️ 電腦版' : '📱 手機版';

    if (!G.playing) {
      /* 首頁示範客人依新版型重建，鏡頭重新校正 */
      playerUnit.customers.slice().forEach(function (c) { playerUnit.removeCustomer(c); });
      spawnDemoCustomer();
      C.setView('menu');
    } else {
      layoutSlots();
      /* 手機版不掛 3D 店名牌，避免和訂單泡泡重疊 */
      playerUnit.setLabel((MOBILE || G.mode === 'solo' || G.mode === 'gamble') ? '' : '我的店', '#ffb74d');
      (G.rivals || []).forEach(function (r) {
        r.unit.setLabel(MOBILE ? '' : r.name, r.role === 'mate' ? '#a5d6a7' : '#90caf9');
      });
      buildCamDock();
      buildDock();
      var showDock = ((G.mode !== 'solo' && G.mode !== 'menu') || MOBILE) && G.mode !== 'gamble';
      $('drink-dock').classList.toggle('hidden', !showDock);
      setSide(viewSide === 'rival' ? 'rival' : (G.mode === 'solo' ? 'solo' : 'self'), true);
      updateHUD(true);
    }
  }

  /* ---------------- 按鈕 ---------------- */
  $('btn-solo').addEventListener('click', function () { startRound('solo'); });
  $('btn-vs').addEventListener('click', pickVs);
  $('btn-rank').addEventListener('click', function () { sfx('click'); pickRank(); });
  $('btn-gamble').addEventListener('click', pickGamble);
  $('btn-team').addEventListener('click', pickTeam);
  $('btn-pick-close').addEventListener('click', function () { sfx('click'); show('home-screen'); refreshHome(); });
  $('btn-shop').addEventListener('click', function () { renderShop(); show('shop-screen'); sfx('click'); });
  $('btn-shop-close').addEventListener('click', function () { show('home-screen'); refreshHome(); });
  $('btn-help').addEventListener('click', function () { show('help-screen'); });
  $('btn-help-close').addEventListener('click', function () { show('home-screen'); });
  $('btn-collect').addEventListener('click', function () { toHome(); });
  $('btn-home').addEventListener('click', function () {
    if (G.playing) {
      if (G.mode === 'rank') {
        if (!window.confirm('排位賽中途離場視同落敗，將扣 1 分，確定嗎？')) return;
        save.rank = Math.max(0, save.rank - 1);
        if (save.rank < 29) save.immortalSince = 0;
        persist();
      } else if (!confirmLeave()) return;
    }
    toHome();
  });
  $('btn-restart').addEventListener('click', function () {
    if (!G.playing) return;
    if (G.mode === 'rank') {
      if (!window.confirm('排位賽「重新開始」將直接判定為落敗並扣 1 分，確定嗎？')) return;
      save.rank = Math.max(0, save.rank - 1);
      if (save.rank < 29) save.immortalSince = 0;
      persist(); refreshHome();
      toHome();
      startRound('rank');
    } else {
      if (!window.confirm('重新開始本局？（本局營收不計入）')) return;
      var m = G.mode;
      toHome();
      startRound(m);
    }
  });
  $('btn-dev').addEventListener('click', function () { sfx('click'); renderDev(); show('dev-screen'); });
  $('btn-dev-close').addEventListener('click', function () { show('home-screen'); refreshHome(); });
  function confirmLeave() { return window.confirm('離開本局將不計入營收，確定嗎？'); }
  $('btn-pause').addEventListener('click', togglePause);
  $('btn-dev-end').addEventListener('click', function () {
    if (!save.dev) { toast('開發者模式未開啟，開發者功能已停用', 'bad'); sfx('angry'); return; }
    if (!G.playing) { toast('現在沒有進行中的局', 'warn'); return; }
    sfx('click');
    G.timeLeft = 0.01;
    updateDevBtn();
    toast('開發者：本局立即結束並結算', 'warn');
  });
  $('btn-resume').addEventListener('click', function () { G.paused = false; show('hud'); });
  $('btn-snack').addEventListener('click', useSnack);
  $('btn-trash').addEventListener('click', clearJunk);
  $('side-self') && $('side-self').addEventListener('click', function () { sfx('click'); setSide('self'); });
  $('side-rival') && $('side-rival').addEventListener('click', function () { sfx('click'); setSide('rival'); });
  $('btn-mobile').addEventListener('click', function () {
    sfx('click');
    applyMobile(!MOBILE);
    toast(MOBILE ? '已切換「手機版」：直向鏡頭、客人上下站、底部大按鍵' : '已切換「電腦版」：橫向全景鏡頭', 'good');
  });
  $('tog-money').addEventListener('click', function () {
    save.ui.money = save.ui.money ? 0 : 1; persist(); applyUi(); sfx('click');
  });
  $('tog-served').addEventListener('click', function () {
    save.ui.served = save.ui.served ? 0 : 1; persist(); applyUi(); sfx('click');
  });

  function clearJunk() {
    if (!G.playing || G.paused) return;
    var front = G.customers[0];
    if (!front) return;
    var need = {};
    for (var k in front.reqs) need[k] = front.reqs[k];
    var removed = 0;
    playerUnit.trayCups.slice().forEach(function (c) {
      var id = String(c.userData.itemId);
      if (need[id] > 0) need[id]--;
      else { playerUnit.removeCup(c); removed++; }
    });
    if (removed) { toast('丟掉 ' + removed + ' 杯客人沒點的飲料', 'warn'); sfx('click'); }
    else toast('托盤上的都是客人點的', 'good');
    updateHUD(true);
  }

  function togglePause() {
    if (!G.playing) return;
    G.paused = !G.paused;
    if (G.paused) stopHold();
    if (G.paused) show('pause-screen'); else show('hud');
    updateDevBtn();
  }

  /* 開發者：立即結束本局（位於暫停鍵右側，只有開發者模式開啟、且局中才出現） */
  function updateDevBtn() {
    var b = $('btn-dev-end');
    if (b) b.classList.toggle('hidden', !(save.dev && G.playing && !G.paused));
  }

  $('btn-mute').addEventListener('click', function () {
    sfxOn = !sfxOn;
    bgmOn = sfxOn;
    if (bgm) { if (bgmOn) bgm.play().catch(function () { }); else bgm.pause(); }
    $('btn-mute').textContent = sfxOn ? '🔊' : '🔇';
  });

  document.querySelectorAll('input[name="equip-slot"]').forEach(function (r) {
    r.addEventListener('change', function () { sfx('click'); });
  });
  ['eq-angel', 'eq-timecard', 'eq-autoStir', 'eq-autocraft', 'eq-aiPause', 'eq-gambleCheat'].forEach(function (id) {
    $(id).addEventListener('change', function () { sfx('click'); });
  });

  /* ---------------- 主迴圈 ---------------- */
  var lastT = performance.now();
  function loop(t) {
    var dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    if (G.playing && !G.paused) { updateHold(dt); tick(dt); }
    C.render();
    requestAnimationFrame(loop);
  }

  /* ---------------- 啟動 ---------------- */
  refreshHome();
  applyUi();
  /* 手機（觸控＋小螢幕）預設進手機版；首頁按鈕可隨時手動切換 */
  var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  var autoMobile = (isTouch && Math.min(window.screen.width, window.screen.height) <= 900) ||
    location.search.indexOf('mobile=1') >= 0;
  applyMobile(!!save.mobile || autoMobile, true);
  show('home-screen');
  requestAnimationFrame(loop);
})();

