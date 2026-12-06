/* ============================================================
   cafe-scene.js — 夢幻飲料店 3D 場景引擎 (three.js r155 / UMD)
   只負責「畫面」：場景、店面、杯子、客人、特效。
   遊戲規則在 game3d.js。
   ============================================================ */
(function (global) {
  'use strict';
  var T = THREE;
  var A = (global.Cafe3D = {});

  /* ---------- 飲品資料（畫面與規則共用） ---------- */
  A.ITEMS = [
    { id: 1, name: '手沖美式', short: '美式', time: 5, price: 100, color: 0x33200f, css: '#3b2317', cup: 0x5b3a22 },
    { id: 2, name: '牛奶拿鐵', short: '拿鐵', time: 6, price: 130, color: 0xc9a074, css: '#c9a074', cup: 0x9a6a3f },
    { id: 3, name: '卡布奇諾', short: '卡布', time: 7, price: 140, color: 0xb98d5f, css: '#b98d5f', cup: 0xf0c04a },
    { id: 4, name: '抹茶拿鐵', short: '抹茶', time: 10, price: 160, color: 0x7aa05a, css: '#7aa05a', cup: 0x74aa4a },
    { id: 5, name: '原味奶茶', short: '奶茶', time: 7, price: 95, color: 0xcfa87e, css: '#cfa87e', cup: 0xe8934a },
    { id: 6, name: '草莓優格', short: '優格', time: 13, price: 125, color: 0xd97a8e, css: '#d97a8e', cup: 0xef9ab4 }
  ];
  A.itemById = function (id) {
    for (var i = 0; i < A.ITEMS.length; i++) if (A.ITEMS[i].id === id) return A.ITEMS[i];
    return null;
  };

  /* ---------- 飲品實拍圖（1~6 對應手沖美式→草莓優格） ---------- */
  A.DRINK_IMGS = ['1.webp', '2.avif', '3.jpg', '4.webp', '5.png', '6.avif'];
  A.IMGS = {};
  A.loadImages = function () {
    for (var i = 0; i < A.DRINK_IMGS.length; i++) {
      (function (idx) {
        var im = new Image();
        im.onload = function () { im.ok = true; };
        im.src = A.DRINK_IMGS[idx];
        A.IMGS[idx + 1] = im;
      })(i);
    }
  };

  /* ---------- 小工具 ---------- */
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pickOne(arr) { return arr[(Math.random() * arr.length) | 0]; }

  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    draw(ctx, w, h);
    var t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------- 程序化貼圖 ---------- */
  var TEX = {};
  function floorTex() {
    if (TEX.floor) return TEX.floor;
    TEX.floor = canvasTex(512, 512, function (ctx, w, h) {
      var rows = 8, rh = h / rows;
      for (var r = 0; r < rows; r++) {
        var base = 60 + Math.random() * 22;
        ctx.fillStyle = 'rgb(' + (base + 12) + ',' + (base * 0.66 | 0) + ',' + (base * 0.44 | 0) + ')';
        ctx.fillRect(0, r * rh, w, rh);
        for (var i = 0; i < 40; i++) {
          ctx.strokeStyle = 'rgba(0,0,0,' + (0.03 + Math.random() * 0.05) + ')';
          ctx.lineWidth = 1 + Math.random() * 2;
          ctx.beginPath();
          var y = r * rh + Math.random() * rh;
          ctx.moveTo(0, y);
          for (var x = 0; x <= w; x += 40) ctx.lineTo(x, y + Math.sin(x * 0.015 + i) * 2.2);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(0, r * rh, w, 2);
      }
    });
    TEX.floor.wrapS = TEX.floor.wrapT = T.RepeatWrapping;
    TEX.floor.repeat.set(10, 10);
    return TEX.floor;
  }

  function wallTex() {
    if (TEX.wall) return TEX.wall;
    TEX.wall = canvasTex(256, 256, function (ctx, w, h) {
      ctx.fillStyle = '#4a342a'; ctx.fillRect(0, 0, w, h);
      for (var i = 0; i < 2600; i++) {
        ctx.fillStyle = 'rgba(255,255,255,' + Math.random() * 0.03 + ')';
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    });
    TEX.wall.wrapS = TEX.wall.wrapT = T.RepeatWrapping;
    TEX.wall.repeat.set(4, 2);
    return TEX.wall;
  }

  function woodTex(light) {
    var key = light ? 'woodL' : 'woodD';
    if (TEX[key]) return TEX[key];
    TEX[key] = canvasTex(256, 256, function (ctx, w, h) {
      ctx.fillStyle = light ? '#a8794f' : '#5b3a28';
      ctx.fillRect(0, 0, w, h);
      for (var i = 0; i < 90; i++) {
        ctx.strokeStyle = 'rgba(0,0,0,' + (0.02 + Math.random() * 0.07) + ')';
        ctx.lineWidth = 1 + Math.random() * 2;
        ctx.beginPath();
        var y = Math.random() * h;
        ctx.moveTo(0, y);
        for (var x = 0; x <= w; x += 24) ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * 3);
        ctx.stroke();
      }
      for (var k = 0; k < 4; k++) {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(0, k * (h / 4), w, 2);
      }
    });
    TEX[key].wrapS = TEX[key].wrapT = T.RepeatWrapping;
    return TEX[key];
  }

  function rugTex() {
    if (TEX.rug) return TEX.rug;
    TEX.rug = canvasTex(512, 320, function (ctx, w, h) {
      ctx.fillStyle = '#472020'; ctx.fillRect(0, 0, w, h);
      for (var i = 0; i < 5000; i++) {
        ctx.fillStyle = 'rgba(0,0,0,' + Math.random() * 0.06 + ')';
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      ctx.strokeStyle = '#c98b4a'; ctx.lineWidth = 10;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.strokeStyle = 'rgba(201,139,74,0.5)'; ctx.lineWidth = 4;
      ctx.strokeRect(34, 34, w - 68, h - 68);
      ctx.strokeStyle = 'rgba(230,190,140,0.16)'; ctx.lineWidth = 2;
      for (var x = 60; x < w - 40; x += 46) {
        ctx.beginPath(); ctx.moveTo(x, 44); ctx.lineTo(x, h - 44); ctx.stroke();
      }
    });
    return TEX.rug;
  }

  function windowTex() {
    if (TEX.win) return TEX.win;
    TEX.win = canvasTex(256, 256, function (ctx, w, h) {
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#1a2340'); g.addColorStop(0.55, '#3d3358'); g.addColorStop(1, '#7a4a3a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      for (var i = 0; i < 26; i++) {
        ctx.fillStyle = 'rgba(255,210,140,' + rnd(0.25, 0.8) + ')';
        var bw = rnd(6, 16), bh = rnd(10, 26);
        ctx.fillRect(rnd(0, w - bw), rnd(h * 0.42, h - bh), bw, bh);
      }
      ctx.fillStyle = 'rgba(255,220,160,0.5)';
      for (var s = 0; s < 30; s++) ctx.fillRect(rnd(0, w), rnd(0, h * 0.4), 1.5, 1.5);
    });
    return TEX.win;
  }

  function neonTex() {
    if (TEX.neon) return TEX.neon;
    TEX.neon = canvasTex(512, 160, function (ctx, w, h) {
      ctx.clearRect(0, 0, w, h);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 26;
      ctx.fillStyle = '#ffe2b0';
      ctx.font = 'bold 86px "Microsoft JhengHei", sans-serif';
      ctx.fillText('COFFEE', w / 2, h / 2 - 18);
      ctx.shadowColor = '#ff8a3d'; ctx.shadowBlur = 18;
      ctx.font = 'bold 34px "Microsoft JhengHei", sans-serif';
      ctx.fillText('夢 幻 飲 料 店', w / 2, h / 2 + 46);
    });
    return TEX.neon;
  }

  function chalkTex() {
    if (TEX.chalk) return TEX.chalk;
    TEX.chalk = canvasTex(512, 384, function (ctx, w, h) {
      ctx.fillStyle = '#1f2a24'; ctx.fillRect(0, 0, w, h);
      for (var i = 0; i < 2200; i++) {
        ctx.fillStyle = 'rgba(255,255,255,' + Math.random() * 0.05 + ')';
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 1);
      }
      ctx.strokeStyle = 'rgba(230,230,210,0.35)'; ctx.lineWidth = 3;
      roundRect(ctx, 14, 14, w - 28, h - 28, 10); ctx.stroke();
      ctx.fillStyle = '#f2eddc';
      ctx.textAlign = 'center';
      ctx.font = 'bold 46px "Microsoft JhengHei", sans-serif';
      ctx.fillText('TODAY  MENU', w / 2, 78);
      ctx.textAlign = 'left';
      ctx.font = '28px "Microsoft JhengHei", sans-serif';
      var lines = ['手沖美式      $100', '牛奶拿鐵      $130', '卡布奇諾      $140',
        '抹茶拿鐵      $160', '原味奶茶      $95', '草莓優格      $125'];
      for (var k = 0; k < lines.length; k++) ctx.fillText(lines[k], 58, 140 + k * 38);
    });
    return TEX.chalk;
  }

  function radialShadowTex() {
    if (TEX.rad) return TEX.rad;
    TEX.rad = canvasTex(128, 128, function (ctx, w, h) {
      var g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,0.55)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.22)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    return TEX.rad;
  }

  function softDotTex() {
    if (TEX.dot) return TEX.dot;
    TEX.dot = canvasTex(64, 64, function (ctx, w, h) {
      var g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    return TEX.dot;
  }

  function shadowBlob(parent, radius, opacity) {
    var m = new T.Mesh(new T.PlaneGeometry(radius * 2, radius * 2),
      new T.MeshBasicMaterial({ map: radialShadowTex(), transparent: true, opacity: opacity || 0.75, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.012;
    m.renderOrder = -1;
    parent.add(m);
    return m;
  }

  /* ---------- 文字立牌 / 氣泡 ---------- */
  function spriteFromCanvas(tex, wUnits) {
    var mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    var s = new T.Sprite(mat);
    s.scale.set(wUnits, wUnits * (tex.image.height / tex.image.width), 1);
    return s;
  }

  /* 可重複重繪的動態 sprite（倒數計時用） */
  function dynSprite(cw, ch, wUnits) {
    var cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    var ctx = cv.getContext('2d');
    var tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    var s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    s.scale.set(wUnits, wUnits * (ch / cw), 1);
    return { sprite: s, ctx: ctx, cv: cv, tex: tex, w: cw, h: ch };
  }

  /* 製餐倒數：杯子上方顯示「剩幾秒」 */
  function drawCountdown(d, sec, r) {
    var ctx = d.ctx, w = d.w, h = d.h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(26,15,9,0.9)';
    roundRect(ctx, 5, 5, w - 10, h - 10, 36); ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = r > 0.75 ? '#66bb6a' : (r > 0.4 ? '#ffb74d' : '#ff8a65');
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 104px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(sec + 's', w / 2, h / 2 + 3);
    d.tex.needsUpdate = true;
  }

  /* 倒數下面的品項名稱 */
  function drawItemName(d, name) {
    var ctx = d.ctx, w = d.w, h = d.h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,250,240,0.96)';
    roundRect(ctx, 4, 4, w - 8, h - 8, 26); ctx.fill();
    ctx.strokeStyle = '#8c6239'; ctx.lineWidth = 8; ctx.stroke();
    ctx.fillStyle = '#3d2314';
    ctx.font = 'bold 62px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, w / 2, h / 2 + 2);
    d.tex.needsUpdate = true;
  }

  /* 訂單氣泡（counts：已做好放在檯面上的杯數，達標該列轉綠底） */
  function orderBubbleTex(name, reqs, stirId, counts) {
    var lines = [];
    for (var i = 0; i < A.ITEMS.length; i++) {
      var it = A.ITEMS[i];
      if (reqs[it.id]) lines.push({ it: it, n: reqs[it.id] });
    }
    /* 放大版：飲品圖與文字都加倍級，遠看也讀得到 */
    var MB = !!A.mobile;
    /* 手機版：整張版型等比例放大 1.3 倍，字與圖跟著變大且不會擠出邊框
       賭局只能看別人店、鏡頭更遠，再放大一級讓需求文字讀得到 */
    var K = MB ? (A.bigOrder ? 1.62 : 1.3) : 1;
    var rowH = 104 * K;
    var H = (166 + lines.length * 104) * K;
    return canvasTex(Math.round(820 * K), Math.round(H), function (ctx, w, h) {
      ctx.setTransform(K, 0, 0, K, 0, 0);
      var W = 820, Hh = h / K;
      ctx.clearRect(0, 0, W, Hh);
      ctx.fillStyle = 'rgba(255,250,240,0.97)';
      ctx.strokeStyle = '#8c6239';
      ctx.lineWidth = 10;
      roundRect(ctx, 10, 10, W - 20, Hh - 32, 32);
      ctx.fill(); ctx.stroke();
      // 小尾巴
      ctx.beginPath();
      ctx.moveTo(W / 2 - 28, Hh - 26);
      ctx.lineTo(W / 2, Hh - 2);
      ctx.lineTo(W / 2 + 28, Hh - 26);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,250,240,0.97)'; ctx.fill();
      ctx.strokeStyle = '#8c6239'; ctx.stroke();

      ctx.fillStyle = '#5c3a21';
      ctx.font = 'bold 56px "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(name, 46, 84);

      for (var i = 0; i < lines.length; i++) {
        var y = 176 + i * 104;
        var need = lines[i].n;
        var have = counts ? (counts[lines[i].it.id] || 0) : 0;
        var done = have >= need;

        /* 這一項全部做好了：整列綠底 */
        if (done) {
          ctx.fillStyle = 'rgba(129,199,132,0.95)';
          roundRect(ctx, 22, y - 50, W - 44, 100, 26); ctx.fill();
          ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = 5; ctx.stroke();
        }

        var img = A.IMGS[lines[i].it.id];
        if (img && img.ok) {
          // 白色圓底 + 飲品圖
          ctx.save();
          ctx.beginPath(); ctx.arc(84, y, 46, 0, Math.PI * 2);
          ctx.fillStyle = '#fff'; ctx.fill();
          ctx.strokeStyle = 'rgba(120,80,50,0.55)'; ctx.lineWidth = 5; ctx.stroke();
          ctx.clip();
          ctx.drawImage(img, 36, y - 46, 96, 96);
          ctx.restore();
        } else {
          ctx.fillStyle = lines[i].it.css;
          ctx.beginPath(); ctx.arc(84, y, 38, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 4; ctx.stroke();
        }

        /* 品名：深咖啡色 */
        ctx.textAlign = 'left';
        ctx.fillStyle = done ? '#12340f' : '#3d2314';
        ctx.font = 'bold 52px "Microsoft JhengHei", sans-serif';
        var nm = lines[i].it.name;
        ctx.fillText(nm, 152, y + 2);
        var nw = ctx.measureText(nm).width;

        /* 數量：另一個顏色（未完成橘紅、完成深綠） */
        ctx.fillStyle = done ? '#0b4a0b' : '#e0561f';
        ctx.font = 'bold 52px "Microsoft JhengHei", sans-serif';
        ctx.fillText('×' + need, 152 + nw + 12, y + 2);

        if (done) {
          ctx.fillStyle = '#0b4a0b';
          ctx.font = 'bold 46px "Microsoft JhengHei", sans-serif';
          ctx.fillText('✓', 152 + nw + 96, y + 2);
        }

        /* 這一杯要攪拌：右側標上「需攪拌」 */
        if (stirId && lines[i].it.id === stirId) {
          var tw = 176, th = 62, tx = W - tw - 30, ty = y - th / 2;
          ctx.fillStyle = 'rgba(255,183,51,0.98)';
          roundRect(ctx, tx, ty, tw, th, 22); ctx.fill();
          ctx.strokeStyle = '#a1710f'; ctx.lineWidth = 4; ctx.stroke();
          ctx.fillStyle = '#4a3510';
          ctx.font = 'bold 38px "Microsoft JhengHei", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('需攪拌', tx + tw / 2, y + 2);
          ctx.textAlign = 'left';
        }
      }
    });
  }

  /* 杯子上的品名標籤（點杯子時顯示） */
  function cupNameTex(item) {
    return canvasTex(360, 110, function (ctx, w, h) {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,250,240,0.97)';
      roundRect(ctx, 5, 5, w - 10, h - 10, 30); ctx.fill();
      ctx.strokeStyle = item.css || '#8c6239'; ctx.lineWidth = 9; ctx.stroke();
      ctx.fillStyle = '#33200f';
      ctx.font = 'bold 56px "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(item.name, w / 2, h / 2 + 2);
    });
  }

  /* ---------- 場景初始化 ---------- */
  A.init = function (canvas) {
    A.canvas = canvas;
    A.renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true });
    A.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    A.renderer.setSize(window.innerWidth, window.innerHeight);
    A.renderer.outputColorSpace = T.SRGBColorSpace;

    A.scene = new T.Scene();
    A.scene.background = new T.Color(0x150f0c);
    A.scene.fog = new T.Fog(0x1a1210, 18, 48);

    A.camera = new T.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.05, 80);
    A.camera.position.set(0, 2.1, 3.6);
    // 對戰分割畫面：右側（電腦店）專用相機
    A.cam2 = new T.PerspectiveCamera(52, 0.38, 0.05, 80);
    A.cam2Pos = new T.Vector3(2.45, 2.95, 8.9);
    A.cam2Target = new T.Vector3(2.45, 1.3, -0.7);
    A.want2Pos = A.cam2Pos.clone();
    A.want2Target = A.cam2Target.clone();
    A.cam2Fov = 52;
    A.split = false;
    A.splitRatio = 0.62;

    A.raycaster = new T.Raycaster();
    A.pickables = [];
    A.updaters = [];
    A.clock = new T.Clock();
    A.time = 0;
    A.mouse = { x: 0, y: 0 };
    A.view = 'menu';
    A.camPos = new T.Vector3(2.9, 2.6, 5.6);
    A.camTarget = new T.Vector3(0, 1.15, -0.6);
    A.wantPos = A.camPos.clone();
    A.wantTarget = A.camTarget.clone();

    buildRoom();
    A.setView('menu');
    window.addEventListener('resize', function () {
      A.renderer.setSize(window.innerWidth, window.innerHeight);
      A.camera.aspect = window.innerWidth / window.innerHeight;
      A.camera.updateProjectionMatrix();
    });
  };

  var VIEWS = {
    menu: { pos: [1.85, 2.6, 5.5], target: [-0.05, 1.2, -0.55], fov: 48 },
    solo: { pos: [0, 2.25, 4.65], target: [0, 1.24, -0.85], fov: 48 },
    self: { pos: [0, 2.55, 6.4], target: [0, 1.35, -0.7], fov: 50 },
    rival: { pos: [0, 2.45, 6.0], target: [0, 1.3, -0.55], fov: 46 },
    vs: { pos: [0, 4.15, 13.4], target: [0, 1.15, -1.0], fov: 56 }
  };
  /* 手機版（直向）：畫面很窄，鏡頭拉近、視角放大，只留自己的店與上下站的客人 */
  var VIEWS_M = {
    menu: { pos: [1.0, 2.35, 5.5], target: [-0.1, 1.2, -0.55], fov: 60 },
    solo: { pos: [0, 1.72, 4.85], target: [0, 1.28, -0.55], fov: 68 },
    self: { pos: [0, 1.72, 4.85], target: [0, 1.28, -0.55], fov: 68 },
    rival: { pos: [0, 2.05, 5.4], target: [0, 1.2, -0.5], fov: 64 },
    vs: { pos: [0, 2.05, 5.4], target: [0, 1.2, -0.5], fov: 64 }
  };
  A.mobile = false;
  A.viewCx = 0;
  /* cx：店面在世界座標的 x（對戰時各店沿同一條長吧台排列） */
  A.setView = function (mode, cx) {
    A.view = mode;
    if (typeof cx === 'number') A.viewCx = cx;
    var tbl = A.mobile ? VIEWS_M : VIEWS;
    var v = tbl[mode] || tbl.solo;
    var ox = (mode === 'self' || mode === 'rival') && typeof cx === 'number' ? cx : 0;
    A.wantPos.set(v.pos[0] + ox, v.pos[1], v.pos[2]);
    A.wantTarget.set(v.target[0] + ox, v.target[1], v.target[2]);
    A.camera.fov = v.fov;
    A.camera.updateProjectionMatrix();
  };
  /* 手機版切換：記住目前視角，切換後立刻重算鏡頭 */
  A.setMobile = function (on) {
    A.mobile = !!on;
    A.setView(A.view || 'menu', A.viewCx);
  };
  A.setSplit = function (on) { A.split = !!on; };

  /* ---------- 房間 ---------- */
  function buildRoom() {
    var s = A.scene;

    // 地板（拉長成大廳，四間店共用同一個空間）
    var floor = new T.Mesh(new T.PlaneGeometry(38, 26),
      new T.MeshStandardMaterial({ map: floorTex(), roughness: 0.72, metalness: 0.05 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = -1;
    s.add(floor);

    // 地毯（隨長吧台一起拉長）
    var rug = new T.Mesh(new T.PlaneGeometry(21, 3.4),
      new T.MeshStandardMaterial({ map: rugTex(), roughness: 0.95 }));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.015, 2.4);
    s.add(rug);

    // 牆面
    var wallMat = new T.MeshStandardMaterial({ map: wallTex(), roughness: 0.95 });
    var back = new T.Mesh(new T.PlaneGeometry(34, 4.6), wallMat);
    back.position.set(0, 2.3, -7.2);
    s.add(back);

    var left = new T.Mesh(new T.PlaneGeometry(12, 4.6), wallMat);
    left.rotation.y = Math.PI / 2;
    left.position.set(-17, 2.3, -1.2);
    s.add(left);

    var right = new T.Mesh(new T.PlaneGeometry(12, 4.6), wallMat);
    right.rotation.y = -Math.PI / 2;
    right.position.set(17, 2.3, -1.2);
    s.add(right);

    var ceil = new T.Mesh(new T.PlaneGeometry(34, 12), new T.MeshStandardMaterial({ color: 0x201612, roughness: 1 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, 4.6, -1.2);
    s.add(ceil);

    // 踢腳板
    var skirt = new T.Mesh(new T.BoxGeometry(34, 0.22, 0.1),
      new T.MeshStandardMaterial({ color: 0x2c1e18, roughness: 0.8 }));
    skirt.position.set(0, 0.11, -7.12);
    s.add(skirt);

    // 窗戶（四扇，對應四間店）
    [-12, -4, 4, 12].forEach(function (x) {
      var frame = new T.Mesh(new T.BoxGeometry(2.5, 1.9, 0.14),
        new T.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.7 }));
      frame.position.set(x, 2.35, -7.13);
      s.add(frame);
      var glass = new T.Mesh(new T.PlaneGeometry(2.2, 1.62),
        new T.MeshBasicMaterial({ map: windowTex() }));
      glass.position.set(x, 2.35, -7.04);
      s.add(glass);
      // 窗框十字
      var barMat = new T.MeshStandardMaterial({ color: 0x2c1e16 });
      var v = new T.Mesh(new T.BoxGeometry(0.06, 1.62, 0.05), barMat);
      v.position.set(x, 2.35, -7.02); s.add(v);
      var hbar = new T.Mesh(new T.BoxGeometry(2.2, 0.06, 0.05), barMat);
      hbar.position.set(x, 2.35, -7.02); s.add(hbar);
      // 窗光
      var wl = new T.PointLight(0xff9a5a, 1.0, 8, 2);
      wl.position.set(x, 2.3, -6.4);
      s.add(wl);
    });

    // 黑板
    var board = new T.Mesh(new T.PlaneGeometry(2.5, 1.88),
      new T.MeshStandardMaterial({ map: chalkTex(), roughness: 0.9 }));
    board.position.set(0, 2.32, -7.14);
    s.add(board);
    var bframe = new T.Mesh(new T.BoxGeometry(2.68, 2.06, 0.08),
      new T.MeshStandardMaterial({ color: 0x6b4a30, roughness: 0.7 }));
    bframe.position.set(0, 2.32, -7.18);
    s.add(bframe);
    board.position.z = -7.13;

    // 霓虹招牌
    var neon = new T.Mesh(new T.PlaneGeometry(3.4, 1.06),
      new T.MeshBasicMaterial({ map: neonTex(), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    neon.position.set(0, 3.92, -7.12);
    s.add(neon);
    var neonLight = new T.PointLight(0xffa64d, 1.4, 10, 2);
    neonLight.position.set(0, 3.7, -6.3);
    s.add(neonLight);

    // 後牆層架與酒瓶（四組，跟著四間店）
    [-12, -4, 4, 12].forEach(function (sx) {
      [1.5, 2.0].forEach(function (y) {
        var shelf = new T.Mesh(new T.BoxGeometry(1.7, 0.06, 0.26),
          new T.MeshStandardMaterial({ map: woodTex(true), roughness: 0.7 }));
        shelf.position.set(sx, y, -7.05);
        s.add(shelf);
      });
    });
    var bottleColors = [0x2e6b4f, 0x7a3b2a, 0x6b5a2e, 0x35496b, 0x8a4a5a, 0x3f6b6b];
    [-12, -4, 4, 12].forEach(function (gx) {
      [1.53, 2.03].forEach(function (by) {
        for (var i = 0; i < 5; i++) {
          var col = pickOne(bottleColors);
          var hgt = rnd(0.24, 0.4);
          var b = new T.Mesh(new T.CylinderGeometry(0.045, 0.055, hgt, 10),
            new T.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.1 }));
          b.position.set(gx - 0.56 + i * 0.28, by + hgt / 2, -7.02);
          s.add(b);
          var neck = new T.Mesh(new T.CylinderGeometry(0.018, 0.022, 0.1, 8),
            new T.MeshStandardMaterial({ color: col, roughness: 0.35 }));
          neck.position.set(b.position.x, b.position.y + hgt / 2 + 0.05, -7.02);
          s.add(neck);
        }
      });
    });

    // 吊燈（四盞，對應四間店）
    [-12, -4, 4, 12].forEach(function (x, idx) {
      var g = new T.Group();
      g.position.set(x, 0, -0.5);
      var cord = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 1.15, 6),
        new T.MeshStandardMaterial({ color: 0x1b1310 }));
      cord.position.y = 4.05;
      g.add(cord);
      var shade = new T.Mesh(new T.ConeGeometry(0.34, 0.3, 20, 1, true),
        new T.MeshStandardMaterial({ color: 0x2f221b, roughness: 0.5, metalness: 0.35, side: T.DoubleSide }));
      shade.position.y = 3.48;
      g.add(shade);
      var bulb = new T.Mesh(new T.SphereGeometry(0.1, 14, 10),
        new T.MeshBasicMaterial({ color: 0xffdcae }));
      bulb.position.y = 3.36;
      g.add(bulb);
      var pl = new T.PointLight(0xffb877, 2.4, 9, 2);
      pl.position.y = 3.3;
      g.add(pl);
      s.add(g);

      var halo = new T.Sprite(new T.SpriteMaterial({
        map: softDotTex(), color: 0xffc788, transparent: true,
        opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false
      }));
      halo.position.set(x, 3.36, -0.5);
      halo.scale.set(1.5, 1.5, 1);
      s.add(halo);
    });

    // 盆栽
    [[-15, -5.6], [-8, -5.6], [8, -5.6], [15, -5.6]].forEach(function (p) {
      var g = new T.Group();
      g.position.set(p[0], 0, p[1]);
      var pot = new T.Mesh(new T.CylinderGeometry(0.34, 0.26, 0.5, 14),
        new T.MeshStandardMaterial({ color: 0x8a5b43, roughness: 0.85 }));
      pot.position.y = 0.25; g.add(pot);
      var bush = new T.Group();
      for (var k = 0; k < 7; k++) {
        var leaf = new T.Mesh(new T.SphereGeometry(rnd(0.2, 0.34), 8, 6),
          new T.MeshStandardMaterial({ color: new T.Color().setHSL(0.32, 0.4, rnd(0.18, 0.3)), roughness: 0.9 }));
        leaf.position.set(rnd(-0.35, 0.35), rnd(0.6, 1.35), rnd(-0.35, 0.35));
        bush.add(leaf);
      }
      g.add(bush);
      shadowBlob(g, 0.6, 0.5);
      s.add(g);
    });

    // 環境光
    s.add(new T.AmbientLight(0xffd9b0, 1.15));
    var hemi = new T.HemisphereLight(0xffd2a0, 0x2a1a12, 1.0);
    s.add(hemi);
    var dir = new T.DirectionalLight(0xffe0b8, 0.85);
    dir.position.set(2, 8, 6);
    s.add(dir);
    // 櫃台補光（讓四張桌面與菜單都清楚）
    [-10, 0, 10].forEach(function (lx) {
      var fill = new T.PointLight(0xffc98a, 0.8, 12, 2);
      fill.position.set(lx, 3.0, 2.6);
      s.add(fill);
    });

    // 空氣中的塵埃
    var dustGeo = new T.BufferGeometry();
    var N = 260, pos = new Float32Array(N * 3);
    for (var d = 0; d < N; d++) {
      pos[d * 3] = rnd(-15, 15);
      pos[d * 3 + 1] = rnd(0.3, 4);
      pos[d * 3 + 2] = rnd(-6.5, 3.5);
    }
    dustGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
    var dust = new T.Points(dustGeo, new T.PointsMaterial({
      size: 0.035, map: softDotTex(), transparent: true, opacity: 0.5,
      depthWrite: false, color: 0xffd9a8, blending: T.AdditiveBlending
    }));
    s.add(dust);
    A.dust = dust;
    A.updaters.push(function (dt) {
      var p = dustGeo.attributes.position;
      for (var i = 0; i < N; i++) {
        p.array[i * 3 + 1] += dt * 0.05;
        if (p.array[i * 3 + 1] > 4) p.array[i * 3 + 1] = 0.3;
      }
      p.needsUpdate = true;
    });
  }

  /* ---------- 杯子 ---------- */
  var cupMats = {};
  function ceramicMat() {
    if (!cupMats.cer) cupMats.cer = new T.MeshStandardMaterial({ color: 0xfdf7ef, roughness: 0.35, metalness: 0.02, side: T.DoubleSide });
    return cupMats.cer;
  }
  /* 杯子顏色照飲品（同一顏色共用材質） */
  function cupMatFor(item) {
    var col = (item && item.cup) ? item.cup : 0xfdf7ef;
    if (!cupMats[col]) cupMats[col] = new T.MeshStandardMaterial({ color: col, roughness: 0.4, metalness: 0.05, side: T.DoubleSide });
    return cupMats[col];
  }
  A.makeCup = function (item, opts) {
    opts = opts || {};
    var g = new T.Group();
    var mat = cupMatFor(item);
    var body = new T.Mesh(new T.CylinderGeometry(0.135, 0.105, 0.26, 22, 1, true), mat);
    g.add(body);
    var bottom = new T.Mesh(new T.CircleGeometry(0.105, 20), mat);
    bottom.rotation.x = Math.PI / 2;
    bottom.position.y = -0.13;
    g.add(bottom);
    var liquid = new T.Mesh(new T.CylinderGeometry(0.122, 0.1, 0.2, 20),
      new T.MeshStandardMaterial({ color: item ? item.color : 0x6b4423, roughness: 0.25, metalness: 0.05 }));
    liquid.position.y = -0.03;
    liquid.scale.y = opts.full === false ? 0.02 : 1;
    g.add(liquid);
    var handle = new T.Mesh(new T.TorusGeometry(0.055, 0.014, 8, 18), mat);
    handle.position.set(0.138, 0.0, 0);
    g.add(handle);
    var rim = new T.Mesh(new T.TorusGeometry(0.134, 0.008, 6, 22), mat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.13;
    g.add(rim);
    g.userData.liquid = liquid;
    g.userData.item = item;
    return g;
  };

  /* 進度/耐心條 */
  function makeBar(w, h) {
    var group = new T.Group();
    var bg = new T.Mesh(new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ color: 0x1a1210, transparent: true, opacity: 0.85 }));
    var fg = new T.Mesh(new T.PlaneGeometry(w - 0.05, h - 0.045),
      new T.MeshBasicMaterial({ color: 0x66bb6a }));
    fg.position.z = 0.004;
    group.add(bg); group.add(fg);
    group.userData.set = function (ratio, color) {
      ratio = Math.max(0, Math.min(1, ratio));
      fg.scale.x = Math.max(0.001, ratio);
      fg.position.x = -(1 - ratio) * (w - 0.05) / 2;
      if (color !== undefined) fg.material.color.set(color);
    };
    group.userData.set(1);
    return group;
  }

  /* ---------- 客人模型 ---------- */
  var SKIN = [0xf3c9a6, 0xe6b48d, 0xc98f63, 0x9e6b45];
  var COAT = [0x4a6fa5, 0xb5543f, 0x4e8c6a, 0x8a5aa0, 0xc98b3d, 0x3f6b7a, 0xd06a8a];
  var HAIR = [0x1f1512, 0x3a251a, 0x6b4227, 0x2b2b2b, 0x7a5a3a];
  var PANTS = [0x33313d, 0x4a3b30, 0x2f3f4a, 0x554a3a];

  function makePerson() {
    var g = new T.Group();
    var bob = new T.Group();
    g.add(bob);
    var skin = pickOne(SKIN), coat = pickOne(COAT), hair = pickOne(HAIR), pants = pickOne(PANTS);

    var legMat = new T.MeshStandardMaterial({ color: pants, roughness: 0.85 });
    [-0.1, 0.1].forEach(function (x) {
      var leg = new T.Mesh(new T.BoxGeometry(0.15, 0.55, 0.17), legMat);
      leg.position.set(x, 0.28, 0);
      g.add(leg);
      var shoe = new T.Mesh(new T.BoxGeometry(0.17, 0.09, 0.24),
        new T.MeshStandardMaterial({ color: 0x231b18, roughness: 0.6 }));
      shoe.position.set(x, 0.045, 0.03);
      g.add(shoe);
    });

    var torso = new T.Mesh(new T.CapsuleGeometry(0.21, 0.36, 6, 12),
      new T.MeshStandardMaterial({ color: coat, roughness: 0.8 }));
    torso.position.y = 0.86;
    torso.scale.set(1, 1, 0.78);
    bob.add(torso);

    var armMat = new T.MeshStandardMaterial({ color: coat, roughness: 0.8 });
    [-0.245, 0.245].forEach(function (x, idx) {
      var arm = new T.Mesh(new T.CapsuleGeometry(0.062, 0.3, 4, 8), armMat);
      arm.position.set(x, 0.87, 0);
      arm.rotation.z = idx === 0 ? 0.14 : -0.14;
      arm.userData.phase = idx;
      bob.add(arm);
      if (!g.userData.arms) g.userData.arms = [];
      g.userData.arms.push(arm);
    });

    var neck = new T.Mesh(new T.CylinderGeometry(0.06, 0.07, 0.08, 10),
      new T.MeshStandardMaterial({ color: skin, roughness: 0.7 }));
    neck.position.y = 1.11;
    bob.add(neck);

    var head = new T.Mesh(new T.SphereGeometry(0.165, 18, 14),
      new T.MeshStandardMaterial({ color: skin, roughness: 0.65 }));
    head.position.y = 1.27;
    head.scale.set(1, 1.06, 0.98);
    bob.add(head);

    var hairMesh = new T.Mesh(new T.SphereGeometry(0.173, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new T.MeshStandardMaterial({ color: hair, roughness: 0.9 }));
    hairMesh.position.y = 1.285;
    bob.add(hairMesh);

    var eyeMat = new T.MeshBasicMaterial({ color: 0x1a1210 });
    [-0.062, 0.062].forEach(function (x) {
      var eye = new T.Mesh(new T.SphereGeometry(0.021, 8, 6), eyeMat);
      eye.position.set(x, 1.29, 0.152);
      bob.add(eye);
    });

    // 腮紅
    var blushMat = new T.MeshBasicMaterial({ color: 0xe8956f, transparent: true, opacity: 0.55 });
    [-0.105, 0.105].forEach(function (x) {
      var b = new T.Mesh(new T.CircleGeometry(0.032, 10), blushMat);
      b.position.set(x, 1.235, 0.146);
      bob.add(b);
    });

    g.userData.bob = bob;
    shadowBlob(g, 0.42, 0.7);
    return g;
  }

  /* ---------- 店面（可建立多個，用於對戰） ---------- */
  A.createCafe = function (opts) {
    opts = opts || {};
    var isPlayer = opts.isPlayer !== false;
    var root = new T.Group();
    root.position.x = opts.x || 0;
    if (typeof opts.z === 'number') root.position.z = opts.z;
    if (opts.scale) root.scale.setScalar(opts.scale);
    A.scene.add(root);

    var unit = {
      root: root, isPlayer: isPlayer, stations: [], cups: [], customers: [],
      slotCount: 2, trayCups: [], menuCards: []
    };

    /* 櫃台 */
    var counterMat = new T.MeshStandardMaterial({ map: woodTex(true), roughness: 0.55, metalness: 0.08 });
    var bodyMat = new T.MeshStandardMaterial({ map: woodTex(false), roughness: 0.8 });
    var top = new T.Mesh(new T.BoxGeometry(4.9, 0.1, 1.04), counterMat);
    top.position.set(0, 1.02, 0);
    root.add(top);

    var body = new T.Mesh(new T.BoxGeometry(4.66, 1.0, 0.88), bodyMat);
    body.position.set(0, 0.5, 0);
    root.add(body);

    // 櫃台正面木條
    for (var i = 0; i < 12; i++) {
      var slat = new T.Mesh(new T.BoxGeometry(0.26, 0.78, 0.05),
        new T.MeshStandardMaterial({ color: i % 2 ? 0x4a3022 : 0x553828, roughness: 0.85 }));
      slat.position.set(-2.0 + i * 0.365, 0.5, 0.46);
      root.add(slat);
    }
    // 檯面下緣燈帶
    var strip = new T.Mesh(new T.BoxGeometry(4.66, 0.03, 0.03),
      new T.MeshBasicMaterial({ color: 0xffb066 }));
    strip.position.set(0, 0.96, 0.47);
    root.add(strip);

    // 咖啡機（裝飾）
    var mach = new T.Group();
    mach.position.set(-2.12, 1.07, -0.18); mach.scale.setScalar(0.9);
    var mbody = new T.Mesh(new T.BoxGeometry(0.72, 0.52, 0.5),
      new T.MeshStandardMaterial({ color: 0x3c3c46, roughness: 0.35, metalness: 0.7 }));
    mbody.position.y = 0.26;
    mach.add(mbody);
    var mtop = new T.Mesh(new T.BoxGeometry(0.78, 0.06, 0.54),
      new T.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.25, metalness: 0.9 }));
    mtop.position.y = 0.55;
    mach.add(mtop);
    [-0.16, 0.16].forEach(function (x) {
      var head = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.12, 12),
        new T.MeshStandardMaterial({ color: 0xd8d8dc, metalness: 0.9, roughness: 0.2 }));
      head.position.set(x, 0.12, 0.26);
      mach.add(head);
    });
    var mLight = new T.PointLight(0xff8a4d, 0.5, 2.2, 2);
    mLight.position.set(0, 0.5, 0.2);
    mach.add(mLight);
    root.add(mach);

    // 蒸氣
    var steamGroup = new T.Group();
    mach.add(steamGroup);
    var puffs = [];
    for (var p = 0; p < 7; p++) {
      var puff = new T.Sprite(new T.SpriteMaterial({
        map: softDotTex(), color: 0xffffff, transparent: true, opacity: 0,
        depthWrite: false, blending: T.NormalBlending
      }));
      puff.scale.set(0.3, 0.3, 1);
      puff.userData = { t: p / 7, x: rnd(-0.18, 0.18), z: rnd(0.1, 0.3) };
      steamGroup.add(puff);
      puffs.push(puff);
    }
    A.updaters.push(function (dt) {
      steamGroup.position.y = 0.55;
      puffs.forEach(function (puff) {
        var u = puff.userData;
        u.t += dt * 0.28;
        if (u.t > 1) u.t -= 1;
        puff.position.set(u.x + Math.sin(u.t * 6) * 0.05, u.t * 0.85, u.z);
        puff.material.opacity = Math.sin(u.t * Math.PI) * 0.32;
        puff.scale.setScalar(0.16 + u.t * 0.42);
      });
    });

    /* 出餐托盤 */
    var tray = new T.Mesh(new T.BoxGeometry(0.88, 0.035, 0.64),
      new T.MeshStandardMaterial({ color: 0x24201f, roughness: 0.35, metalness: 0.55 }));
    tray.position.set(1.92, 1.09, -0.1);
    root.add(tray);
    var trayRim = new T.Mesh(new T.BoxGeometry(0.92, 0.012, 0.68),
      new T.MeshStandardMaterial({ color: 0xb98a4a, roughness: 0.3, metalness: 0.85 }));
    trayRim.position.set(1.92, 1.078, -0.1);
    root.add(trayRim);
    unit.trayPos = new T.Vector3(1.92, 1.11, -0.1);

    /* 攪拌台：做好的杯子如果要做攪拌，會自動跑到這裡等玩家點（放左前方，和右後方托盤分開） */
    var stirPad = new T.Mesh(new T.CylinderGeometry(0.21, 0.23, 0.045, 20),
      new T.MeshStandardMaterial({ color: 0x2a2422, roughness: 0.5, metalness: 0.6 }));
    stirPad.position.set(-1.9, 1.11, 0.34);
    root.add(stirPad);
    var stirRing = new T.Mesh(new T.TorusGeometry(0.215, 0.016, 8, 26),
      new T.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.55 }));
    stirRing.rotation.x = Math.PI / 2;
    stirRing.position.set(-1.9, 1.138, 0.34);
    root.add(stirRing);
    unit.stirRing = stirRing;
    unit.stirPos = new T.Vector3(-1.9, 1.25, 0.34);
    var stirLbl = new T.Mesh(new T.PlaneGeometry(0.34, 0.12),
      new T.MeshBasicMaterial({
        map: canvasTex(300, 110, function (ctx, w, h) {
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(255,213,79,0.95)';
          roundRect(ctx, 3, 3, w - 6, h - 6, 26); ctx.fill();
          ctx.strokeStyle = '#7a5a1f'; ctx.lineWidth = 6; ctx.stroke();
          ctx.fillStyle = '#4a3510';
          ctx.font = 'bold 58px "Microsoft JhengHei", sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('攪拌台', w / 2, h / 2 + 2);
        }), transparent: true, depthWrite: false
      }));
    stirLbl.rotation.x = -Math.PI / 3.1;
    stirLbl.position.set(-1.9, 1.19, 0.52);
    root.add(stirLbl);

    /* 菜單卡片 */
    var menuGroup = new T.Group();
    root.add(menuGroup);
    unit.menuGroup = menuGroup;
    A.ITEMS.forEach(function (item, idx) {
      var tex = canvasTex(300, 200, function (ctx, w, h) {
        var g2 = ctx.createLinearGradient(0, 0, 0, h);
        g2.addColorStop(0, '#fffaf0'); g2.addColorStop(1, '#f2e0c8');
        ctx.fillStyle = g2; roundRect(ctx, 4, 4, w - 8, h - 8, 20); ctx.fill();
        ctx.strokeStyle = '#8c6239'; ctx.lineWidth = 7; ctx.stroke();

        ctx.fillStyle = item.css;
        ctx.beginPath(); ctx.arc(58, 66, 30, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#5c3a21'; ctx.lineWidth = 4; ctx.stroke();
        // 杯身
        ctx.fillStyle = '#fffdf8';
        ctx.beginPath();
        ctx.moveTo(44, 60); ctx.lineTo(72, 60); ctx.lineTo(67, 92); ctx.lineTo(49, 92);
        ctx.closePath(); ctx.fill(); ctx.stroke();

        ctx.fillStyle = '#3d2314';
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 40px "Microsoft JhengHei", sans-serif';
        ctx.fillText(item.name, 100, 56);
        ctx.font = 'bold 32px "Microsoft JhengHei", sans-serif';
        ctx.fillStyle = '#c0541f';
        ctx.fillText('$' + item.price, 100, 104);
        ctx.fillStyle = '#7a6a58';
        ctx.font = '26px "Microsoft JhengHei", sans-serif';
        ctx.fillText(item.time + ' 秒', 100, 146);
        ctx.fillStyle = '#8c6239';
        ctx.font = 'bold 26px "Microsoft JhengHei", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('' + (idx + 1), w - 26, 28);
      });
      var card = new T.Mesh(new T.PlaneGeometry(0.52, 0.35),
        new T.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0.05 }));
      card.position.set(-1.35 + idx * 0.54, 1.14, 0.34);
      card.rotation.x = -Math.PI / 3.1;
      card.userData.pick = { kind: 'menu', item: item, index: idx };
      menuGroup.add(card);
      var base = new T.Mesh(new T.BoxGeometry(0.54, 0.03, 0.18),
        new T.MeshStandardMaterial({ color: 0x6b4a30, roughness: 0.8 }));
      base.position.set(card.position.x, 1.075, card.position.z + 0.05);
      menuGroup.add(base);
      unit.menuCards.push(card);
      A.pickables.push(card);
    });

    /* 產線格 */
    unit.setSlots = function (n) {
      n = Math.max(1, Math.min(4, n));
      // 清理
      while (unit.stations.length > n) {
        var st = unit.stations.pop();
        root.remove(st.group);
      }
      for (var i = unit.stations.length; i < n; i++) {
        /* 手機版把倒數框與品名放大，格數多時依間距自動收斂避免互相重疊 */
        var gap = (n === 1) ? 3 : 2.3 / (n - 1);
        var cdW = A.mobile ? Math.min(0.8, gap * 0.82) : 0.5;
        var nmW = A.mobile ? Math.min(0.95, gap * 0.95) : 0.56;
        var stGroup = new T.Group();
        var pad = new T.Mesh(new T.CylinderGeometry(0.2, 0.22, 0.05, 18),
          new T.MeshStandardMaterial({ color: 0x2a2422, roughness: 0.5, metalness: 0.6 }));
        pad.position.y = 0.025;
        stGroup.add(pad);
        var ring = new T.Mesh(new T.TorusGeometry(0.205, 0.012, 8, 26),
          new T.MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0.25 }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.055;
        stGroup.add(ring);
        var bar = makeBar(0.34, 0.045);
        bar.position.set(0, 0.31, 0.24);
        bar.visible = false;
        stGroup.add(bar);
        /* 倒數計時（杯子上方） */
        var cd = dynSprite(240, 150, cdW);
        cd.sprite.position.set(0, A.mobile ? 0.78 : 0.72, 0);
        cd.sprite.visible = false;
        stGroup.add(cd.sprite);
        /* 倒數下方的品項名稱 */
        var nm = dynSprite(420, 110, nmW);
        nm.sprite.position.set(0, A.mobile ? 0.44 : 0.47, 0);
        nm.sprite.visible = false;
        stGroup.add(nm.sprite);
        /* 需攪拌明細提示（杯子旁邊） */
        var stirTex = canvasTex(360, 130, function (ctx, w, h) {
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(255,213,79,0.97)';
          roundRect(ctx, 4, 4, w - 8, h - 8, 34); ctx.fill();
          ctx.strokeStyle = '#7a5a1f'; ctx.lineWidth = 8; ctx.stroke();
          ctx.fillStyle = '#4a3510';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.font = 'bold 66px "Microsoft JhengHei", sans-serif';
          ctx.fillText('出爐需攪拌', w / 2, h / 2 + 2);
        });
        var stirHint = spriteFromCanvas(stirTex, 0.42);
        stirHint.position.set(0.3, 0.16, 0.12);
        stirHint.visible = false;
        stGroup.add(stirHint);
        stGroup.position.set(0, 1.09, -0.22);
        root.add(stGroup);
        unit.stations.push({
          group: stGroup, ring: ring, bar: bar, cup: null, state: 'idle', t: 0, dur: 1,
          item: null, onDone: null, count: cd, name: nm, cdText: '', stirHint: stirHint,
          cdY: (A.mobile ? 0.78 : 0.72)
        });
      }
      unit.slotCount = n;
      unit.stations.forEach(function (st, idx2) {
        var x = n === 1 ? 0 : -1.15 + idx2 * (2.3 / (n - 1));
        st.group.position.x = x;
      });
    };

    unit.firstFreeSlot = function () {
      for (var i = 0; i < unit.stations.length; i++) if (unit.stations[i].state === 'idle') return i;
      return -1;
    };

    unit.startBrew = function (idx, item, dur, onDone, stirNeeded) {
      var st = unit.stations[idx];
      if (!st) return;
      st.state = 'brewing'; st.t = 0; st.dur = Math.max(0.35, dur); st.item = item; st.onDone = onDone;
      if (st.cup) { st.group.remove(st.cup); st.cup = null; }
      var cup = A.makeCup(item, { full: false });
      cup.position.y = 0.15;
      cup.scale.setScalar(0.9);
      st.group.add(cup);
      st.cup = cup;
      st.bar.visible = true;
      st.bar.userData.set(0, 0xffa726);
      st.ring.material.opacity = 0.9;
      st.cdText = '';
      st.count.sprite.visible = true;
      st.name.sprite.visible = true;
      drawCountdown(st.count, Math.ceil(st.dur), 0);
      drawItemName(st.name, item.name);
      st.stirHint.visible = !!stirNeeded;
    };

    unit.finishBrew = function (idx) {
      var st = unit.stations[idx];
      if (!st) return;
      if (st.cup) { st.group.remove(st.cup); st.cup = null; }
      st.state = 'idle'; st.item = null; st.bar.visible = false;
      st.ring.material.opacity = 0.25;
      st.count.sprite.visible = false;
      st.name.sprite.visible = false;
      st.stirHint.visible = false;
    };

    /* 出餐杯 */
    var cupId = 0;
    unit.addCup = function (itemId, needsStir) {
      var item = A.itemById(itemId);
      var cup = A.makeCup(item, { full: true });
      cup.userData.id = ++cupId;
      cup.userData.itemId = itemId;
      cup.userData.needsStir = !!needsStir;
      cup.userData.stirring = 0;
      cup.scale.setScalar(0.001);
      cup.userData.pop = 0;
      root.add(cup);
      unit.trayCups.push(cup);
      /* 要攪拌的杯子直接送到攪拌台等玩家點 */
      cup.userData.awaitStir = !!needsStir;
      if (needsStir) cup.position.set(unit.stirPos.x, unit.stirPos.y, unit.stirPos.z);
      else cup.position.set(unit.trayPos.x - 0.26, unit.trayPos.y + 0.14, unit.trayPos.z - 0.16);
      unit.layoutTray();

      // 待攪拌提示環
      var ring = new T.Mesh(new T.TorusGeometry(0.185, 0.014, 8, 24),
        new T.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.02;
      cup.add(ring);
      cup.userData.hintRing = ring;

      var hint = spriteFromCanvas(canvasTex(260, 96, function (ctx, w, h) {
        ctx.fillStyle = 'rgba(255,213,79,0.97)';
        roundRect(ctx, 4, 4, w - 8, h - 8, 26); ctx.fill();
        ctx.strokeStyle = '#7a5a1f'; ctx.lineWidth = 6; ctx.stroke();
        ctx.fillStyle = '#4a3510';
        ctx.font = 'bold 46px "Microsoft JhengHei", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('點我攪拌', w / 2, h / 2 + 1);
      }), 0.42);
      hint.position.set(0, 0.4, 0);
      hint.visible = false;
      cup.add(hint);
      cup.userData.hint = hint;
      cup.userData.pick = { kind: 'cup', cup: cup };
      A.pickables.push(cup);
      unit.refreshBubbles();
      return cup;
    };

    /* 點杯子 → 跳出這個杯子的品名 */
    unit.showCupLabel = function (cup) {
      var item = cup.userData.item || A.itemById(cup.userData.itemId);
      if (!item) return;
      if (!cup.userData.nameSprite) {
        var sp = spriteFromCanvas(cupNameTex(item), 0.54);
        sp.position.set(0, cup.userData.needsStir ? 0.6 : 0.44, 0);
        cup.add(sp);
        cup.userData.nameSprite = sp;
      }
      var sp2 = cup.userData.nameSprite;
      sp2.visible = true;
      sp2.material.opacity = 1;
      cup.userData.labelT = 2.4;
    };

    /* 托盤排版：待攪拌的杯子留在攪拌台，其餘才排到托盤 */
    unit.layoutTray = function () {
      var n = 0;
      unit.trayCups.forEach(function (c) {
        if (c.userData.awaitStir) {
          c.userData.targetX = unit.stirPos.x;
          c.userData.targetY = unit.stirPos.y;
          c.userData.targetZ = unit.stirPos.z;
          return;
        }
        var col = n % 3, row = (n / 3) | 0; n++;
        c.userData.targetX = unit.trayPos.x - 0.26 + col * 0.26;
        c.userData.targetY = unit.trayPos.y + 0.14;
        c.userData.targetZ = unit.trayPos.z - 0.16 + (row % 2) * 0.28;
      });
    };

    unit.removeCup = function (cup) {
      var i = unit.trayCups.indexOf(cup);
      if (i >= 0) unit.trayCups.splice(i, 1);
      var pi = A.pickables.indexOf(cup);
      if (pi >= 0) A.pickables.splice(pi, 1);
      if (cup.parent) cup.parent.remove(cup);
      unit.layoutTray();
      unit.refreshBubbles();
    };

    unit.stirCup = function (cup, dur, onDone) {
      if (!cup.userData.needsStir) return;
      cup.userData.stirring = 0.0001;
      cup.userData.stirDur = dur;
      cup.userData.stirDone = onDone;
      cup.userData.hint.visible = false;
    };

    /* 客人 */
    unit.spawnCustomer = function (data) {
      var person = makePerson();
      person.position.set(0, 0, 0);
      person.scale.setScalar(1.15);
      var holder = new T.Group();
      holder.position.set(data.slotX || 0, 0, (typeof data.slotZ === 'number' ? data.slotZ : -0.9));
      holder.add(person);
      root.add(holder);
      holder.scale.setScalar(0.001);
      holder.userData.t = 0;
      holder.userData.pick = { kind: 'customer', customer: null };

      /* 手機版客人上下站，後排泡泡要抬高才不會被前排擋住 */
      var by = (typeof data.bubbleY === 'number' ? data.bubbleY : 2.2);
      /* 手機版賭局看別人的店（鏡頭更遠）：需求框也放大一級才讀得到 */
      var bw = data.bubbleWidth || ((A.mobile && A.bigOrder) ? 2.3 : 1.62);
      if (data.personScale) person.scale.setScalar(data.personScale);

      var bubble = spriteFromCanvas(orderBubbleTex(data.name, data.reqs, data.stirId), bw);
      bubble.position.set(0, by, 0);
      holder.add(bubble);
      /* 泡泡實際高度（依品項數而不同），耐心條與倒數秒數都排在泡泡上方 */
      var bh = bw * (bubble.scale.y / bubble.scale.x);

      var bar = makeBar(1.04, 0.15);
      bar.position.set(0, by + bh / 2 + 0.16, 0);
      holder.add(bar);

      var mark = spriteFromCanvas(canvasTex(240, 140, function (ctx, w, h) {
        ctx.fillStyle = '#4caf50';
        ctx.beginPath(); ctx.arc(w / 2, 60, 46, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = 7; ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 62px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('✓', w / 2, 62);
      }), 0.5);
      mark.position.set(0, by - bh / 2 - 0.16, 0);
      mark.visible = false;
      holder.add(mark);

      var cust = {
        holder: holder, person: person, bubble: bubble, bar: bar, mark: mark,
        name: data.name, reqs: data.reqs, phase: rnd(0, 6.28), ready: false, leaving: false,
        bubbleY: by, bubbleW: bw, bubbleH: bh
      };

      /* 耐心倒數秒數（客人頭上） */
      var tm = dynSprite(260, 130, 0.56);
      tm.sprite.position.set(0, by + bh / 2 + 0.4, 0);
      tm.sprite.visible = false;
      holder.add(tm.sprite);
      cust.timer = tm;
      cust.timerKey = '';
      cust.setPatience = function (sec, ratio, inf) {
        var key = inf ? 'inf' : (sec + '|' + (ratio > 0.55 ? 2 : (ratio > 0.28 ? 1 : 0)));
        if (key === cust.timerKey) { cust.timer.sprite.visible = true; return; }
        cust.timerKey = key;
        var d = cust.timer, ctx = d.ctx, w = d.w, h = d.h;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(26,15,9,0.9)';
        roundRect(ctx, 5, 5, w - 10, h - 10, 34); ctx.fill();
        ctx.lineWidth = 9;
        ctx.strokeStyle = inf ? '#66bb6a' : (ratio > 0.55 ? '#66bb6a' : (ratio > 0.28 ? '#ffb74d' : '#ef5350'));
        ctx.stroke();
        ctx.fillStyle = inf ? '#9ef0a9' : '#fff';
        ctx.font = 'bold 88px "Microsoft JhengHei", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(inf ? '∞' : (sec + 's'), w / 2, h / 2 + 2);
        d.tex.needsUpdate = true;
        cust.timer.sprite.visible = true;
      };
      cust.hidePatience = function () {
        cust.timerKey = '';
        cust.timer.sprite.visible = false;
      };
      holder.userData.pick.customer = cust;
      A.pickables.push(holder);
      cust.stirId = data.stirId || 0;
      cust.bubbleKey = '';
      for (var bi = 0; bi < A.ITEMS.length; bi++) {
        if (data.reqs[A.ITEMS[bi].id]) cust.bubbleKey += '0';
      }
      /* 依檯面上已備好的杯數重繪訂單（達標的品項轉綠底） */
      cust.setBubble = function (counts) {
        var key = '';
        for (var i = 0; i < A.ITEMS.length; i++) {
          var id = A.ITEMS[i].id;
          if (!cust.reqs[id]) continue;
          key += ((counts && counts[id] >= cust.reqs[id]) ? '1' : '0');
        }
        if (key === cust.bubbleKey) return;
        cust.bubbleKey = key;
        var op = cust.bubble ? cust.bubble.material.opacity : 1;
        var vis = cust.bubble ? cust.bubble.visible : true;
        if (cust.bubble) {
          cust.holder.remove(cust.bubble);
          if (cust.bubble.material.map) cust.bubble.material.map.dispose();
          cust.bubble.material.dispose();
        }
        var sp = spriteFromCanvas(orderBubbleTex(cust.name, cust.reqs, cust.stirId, counts), cust.bubbleW || 1.62);
        sp.position.set(0, cust.bubbleY || 2.2, 0);
        sp.material.opacity = op;
        sp.visible = vis;
        cust.holder.add(sp);
        cust.bubble = sp;
        /* 重新依泡泡高度排好耐心條／倒數／勾勾 */
        var by2 = cust.bubbleY || 2.2;
        var bh2 = (cust.bubbleW || 1.62) * (sp.scale.y / sp.scale.x);
        cust.bubbleH = bh2;
        cust.bar.position.y = by2 + bh2 / 2 + 0.16;
        if (cust.timer) cust.timer.sprite.position.y = by2 + bh2 / 2 + 0.4;
        cust.mark.position.y = by2 - bh2 / 2 - 0.16;
      };
      unit.customers.push(cust);
      unit.refreshBubbles();
      return cust;
    };

    /* 重算每店的訂單完成度（杯數變動時呼叫） */
    unit.refreshBubbles = function () {
      if (!unit.customers.length) return;
      var counts = {};
      unit.trayCups.forEach(function (c) {
        var id = c.userData.itemId;
        counts[id] = (counts[id] || 0) + 1;
      });
      unit.customers.forEach(function (c) { if (c.setBubble) c.setBubble(counts); });
    };

    unit.removeCustomer = function (cust) {
      var i = unit.customers.indexOf(cust);
      if (i >= 0) unit.customers.splice(i, 1);
      var pi = A.pickables.indexOf(cust.holder);
      if (pi >= 0) A.pickables.splice(pi, 1);
      if (cust.holder.parent) cust.holder.parent.remove(cust.holder);
    };

    /* 店名掛牌（同場地多店時辨識用） */
    unit.setLabel = function (text, color) {
      if (unit.label) { root.remove(unit.label); unit.label = null; }
      if (!text) return;
      var tex = canvasTex(420, 132, function (ctx, w, h) {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(18,11,8,0.82)';
        roundRect(ctx, 6, 6, w - 12, h - 12, 38); ctx.fill();
        ctx.strokeStyle = color || '#ffb74d'; ctx.lineWidth = 7; ctx.stroke();
        ctx.fillStyle = '#ffe9cd';
        ctx.font = 'bold 62px "Microsoft JhengHei", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(text, w / 2, h / 2 + 3);
      });
      var sp = spriteFromCanvas(tex, 1.25);
      sp.position.set(0, 3.34, -0.25);
      root.add(sp);
      unit.label = sp;
    };

    /* 每禎更新 */
    unit.update = function (dt) {
      var cam = A.camera;
      // 產線
      unit.stations.forEach(function (st) {
        if (st.state === 'brewing') {
          st.t += dt;
          var r = Math.min(1, st.t / st.dur);
          st.bar.userData.set(r, r > 0.75 ? 0x66bb6a : 0xffa726);
          if (st.cup) {
            var lq = st.cup.userData.liquid;
            lq.scale.y = 0.05 + r * 0.95;
            lq.position.y = -0.13 + (0.2 * lq.scale.y) / 2;
          }
          /* 倒數：剩餘秒數取整，變動才重繪 */
          var left = Math.max(0, Math.ceil(st.dur - st.t));
          var key = left + '|' + (r > 0.75 ? 2 : (r > 0.4 ? 1 : 0));
          if (key !== st.cdText) {
            st.cdText = key;
            drawCountdown(st.count, left, r);
          }
          st.count.sprite.position.y = (st.cdY || 0.72) + Math.sin(A.time * 3) * 0.01;
          if (r >= 1) {
            var cb = st.onDone;
            unit.finishBrew(unit.stations.indexOf(st));
            if (cb) cb();
          }
        }
        st.bar.quaternion.copy(cam.quaternion);
        st.count.sprite.quaternion.copy(cam.quaternion);
        st.name.sprite.quaternion.copy(cam.quaternion);
        st.stirHint.quaternion.copy(cam.quaternion);
        if (st.stirHint.visible) st.stirHint.position.y = 0.16 + Math.sin(A.time * 5) * 0.015;
      });

      // 杯子
      unit.trayCups.forEach(function (c) {
        if (c.userData.pop < 1) {
          c.userData.pop = Math.min(1, c.userData.pop + dt * 4);
          var e = 1 - Math.pow(1 - c.userData.pop, 3);
          c.scale.setScalar(0.001 + e * 0.999);
        }
        if (c.userData.targetX !== undefined) {
          c.position.x += (c.userData.targetX - c.position.x) * Math.min(1, dt * 10);
          c.position.y += (c.userData.targetY - c.position.y) * Math.min(1, dt * 10);
          c.position.z += (c.userData.targetZ - c.position.z) * Math.min(1, dt * 10);
        }
        if (c.userData.needsStir) {
          var pulse = 0.5 + Math.sin(A.time * 6) * 0.3;
          c.userData.hintRing.material.opacity = pulse;
          c.userData.hint.visible = true;
          c.userData.hint.position.y = 0.36 + Math.sin(A.time * 5) * 0.02;
          c.rotation.z = Math.sin(A.time * 8) * 0.12;
        } else {
          c.userData.hintRing.material.opacity = 0;
          c.userData.hint.visible = false;
          c.rotation.z += (0 - c.rotation.z) * Math.min(1, dt * 6);
        }
        if (c.userData.stirring > 0) {
          c.userData.stirring += dt;
          var k = Math.min(1, c.userData.stirring / c.userData.stirDur);
          c.rotation.y += dt * 24;
          if (k >= 1) {
            c.rotation.y = 0;
            c.userData.stirring = 0;
            c.userData.needsStir = false;
            if (c.userData.awaitStir) { c.userData.awaitStir = false; unit.layoutTray(); }
            if (c.userData.stirDone) { var f = c.userData.stirDone; c.userData.stirDone = null; f(); }
          }
        }
        if (c.userData.labelT > 0) {
          c.userData.labelT -= dt;
          var ns = c.userData.nameSprite;
          if (ns) {
            if (c.userData.labelT <= 0) { ns.visible = false; c.userData.labelT = 0; }
            else ns.material.opacity = Math.min(1, c.userData.labelT / 0.6);
          }
        }
      });

      // 客人
      unit.customers.forEach(function (c) {
        var h = c.holder;
        h.userData.t += dt;
        var t = h.userData.t;
        if (h.scale.x < 1) {
          var s = Math.min(1, h.scale.x + dt * 3.2);
          h.scale.setScalar(s);
        }
        if (c.leaving) {
          c.leaveT = (c.leaveT || 0) + dt;
          h.position.z -= dt * 1.4;
          h.position.y = Math.abs(Math.sin(t * 9)) * 0.05;
          var k2 = Math.min(1, c.leaveT / 0.65);
          h.scale.setScalar(Math.max(0.001, 1 - k2));
          if (k2 >= 1) unit.removeCustomer(c);
          return;
        }
        if (c.angryShake && c.angryShake > 0) {
          c.angryShake -= dt;
          h.position.x = Math.sin(t * 45) * 0.05;
        }
        c.person.userData.bob.position.y = Math.sin(t * 2.2 + c.phase) * 0.015;
        c.person.userData.arms.forEach(function (arm, i) {
          arm.rotation.x = Math.sin(t * 2.2 + c.phase + i) * 0.12;
        });
        c.bubble.position.y = (c.bubbleY || 2.2) + Math.sin(t * 1.8 + c.phase) * 0.02;
        if (c.ready) {
          c.mark.visible = true;
          c.mark.position.y = (c.bubbleY || 2.2) - 0.64 + Math.sin(t * 4) * 0.04;
        } else {
          c.mark.visible = false;
        }
        c.bar.quaternion.copy(cam.quaternion);
        c.bubble.material.rotation = 0;
      });
    };

    root.userData.unit = unit;
    unit.setSlots(2);
    A.updaters.push(function (dt) { unit.update(dt); });
    return unit;
  };

  /* ---------- 特效 ---------- */
  A.floatText = function (text, pos, color, size) {
    var tex = canvasTex(512, 128, function (ctx, w, h) {
      ctx.clearRect(0, 0, w, h);
      ctx.font = 'bold 84px "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(20,12,8,0.8)';
      ctx.strokeText(text, w / 2, h / 2);
      ctx.fillStyle = color || '#ffd54f';
      ctx.fillText(text, w / 2, h / 2);
    });
    var sp = spriteFromCanvas(tex, size || 1.1);
    sp.position.copy(pos);
    A.scene.add(sp);
    var life = 0;
    A.updaters.push(function step(dt) {
      life += dt;
      sp.position.y += dt * 0.75;
      sp.material.opacity = Math.max(0, 1 - life / 1.4);
      if (life > 1.4) {
        A.scene.remove(sp);
        return false;
      }
      return true;
    });
  };

  A.coins = function (pos, n) {
    n = n || 8;
    for (var i = 0; i < n; i++) {
      (function () {
        var coin = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.012, 12),
          new T.MeshStandardMaterial({ color: 0xffcc33, metalness: 0.9, roughness: 0.25, emissive: 0x553300 }));
        coin.position.copy(pos);
        coin.rotation.z = Math.PI / 2;
        A.scene.add(coin);
        var v = new T.Vector3(rnd(-0.9, 0.9), rnd(1.6, 3.0), rnd(-0.9, 0.9));
        var life = 0;
        A.updaters.push(function step(dt) {
          life += dt;
          v.y -= dt * 7;
          coin.position.addScaledVector(v, dt);
          coin.rotation.y += dt * 12;
          if (life > 1.1) { A.scene.remove(coin); return false; }
          return true;
        });
      })();
    }
  };

  A.steamBurst = function (pos, color) {
    for (var i = 0; i < 10; i++) {
      (function () {
        var sp = new T.Sprite(new T.SpriteMaterial({
          map: softDotTex(), color: color || 0xffe0b8, transparent: true, opacity: 0.55,
          depthWrite: false, blending: T.AdditiveBlending
        }));
        sp.position.copy(pos).add(new T.Vector3(rnd(-0.1, 0.1), rnd(0, 0.1), rnd(-0.1, 0.1)));
        sp.scale.setScalar(0.15);
        A.scene.add(sp);
        var v = new T.Vector3(rnd(-0.3, 0.3), rnd(0.4, 0.9), rnd(-0.3, 0.3));
        var life = 0;
        A.updaters.push(function step(dt) {
          life += dt;
          sp.position.addScaledVector(v, dt);
          sp.scale.setScalar(0.15 + life * 0.5);
          sp.material.opacity = Math.max(0, 0.55 * (1 - life / 0.8));
          if (life > 0.8) { A.scene.remove(sp); return false; }
          return true;
        });
      })();
    }
  };

  /* ---------- 相機 / 選取 / 渲染 ---------- */
  A.setMouse = function (nx, ny) {
    A.mouse.x = nx; A.mouse.y = ny;
  };

  A.pickAt = function (nx, ny) {
    var useCam2 = A.split && nx > (A.splitRatio * 2 - 1);
    A.raycaster.setFromCamera({ x: nx, y: ny }, useCam2 ? A.cam2 : A.camera);
    var hits = A.raycaster.intersectObjects(A.pickables, true);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object, hidden = false, found = null;
      while (o) {
        if (o.visible === false) { hidden = true; break; }
        if (o.userData && o.userData.pick) { found = o.userData.pick; break; }
        o = o.parent;
      }
      if (!hidden && found) return found;
    }
    return null;
  };

  A.render = function () {
    var dt = Math.min(0.05, A.clock.getDelta());
    A.time += dt;

    var ease = 1 - Math.pow(0.001, dt);

    // 主相機（對戰分割時＝左半邊：自己的店）
    var px = A.wantPos.x + A.mouse.x * 0.16;
    var py = A.wantPos.y + A.mouse.y * 0.06;
    A.camPos.lerp(new T.Vector3(px, py, A.wantPos.z), ease);
    A.camTarget.lerp(A.wantTarget, ease);
    A.camera.position.copy(A.camPos);
    A.camera.lookAt(A.camTarget);

    // 右半邊相機（電腦店）
    A.cam2Pos.lerp(A.want2Pos, ease);
    A.cam2Target.lerp(A.want2Target, ease);
    A.cam2.position.copy(A.cam2Pos);
    A.cam2.lookAt(A.cam2Target);

    // 更新器
    for (var i = A.updaters.length - 1; i >= 0; i--) {
      var keep = A.updaters[i](dt);
      if (keep === false) A.updaters.splice(i, 1);
    }

    var cv = A.renderer.domElement;
    var W = cv.clientWidth || window.innerWidth;
    var H = cv.clientHeight || window.innerHeight;

    if (A.split) {
      var lw = Math.round(W * A.splitRatio);
      var rw = W - lw;
      var r = A.renderer;
      r.setScissorTest(true);
      r.setViewport(0, 0, lw, H);
      r.setScissor(0, 0, lw, H);
      A.camera.aspect = lw / H; A.camera.updateProjectionMatrix();
      r.render(A.scene, A.camera);

      r.setViewport(lw, 0, rw, H);
      r.setScissor(lw, 0, rw, H);
      A.cam2.aspect = rw / H; A.cam2.fov = A.cam2Fov; A.cam2.updateProjectionMatrix();
      r.render(A.scene, A.cam2);

      r.setScissorTest(false);
      r.setViewport(0, 0, W, H);
      A.camera.aspect = W / H; A.camera.updateProjectionMatrix();
    } else {
      A.camera.aspect = W / H; A.camera.updateProjectionMatrix();
      A.renderer.render(A.scene, A.camera);
    }
  };
})(window);






