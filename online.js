/* online.js — لمه أونلاين: غرف بكود + شات + 3 ألعاب (WebRTC peer-to-peer) */
(function () {
  "use strict";
  var E = window.ChessEngine;
  var view = document.getElementById("view");
  var banner = document.getElementById("banner");
  var pill = document.getElementById("netPill");
  var leaveBtn = document.getElementById("leaveBtn");

  /* ---- الاتصال بين الجهازين ----------------------------------------------
     STUN: كل السيرفرات دي ردّت فعلًا على اختبار.
     TURN (سيرفر وسيط): كل واحد فيهم عمل تخصيص حقيقي (allocation) وقت ما
     اتضاف — يعني شغال، مش اسم في لستة. القديم (openrelay) كان ميت: بيردّ
     بخطأ مصادقة، فكان معناه إن مفيش وسيط خالص واللعبة بتعتمد على الاتصال
     المباشر بس.
     وكمان نسخة TCP ونسخة TLS على 443 من نفس السيرفرات: دي اللي بتعدّي من
     شبكة قافلة الـ UDP أو VPN بيمنع الاتصال المباشر. اتأكدنا إن الوسيط
     على 443/TLS بيرد فعلًا (relay candidate)، مش مجرد سطر في لستة. */
  var STUN_URLS = [
    "stun:stun.l.google.com:19302",
    "stun:stun1.l.google.com:19302",
    "stun:stun.cloudflare.com:3478",
    "stun:global.stun.twilio.com:3478",
    "stun:stun.nextcloud.com:443"
  ];
  var TURN_SERVERS = [
    { urls: "turn:turn.bettercrewl.ink:3478", username: "M9DRVaByiujoXeuYAAAG", credential: "TpHR9HQNZ8taxjb3" },
    { urls: "turn:turn.quickblox.com:3478", username: "quickblox", credential: "baccb97ba2d92d71e26eb9886da5f1e0" },
    { urls: "turn:turn.evan-brass.net:3478", username: "user", credential: "password" },
    // نفس السيرفرات على TCP: بتعدّي من الشبكات اللي بتقفل الـ UDP
    { urls: "turn:turn.quickblox.com:3478?transport=tcp", username: "quickblox", credential: "baccb97ba2d92d71e26eb9886da5f1e0" },
    { urls: "turn:turn.evan-brass.net:3478?transport=tcp", username: "user", credential: "password" },
    // وأهم واحد: وسيط TLS على 443 — ده اللي بيعدّي من أي شبكة، ومن الـ VPN
    { urls: "turns:turn.evan-brass.net:443", username: "user", credential: "password" },
    { urls: "turns:turn.evan-brass.net:5349", username: "user", credential: "password" }
  ];

  // Chrome throws on the whole list if one turn: entry has no username/credential,
  // and that one throw would kill every connection. Drop those instead.
  function cleanIce(list) {
    return (list || []).filter(function (s) {
      if (!s || !s.urls) return false;
      var urls = typeof s.urls === "string" ? [s.urls] : s.urls;
      if (!urls.length) return false;
      return urls.every(function (u) { return !/^turns?:/i.test(u) || (s.username && s.credential); });
    });
  }
  var ICE = { iceServers: cleanIce([{ urls: STUN_URLS.slice() }].concat(TURN_SERVERS)) };
  // وضع "الوسيط بس": لو الاتصال المباشر بين الشبكتين مش شغال خالص، بنقدر
  // نجبر كل حاجة تعدي من سيرفر الوسيط. بيتشغّل من زرار في الصفحة الرئيسية.
  var FORCE_RELAY = false;
  try { FORCE_RELAY = localStorage.getItem("lamh-relay") === "1"; } catch (e) {}
  if (FORCE_RELAY) ICE.iceTransportPolicy = "relay";

  // turn.json in the site root adds more servers (an account-based relay with
  // turns:443 goes here) without touching this file.
  function mergeIce(extra) {
    if (!extra || !extra.length) return;
    var have = {};
    ICE.iceServers.forEach(function (s) {
      var l = typeof s.urls === "string" ? [s.urls] : (s.urls || []);
      l.forEach(function (u) { have[u] = 1; });
    });
    cleanIce(extra).forEach(function (s) {
      var l = (typeof s.urls === "string" ? [s.urls] : s.urls).filter(function (u) { return u && !have[u]; });
      if (!l.length) return;
      l.forEach(function (u) { have[u] = 1; });
      ICE.iceServers.push({ urls: l.length === 1 ? l[0] : l, username: s.username, credential: s.credential });
    });
  }
  function loadIceExtras() {
    if (!window.fetch) return;
    fetch("ice-extra.json", { cache: "no-store" }).then(function (r) {
      return r && r.ok ? r.json() : null;
    }).then(function (j) {
      if (j && j.iceServers) mergeIce(j.iceServers);
    }).catch(function () {});
  }
  loadIceExtras();

  /* فحص الشبكة: بيقول بصراحة إذا كانت الشبكة دي بتسمح بالاتصال المباشر،
     وإذا كان فيه سيرفر وسيط ردّ منها. من غير الفحص ده أي رسالة فشل بتخمّن. */
  var netCheck = { at: 0, running: false, ip: "", host: 0, srflx: 0, relay: 0, err: "" };

  function netNoteText() {
    if (FORCE_RELAY) return "شغال بوضع الوسيط: كل الاتصال بيعدي من سيرفر وسيط، فبيشتغل حتى لو الاتصال المباشر بين الشبكتين مقفول. لو بطيء، رجّع الطريق العادي.";
    if (netCheck.running) return "بيفحص الشبكة…";
    if (!netCheck.at) return "لسه ما فحصناش الشبكة. الفحص بيقولك إذا كانت شبكتك بتسمح بالاتصال المباشر، وإذا كان فيه سيرفر وسيط شغال منها.";
    if (netCheck.err) return netCheck.err;
    var ip = netCheck.ip ? " (عنوانك العام " + netCheck.ip + ")" : "";
    if (netCheck.relay > 0) return "الشبكة تمام" + ip + ". فيه " + netCheck.relay + " طريق عن طريق سيرفر وسيط، فلو الاتصال المباشر ما نجحش فيه بديل.";
    if (netCheck.srflx > 0) return "شبكتك بتوصلك بالإنترنت" + ip + "، بس مفيش سيرفر وسيط ردّ من الشبكة دي. الاتصال المباشر شغال، ولو الشبكة التانية مقفولة ممكن ما نلاقيش طريق.";
    return "الشبكة دي قافلة الـ UDP. مش قادرين نحدد عنوانك العام ولا نوصل لسيرفر وسيط. اقفل الـ VPN أو جرّب واي فاي بدل بيانات الموبايل.";
  }

  function updateNetNote() {
    var el = document.getElementById("netNote");
    if (el) el.textContent = netNoteText();
  }

  function probeNet() {
    if (netCheck.running) return;
    if (!window.RTCPeerConnection) {
      netCheck.at = Date.now(); netCheck.err = "المتصفح مش بيدعم الاتصال المباشر. جرّب Chrome أو Safari.";
      updateNetNote(); return;
    }
    netCheck.running = true;
    netCheck.ip = ""; netCheck.host = 0; netCheck.srflx = 0; netCheck.relay = 0; netCheck.err = "";
    var pc, done = false;
    function finish() {
      if (done) return;
      done = true;
      netCheck.running = false;
      netCheck.at = Date.now();
      try { pc.close(); } catch (e) {}
      updateNetNote();
    }
    try { pc = new RTCPeerConnection({ iceServers: ICE.iceServers }); }
    catch (e) { netCheck.err = "المتصفح رفض إعدادات الاتصال."; finish(); return; }
    pc.onicecandidate = function (ev) {
      var c = ev.candidate;
      if (!c) return finish();
      var s = c.candidate || "";
      if (/ typ host/.test(s)) netCheck.host++;
      else if (/ typ srflx/.test(s)) {
        netCheck.srflx++;
        if (!netCheck.ip) netCheck.ip = (s.split(" ")[4] || "");
      } else if (/ typ relay/.test(s)) netCheck.relay++;
    };
    try {
      pc.createDataChannel("probe");
      pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).catch(function () {});
    } catch (e) { netCheck.err = "المتصفح رفض يبدأ الفحص."; finish(); }
    setTimeout(finish, 9000);
  }
  var PREFIX = "lamh-arcade-";
  var GAMES = {
    penalties: { name: "ضربات الجزاء", icon: "⚽", line: "٢ لـ١٠ لاعبين — اللي بيسدد واللي بيحرس والباقي بيتفرج" },
    chess: { name: "شطرنج", icon: "♟", line: "لاعبين — والباقي بيتفرج" },
    mafia: { name: "القاتل", icon: "🔪", line: "٤ لاعبين وأكتر — ليل ونهار وتصويت" },
    wink: { name: "غمزة", icon: "👀", line: "من ٣ لـ١٠ — كل واحد بيختار ورقته ويدور على الغماز" }
  };

  var app = {
    peer: null, conn: null, conns: {}, isHost: false, code: "",
    meId: "", myName: "", room: null, priv: null, g: null,
    chat: [], screen: "home", dead: false, chatDraft: "", chessSel: null, muted: false,
    cid: "", gone: {}, tries: 0, rejoinTimer: 0,
    tab: "create", roomName: "", drafts: {}, hashDone: false, kicked: false
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function randomCode(n) {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", out = "";
    for (var i = 0; i < (n || 5); i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  /* رقم اللاعب: بيتولد على الجهاز مرة ويفضل هو هو طول ما التاب مفتوح، حتى
     بعد refresh. الغرفة بتعرف اللاعب بيه، مش بعنوان الاتصال اللي بيتغير كل
     ما الاتصال يعيد نفسه. */
  function clientId() {
    try {
      var v = sessionStorage.getItem("lamh-cid");
      if (v) return v;
    } catch (e) {}
    var nv = "c" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
    try { sessionStorage.setItem("lamh-cid", nv); } catch (e) {}
    return nv;
  }

  var PING_MS = 4000;      // نبضة كل ٤ ثواني على كل اتصال
  var DEAD_MS = 14000;     // من غير أي رد لـ١٤ ثانية يبقى الاتصال مات
  var GRACE_MS = 75000;    // اللي اتقطع عنه ليه ٧٥ ثانية يرجع قبل ما يتشال
  var RETRY_MAX_MS = 10000;
  function getName() {
    try {
      var saved = localStorage.getItem("lamh-name");
      if (saved) return saved;
    } catch (e) {}
    return "";
  }
  function setName(v) {
    app.myName = v;
    try { localStorage.setItem("lamh-name", v); } catch (e) {}
  }
  function setPill(text, cls) {
    pill.textContent = text;
    pill.className = "on-pill" + (cls ? " is-" + cls : "");
  }
  function showBanner(text) {
    banner.textContent = text;
    banner.hidden = false;
  }
  function hideBanner() { banner.hidden = true; }

  function addChat(name, text, sys) {
    app.chat.push({ name: name, text: text, sys: !!sys });
    if (app.chat.length > 80) app.chat.shift();
    renderChatList();
  }
  function renderChatList() {
    var list = document.getElementById("chatList");
    if (!list) return;
    var html = "";
    for (var i = 0; i < app.chat.length; i++) {
      var m = app.chat[i];
      html += m.sys
        ? '<div class="on-msg is-sys">' + esc(m.text) + "</div>"
        : '<div class="on-msg"><b>' + esc(m.name) + ":</b> " + esc(m.text) + "</div>";
    }
    list.innerHTML = html;
    list.scrollTop = list.scrollHeight;
  }
  function chatBlock() {
    return '<div class="on-card on-chat"><h2>الشات</h2>' +
      '<div class="on-chat-list" id="chatList"></div>' +
      '<form class="on-chat-form" id="chatForm"><input id="chatInput" placeholder="اكتب رسالة…" autocomplete="off" maxlength="200"><button class="on-btn" type="submit">ابعت</button></form>' +
      "</div>";
  }
  function sendChat(text) {
    if (!text) return;
    if (app.isHost) {
      var nm = app.myName || "المضيف";
      addChat(nm, text);
      broadcast({ t: "chat", name: nm, text: text });
    } else if (app.conn && app.conn.open) {
      try { app.conn.send({ t: "chat", text: text }); } catch (e) { showBanner("مش متصل دلوقتي — الرسالة ما اتبعتتش."); }
    } else {
      showBanner("مش متصل دلوقتي — بنحاول نرجع الغرفة. الرسالة ما اتبعتتش.");
    }
  }

  function broadcast(msg) {
    Object.keys(app.conns).forEach(function (id) {
      var c = app.conns[id];
      if (c && c.open) { try { c.send(msg); } catch (e) {} }
    });
  }

  function publicRoom() {
    if (!app.room) return null;
    return {
      code: app.room.code, name: app.room.name || "", hostId: app.room.hostId, game: app.room.game,
      started: app.room.started, players: app.room.players,
      state: app.room.started ? publicState() : null
    };
  }

  var roomTimer = null;
  function pushRoom(immediate) {
    if (!app.isHost) { render(); return; }
    if (roomTimer) {
      if (!immediate) return;             // one flush covers everything in this window
      clearTimeout(roomTimer);
      roomTimer = null;
    }
    if (!immediate) {
      roomTimer = setTimeout(function () { roomTimer = null; flushRoom(); }, 90);
      return;
    }
    flushRoom();
  }

  function flushRoom() {
    // The host draws its own screen from the same room object it sends out.
    // Without this the host's copy never carries .state, so its own game view
    // had nothing to draw and it fell back to the waiting room.
    if (app.room) app.room.state = app.room.started ? publicState() : null;
    var pub = publicRoom();
    Object.keys(app.conns).forEach(function (id) {
      var c = app.conns[id];
      if (c && c.open) { try { c.send({ t: "room", room: pub, me: privateFor(id) }); } catch (e) {} }
    });
    app.priv = privateFor(app.meId);
    if (app.isHost) nearAnnounce();
    render();
  }

  // سوكيت الغرف (اللي بيوصّل الجهازين ببعض أول مرة) بيموت كتير على الموبايل.
  // بنفضل نرجّعه على طول، ولو المضيف ما قدرش يرجّعه بنفتح الغرفة من جديد بنفس
  // الكود — عشان اللاعبين يفضلوا قادرين يرجعوا.
  function watchPeer(peer) {
    var lost = false, tries = 0;
    peer.on("disconnected", function () {
      lost = true;
      tries = 0;
      setPill("الشبكة ضعيفة — بنحاول نرجع…", "bad");
      (function again() {
        if (!peer || peer.destroyed || peer.open) return;
        tries++;
        try { peer.reconnect(); } catch (e) {}
        setTimeout(function () {
          if (!peer || peer.destroyed || peer.open) return;
          if (tries < 12) return again();
          tries = 0;
          if (app.isHost) reviveHost();
          if (app.code) setTimeout(again, 5000);   // ما بنوقفش محاولة طول ما احنا في غرفة
          else setPill("مش متصل", "bad");
        }, Math.min(900 * tries, 5000));
      })();
    });
    peer.on("open", function () {
      tries = 0;
      if (!lost) return;
      lost = false;
      setPill(app.isHost ? "المضيف" : "متصل", "ok");
      if (app.isHost) hideBanner();
      if (!app.isHost && (!app.conn || !app.conn.open)) { app.dead = false; dial(1); }
    });
  }

  // المضيف لازم يفضل موجود بنفس الكود. لو السوكيت مات خالص بنفتح Peer جديد
  // بنفس العنوان، فالغرفة تفضل موجودة واللاعبين يقدروا يرجعوا.
  function reviveHost() {
    if (!app.isHost || !app.code) return;
    if (app.peer && !app.peer.destroyed) {
      if (!app.peer.open) { try { app.peer.reconnect(); } catch (e) {} }
      return;
    }
    var peer;
    try { peer = new Peer(PREFIX + app.code, { config: ICE }); } catch (e) { return; }
    app.peer = peer;
    peer.on("open", function () {
      setPill("المضيف", "ok");
      hideBanner();
      pushRoom(true);
    });
    peer.on("connection", function (conn) { hostAccept(conn); });
    peer.on("error", function (err) {
      if (err && err.type === "unavailable-id") setTimeout(reviveHost, 2500);
    });
    watchPeer(peer);
  }

  // A VPN switch or a sleeping phone takes the browser offline for a moment.
  window.addEventListener("offline", function () {
    setPill("النت فصل — بنستنى يرجع", "bad");
  });

  /* ---- غرف جنبك ----------------------------------------------------------
     مفيش لستة غرف على أي سيرفر، ومفيش طريقة تسأل سيرفر الغرف "مين موجود".
     فبنعمل نقطة تجمّع واحدة لكل شبكة: أول جهاز يفتح الصفحة على الشبكة دي
     بيحجز اسم lamh-arcade-near-<بصمة عنوانك العام> على نفس سيرفر الغرف اللي
     الغرف بتستخدمه، وأي جهاز تاني على نفس الشبكة بيلاقي الاسم ده ويبعتله
     اسم غرفته. اللي بيقول "جنبك" هو عنوان الإنترنت العام: تليفونين على نفس
     الواي فاي بيخرجوا بنفس العنوان، فالغرفة بتظهر للتاني من غير كود ومن غير
     ما نطلب أي إذن أو حساب جديد. */
  var near = {
    on: false, isBeacon: false, peer: null, cpeer: null, link: null,
    rooms: {}, listeners: [], own: null, timer: 0, retryTimer: 0, pending: false,
    sig: "", sigAt: 0,
    net: { key: "", tag: "", ip: "", priv: "", at: 0, running: false, tried: false, waiters: [] }
  };

  function hash36(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  function nearBeaconId() { return PREFIX + "near-" + near.net.key; }

  function flushNetWaiters() {
    var w = near.net.waiters.slice();
    near.net.waiters = [];
    w.forEach(function (f) { try { f(near.net); } catch (e) {} });
  }

  function ipFallback(done) {
    var urls = ["https://api.ipify.org?format=json", "https://api64.ipify.org?format=json"];
    var i = 0;
    function next() {
      if (i >= urls.length) return done("");
      var u = urls[i++];
      var ctl = window.AbortController ? new AbortController() : null;
      var t = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) {} } next(); }, 4000);
      fetch(u, { cache: "no-store", signal: ctl ? ctl.signal : undefined })
        .then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (j) {
          clearTimeout(t);
          var ip = j && j.ip ? String(j.ip) : "";
          if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) done(ip);
          else next();
        })
        .catch(function () { clearTimeout(t); next(); });
    }
    next();
  }

  /* عنوان الجهاز العام (srflx) هو المفتاح. العنوان المحلي (host) بيتسجل
     كعلامة زيادة بس، عشان كروم بيخفي العنوان المحلي ورا .local في متصفحات
     كتير — فمش بنبني عليه. */
  function resolveNet(cb) {
    if (cb) near.net.waiters.push(cb);
    if (near.net.key && Date.now() - near.net.at < 600000) { flushNetWaiters(); return; }
    if (near.net.running) return;
    if (!window.RTCPeerConnection) { flushNetWaiters(); return; }
    near.net.running = true;
    near.net.ip = ""; near.net.priv = "";
    var pc = null, done = false, srflxAt = 0;
    function finish() {
      if (done) return;
      done = true;
      near.net.running = false;
      try { if (pc) pc.close(); } catch (e) {}
      near.net.at = Date.now();
      function settle(ip) {
        if (ip && !near.net.ip) near.net.ip = ip;
        near.net.key = near.net.ip ? "n" + hash36(near.net.ip) : "";
        near.net.tag = near.net.priv ? "t" + hash36(near.net.priv.split(".").slice(0, 3).join(".")) : "";
        near.net.tried = true;
        flushNetWaiters();
      }
      // شبكات كتير بتقفل الـ UDP، فالـ STUN ما بيرجعش عنوان. في الحالة دي
      // بنسأل عنوان HTTPS عادي بيرد بعنوانك العام — من غير حساب ولا مفتاح.
      if (near.net.ip || !window.fetch) return settle("");
      ipFallback(settle);
    }
    try { pc = new RTCPeerConnection({ iceServers: ICE.iceServers }); } catch (e) { finish(); return; }
    pc.onicecandidate = function (ev) {
      var c = ev.candidate;
      if (!c) return finish();
      var parts = (c.candidate || "").split(" ");
      var addr = parts[4] || "";
      var typ = parts[7] || "";
      var ipv4 = /^\d+\.\d+\.\d+\.\d+$/.test(addr);
      if (typ === "srflx" && ipv4 && !near.net.ip) {
        near.net.ip = addr;
        if (!srflxAt) { srflxAt = Date.now(); setTimeout(finish, 800); }
      } else if (typ === "host" && ipv4 && !near.net.priv && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(addr)) {
        near.net.priv = addr;
      }
    };
    try {
      pc.createDataChannel("near");
      pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).catch(function () {});
    } catch (e) { finish(); return; }
    setTimeout(finish, 5000);
  }

  function nearOn() {
    if (near.on) return;
    near.on = true;
    if (!near.timer) near.timer = setInterval(nearTick, 6000);
    resolveNet(function () {
      if (!near.on) return;
      renderNearList();
      if (!near.isBeacon && !(near.link && near.link.open)) nearCycle();
    });
  }

  function nearOff() {
    if (!near.on && !near.peer && !near.cpeer) return;
    near.on = false;
    if (near.timer) { clearInterval(near.timer); near.timer = 0; }
    if (near.retryTimer) { clearTimeout(near.retryTimer); near.retryTimer = 0; }
    nearDrop();
    near.rooms = {};
    near.listeners = [];
    near.own = null;
  }

  function nearDrop() {
    near.isBeacon = false;
    near.listeners = [];
    if (near.link) { try { near.link.close(); } catch (e) {} near.link = null; }
    if (near.peer) { try { near.peer.destroy(); } catch (e) {} near.peer = null; }
    if (near.cpeer) { try { near.cpeer.destroy(); } catch (e) {} near.cpeer = null; }
    near.pending = false;
  }

  function nearCycle() {
    if (!near.on || !near.net.key || near.isBeacon) return;
    if (near.link && near.link.open) return;
    nearDrop();
    nearClaim();
  }

  // نحاول نحجز اسم الشبكة. لو محجوز (فيه جهاز تاني سبقنا) بنبقى احنا اللي
  // بنتصل بيه. لو الاسم محجوز وجهاز ميت (حصل قبل كده بعد قطع)، الاتصال
  // بيفشل ونرجع نحاول نحجزه تاني.
  function nearClaim() {
    if (!near.on || !near.net.key || near.isBeacon || near.peer) return;
    var p;
    try { p = new Peer(nearBeaconId(), { config: ICE }); } catch (e) { nearLater(4000); return; }
    near.peer = p;
    near.pending = true;
    var settled = false;
    p.on("open", function () {
      if (settled) return;
      settled = true;
      near.pending = false;
      if (!near.on) { try { p.destroy(); } catch (e) {} return; }
      near.isBeacon = true;
      nearBroadcast();
      renderNearList();
    });
    p.on("connection", function (conn) { if (near.isBeacon) beaconAccept(conn); });
    p.on("error", function (err) {
      var t = err && err.type;
      if (t === "unavailable-id") {
        if (settled) return;
        settled = true;
        near.pending = false;
        if (near.peer === p) near.peer = null;
        try { p.destroy(); } catch (e) {}
        nearJoinBeacon();
        return;
      }
      if (t === "network" || t === "server-error" || t === "socket-error") {
        settled = true;
        near.pending = false;
        if (near.peer === p) near.peer = null;
        try { p.destroy(); } catch (e) {}
        nearLater(5000);
      }
    });
    p.on("disconnected", function () {
      if (near.isBeacon && near.peer === p) { try { p.reconnect(); } catch (e) {} }
    });
    setTimeout(function () {
      if (settled) return;
      settled = true;
      near.pending = false;
      if (near.peer === p) near.peer = null;
      try { p.destroy(); } catch (e) {}
      nearLater(3000);
    }, 12000);
  }

  function nearJoinBeacon() {
    if (!near.on || !near.net.key || near.isBeacon) return;
    if (!near.cpeer) {
      try { near.cpeer = new Peer(null, { config: ICE }); } catch (e) { nearLater(4000); return; }
      near.cpeer.on("open", function () { nearDial(); });
      near.cpeer.on("disconnected", function () { try { near.cpeer.reconnect(); } catch (e) {} });
      near.cpeer.on("error", function () {});
    } else if (near.cpeer.open) {
      nearDial();
    }
  }

  function nearDial() {
    if (!near.on || near.isBeacon || !near.cpeer || near.cpeer.destroyed) return;
    if (near.link && near.link.open) return;
    var conn;
    try { conn = near.cpeer.connect(nearBeaconId(), { reliable: true }); }
    catch (e) { nearLater(4000); return; }
    near.link = conn;
    var opened = false;
    conn.on("open", function () {
      opened = true;
      near.sig = "";
      nearReg();
    });
    conn.on("data", function (msg) { nearData(msg); });
    conn.on("close", function () {
      if (near.link === conn) near.link = null;
      if (!near.on || near.isBeacon) return;
      near.rooms = {};
      renderNearList();
      nearLater(opened ? 2000 : 3000);
    });
    conn.on("error", function () {
      if (near.link === conn) near.link = null;
      if (near.on) nearLater(3000);
    });
    setTimeout(function () {
      if (opened || near.link !== conn) return;
      near.link = null;
      try { conn.close(); } catch (e) {}
      nearLater(3000);
    }, 9000);
  }

  function nearLater(ms) {
    if (!near.on || near.retryTimer) return;
    near.retryTimer = setTimeout(function () {
      near.retryTimer = 0;
      nearCycle();
    }, ms + Math.floor(Math.random() * 1500));
  }

  function nearTick() {
    if (!near.on) return;
    if (near.isBeacon) {
      var now = Date.now(), changed = false;
      Object.keys(near.rooms).forEach(function (k) {
        var r = near.rooms[k];
        if (!r || now - (r.ts || 0) > 25000) { delete near.rooms[k]; changed = true; }
      });
      if (changed || near.own) nearBroadcast();
      return;
    }
    if (near.link && near.link.open) { nearReg(); return; }
    if (near.retryTimer || near.pending) return;
    nearLater(1200);
  }

  function nearReg() {
    if (!near.link || !near.link.open) return;
    if (near.own) { try { near.link.send({ t: "near-reg", room: near.own }); } catch (e) {} }
    try { near.link.send({ t: "near-ask" }); } catch (e) {}
  }

  function nearData(msg) {
    if (!msg || typeof msg !== "object" || msg.t !== "near") return;
    var next = {};
    (msg.rooms || []).forEach(function (r) {
      if (!r || !r.code) return;
      if (app.code && r.code === app.code) return;   // غرفتي انا، مش بعرضها لنفسي
      next[r.code] = r;
    });
    near.rooms = next;
    renderNearList();
  }

  function nearListFor() {
    var out = [];
    if (near.own) out.push(near.own);
    Object.keys(near.rooms).forEach(function (k) {
      var r = near.rooms[k];
      if (!r || !r.code) return;
      if (near.own && r.code === near.own.code) return;
      out.push(r);
    });
    return out.slice(0, 24);
  }

  function sendNear(conn) {
    if (!conn || !conn.open) return;
    try { conn.send({ t: "near", rooms: nearListFor() }); } catch (e) {}
  }

  function nearBroadcast() {
    if (!near.isBeacon) return;
    near.listeners.forEach(function (c) { sendNear(c); });
  }

  function beaconAccept(conn) {
    if (near.listeners.length > 24) { try { conn.close(); } catch (e) {} return; }
    near.listeners.push(conn);
    conn.on("data", function (msg) {
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "near-reg" && msg.room && msg.room.code) {
        var r = msg.room;
        near.rooms[String(r.code).slice(0, 6)] = {
          code: String(r.code).slice(0, 6),
          name: String(r.name || "").slice(0, 30),
          host: String(r.host || "").slice(0, 18),
          players: Math.max(1, Math.min(10, parseInt(r.players, 10) || 1)),
          game: String(r.game || "").slice(0, 12),
          tag: String(r.tag || "").slice(0, 16),
          ts: Date.now()
        };
        nearBroadcast();
      } else if (msg.t === "near-del") {
        delete near.rooms[String(msg.code || "").slice(0, 6)];
        nearBroadcast();
      } else if (msg.t === "near-ask") {
        sendNear(conn);
      }
    });
    conn.on("close", function () {
      var i = near.listeners.indexOf(conn);
      if (i >= 0) near.listeners.splice(i, 1);
    });
    conn.on("error", function () {});
    sendNear(conn);
  }

  // المضيف بيعلن غرفته للشبكة. بيتنادى كتير، فبنبعت بس لما اللي بيتغير فعلاً.
  function nearAnnounce() {
    if (!app.isHost || !app.room) { near.own = null; return; }
    var players = app.room.players.filter(function (p) { return p.connected; }).length;
    near.own = {
      code: app.room.code,
      name: app.room.name || ("غرفة " + app.room.code),
      host: app.myName || "",
      players: players,
      game: app.room.game || "",
      tag: near.net.tag || "",
      ts: Date.now()
    };
    if (near.isBeacon) { nearBroadcast(); renderNearList(); return; }
    var sig = near.own.code + "|" + near.own.name + "|" + near.own.host + "|" + near.own.players + "|" + near.own.game;
    if (sig === near.sig && Date.now() - near.sigAt < 5000) return;
    near.sig = sig;
    near.sigAt = Date.now();
    nearReg();
  }

  function nearUnannounce(code) {
    near.own = null;
    near.sig = "";
    if (near.isBeacon) { nearBroadcast(); return; }
    if (near.link && near.link.open && code) { try { near.link.send({ t: "near-del", code: code }); } catch (e) {} }
  }

  function draft(id, dflt) {
    var v = app.drafts[id];
    return v == null ? (dflt || "") : v;
  }

  function nearBlock() {
    return '<div class="on-near-wrap"><h3 class="on-near-title">غرف جنبك</h3><div id="nearList"></div></div>';
  }

  function renderNearList() {
    var el = document.getElementById("nearList");
    if (!el) return;
    var rooms = [];
    Object.keys(near.rooms).forEach(function (k) {
      var r = near.rooms[k];
      if (r && r.code && r.code !== app.code) rooms.push(r);
    });
    rooms.sort(function (a, b) { return (b.players || 0) - (a.players || 0); });
    if (!rooms.length) {
      el.innerHTML = '<p class="on-note">' +
        (near.net.key
          ? "مفيش غرف جنبك دلوقتي. أول ما حد يعمل غرفة على نفس الشبكة، هتظهر هنا لوحدها."
          : (near.net.tried
            ? "مش قادرين نشوف شبكتك دلوقتي، فالغرف مش هتظهر لوحدها. اكتب كود الغرفة اللي فوق وادخل."
            : "بندوّر على الشبكة… الغرف بتظهر هنا لو التليفونين على نفس الواي فاي.")) +
        "</p>";
      return;
    }
    var html = '<div class="on-near">';
    rooms.forEach(function (r) {
      html += '<button type="button" class="on-near-row" data-act="nearjoin" data-val="' + esc(r.code) + '">' +
        '<span class="on-near-name">' + esc(r.name || ("غرفة " + r.code)) +
          '<span class="on-near-meta">' + esc(r.host || "صاحبك") + " · " + (r.players || 1) + " لاعب · كود " + esc(r.code) + "</span>" +
        "</span>" +
        '<span class="on-near-go">دخول</span>' +
      "</button>";
    });
    el.innerHTML = html + "</div>";
  }

  function createRoom() {
    hideBanner();
    var name = draft("nameInput", app.myName || "المضيف");
    setName(String(name).trim() || "المضيف");
    app.roomName = "";
    var code = randomCode(5);
    app.code = code;
    app.cid = clientId();
    app.tries = 0;
    app.kicked = false;
    setPill("بيفتح الغرفة…");
    try {
      app.peer = new Peer(PREFIX + code, { config: ICE });
    } catch (e) {
      showBanner("المتصفح مش قادر يفتح اتصال. جرّب متصفح تاني.");
      return;
    }
    app.peer.on("open", function (id) {
      app.isHost = true;
      app.meId = app.cid;
      app.dead = false;
      app.room = {
        code: code, name: app.roomName, hostId: app.cid, game: null, started: false,
        players: [{ id: app.cid, name: app.myName, host: true, connected: true }]
      };
      app.screen = "created";
      setPill("المضيف", "ok");
      hideBanner();
      nearAnnounce();
      render();
    });
    app.peer.on("error", function (err) {
      if (err && err.type === "unavailable-id") {
        showBanner("الكود اتحجز، بجرّب كود تاني…");
        try { app.peer.destroy(); } catch (e) {}
        setTimeout(createRoom, 400);
      } else if (err && (err.type === "network" || err.type === "server-error" || err.type === "socket-error")) {
        setPill("سيرفر الغرف مش رادّ", "bad");
        showBanner("مش قادر أوصل لسيرفر الغرف. لو فاتح VPN جرّب تقفله وتجرّب تاني، أو استنى شوية.");
        if (app.peer && !app.peer.destroyed && !app.peer.open) { try { app.peer.reconnect(); } catch (e) {} }
      }
    });
    app.peer.on("connection", function (conn) { hostAccept(conn); });
    watchPeer(app.peer);
  }

  function hostAccept(conn) {
    conn.__rx = Date.now();
    conn.__cid = "";
    conn.on("data", function (msg) {
      conn.__rx = Date.now();
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "ping") { try { conn.send({ t: "pong" }); } catch (e) {} return; }
      if (msg.t === "pong") return;
      if (msg.t === "join") { hostJoin(conn, msg); return; }
      var pid = conn.__cid;
      if (!pid || !app.room) return;
      if (msg.t === "chat") {
        var text = String(msg.text || "").slice(0, 200);
        var me = app.room.players.filter(function (p) { return p.id === pid; })[0];
        var nm2 = me ? me.name : "لاعب";
        if (text) {
          addChat(nm2, text);
          broadcast({ t: "chat", name: nm2, text: text });
        }
      } else if (msg.t === "act") {
        hostOnAction(pid, msg);
      }
    });
    conn.on("close", function () { hostLost(conn); });
    conn.on("error", function () {});
    // A guest whose network cannot reach us would otherwise hold a slot forever.
    var opened = false;
    conn.on("open", function () { opened = true; conn.__rx = Date.now(); });
    setTimeout(function () {
      if (opened || conn.__cid) return;
      try { conn.close(); } catch (e) {}
    }, 20000);
  }

  // اللاعب في الغرفة بيتعرف برقم ثابت بيجي من جهازه (cid) مش بعنوان الاتصال.
  // عشان كده اللي بيتقطع عنه وراجع بيدخل على نفس مكانه في اللعبة، بدل ما
  // الغرفة تقوله "اللعبة بدأت خلاص" وتقفله بره.
  function hostJoin(conn, msg) {
    var cid = String(msg.cid || conn.peer || "").slice(0, 24);
    if (!cid || !app.room) { try { conn.close(); } catch (e) {} return; }
    var nm = String(msg.name || "لاعب").slice(0, 18) || "لاعب";
    var existing = app.room.players.filter(function (p) { return p.id === cid; })[0];
    var wasGone = !!(existing && !existing.connected);
    if (existing) {
      existing.name = nm;
      existing.connected = true;
    } else {
      if (app.room.started) {
        conn.send({ t: "err", msg: "اللعبة بدأت خلاص، استنى الجولة الجاية." });
        setTimeout(function () { try { conn.close(); } catch (e) {} }, 600);
        return;
      }
      if (app.room.players.length >= 10) {
        conn.send({ t: "err", msg: "الغرفة مليانة (١٠ لاعبين)." });
        setTimeout(function () { try { conn.close(); } catch (e) {} }, 600);
        return;
      }
      app.room.players.push({ id: cid, name: nm, host: false, connected: true });
    }
    var old = app.conns[cid];
    if (old && old !== conn) { try { old.close(); } catch (e) {} }
    app.conns[cid] = conn;
    conn.__cid = cid;
    conn.__rx = Date.now();
    if (app.gone[cid]) { clearTimeout(app.gone[cid]); delete app.gone[cid]; }
    try { conn.send({ t: "welcome", you: cid, room: publicRoom() }); } catch (e) {}
    addChat(nm + (wasGone ? " رجع للغرفة" : " دخل الغرفة"), "", true);
    broadcast({ t: "chat", sys: true, text: nm + (wasGone ? " رجع للغرفة" : " دخل الغرفة") });
    pushRoom(true);
  }

  // قاطع نت مش خروج من الغرفة. بنستناه شوية (٧٥ ثانية) قبل ما نشيله من اللعبة.
  function hostLost(conn) {
    var cid = conn.__cid;
    if (!cid) return;
    var cur = app.conns[cid];
    if (cur && cur !== conn && cur.open) return;   // اللاعب رجع على اتصال جديد
    if (cur === conn) delete app.conns[cid];
    var p = app.room && app.room.players.filter(function (x) { return x.id === cid; })[0];
    if (!p || !p.connected) return;
    p.connected = false;
    addChat("الاتصال بـ" + p.name + " اتقطع — بنستناه يرجع", "", true);
    pushRoom(true);
    if (app.gone[cid]) clearTimeout(app.gone[cid]);
    app.gone[cid] = setTimeout(function () {
      delete app.gone[cid];
      var q = app.room && app.room.players.filter(function (x) { return x.id === cid; })[0];
      if (!q || q.connected) return;
      app.room.players = app.room.players.filter(function (x) { return x.id !== cid; });
      addChat(q.name + " خرج من الغرفة", "", true);
      broadcast({ t: "chat", sys: true, text: q.name + " خرج من الغرفة" });
      if (app.g) onPlayerGone(cid);
      pushRoom(true);
    }, GRACE_MS);
  }

  var JOIN_WAIT = 15000;   // how long one try may take before the next

  function joinRoom(code) {
    hideBanner();
    var name = draft("nameInput", app.myName || "لاعب");
    setName(String(name).trim() || "لاعب");
    code = String(code || draft("codeInput", "")).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (code.length < 4) { showBanner("اكتب كود الغرفة صح (٥ حروف/أرقام)."); return; }
    app.code = code;
    app.cid = clientId();
    app.tries = 0;
    app.dead = false;
    app.kicked = false;
    setPill("بيدور على الغرفة…");
    if (!window.RTCPeerConnection) {
      setPill("فشل الاتصال", "bad");
      showBanner("المتصفح مش بيدعم الاتصال المباشر. جرّب Chrome أو Safari.");
      return;
    }
    probeNet();
    openGuestPeer();
  }

  function openGuestPeer() {
    if (app.peer) { try { app.peer.destroy(); } catch (e) {} }
    try { app.peer = new Peer(null, { config: ICE }); }
    catch (e) { showBanner("المتصفح مش قادر يفتح اتصال. جرّب متصفح تاني."); setPill("فشل الاتصال", "bad"); return; }
    watchPeer(app.peer);
    app.peer.on("open", function () { dial(1); });
    app.peer.on("error", function (err) {
      if (err && err.type === "peer-unavailable") {
        setPill("بيدور على الغرفة…", "bad");
        showBanner("مفيش غرفة بالكود ده دلوقتي. اتأكد من الكود، وإن صاحبك فاتح الصفحة — بنكمل محاولة لوحدنا.");
        joinRetry();
      } else if (err && (err.type === "network" || err.type === "server-error" || err.type === "socket-error")) {
        setPill("سيرفر الغرف مش رادّ", "bad");
        showBanner("مش قادر أوصل لسيرفر الغرف. لو فاتح VPN جرّب تقفله وتجرّب تاني — بنكمل محاولة لوحدنا.");
      }
    });
  }

  // محاولة اتصال حقيقية بالمضيف. نسخة الغرفة عند المضيف هي الحقيقة الوحيدة،
  // فاللي مش قادر يوصل يقول إيه اللي فشل ويعيد المحاولة — من غير ما يستسلم.
  function dial(attempt) {
    if (app.isHost || !app.code) return;
    if (app.dead) return;
    if (!app.peer || app.peer.destroyed) return;
    if (app.conn && app.conn.open) return;
    var t0 = Date.now(), settled = false, opened = false, tick = null, conn;
    try { conn = app.peer.connect(PREFIX + app.code, { reliable: true }); }
    catch (e) { return joinRetry(); }
    app.conn = conn;
    conn.__rx = Date.now();

    function stop() { settled = true; if (tick) clearInterval(tick); tick = null; }
    function fail() {
      if (settled) return;
      stop();
      try { conn.close(); } catch (e) {}
      if (app.conn === conn) app.conn = null;
      joinRetry();
    }

    tick = setInterval(function () {
      if (settled) return;
      var pc = conn.peerConnection;
      var st = pc ? pc.iceConnectionState : "";
      if (st === "failed") return fail();
      if (st === "connected" || st === "completed") return;   // open follows
      setPill("بندور على طريق… " + Math.round((Date.now() - t0) / 1000) + "ث");
      if (Date.now() - t0 > JOIN_WAIT) fail();
    }, 1000);

    conn.on("open", function () {
      stop();
      opened = true;
      app.dead = false;
      app.tries = 0;
      conn.__rx = Date.now();
      setPill("متصل", "ok");
      hideBanner();
      try { conn.send({ t: "join", name: app.myName || "لاعب", cid: app.cid }); } catch (e) {}
      render();
    });
    conn.on("data", function (msg) { conn.__rx = Date.now(); guestOnData(msg); });
    conn.on("close", function () {
      if (!opened) return;               // a failed try is handled by fail()
      opened = false;
      if (app.conn === conn) app.conn = null;
      if (app.isHost || !app.code) return;
      setPill("الشبكة قطعت — بنرجع…", "bad");
      showBanner("الاتصال قطع. بنحاول نرجع الغرفة لوحدنا، واللعبة محفوظة عند المضيف — سيب الصفحة مفتوحة.");
      render();
      joinRetry();
    });
    conn.on("error", function () { fail(); });
  }

  // مش بنستسلم بعد أول محاولة. بنفضل نعيد المحاولة بتباعد بسيط طول ما احنا في
  // غرفة، لأن اللي بيحصل غالبًا إن الشبكة بتتأخد ثانية وبترجع. آخر حاجة بنعملها
  // إعادة فتح سوكيت الغرف نفسه لو كان هو اللي مات.
  function joinRetry() {
    if (app.isHost || !app.code || app.dead) return;
    if (app.conn && app.conn.open) return;
    if (app.rejoinTimer) return;
    app.tries = (app.tries || 0) + 1;
    var wait = Math.min(1000 * Math.pow(1.35, Math.min(app.tries, 9)), RETRY_MAX_MS);
    if (app.tries > 2) {
      setPill("بنحاول نرجع… " + app.tries, "bad");
      if (app.tries === 3) showBanner("الاتصال قطع. بنحاول نرجع الغرفة لوحدنا — سيب الصفحة مفتوحة.");
      if (app.tries === 6) showBanner(joinHint());
      if (app.tries === 14) showBanner("لسه بنحاول. لو المضيف قفل الصفحة، الغرفة اتقفلت خلاص — اضغط خروج وافتح غرفة جديدة.");
    }
    app.rejoinTimer = setTimeout(function () {
      app.rejoinTimer = 0;
      if (app.isHost || !app.code || app.dead) return;
      if (app.conn && app.conn.open) return;
      if (app.peer && !app.peer.destroyed && !app.peer.open) { try { app.peer.reconnect(); } catch (e) {} }
      dial(1);
    }, wait);
  }

  function joinHint() {
    var why;
    if (netCheck.running) why = "لسه بيفحص الشبكة.";
    else if (netCheck.srflx === 0 && netCheck.relay === 0) why = "شبكتك قافلة الـ UDP، فالجهازين مش قادرين يتكلموا.";
    else if (netCheck.relay === 0) why = "شبكتك مش بتسمح بالاتصال المباشر، ومفيش سيرفر وسيط ردّ منها.";
    else why = "جربنا الاتصال المباشر وسيرفرات الوسيط، والاتنين ما نجحوش لحد دلوقتي.";
    return "مش قادرين نوصّل الجهازين. " + why +
      " جرّب: (١) اقفل الـ VPN على الجهازين أو شغّله على الاتنين، (٢) واي فاي بدل بيانات الموبايل، (٣) اعمل انت الغرفة بدل ما تنضم. بنكمل محاولة كل شوية لوحدنا.";
  }

  // أول ما الصفحة ترجع تبان أو النت يرجع: اطمن على الاتصال فورًا بدل ما نستنى.
  function kick() {
    if (!app.code) return;
    if (app.isHost) {
      if (!app.peer || app.peer.destroyed) reviveHost();
      else if (!app.peer.open) { try { app.peer.reconnect(); } catch (e) {} }
      return;
    }
    if (app.conn && app.conn.open) { try { app.conn.send({ t: "ping" }); } catch (e) {} return; }
    app.dead = false;
    app.tries = 0;
    if (app.rejoinTimer) { clearTimeout(app.rejoinTimer); app.rejoinTimer = 0; }
    dial(1);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") kick();
  });

  function guestOnData(msg) {
    if (!msg || typeof msg !== "object") return;
    if (app.kicked) return;
    if (msg.t === "ping") { try { if (app.conn && app.conn.open) app.conn.send({ t: "pong" }); } catch (e) {} return; }
    if (msg.t === "pong") return;
    if (msg.t === "welcome") {
      app.meId = msg.you;
      app.room = msg.room;
      app.screen = msg.room.started ? "game" : "lobby";
      app.tries = 0;
      setPill("متصل", "ok");
      hideBanner();
      render();
    } else if (msg.t === "room") {
      app.room = msg.room;
      app.priv = msg.me;
      app.screen = msg.room.started ? "game" : "lobby";
      render();
    } else if (msg.t === "closed") {
      // قفل الغرفة نهائي: بنقفل الاتصال وبنرفض أي رسالة جاية بعده، عشان
      // مايرجعش يفتح شاشة اللعبة تاني لو وصلته آخر حالة من المضيف.
      app.dead = true;
      app.kicked = true;
      try { leaveRoom(); } catch (e) {}
      app.kicked = true;
      app.screen = "home";
      try { render(); } catch (e) {}
      showBanner(msg.msg || "المضيف قفل الغرفة — خرجت منها.");
    } else if (msg.t === "chat") {
      addChat(msg.name || "", msg.text || "", msg.sys);
    } else if (msg.t === "err") {
      var txt = msg.msg || "حصلت مشكلة.";
      if (/بدأت/.test(txt)) { app.dead = true; txt += " ارجع للرئيسية واستنى الجولة الجاية."; }
      showBanner(txt);
    }
  }

  function leaveRoom() {
    nearUnannounce(app.code);
    penClearTimers();
    penTeardown();
    try {
      // المضيف لما يقفل الغرفة بيبلّغ الكل يقفل معاه على طول، بدل ما يفضلوا
      // بيحاولوا يرجعوا لغرفة مش موجودة.
      if (app.isHost) broadcast({ t: "closed", msg: "المضيف قفل الغرفة." });
      if (app.peer) app.peer.destroy();
    } catch (e) {}
    app.peer = null; app.conn = null; app.conns = {}; app.isHost = false;
    app.room = null; app.priv = null; app.g = null; app.chat = [];
    app.screen = "home"; app.dead = false; app.chessSel = null;
    setPill("مش متصل");
    hideBanner();
    render();
  }

  function onPlayerGone(id) {
    if (!app.g) return;
    if (app.g.type === "penalties") {
      var p = app.g;
      p.order = p.order.filter(function (x) { return x !== id; });
      if (p.order.length < 2) { penClearTimers(); p.phase = "end"; p.aborted = true; }
      else if (p.shooter === id || p.keeper === id) { p.turn++; penNext(); }
      return;
    } else if (app.g.type === "mafia") {
      app.g.alive = app.g.alive.filter(function (x) { return x !== id; });
      if (app.g.phase === "night" && app.g.roles[id] === "killer") mafCheckWin();
    } else if (app.g.type === "chess") {
      if (!app.g.status) app.g.status = { result: "aborted", winner: null };
      addChat("الشطرنج اتوقف — اللاعب التاني خرج", "", true);
    } else if (app.g.type === "wink") {
      var w = app.g;
      w.seats = w.seats.filter(function (x) { return x !== id; });
      delete w.down[id]; delete w.out[id];
      if (w.winker === id || w.seats.length < 3) {
        w.winner = "aborted"; w.phase = "over";
        w.log.push("اللعبة اتوقفت — لاعب خرج.");
      }
    }
  }

  function hostOnAction(pid, msg) {
    if (!app.room || !app.room.started || !app.g) return;
    if (app.g.type === "penalties") penAction(pid, msg);
    else if (app.g.type === "chess") chessAction(pid, msg);
    else if (app.g.type === "mafia") mafAction(pid, msg);
    else if (app.g.type === "wink") { if (window.Wink && window.Wink.action(app.g, pid, msg)) pushRoom(true); }
  }

  function publicState() {
    if (!app.g) return null;
    if (app.g.type === "penalties") return penPublic();
    if (app.g.type === "chess") return chessPublic();
    if (app.g.type === "mafia") return mafPublic();
    if (app.g.type === "wink") return window.Wink.pub(app.g);
    return null;
  }
  function privateFor(id) {
    if (!app.g) return null;
    if (app.g.type === "penalties") return penPriv(id);
    if (app.g.type === "chess") return chessPriv(id);
    if (app.g.type === "mafia") return mafPriv(id);
    if (app.g.type === "wink") return window.Wink.priv(app.g, id);
    return null;
  }

  function startGame(game) {
    if (!app.isHost || !game) return;
    var ids = app.room.players.filter(function (p) { return p.connected; }).map(function (p) { return p.id; });
    if (game === "penalties" && ids.length < 2) { showBanner("ضربات الجزاء محتاجة لاعبين على الأقل."); return; }
    if (game === "chess" && ids.length < 2) { showBanner("الشطرنج محتاج لاعبين."); return; }
    if (game === "mafia" && ids.length < 4) { showBanner("القاتل محتاج ٤ لاعبين على الأقل."); return; }
    if (game === "wink" && ids.length < 3) { showBanner("غمزة محتاجة ٣ لاعبين على الأقل."); return; }
    hideBanner();
    app.room.game = game;
    app.room.started = true;
    if (game === "penalties") penInit(ids);
    else if (game === "chess") chessInit(ids);
    else if (game === "mafia") mafInit(ids);
    else winkInit(ids);
    app.screen = "game";
    pushRoom(true);   // host enters the game with everyone else, no wait
  }

  // «العب تاني»: نفس اللعبة من الأول على طول، من غير رجوع لغرفة الانتظار.
  function playAgain() {
    if (!app.isHost || !app.room) return;
    var game = app.room.game;
    if (!game) return restart();
    penClearTimers();
    startGame(game);
  }

  function restart() {
    if (!app.isHost) return;
    penClearTimers();
    app.room.started = false;
    app.room.game = null;
    app.g = null;
    app.screen = "lobby";
    pushRoom(true);
  }

  /* ---- ضربات الجزاء أونلاين ------------------------------------------------
     نفس ملعب الأوفلاين وحسه بالظبط: تسحب بإصبعك وتضرب، الحارس بيرتمي على
     المكان اللي بيدوس عليه، والكورة بتلولب. اللي بيختلف إن المضيف هو الحكم:
     بيستلم التسديدة، بيستلم رمية الحارس، وبيقول للغرفة النتيجة. والرسم
     والفيزياء في penalty3d.js — نفس كود الأوفلاين، مش نسخة تانية منه. */
  var PEN = {
    rounds: 3, aimMs: 25000, revealMs: 3200, graceMs: 200, goalW: 7.32, goalH: 2.44,
    // الحارس مبقاش بيدوس على مكان الكورة — بقى بيختار واحدة من تلات مناطق،
    // والتسديدة بتتحسب على نفس المناطق. الحد بين المناطق نص عرض الجون بالظبط.
    zoneX: 1.22, diveX: 2.45, diveY: 1.06
  };
  var pen = null;                                  // { scene, engine, armedKey, shotKey, resKey }
  var penAimTimer = 0, penResTimer = 0, penNextTimer = 0;

  function penClearTimers() {
    clearTimeout(penAimTimer); penAimTimer = 0;
    clearTimeout(penResTimer); penResTimer = 0;
    clearTimeout(penNextTimer); penNextTimer = 0;
  }
  function penNum(v, lo, hi, dflt) {
    var n = parseFloat(v);
    if (!isFinite(n)) n = dflt;
    return Math.max(lo, Math.min(hi, n));
  }
  function penZoneOf(x) {
    if (x <= -PEN.zoneX) return "left";
    if (x >= PEN.zoneX) return "right";
    return "center";
  }
  function penZoneName(z) {
    return z === "left" ? "شمال" : z === "right" ? "يمين" : "النص";
  }
  function penSpot(z) {
    if (z === "left") return { x: -PEN.diveX, y: PEN.diveY };
    if (z === "right") return { x: PEN.diveX, y: PEN.diveY };
    return { x: 0, y: 1.02 };
  }
  /* فين الحارس بيرتمي. لو اختار الناحية الصح والكورة جاية في الجون، بيروح
     على الكورة نفسها — مش على نص الناحية — عشان اللي بيسدد يشوفه وصلها
     فعلاً بدل ما الكورة تعدي من جنبه وهو رمى نفسه بعيد. */
  function penDiveSpot(kick, zone) {
    var half = PEN.goalW / 2;
    var onTarget = Math.abs(kick.ax) <= half - 0.02 && kick.ay <= PEN.goalH - 0.02 && kick.ay >= 0.02;
    if (!onTarget || penZoneOf(kick.ax) !== zone) return penSpot(zone);
    // +0.12 عشان إيد الحارس اللي بتترسم تحت مكانه بتبقى على الكورة بالظبط
    return { x: kick.ax, y: Math.max(0.35, Math.min(2.3, kick.ay + 0.12)) };
  }
  function penInit(ids) {
    var order = shuffle(ids.slice());
    var goals = {};
    ids.forEach(function (id) { goals[id] = 0; });
    app.g = {
      type: "penalties", startedAt: Date.now(), order: order, rounds: PEN.rounds,
      round: 1, turn: 0, goals: goals, phase: "aim", shooter: null, keeper: null,
      kick: null, dive: null, keeperPick: null, last: null, aborted: false, kickSeq: 0
    };
    penNext();
    addChat("الماتش بدأ — ٣ جولات: كل واحد بيسدد مرة وبيقف في الجون مرة", "", true);
  }
  function penNext() {
    var g = app.g;
    penClearTimers();
    if (!g) return;
    var n = g.order.length;
    if (n < 2) { g.phase = "end"; g.aborted = true; return; }
    if (g.turn >= n) { g.turn = 0; g.round++; }
    if (g.round > g.rounds) { g.phase = "end"; return; }
    g.shooter = g.order[g.turn % n];
    g.keeper = g.order[(g.turn + 1) % n];
    g.phase = "aim";
    g.kick = null; g.dive = null; g.keeperPick = null;
    g.kickSeq = (g.kickSeq || 0) + 1;
    penArmAuto();
  }
  // لو اللي بيسدد سايب اللعبة أو واقف، المضيف بيسدد عنه بدل ما الغرفة تعلق.
  function penArmAuto() {
    var g = app.g;
    penAimTimer = setTimeout(function () {
      if (app.g !== g || g.phase !== "aim") return;
      penShot(g.shooter, { ax: Math.random() * 3 - 1.5, ay: 0.7 + Math.random(), power: 0.75, curve: 0 });
    }, PEN.aimMs);
  }
  function penAction(pid, msg) {
    if (!msg) return;
    if (msg.a === "pick") return penPick(pid, msg);
    if (msg.a === "dive") return penDive(pid, msg);
    return penShot(pid, msg);
  }
  // الحارس بيختار ناحيته وهو لسه في مرحلة التسديد (قبل ما الكورة تتضرب)،
  // فمفيش أي حساب لسرعة رد الفعل. المضيف بيحتفظ بالاختيار وما بيبعتوش
  // للغرفة غير بعد التسديدة، عشان اللي بيسدد ما يشوفش الحارس رايح فين.
  function penPick(pid, msg) {
    var g = app.g;
    if (!g || g.phase !== "aim" || pid !== g.keeper) return;
    var zone = msg.zone === "left" || msg.zone === "right" ? msg.zone : "center";
    g.keeperPick = { zone: zone, at: Date.now() };
    pushRoom(true);
  }
  function penShot(pid, msg) {
    var g = app.g;
    if (!g || g.phase !== "aim" || pid !== g.shooter) return;
    var power = penNum(msg.power, 0.2, 1, 0.8);
    g.kick = {
      ax: penNum(msg.ax, -4.6, 4.6, 0),
      ay: penNum(msg.ay, 0.1, 3.05, 1.2),
      power: power,
      curve: msg.curve === -0.85 || msg.curve === 0.85 ? msg.curve : 0,
      T: 0.82 - 0.3 * power,
      at: Date.now(),
      seq: g.kickSeq
    };
    if (!g.keeperPick) {
      g.keeperPick = { zone: ["left", "center", "right"][Math.floor(Math.random() * 3)], at: Date.now(), auto: true };
    }
    var spot = penDiveSpot(g.kick, g.keeperPick.zone);
    g.phase = "fly";
    g.dive = { zone: g.keeperPick.zone, x: spot.x, y: spot.y, at: Date.now() };
    penClearTimers();
    penResTimer = setTimeout(penResolve, Math.round((g.kick.T + 0.3) * 1000) + PEN.graceMs);
    pushRoom(true);
  }
  // نسخة قديمة من العميل كانت بتبعت مكان الرمية نفسه؛ بنحوّلها لناحية عشان
  // ما يحصلش تعارض لو واحد عنده الصفحة القديمة محفوظة في الكاش.
  function penDive(pid, msg) {
    var g = app.g;
    if (!g || pid !== g.keeper) return;
    var zone = penZoneOf(penNum(msg.x, -3.5, 3.5, 0));
    if (g.phase === "aim") return penPick(pid, { zone: zone });
    if (g.phase !== "fly" || !g.keeperPick || !g.keeperPick.auto) return;
    var spot = g.kick ? penDiveSpot(g.kick, zone) : penSpot(zone);
    g.keeperPick = { zone: zone, at: Date.now() };
    g.dive = { zone: zone, x: spot.x, y: spot.y, at: Date.now() };
    pushRoom(true);
  }
  // الحكم: نفس اختبار الأوفلاين بالظبط — مكان الكورة في مستوى الجون ضد مكان
  // الحارس في لحظة وصولها (بعد ما رميته تاخد وقتها).
  function penResolve() {
    var g = app.g;
    if (!g || g.phase !== "fly" || !g.kick) return;
    var pick = g.keeperPick || { zone: "center" };
    var spot = penDiveSpot(g.kick, pick.zone);
    var ax = g.kick.ax, ay = g.kick.ay;
    var half = PEN.goalW / 2;
    var onTarget = Math.abs(ax) <= half - 0.02 && ay <= PEN.goalH - 0.02 && ay >= 0.02;
    var zone = penZoneOf(ax);
    var outcome;
    if (!onTarget) {
      outcome = (Math.abs(Math.abs(ax) - half) < 0.22 || Math.abs(ay - PEN.goalH) < 0.22) ? "post" : "miss";
    } else {
      outcome = zone === pick.zone ? "saved" : "goal";
    }
    g.last = {
      shooter: g.shooter, keeper: g.keeper, ax: ax, ay: ay,
      kx: spot.x, ky: spot.y, zone: zone, pick: pick.zone,
      outcome: outcome, round: g.round
    };
    if (outcome === "goal") g.goals[g.shooter] = (g.goals[g.shooter] || 0) + 1;
    g.phase = "result";
    penNextTimer = setTimeout(function () {
      if (app.g !== g || g.phase !== "result") return;
      g.turn++;
      penNext();
      pushRoom(true);
    }, PEN.revealMs);
    pushRoom(true);
  }
  function penPublic() {
    var g = app.g;
    return {
      type: "penalties", startedAt: g.startedAt, round: g.round, rounds: g.rounds, turn: g.turn,
      phase: g.phase, shooter: g.shooter, keeper: g.keeper, kick: g.kick, dive: g.dive,
      // الاختيار سر بين الحارس والمضيف لحد ما الكورة تتضرب
      keeperPick: g.phase === "aim" ? null : g.keeperPick,
      goals: g.goals, last: g.last, aborted: g.aborted, order: g.order, kickSeq: g.kickSeq
    };
  }
  function penPriv(id) {
    var g = app.g;
    var role = id === g.shooter ? "shooter" : id === g.keeper ? "keeper" : "spec";
    return { role: role, pick: role === "keeper" && g.keeperPick ? g.keeperPick.zone : null };
  }

  function chessInit(ids) {
    var two = shuffle(ids.slice()).slice(0, 2);
    app.g = { type: "chess", fen: E.START, white: two[0] || null, black: two[1] || null, last: null, status: null };
    addChat("الشطرنج بدأ", "", true);
  }
  function chessAction(pid, msg) {
    var g = app.g;
    if (!g || g.status) return;
    var st = E.fromFEN(g.fen);
    var color = pid === g.white ? "w" : pid === g.black ? "b" : null;
    if (!color || color !== st.turn) return;
    var mv = E.findMove(st, msg.from | 0, msg.to | 0, msg.promo || null);
    if (!mv) return;
    var next = E.makeMove(st, mv);
    g.fen = E.toFEN(next);
    g.last = { from: msg.from | 0, to: msg.to | 0 };
    var status = E.status(next);
    if (status.over) g.status = { result: status.result, winner: status.winner };
    pushRoom();
  }
  function chessPublic() {
    var g = app.g;
    return { type: "chess", fen: g.fen, white: g.white, black: g.black, last: g.last, status: g.status };
  }
  function chessPriv(id) {
    var g = app.g;
    return { color: id === g.white ? "w" : id === g.black ? "b" : null };
  }

  function mafInit(ids) {
    var killers = ids.length >= 7 ? 2 : 1;
    var sh = shuffle(ids.slice());
    var roles = {};
    sh.forEach(function (id, i) { roles[id] = i < killers ? "killer" : "citizen"; });
    app.g = { type: "mafia", roles: roles, alive: ids.slice(), phase: "night", day: 1, picks: {}, votes: {}, victim: null, out: null, log: ["اللعبة بدأت — " + ids.length + " لاعبين", "الليل بدأ: القاتل بيختار"], winner: null };
  }
  function mafLog(t) { if (app.g && app.g.log.length < 40) app.g.log.push(t); }
  function playerName(id) {
    var p = ((app.room && app.room.players) || []).filter(function (x) { return x.id === id; })[0];
    return p ? p.name : "لاعب";
  }
  function mafAction(pid, msg) {
    var g = app.g;
    if (!g || g.winner || g.alive.indexOf(pid) < 0) return;
    var target = msg.target;
    if (g.phase === "night" && g.roles[pid] === "killer") {
      if (!target || target === pid || g.alive.indexOf(target) < 0) return;
      g.picks[pid] = target;
      var killers = g.alive.filter(function (id) { return g.roles[id] === "killer"; });
      if (killers.every(function (k) { return g.picks[k]; })) mafNight();
    } else if (g.phase === "vote") {
      if (!target || g.alive.indexOf(target) < 0 || target === pid) return;
      g.votes[pid] = target;
      if (g.alive.every(function (id) { return g.votes[id]; })) mafVote();
    } else return;
    pushRoom();
  }
  function mafNight() {
    var g = app.g;
    var tally = {};
    Object.keys(g.picks).forEach(function (k) { tally[g.picks[k]] = (tally[g.picks[k]] || 0) + 1; });
    var best = null, bestN = 0;
    Object.keys(tally).forEach(function (k) { if (tally[k] > bestN) { bestN = tally[k]; best = k; } });
    g.victim = best;
    g.alive = g.alive.filter(function (id) { return id !== best; });
    mafLog("الصبح جه: " + playerName(best) + " اتقتل.");
    g.picks = {};
    if (!mafCheckWin()) { g.phase = "day"; mafLog("دور الكلام… بعدين تصويت."); }
  }
  function mafVote() {
    var g = app.g;
    var tally = {};
    Object.keys(g.votes).forEach(function (k) { tally[g.votes[k]] = (tally[g.votes[k]] || 0) + 1; });
    var best = null, bestN = 0, tie = false;
    Object.keys(tally).forEach(function (k) {
      if (tally[k] > bestN) { bestN = tally[k]; best = k; tie = false; }
      else if (tally[k] === bestN) tie = true;
    });
    if (best && !tie) {
      g.out = best;
      g.alive = g.alive.filter(function (id) { return id !== best; });
      mafLog("التصويت: " + playerName(best) + " خرج من اللعبة." + (g.roles[best] === "killer" ? " وكان قاتل!" : " وكان مدني."));
    } else {
      g.out = null;
      mafLog("التصويت اتعادل — محدش خرج.");
    }
    g.votes = {};
    if (!mafCheckWin()) { g.phase = "night"; g.day++; g.victim = null; mafLog("الليل بدأ تاني (يوم " + g.day + ")."); }
  }
  function mafCheckWin() {
    var g = app.g;
    var killers = g.alive.filter(function (id) { return g.roles[id] === "killer"; }).length;
    var others = g.alive.length - killers;
    if (killers === 0) { g.winner = "citizens"; mafLog("المدنيين كسبوا — كل القتلة خرجوا."); return true; }
    if (killers >= others) { g.winner = "killers"; mafLog("القاتل كسب — بقى أكتر من المدنيين."); return true; }
    return false;
  }
  function mafPublic() {
    var g = app.g;
    return {
      type: "mafia", phase: g.phase, day: g.day, alive: g.alive, log: g.log,
      winner: g.winner, victim: g.victim, out: g.out,
      picksIn: Object.keys(g.picks).length, votesIn: Object.keys(g.votes).length
    };
  }
  function mafPriv(id) {
    var g = app.g;
    return { role: g.roles[id] || null, alive: g.alive.indexOf(id) >= 0, myPick: g.picks[id] || null, myVote: g.votes[id] || null };
  }

  /* ---- غمزة ---------------------------------------------------------------
     اللعبة نفسها في wink.js: المشهد 3D بمنظور الشخص الأول ومنطق اللعبة عند
     المضيف. هنا التوصيل بس: الغرفة بتبعت الحالة العامة للكل، وكل لاعب بياخد
     ورقته هو بس في الجزء الخاص. */
  function winkNames() {
    var map = {};
    ((app.room && app.room.players) || []).forEach(function (p) { map[p.id] = p.name; });
    return map;
  }
  function winkInit(ids) {
    app.g = window.Wink.init(ids);
    app.g.names = winkNames();
  }
  function winkSend(msg) {
    // الضيف مالوش app.g (اللعبة كلها عند المضيف) — كان الشرط ده بيمنع أي
    // حركة منه إنها تتبعت، فماكانش بيقدر يسحب ورقته أصلاً.
    if (!app.room || !app.room.started) return;
    if (app.isHost) {
      if (!app.g || app.g.type !== "wink") return;
      if (window.Wink.action(app.g, app.meId, msg)) pushRoom(true);
    } else if (app.conn && app.conn.open) {
      app.conn.send({ t: "act", a: msg.a, kind: msg.kind, to: msg.to, slot: msg.slot });
    }
  }
  function winkRender(st) {
    if (!window.Wink) return;
    if (app.g) app.g.names = winkNames();
    window.Wink.render(view, st, app.priv || {}, {
      meId: app.meId, isHost: app.isHost,
      name: function (id) { return playerName(id); },
      chatHtml: chatBlock,
      send: winkSend,
      restart: function () {
        if (!app.isHost || !app.g) return;
        window.Wink.action(app.g, app.meId, { a: "again" });
        pushRoom(true);
      },
      pickGame: function () { restart(); }
    });
  }
  if (window.Wink) window.Wink._setRefresh(function () {
    var st = app.room && app.room.state;
    if (st && st.type === "wink") winkRender(st);
  });

  function render() {
    var st0 = app.room && app.room.state;
    if (pen && (app.screen !== "game" || !st0 || st0.type !== "penalties")) penTeardown();
    leaveBtn.hidden = app.screen === "home";
    if (app.screen === "home") renderHome();
    else if (app.screen === "created") renderCreated();
    else if (app.screen === "lobby") renderLobby();
    else renderGame();
    var wantNear = app.screen === "home" || ((app.screen === "created" || app.screen === "lobby") && app.isHost);
    if (wantNear) nearOn(); else nearOff();
    var input = document.getElementById("chatInput");
    if (input && app.chatDraft) input.value = app.chatDraft;
    renderChatList();
    renderNearList();
  }

  function renderHome() {
    setPill("مش متصل");
    var m = /room=([A-Za-z0-9]{4,6})/.exec(location.hash || "");
    if (m && !app.hashDone) {
      app.hashDone = true;
      if (!app.drafts.codeInput) app.drafts.codeInput = m[1].toUpperCase();
      app.tab = "join";
    }
    var tab = app.tab === "join" ? "join" : "create";
    var name = draft("nameInput", getName());
    var nameField = '<div class="on-field"><label>اسمك</label><input id="nameInput" class="on-input" maxlength="18" placeholder="اكتب اسمك" value="' + esc(name) + '"></div>';
    var body;
    if (tab === "create") {
      body = nameField +
        '<button class="on-btn on-btn-primary" data-act="create">إنشاء الغرفة</button>' +
        '<p class="on-note">الغرفة بتتفتح الأول، وبعدها انت اللي بتدخلها بزرار. صاحبك لو جنبك وعلى نفس الواي فاي هيلاقي الغرفة في «انضم بكود» بالكود.</p>' +
        nearBlock();
    } else {
      body = nameField +
        '<div class="on-field"><label>كود الغرفة</label><input id="codeInput" class="on-input" maxlength="6" placeholder="ABC12" value="' + esc(draft("codeInput", "")) + '" autocapitalize="characters"></div>' +
        '<button class="on-btn on-btn-blue" data-act="join">انضم للغرفة</button>' +
        nearBlock();
    }
    view.innerHTML =
      '<div class="on-card">' +
        '<div class="on-tabs">' +
          '<button type="button" class="on-tab' + (tab === "create" ? " is-on" : "") + '" data-act="tab" data-val="create">إنشاء غرفة</button>' +
          '<button type="button" class="on-tab' + (tab === "join" ? " is-on" : "") + '" data-act="tab" data-val="join">انضم بكود</button>' +
        "</div>" +
        body +
      "</div>" +
      '<div class="on-card"><p class="on-note">الغرف بتشيل لحد ١٠ لاعبين. ضربات الجزاء من ٢ لـ١٠، الشطرنج ٢، القاتل من ٤ وأكتر، وغمزة من ٣ لـ١٠. والباقي في الغرفة بيتفرج.</p></div>';
    renderNearList();
  }

  // الغرفة بعد ما اتفتحت وقبل ما يدخلها: الكود واسم الغرفة قدامه، والدخول
  // بزرار. عشان كده الضغط على «إنشاء الغرفة» مش بيوديه جوه على طول.
  function renderCreated() {
    var room = app.room;
    if (!room) { app.screen = "home"; renderHome(); return; }
    setPill("المضيف", "ok");
    var waiting = room.players.filter(function (p) { return !p.host && p.connected; }).length;
    view.innerHTML =
      '<div class="on-card on-center">' +
        '<p class="on-note">الغرفة اتفتحت — كودها</p>' +
        '<div class="on-code">' + esc(room.code) + "</div>" +
        '<div class="on-row"><button class="on-btn" data-act="copycode">انسخ الكود</button><button class="on-btn" data-act="copylink">انسخ اللينك</button></div>' +
        '<button class="on-btn on-btn-primary" data-act="enterroom">ادخل الغرفة</button>' +
        (waiting ? '<p class="on-note">فيه ' + waiting + " مستني جوه — ادخل عشان تبدأوا.</p>" : "") +
        '<p class="on-note">انت لسه بره الغرفة. صاحبك لو جنبك وعلى نفس الواي فاي هيلاقيها في «انضم بكود» ويكتب الكود ده.</p>' +
        '<button class="on-btn on-btn-ghost" data-act="home">إلغاء الغرفة</button>' +
      "</div>";
  }

  function renderLobby() {
    var room = app.room;
    if (!room) return;
    setPill(app.isHost ? "المضيف" : "متصل", "ok");
    var players = room.players.map(function (p) {
      return '<div class="on-player' + (p.connected ? "" : " is-off") + '"><span class="dot"></span><span>' + esc(p.name) + "</span>" +
        (p.host ? "<small>المضيف</small>" : (p.id === app.meId ? "<small>انت</small>" : "")) + "</div>";
    }).join("");
    var games = Object.keys(GAMES).map(function (k) {
      var g = GAMES[k];
      return '<button class="on-game-opt' + (room.game === k ? " is-on" : "") + '" data-act="pick" data-val="' + k + '"' + (app.isHost ? "" : " disabled") + ">" +
        '<span class="ic">' + g.icon + "</span><span><b>" + g.name + "</b><small>" + g.line + "</small></span></button>";
    }).join("");
    var count = room.players.filter(function (p) { return p.connected; }).length;
    view.innerHTML =
      '<div class="on-card on-center">' +
        "<p>كود الغرفة</p>" +
        '<div class="on-code">' + esc(room.code) + "</div>" +
        '<div class="on-row"><button class="on-btn" data-act="copycode">انسخ الكود</button><button class="on-btn" data-act="copylink">انسخ اللينك</button></div>' +
      "</div>" +
      '<div class="on-card"><h2>اللاعبين (' + count + ')</h2><div class="on-players">' + players + "</div></div>" +
      '<div class="on-card"><h2>اللعبة</h2><div class="on-games">' + games + "</div>" +
        '<button class="on-btn on-btn-primary" data-act="start"' + (app.isHost && room.game ? "" : " disabled") + ">ابدأ</button>" +
        '<p class="on-note">' + (app.isHost ? "دوس على اللعبة وهتبدأ على طول — ولو ناقص لاعبين هيقوللك كام." : "المضيف هو اللي بيختار ويبدأ.") + "</p>" +
      "</div>" +
      chatBlock();
  }

  function renderGame() {
    var room = app.room;
    if (room && app.isHost && room.started && !room.state) room.state = publicState();
    if (!room || !room.state) { app.screen = "lobby"; renderLobby(); return; }
    setPill(app.isHost ? "المضيف" : "متصل", "ok");
    var st = room.state;
    var head = '<div class="on-card"><div class="on-row" style="align-items:center">' +
      "<b>" + (GAMES[st.type] ? GAMES[st.type].name : "") + "</b>" +
      '<span class="on-tag">' + esc(app.myName || "انت") + "</span>" +
      "</div></div>";
    if (st.type === "penalties") { penRender(st); return; }
    if (st.type === "wink") { winkRender(st); return; }
    var body = st.type === "chess" ? chessView(st) : mafView(st);
    view.innerHTML = head + body + chatBlock();
  }

  function penShell() {
    return '<div class="on-card"><div class="on-row" style="align-items:center">' +
        "<b>ضربات الجزاء</b>" +
        '<span class="on-tag">' + esc(app.myName || "انت") + "</span>" +
      "</div></div>" +
      '<div class="pk">' +
        '<div class="pk-bar">' +
          '<button type="button" class="pk-sound" data-act="sound" aria-label="' + (app.muted ? "شغّل الصوت" : "اكتم الصوت") + '">' + (app.muted ? "🔇" : "🔊") + "</button>" +
          '<div class="pk-score" id="penMatch" style="direction:rtl;font-size:15px"></div>' +
          '<span style="width:44px"></span>' +
        "</div>" +
        '<div class="pk-rounds" id="penDots"></div>' +
        '<div class="pk-stage"><canvas class="pk-canvas" id="penCanvas"></canvas><div id="penFlash"></div></div>' +
        '<div class="pk-zones" id="penZones" hidden>' +
          '<button type="button" class="pk-zone" data-act="zone" data-val="left">⬅ شمال</button>' +
          '<button type="button" class="pk-zone" data-act="zone" data-val="center">النص</button>' +
          '<button type="button" class="pk-zone" data-act="zone" data-val="right">يمين ➡</button>' +
        '</div>' +
        '<div class="pk-foot">' +
          '<p class="pk-hint" id="penHint"></p>' +
          '<button type="button" class="pk-curve" id="penCurve" data-act="curve">كورة ملولبة</button>' +
        "</div>" +
      "</div>" +
      '<div class="on-card" id="penScoreCard"></div>' +
      chatBlock();
  }

  function penKey(st) { return st.round + ":" + st.turn + ":" + (st.kickSeq || 0); }
  function penSceneKey(st) { return (app.room && app.room.code || "") + ":" + (st.startedAt || 0); }

  function penResize() { if (pen && pen.engine) pen.engine.onResize(); }

  function penTeardown() {
    if (!pen) return;
    try { pen.engine.destroy(); } catch (e) {}
    if (pen.ro) { try { pen.ro.disconnect(); } catch (e) {} }
    window.removeEventListener("resize", penResize);
    window.removeEventListener("orientationchange", penResize);
    pen = null;
  }

  // البوابة: المحرك بيتعمل مرة واحدة لكل ماتش، والرندر بعده بيحدّث الكلام
  // والأرقام بس. لو أعادنا بناء الكانفس مع كل تحديث كانت الكورة هتقف كل شوية.
  function penRender(st) {
    var me = app.priv || {};
    var key = penSceneKey(st);
    var cv = document.getElementById("penCanvas");
    if (!pen || pen.scene !== key || !cv || !cv.isConnected) {
      penTeardown();
      view.innerHTML = penShell();
      pen = { scene: key, engine: null, armedKey: "", shotKey: "", resKey: "", shotSentAt: 0 };
      var canvas = document.getElementById("penCanvas");
      pen.engine = new window.Penalty3D.Online(canvas, {
        onHud: function () {},
        onShot: function (s) { penSendShot(s); }
      });
      if (window.ResizeObserver) {
        pen.ro = new ResizeObserver(function () { penResize(); });
        pen.ro.observe(canvas.parentNode);
      }
      window.addEventListener("resize", penResize);
      window.addEventListener("orientationchange", penResize);
    }
    penPatch(st, me);
    renderChatList();
  }

  function penSendShot(s) {
    var st = app.room && app.room.state;
    if (!st || st.type !== "penalties" || st.phase !== "aim") return;
    if (st.shooter !== app.meId) return;
    // ارسمها عندك على طول عشان الإحساس يبقى زي الأوفلاين، والمضيف هو اللي
    // بيحدد النتيجة ويبعتها للغرفة.
    if (pen && pen.engine) pen.engine.playShot(s);
    pen.shotKey = penKey(st);
    pen.shotSentAt = Date.now();
    if (app.isHost) penShot(app.meId, s);
    else if (app.conn && app.conn.open) {
      app.conn.send({ t: "act", a: "shoot", ax: s.ax, ay: s.ay, power: s.power, curve: s.curve });
    }
  }
  // اختيار الحارس: بيتحفظ عند المضيف، وبيبان للحارس على طول عشان يعرف
  // إن اختياره وصل. ما بيتبعتش للغرفة غير بعد التسديدة.
  function penSendZone(zone) {
    var st = app.room && app.room.state;
    if (!st || st.type !== "penalties" || st.phase !== "aim") return;
    var me = app.priv || {};
    if (me.role !== "keeper") return;
    if (zone !== "left" && zone !== "right") zone = "center";
    if (app.isHost) penPick(app.meId, { zone: zone });
    else if (app.conn && app.conn.open) app.conn.send({ t: "act", a: "pick", zone: zone });
    var zones = document.getElementById("penZones");
    if (zones) {
      var btns = zones.querySelectorAll(".pk-zone");
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle("is-on", btns[i].getAttribute("data-val") === zone);
      }
    }
    var hint = document.getElementById("penHint");
    if (hint) hint.textContent = "اخترت " + penZoneName(zone) + " — استنى التسديدة.";
  }

  function penFlashText(st, me) {
    var l = st.last;
    if (!l) return "";
    var shooter = me.role === "shooter", keeper = me.role === "keeper";
    if (l.outcome === "goal") return shooter ? "جووول!" : keeper ? "جول عليك" : "جووول لـ " + playerName(l.shooter);
    if (l.outcome === "saved") return shooter ? "تصدى عليك" : keeper ? "تصديت!" : "تصدي من " + playerName(l.keeper);
    if (l.outcome === "post") return "في القايم";
    return "برة";
  }

  function penHint(st, me) {
    if (st.phase === "end") return st.aborted ? "الماتش وقف." : "خلصت الجولات.";
    if (st.phase === "aim") {
      if (me.role === "shooter") return "اسحب بإصبعك ناحية الهدف وارمي. سحب أطول = تسديدة أقوى.";
      if (me.role === "keeper") {
        return me.pick ? "اخترت " + penZoneName(me.pick) + " — استنى التسديدة. لو جت في نفس الناحية بتتصدى." :
          "انت الحارس. اختار ناحية من التلاتة تحت: شمال، النص، أو يمين. الكورة اللي في نفس الناحية بتتصدى.";
      }
      return playerName(st.shooter) + " بيسدد قدام " + playerName(st.keeper) + "…";
    }
    if (st.phase === "fly") {
      if (me.role === "keeper") return "رميت نفسك " + penZoneName((st.keeperPick && st.keeperPick.zone) || me.pick || "center") + "…";
      return "الكورة في الطريق…";
    }
    return "الجولة الجاية بعد لحظة.";
  }

  function penScore(st) {
    var rows = st.order.map(function (id) {
      return "<tr" + (id === app.meId ? ' class="is-me"' : "") + "><td>" + esc(playerName(id)) + "</td><td>" + (st.goals[id] || 0) + "</td></tr>";
    }).join("");
    return "<h2>النتيجة</h2><table class=\"on-score\"><tr><th>اللاعب</th><th>أهداف</th></tr>" + rows + "</table>";
  }

  function penFinal(st) {
    var best = null, bestN = -1, tie = false;
    Object.keys(st.goals).forEach(function (id) {
      var n = st.goals[id];
      if (n > bestN) { bestN = n; best = id; tie = false; }
      else if (n === bestN) tie = true;
    });
    var line = st.aborted ? "الماتش وقف." :
      tie ? "تعادل — محدش كسب." : "كسب " + esc(playerName(best)) + " بـ " + bestN + " هدف.";
    var html = '<p class="pk-final-kicker">خلصت الجولات</p>' +
      '<p class="pk-final-line">' + line + "</p>";
    if (app.isHost) {
      html += '<div class="pk-final-actions">' +
        '<button type="button" class="pk-btn pk-btn-primary" data-act="again">العب تاني</button>' +
        '<button type="button" class="pk-btn" data-act="pickgame">اختار لعبة</button>' +
        '</div>';
    } else {
      html += '<p class="pk-final-kicker">استنى المضيف: يلعب تاني أو يختار لعبة تانية.</p>';
    }
    return html;
  }

  function penPatch(st, me) {
    var eng = pen.engine;

    var match = document.getElementById("penMatch");
    if (match) {
      match.innerHTML = st.phase === "end" ? "خلصت" :
        '<b style="color:#7ef0bd">' + esc(playerName(st.shooter)) + "</b>" +
        '<span style="color:rgba(255,255,255,.35);margin:0 4px">ضد</span>' +
        '<b style="color:#f4cf7a">' + esc(playerName(st.keeper)) + "</b>";
    }

    var dots = document.getElementById("penDots");
    if (dots) {
      var h = "";
      for (var i = 0; i < st.rounds; i++) {
        h += '<span class="pk-dot' + (i < st.round ? " is-done" : "") + (i === st.round - 1 ? " is-now" : "") + '"></span>';
      }
      h += '<span class="pk-round-label">' + (st.phase === "end" ? "خلصت الجولات" :
        "الجولة " + Math.min(st.round, st.rounds) + " من " + st.rounds) + "</span>";
      dots.innerHTML = h;
    }

    var hint = document.getElementById("penHint");
    if (hint) hint.textContent = penHint(st, me);

    var curveBtn = document.getElementById("penCurve");
    if (curveBtn) {
      curveBtn.classList.toggle("is-on", !!(pen.engine && pen.engine.curve));
      curveBtn.disabled = !(st.phase === "aim" && me.role === "shooter");
    }

    // زراير الحارس: تلات مناطق، بيختار واحدة قبل التسديدة
    var zones = document.getElementById("penZones");
    if (zones) {
      var isKeeper = me.role === "keeper";
      zones.hidden = !isKeeper || st.phase === "end";
      var picked = me.pick || null;
      var zbtns = zones.querySelectorAll(".pk-zone");
      for (var zi = 0; zi < zbtns.length; zi++) {
        var zval = zbtns[zi].getAttribute("data-val");
        zbtns[zi].classList.toggle("is-on", isKeeper && picked === zval);
        zbtns[zi].disabled = !(isKeeper && st.phase === "aim");
      }
    }

    var card = document.getElementById("penScoreCard");
    if (card) card.innerHTML = penScore(st);

    var flash = document.getElementById("penFlash");
    if (flash) {
      if (st.phase === "result" && st.last) {
        flash.className = "pk-flash pk-flash-" + st.last.outcome;
        flash.innerHTML = '<span class="pk-flash-text">' + esc(penFlashText(st, me)) + "</span>";
      } else if (st.phase === "end") {
        flash.className = "pk-final";
        flash.innerHTML = penFinal(st);
      } else if (flash.className || flash.innerHTML) {
        flash.className = "";
        flash.innerHTML = "";
      }
    }

    var key = penKey(st);
    if (st.phase === "aim") {
      var stale = eng.ophase !== "aim" && pen.shotSentAt && Date.now() - pen.shotSentAt > 3000;
      if (pen.armedKey !== key || stale) {
        pen.armedKey = key; pen.shotKey = ""; pen.resKey = ""; pen.shotSentAt = 0;
        eng.arm(me.role === "shooter", me.role === "keeper");
      }
    } else if (st.phase === "fly") {
      if (st.kick && pen.shotKey !== key) { pen.shotKey = key; eng.playShot(st.kick); }
      if (st.dive) eng.setDive(st.dive.x, st.dive.y);
    } else if (st.phase === "result" && st.last) {
      if (pen.resKey !== key) {
        pen.resKey = key;
        eng.pinKeeper(st.last.kx, st.last.ky);
        eng.showResult(st.last.outcome);
      }
    }
  }

  function chessView(st) {
    var me = app.priv || {};
    var state = E.fromFEN(st.fen);
    var flip = me.color === "b";
    var status = E.status(state);
    var kingSq = status.check ? E.kingSquare(state.board, state.turn) : -1;
    var moves = [];
    if (!st.status && me.color && me.color === state.turn) moves = E.legalMoves(state, state.turn);
    var html = '<div class="on-card">';
    var turnName = state.turn === "w" ? "الأبيض" : "الأسود";
    var label = st.status ? "خلصت اللعبة" : "دور " + turnName;
    label += me.color ? " — انت " + (me.color === "w" ? "الأبيض" : "الأسود") : " — بتتفرج";
    html += '<div class="on-center"><b>' + label + "</b></div>";
    if (status.check && !st.status) html += '<div class="on-center" style="color:#ffb4a8">كش!</div>';
    if (st.status) {
      html += '<div class="on-result is-goal">' +
        (st.status.result === "checkmate" ? "كش مات — " + (st.status.winner === "w" ? "الأبيض" : "الأسود") + " كسب" : st.status.result === "stalemate" ? "تعادل — مفيش نقلات" : st.status.result === "aborted" ? "اللعبة اتوقفت — اللاعب التاني خرج" : "تعادل") + "</div>";
      if (app.isHost) {
        html += '<div class="on-row"><button class="on-btn on-btn-primary" data-act="again">العب تاني</button>' +
          '<button class="on-btn" data-act="pickgame">اختار لعبة</button></div>';
      } else {
        html += '<p class="on-center on-note">استنى المضيف: يلعب تاني أو يختار لعبة تانية.</p>';
      }
    }
    var GLYPH = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟" };
    var boardHtml = '<div class="on-board" id="board">';
    for (var vr = 0; vr < 8; vr++) {
      for (var vf = 0; vf < 8; vf++) {
        var f = flip ? 7 - vf : vf;
        var r = flip ? vr : 7 - vr;
        var sq = E.sqOf(f, r);
        var piece = state.board[sq];
        var light = (f + r) % 2 === 1;
        var cls = "on-sq " + (light ? "is-light" : "is-dark");
        if (sq === app.chessSel) cls += " is-sel";
        if (st.last && (st.last.from === sq || st.last.to === sq)) cls += " is-last";
        if (sq === kingSq) cls += " is-check";
        var isTarget = false;
        if (app.chessSel != null) {
          for (var i = 0; i < moves.length; i++) if (moves[i].from === app.chessSel && moves[i].to === sq) isTarget = true;
        }
        if (isTarget) cls += piece !== "." ? " is-cap" : " is-move";
        var color = piece === "." ? "" : (E.colorOf(piece) === "w" ? "color:#f7fafd" : "color:#0d141d");
        boardHtml += '<div class="' + cls + '" data-act="sq" data-val="' + sq + '" style="' + color + '">' +
          (piece === "." ? "" : GLYPH[piece.toUpperCase()]) + "</div>";
      }
    }
    boardHtml += "</div>";
    return html + boardHtml + "</div>";
  }

  function mafView(st) {
    var me = app.priv || {};
    var html = '<div class="on-card">';
    var phaseLabel = st.winner ? "خلصت" : st.phase === "night" ? "ليل " + st.day : st.phase === "vote" ? "تصويت" : "نهار " + st.day;
    html += '<div class="on-center"><b>' + phaseLabel + "</b></div>";
    if (me.role) {
      html += '<div class="on-center"><span class="on-tag ' + (me.role === "killer" ? "is-killer" : "is-citizen") + '">' +
        (me.role === "killer" ? "انت القاتل 🔪" : "انت مدني") + "</span>" +
        (me.alive ? "" : ' <span class="on-tag">خرجت من اللعبة</span>') + "</div>";
    }
    if (st.winner) {
      html += '<div class="on-result is-goal">' + (st.winner === "killers" ? "القاتل كسب" : "المدنيين كسبوا") + "</div>";
      if (app.isHost) {
        html += '<div class="on-row"><button class="on-btn on-btn-primary" data-act="again">العب تاني</button>' +
          '<button class="on-btn" data-act="pickgame">اختار لعبة</button></div>';
      } else {
        html += '<p class="on-center on-note">استنى المضيف: يلعب تاني أو يختار لعبة تانية.</p>';
      }
    } else if (st.phase === "night") {
      if (me.role === "killer" && me.alive) {
        html += '<p class="on-center on-note">اختار ضحيتك الليلة.</p><div class="on-targets">';
        st.alive.forEach(function (id) {
          if (id === app.meId) return;
          html += '<button class="on-target' + (me.myPick === id ? " is-picked" : "") + '" data-act="kill" data-val="' + esc(id) + '">' + esc(playerName(id)) + "</button>";
        });
        html += "</div>";
        if (me.myPick) html += '<p class="on-center on-note">اخترت ' + esc(playerName(me.myPick)) + " — مستنيين باقي القتلة.</p>";
      } else {
        html += '<p class="on-center on-note">القاتل بيختار ضحيته…</p>';
      }
    } else if (st.phase === "day") {
      html += '<p class="on-center on-note">' + (st.victim ? "الصبح: " + esc(playerName(st.victim)) + " اتقتل." : "الصبح جه.") + " اتكلموا في الشات وقرروا مين المشتبه فيه.</p>";
      if (app.isHost) html += '<button class="on-btn on-btn-blue" data-act="tovote">ابدأ التصويت</button>';
    } else if (st.phase === "vote") {
      if (me.alive) {
        html += '<p class="on-center on-note">صوّت لمين تشيله من اللعبة.</p><div class="on-targets">';
        st.alive.forEach(function (id) {
          if (id === app.meId) return;
          html += '<button class="on-target' + (me.myVote === id ? " is-picked" : "") + '" data-act="vote" data-val="' + esc(id) + '">' + esc(playerName(id)) + "</button>";
        });
        html += "</div>";
        if (me.myVote) html += '<p class="on-center on-note">صوّتت لـ ' + esc(playerName(me.myVote)) + " — مستنيين الباقي (" + st.votesIn + "/" + st.alive.length + ")</p>";
      } else {
        html += '<p class="on-center on-note">انت خارج اللعبة — بتتفرج على التصويت (' + st.votesIn + "/" + st.alive.length + ")</p>";
      }
    }
    html += "</div>";
    html += '<div class="on-card"><h2>اللاعبين</h2><div class="on-players">';
    st.alive.forEach(function (id) {
      html += '<div class="on-player"><span class="dot"></span><span>' + esc(playerName(id)) + "</span>" + (id === app.meId ? "<small>انت</small>" : "") + "</div>";
    });
    html += "</div></div>";
    if (st.log && st.log.length) {
      html += '<div class="on-card"><h2>اللي حصل</h2><div class="on-chat-list">';
      st.log.slice().reverse().forEach(function (t) { html += '<div class="on-msg is-sys">' + esc(t) + "</div>"; });
      html += "</div></div>";
    }
    return html;
  }

  function handleAction(act, val) {
    if (app.dead && act !== "home" && act !== "netcheck") { showBanner("الاتصال قطع — ارجع للرئيسية، أو استنى بنحاول نرجع لوحدنا."); return; }
    if (act === "tab") { app.tab = val === "join" ? "join" : "create"; render(); return; }
    if (act === "create") return createRoom();
    if (act === "enterroom") { app.screen = "lobby"; hideBanner(); render(); return; }
    if (act === "nearjoin") return joinRoom(val);
    if (act === "netcheck") { netCheck.at = 0; probeNet(); render(); return; }
    if (act === "relay") {
      try { localStorage.setItem("lamh-relay", FORCE_RELAY ? "0" : "1"); } catch (e) {}
      location.reload();
      return;
    }
    if (act === "join") return joinRoom(draft("codeInput", ""));
    if (act === "copycode") return copyText(app.room.code, "الكود اتنسخ");
    if (act === "copylink") return copyText(location.origin + location.pathname + "#room=" + app.room.code, "اللينك اتنسخ");
    // دوس على اللعبة في غرفة الانتظار = تبدأ على طول. الأول كان بيختارها بس
    // ويسيبها معلّقة على زرار «ابدأ»، والناس كانت بتدوس على اللعبة وتستنى
    // ومفيش حاجة بتحصل.
    if (act === "pick") {
      if (!app.isHost || !app.room) return;
      app.room.game = val;
      pushRoom();
      startGame(val);
      return;
    }
    if (act === "start") return startGame(app.room.game);
    if (act === "again") return playAgain();
    if (act === "pickgame") return restart();
    if (act === "home") return leaveRoom();
    if (act === "zone") return penSendZone(val);
    if (act === "curve") {
      if (pen && pen.engine && app.room && app.room.state) {
        pen.engine.setCurve(!pen.engine.curve);
        penPatch(app.room.state, app.priv || {});
      }
      return;
    }
    if (act === "sound") {
      app.muted = !app.muted;
      var snd = window.Penalty3D && window.Penalty3D.sound;
      if (snd) {
        snd.setMuted(app.muted);
        if (!app.muted) { snd.unlock(); snd.startCrowd(); }
      }
      var btn = document.querySelector('[data-act="sound"]');
      if (btn) { btn.textContent = app.muted ? "🔇" : "🔊"; btn.setAttribute("aria-label", app.muted ? "شغّل الصوت" : "اكتم الصوت"); }
      return;
    }
    if (act === "sq") return onSquare(parseInt(val, 10));
    if (act === "kill" || act === "vote") {
      if (app.isHost) mafAction(app.meId, { target: val });
      else if (app.conn && app.conn.open) app.conn.send({ t: "act", target: val });
      return;
    }
    if (act === "tovote") {
      if (!app.isHost) return;
      app.g.phase = "vote";
      app.g.votes = {};
      mafLog("التصويت بدأ.");
      pushRoom();
      return;
    }
  }

  function copyText(text, okMsg) {
    var done = function () { addChat(okMsg, "", true); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); done(); } catch (e) {}
    ta.remove();
  }

  function onSquare(sq) {
    var st = app.room && app.room.state;
    if (!st || st.type !== "chess" || st.status) return;
    var me = app.priv || {};
    var state = E.fromFEN(st.fen);
    if (!me.color || me.color !== state.turn) return;
    if (app.chessSel == null) {
      if (state.board[sq] !== "." && E.colorOf(state.board[sq]) === me.color) { app.chessSel = sq; render(); }
      return;
    }
    if (sq === app.chessSel) { app.chessSel = null; render(); return; }
    var moves = E.legalMoves(state, state.turn).filter(function (m) { return m.from === app.chessSel && m.to === sq; });
    if (!moves.length) {
      if (state.board[sq] !== "." && E.colorOf(state.board[sq]) === me.color) app.chessSel = sq;
      else app.chessSel = null;
      render();
      return;
    }
    var promo = moves.length > 1 && moves[0].promo ? "Q" : null;
    var from = app.chessSel;
    app.chessSel = null;
    if (app.isHost) chessAction(app.meId, { from: from, to: sq, promo: promo });
    else if (app.conn && app.conn.open) app.conn.send({ t: "act", from: from, to: sq, promo: promo });
  }

  view.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-act]");
    if (!el || el.disabled) return;
    ev.preventDefault();
    handleAction(el.getAttribute("data-act"), el.getAttribute("data-val"));
  });
  view.addEventListener("submit", function (ev) {
    if (ev.target && ev.target.id === "chatForm") {
      ev.preventDefault();
      var input = document.getElementById("chatInput");
      var text = (input ? input.value : "").trim().slice(0, 200);
      app.chatDraft = "";
      if (text) sendChat(text);
      if (input) input.value = "";
    }
  });
  view.addEventListener("input", function (ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === "chatInput") { app.chatDraft = t.value; return; }
    if (t.id === "nameInput" || t.id === "codeInput" || t.id === "roomNameInput") app.drafts[t.id] = t.value;
  });
  leaveBtn.addEventListener("click", leaveRoom);
  // قفل التاب أو الخروج من الصفحة عند المضيف = قفل الغرفة للكل.
  window.addEventListener("pagehide", function () {
    if (!app.isHost || !app.room) return;
    try { broadcast({ t: "closed", msg: "المضيف قفل الغرفة." }); } catch (e) {}
  });
  window.addEventListener("beforeunload", function () {
    try { if (app.peer) app.peer.destroy(); } catch (e) {}
  });

  // نبضة كل ٤ ثواني على كل اتصال: بتحفظ مسار الشبكة مفتوح (NAT والتورن
  // بيقفلوا المسار اللي مافيهوش كلام لمدة)، وبتقولنا بدري لو الاتصال مات
  // بدل ما اللعبة تقف من غير سبب ظاهر.
  setInterval(function () {
    var now = Date.now();
    if (app.isHost) {
      Object.keys(app.conns).forEach(function (id) {
        var c = app.conns[id];
        if (!c || !c.open) return;
        try { c.send({ t: "ping" }); } catch (e) {}
        if (c.__rx && now - c.__rx > DEAD_MS) { try { c.close(); } catch (e) {} }
      });
    } else if (app.conn && app.conn.open) {
      try { app.conn.send({ t: "ping" }); } catch (e) {}
      if (app.conn.__rx && now - app.conn.__rx > DEAD_MS) { try { app.conn.close(); } catch (e) {} }
    }
  }, PING_MS);

  window.addEventListener("online", function () { setPill(app.code ? "بنرجع…" : "مش متصل", "bad"); kick(); });
  window.addEventListener("focus", function () { kick(); });
  window.addEventListener("pageshow", function () { kick(); });

  render();
  window.__online = { app: app, create: createRoom, join: joinRoom, start: startGame, action: handleAction, sendChat: sendChat, probe: probeNet, net: netCheck, ice: ICE, pen: function () { return pen; } };
  setTimeout(probeNet, 1200);
})();
