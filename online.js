/* online.js — لمه أونلاين: غرف بكود + شات + 3 ألعاب (WebRTC peer-to-peer) */
(function () {
  "use strict";
  var E = window.ChessEngine;
  var view = document.getElementById("view");
  var banner = document.getElementById("banner");
  var pill = document.getElementById("netPill");
  var leaveBtn = document.getElementById("leaveBtn");

  var ICE = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
      { urls: "turn:openrelay.metered.ca:80", username: "openrelayproject", credential: "openrelayproject" },
      { urls: "turn:openrelay.metered.ca:443", username: "openrelayproject", credential: "openrelayproject" },
      { urls: "turn:openrelay.metered.ca:443?transport=tcp", username: "openrelayproject", credential: "openrelayproject" }
    ]
  };
  var PREFIX = "lamh-arcade-";
  var ZONES = ["فوق يمين", "فوق شمال", "النص", "تحت يمين", "تحت شمال"];
  var GAMES = {
    penalties: { name: "ضربات الجزاء", icon: "⚽", line: "٢ لـ١٠ لاعبين — اللي بيسدد واللي بيحرس والباقي بيتفرج" },
    chess: { name: "شطرنج", icon: "♟", line: "لاعبين — والباقي بيتفرج" },
    mafia: { name: "القاتل", icon: "🔪", line: "٣ لاعبين وأكتر — ليل ونهار وتصويت" }
  };

  var app = {
    peer: null, conn: null, conns: {}, isHost: false, code: "",
    meId: "", myName: "", room: null, priv: null, g: null,
    chat: [], screen: "home", dead: false, chatDraft: "", chessSel: null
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
      app.conn.send({ t: "chat", text: text });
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
      code: app.room.code, hostId: app.room.hostId, game: app.room.game,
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
    var pub = publicRoom();
    Object.keys(app.conns).forEach(function (id) {
      var c = app.conns[id];
      if (c && c.open) { try { c.send({ t: "room", room: pub, me: privateFor(id) }); } catch (e) {} }
    });
    app.priv = privateFor(app.meId);
    render();
  }

  // A weak link drops the signalling socket long before the game notices.
  // Try to bring it back a few times and say so on screen.
  function watchPeer(peer) {
    var lost = false;
    peer.on("disconnected", function () {
      lost = true;
      setPill("الشبكة ضعيفة — بنحاول نرجع…", "bad");
      var tries = 0;
      (function again() {
        if (!peer || peer.destroyed) return;
        tries++;
        try { peer.reconnect(); } catch (e) {}
        setTimeout(function () {
          if (peer.open) return;
          if (tries < 4) again();
          else {
            setPill("الاتصال قطع", "bad");
            showBanner("الشبكة قطعت ومش قادرين نرجّع الاتصال. اللعبة اللي في إيدك شغالة، بس مش هتوصل للباقي. اقفل الصفحة وافتحها تاني.");
          }
        }, 1200 * tries);
      })();
    });
    peer.on("open", function () {
      if (!lost) return;
      lost = false;
      setPill("رجع الاتصال", "ok");
      hideBanner();
    });
  }

  function createRoom() {
    hideBanner();
    var name = (document.getElementById("nameInput") || {}).value || app.myName || "المضيف";
    setName(String(name).trim() || "المضيف");
    var code = randomCode(5);
    app.code = code;
    setPill("بيفتح الغرفة…");
    try {
      app.peer = new Peer(PREFIX + code, { config: ICE });
    } catch (e) {
      showBanner("المتصفح مش قادر يفتح اتصال. جرّب متصفح تاني.");
      return;
    }
    app.peer.on("open", function (id) {
      app.isHost = true;
      app.meId = id;
      app.dead = false;
      app.room = { code: code, hostId: id, game: null, started: false, players: [{ id: id, name: app.myName, host: true, connected: true }] };
      app.screen = "lobby";
      setPill("المضيف", "ok");
      render();
    });
    app.peer.on("error", function (err) {
      if (err && err.type === "unavailable-id") {
        showBanner("الكود اتحجز، بجرّب كود تاني…");
        try { app.peer.destroy(); } catch (e) {}
        setTimeout(createRoom, 400);
      } else if (err && (err.type === "network" || err.type === "server-error" || err.type === "socket-error")) {
        showBanner("مش قادر أوصل لسيرفر الغرف المجاني. جرّب تاني بعد شوية أو من شبكة تانية.");
        setPill("فشل الاتصال", "bad");
      }
    });
    app.peer.on("connection", function (conn) { hostAccept(conn); });
    watchPeer(app.peer);
  }

  function hostAccept(conn) {
    conn.on("data", function (msg) {
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "join") {
        if (app.room.started) { conn.send({ t: "err", msg: "اللعبة بدأت خلاص، استنى الجولة الجاية." }); setTimeout(function () { conn.close(); }, 500); return; }
        if (app.room.players.length >= 10) { conn.send({ t: "err", msg: "الغرفة مليانة (١٠ لاعبين)." }); setTimeout(function () { conn.close(); }, 500); return; }
        var nm = String(msg.name || "لاعب").slice(0, 18);
        var existing = app.room.players.filter(function (p) { return p.id === conn.peer; })[0];
        if (!existing) app.room.players.push({ id: conn.peer, name: nm, host: false, connected: true });
        else { existing.name = nm; existing.connected = true; }
        app.conns[conn.peer] = conn;
        conn.send({ t: "welcome", you: conn.peer, room: publicRoom() });
        addChat(nm + " دخل الغرفة", "", true);
        broadcast({ t: "chat", sys: true, text: nm + " دخل الغرفة" });
        pushRoom();
      } else if (msg.t === "chat") {
        var text = String(msg.text || "").slice(0, 200);
        var me = app.room.players.filter(function (p) { return p.id === conn.peer; })[0];
        var nm2 = me ? me.name : "لاعب";
        if (text) {
          addChat(nm2, text);
          broadcast({ t: "chat", name: nm2, text: text });
        }
      } else if (msg.t === "act") {
        hostOnAction(conn.peer, msg);
      }
    });
    conn.on("close", function () {
      delete app.conns[conn.peer];
      var p = app.room.players.filter(function (x) { return x.id === conn.peer; })[0];
      if (p) {
        p.connected = false;
        addChat(p.name + " خرج من الغرفة", "", true);
        broadcast({ t: "chat", sys: true, text: p.name + " خرج من الغرفة" });
      }
      if (app.g) onPlayerGone(conn.peer);
      pushRoom();
    });
    conn.on("error", function () {});
  }

  function joinRoom(code) {
    hideBanner();
    var name = (document.getElementById("nameInput") || {}).value || app.myName || "لاعب";
    setName(String(name).trim() || "لاعب");
    code = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (code.length < 4) { showBanner("اكتب كود الغرفة صح (٥ حروف/أرقام)."); return; }
    app.code = code;
    setPill("بيدور على الغرفة…");
    app.peer = new Peer(null, { config: ICE });
    app.peer.on("open", function () {
      var conn = app.peer.connect(PREFIX + code, { reliable: true });
      app.conn = conn;
      conn.on("open", function () {
        setPill("متصل", "ok");
        conn.send({ t: "join", name: app.myName || "لاعب" });
      });
      conn.on("data", guestOnData);
      conn.on("close", function () {
        if (app.dead) return;
        app.dead = true;
        setPill("الشبكة ضعيفة — بنحاول نرجع…", "bad");
        showBanner("الاتصال قطع. بنحاول نرجع الغرفة…");
        render();
        retryJoin(1);
      });
    });
    watchPeer(app.peer);
    app.peer.on("error", function (err) {
      if (err && err.type === "peer-unavailable") {
        setPill("مفيش غرفة", "bad");
        showBanner("مفيش غرفة بالكود ده. اتأكد من الكود، وإن صاحبك فاتح الصفحة وسايبها مفتوحة.");
      } else if (err && (err.type === "network" || err.type === "server-error" || err.type === "socket-error")) {
        setPill("فشل الاتصال", "bad");
        showBanner("مش قادر أوصل لسيرفر الغرف المجاني. جرّب تاني بعد شوية.");
      }
    });
  }

  function retryJoin(attempt) {
    if (!app.peer || app.peer.destroyed) return;
    if (attempt > 2) {
      app.dead = true;
      setPill("الاتصال قطع", "bad");
      showBanner("الاتصال قطع. المضيف قفل الغرفة أو الشبكة فصلت. ارجع للرئيسية وجرّب تاني.");
      render();
      return;
    }
    setTimeout(function () {
      if (!app.peer || app.peer.destroyed) return;
      var conn = app.peer.connect(PREFIX + app.code, { reliable: true });
      app.conn = conn;
      conn.on("open", function () {
        app.dead = false;
        setPill("متصل", "ok");
        hideBanner();
        conn.send({ t: "join", name: app.myName || "لاعب" });
        render();
      });
      conn.on("data", guestOnData);
      conn.on("close", function () {
        if (app.dead) retryJoin(attempt + 1);
      });
    }, 800 * attempt);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible") return;
    if (app.isHost || !app.peer || app.peer.destroyed || !app.code) return;
    if (app.conn && app.conn.open) return;
    app.dead = true;
    retryJoin(1);
  });

  function guestOnData(msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.t === "welcome") {
      app.meId = msg.you;
      app.room = msg.room;
      app.screen = msg.room.started ? "game" : "lobby";
      hideBanner();
      render();
    } else if (msg.t === "room") {
      app.room = msg.room;
      app.priv = msg.me;
      app.screen = msg.room.started ? "game" : "lobby";
      render();
    } else if (msg.t === "chat") {
      addChat(msg.name || "", msg.text || "", msg.sys);
    } else if (msg.t === "err") {
      showBanner(msg.msg || "حصلت مشكلة.");
    }
  }

  function leaveRoom() {
    try {
      if (app.isHost) broadcast({ t: "err", msg: "المضيف خرج من الغرفة." });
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
      if (p.order.length < 2) { p.phase = "end"; p.aborted = true; }
      else if (p.shooter === id || p.keeper === id) { p.turn++; penNext(); }
    } else if (app.g.type === "mafia") {
      app.g.alive = app.g.alive.filter(function (x) { return x !== id; });
      if (app.g.phase === "night" && app.g.roles[id] === "killer") mafCheckWin();
    }
  }

  function hostOnAction(pid, msg) {
    if (!app.room || !app.room.started || !app.g) return;
    if (app.g.type === "penalties") penAction(pid, msg);
    else if (app.g.type === "chess") chessAction(pid, msg);
    else if (app.g.type === "mafia") mafAction(pid, msg);
  }

  function publicState() {
    if (!app.g) return null;
    if (app.g.type === "penalties") return penPublic();
    if (app.g.type === "chess") return chessPublic();
    if (app.g.type === "mafia") return mafPublic();
    return null;
  }
  function privateFor(id) {
    if (!app.g) return null;
    if (app.g.type === "penalties") return penPriv(id);
    if (app.g.type === "chess") return chessPriv(id);
    if (app.g.type === "mafia") return mafPriv(id);
    return null;
  }

  function startGame(game) {
    if (!app.isHost || !game) return;
    var ids = app.room.players.filter(function (p) { return p.connected; }).map(function (p) { return p.id; });
    if (game === "penalties" && ids.length < 2) { showBanner("ضربات الجزاء محتاجة لاعبين على الأقل."); return; }
    if (game === "chess" && ids.length < 2) { showBanner("الشطرنج محتاج لاعبين."); return; }
    if (game === "mafia" && ids.length < 3) { showBanner("القاتل محتاج ٣ لاعبين على الأقل."); return; }
    hideBanner();
    app.room.game = game;
    app.room.started = true;
    if (game === "penalties") penInit(ids);
    else if (game === "chess") chessInit(ids);
    else mafInit(ids);
    app.screen = "game";
    pushRoom();
  }

  function restart() {
    if (!app.isHost) return;
    app.room.started = false;
(function () {
  "use strict";
  var E = window.ChessEngine;
  var view = document.getElementById("view");
  var banner = document.getElementById("banner");
  var pill = document.getElementById("netPill");
  var leaveBtn = document.getElementById("leaveBtn");

  var ICE = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
      { urls: "turn:openrelay.metered.ca:80", username: "openrelayproject", credential: "openrelayproject" },
      { urls: "turn:openrelay.metered.ca:443", username: "openrelayproject", credential: "openrelayproject" },
      { urls: "turn:openrelay.metered.ca:443?transport=tcp", username: "openrelayproject", credential: "openrelayproject" }
    ]
  };
  var PREFIX = "lamh-arcade-";
  var ZONES = ["فوق يمين", "فوق شمال", "النص", "تحت يمين", "تحت شمال"];
  var GAMES = {
    penalties: { name: "ضربات الجزاء", icon: "⚽", line: "٢ لـ١٠ لاعبين — اللي بيسدد واللي بيحرس والباقي بيتفرج" },
    chess: { name: "شطرنج", icon: "♟", line: "لاعبين — والباقي بيتفرج" },
    mafia: { name: "القاتل", icon: "🔪", line: "٣ لاعبين وأكتر — ليل ونهار وتصويت" }
  };

  var app = {
    peer: null, conn: null, conns: {}, isHost: false, code: "",
    meId: "", myName: "", room: null, priv: null, g: null,
    chat: [], screen: "home", dead: false, chatDraft: "", chessSel: null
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
      app.conn.send({ t: "chat", text: text });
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
      code: app.room.code, hostId: app.room.hostId, game: app.room.game,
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
    render();
  }

  // A weak link drops the signalling socket long before the game notices.
  // Try to bring it back a few times and say so on screen.
  function watchPeer(peer) {
    var lost = false;
    peer.on("disconnected", function () {
      lost = true;
      setPill("الشبكة ضعيفة — بنحاول نرجع…", "bad");
      var tries = 0;
      (function again() {
        if (!peer || peer.destroyed) return;
        tries++;
        try { peer.reconnect(); } catch (e) {}
        setTimeout(function () {
          if (peer.open) return;
          if (tries < 4) again();
          else {
            setPill("الاتصال قطع", "bad");
            showBanner("الشبكة قطعت ومش قادرين نرجّع الاتصال. اللعبة اللي في إيدك شغالة، بس مش هتوصل للباقي. اقفل الصفحة وافتحها تاني.");
          }
        }, 1200 * tries);
      })();
    });
    peer.on("open", function () {
      if (!lost) return;
      lost = false;
      setPill("رجع الاتصال", "ok");
      hideBanner();
    });
  }

  function createRoom() {
    hideBanner();
    var name = (document.getElementById("nameInput") || {}).value || app.myName || "المضيف";
    setName(String(name).trim() || "المضيف");
    var code = randomCode(5);
    app.code = code;
    setPill("بيفتح الغرفة…");
    try {
      app.peer = new Peer(PREFIX + code, { config: ICE });
    } catch (e) {
      showBanner("المتصفح مش قادر يفتح اتصال. جرّب متصفح تاني.");
      return;
    }
    app.peer.on("open", function (id) {
      app.isHost = true;
      app.meId = id;
      app.dead = false;
      app.room = { code: code, hostId: id, game: null, started: false, players: [{ id: id, name: app.myName, host: true, connected: true }] };
      app.screen = "lobby";
      setPill("المضيف", "ok");
      render();
    });
    app.peer.on("error", function (err) {
      if (err && err.type === "unavailable-id") {
        showBanner("الكود اتحجز، بجرّب كود تاني…");
        try { app.peer.destroy(); } catch (e) {}
        setTimeout(createRoom, 400);
      } else if (err && (err.type === "network" || err.type === "server-error" || err.type === "socket-error")) {
        showBanner("مش قادر أوصل لسيرفر الغرف المجاني. جرّب تاني بعد شوية أو من شبكة تانية.");
        setPill("فشل الاتصال", "bad");
      }
    });
    app.peer.on("connection", function (conn) { hostAccept(conn); });
    watchPeer(app.peer);
  }

  function hostAccept(conn) {
    conn.on("data", function (msg) {
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "join") {
        if (app.room.started) { conn.send({ t: "err", msg: "اللعبة بدأت خلاص، استنى الجولة الجاية." }); setTimeout(function () { conn.close(); }, 500); return; }
        if (app.room.players.length >= 10) { conn.send({ t: "err", msg: "الغرفة مليانة (١٠ لاعبين)." }); setTimeout(function () { conn.close(); }, 500); return; }
        var nm = String(msg.name || "لاعب").slice(0, 18);
        var existing = app.room.players.filter(function (p) { return p.id === conn.peer; })[0];
        if (!existing) app.room.players.push({ id: conn.peer, name: nm, host: false, connected: true });
        else { existing.name = nm; existing.connected = true; }
        app.conns[conn.peer] = conn;
        conn.send({ t: "welcome", you: conn.peer, room: publicRoom() });
        addChat(nm + " دخل الغرفة", "", true);
        broadcast({ t: "chat", sys: true, text: nm + " دخل الغرفة" });
        pushRoom();
      } else if (msg.t === "chat") {
        var text = String(msg.text || "").slice(0, 200);
        var me = app.room.players.filter(function (p) { return p.id === conn.peer; })[0];
        var nm2 = me ? me.name : "لاعب";
        if (text) {
          addChat(nm2, text);
          broadcast({ t: "chat", name: nm2, text: text });
        }
      } else if (msg.t === "act") {
        hostOnAction(conn.peer, msg);
      }
    });
    conn.on("close", function () {
      delete app.conns[conn.peer];
      var p = app.room.players.filter(function (x) { return x.id === conn.peer; })[0];
      if (p) {
        p.connected = false;
        addChat(p.name + " خرج من الغرفة", "", true);
        broadcast({ t: "chat", sys: true, text: p.name + " خرج من الغرفة" });
      }
      if (app.g) onPlayerGone(conn.peer);
      pushRoom();
    });
    conn.on("error", function () {});
  }

  function joinRoom(code) {
    hideBanner();
    var name = (document.getElementById("nameInput") || {}).value || app.myName || "لاعب";
    setName(String(name).trim() || "لاعب");
    code = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (code.length < 4) { showBanner("اكتب كود الغرفة صح (٥ حروف/أرقام)."); return; }
    app.code = code;
    setPill("بيدور على الغرفة…");
    app.peer = new Peer(null, { config: ICE });
    app.peer.on("open", function () {
      var conn = app.peer.connect(PREFIX + code, { reliable: true });
      app.conn = conn;
      conn.on("open", function () {
        setPill("متصل", "ok");
        conn.send({ t: "join", name: app.myName || "لاعب" });
      });
      conn.on("data", guestOnData);
      conn.on("close", function () {
        if (app.dead) return;
        app.dead = true;
        setPill("الشبكة ضعيفة — بنحاول نرجع…", "bad");
        showBanner("الاتصال قطع. بنحاول نرجع الغرفة…");
        render();
        retryJoin(1);
      });
    });
    watchPeer(app.peer);
    app.peer.on("error", function (err) {
      if (err && err.type === "peer-unavailable") {
        setPill("مفيش غرفة", "bad");
        showBanner("مفيش غرفة بالكود ده. اتأكد من الكود، وإن صاحبك فاتح الصفحة وسايبها مفتوحة.");
      } else if (err && (err.type === "network" || err.type === "server-error" || err.type === "socket-error")) {
        setPill("فشل الاتصال", "bad");
        showBanner("مش قادر أوصل لسيرفر الغرف المجاني. جرّب تاني بعد شوية.");
      }
    });
  }

  function retryJoin(attempt) {
    if (!app.peer || app.peer.destroyed) return;
    if (attempt > 2) {
      app.dead = true;
      setPill("الاتصال قطع", "bad");
      showBanner("الاتصال قطع. المضيف قفل الغرفة أو الشبكة فصلت. ارجع للرئيسية وجرّب تاني.");
      render();
      return;
    }
    setTimeout(function () {
      if (!app.peer || app.peer.destroyed) return;
      var conn = app.peer.connect(PREFIX + app.code, { reliable: true });
      app.conn = conn;
      conn.on("open", function () {
        app.dead = false;
        setPill("متصل", "ok");
        hideBanner();
        conn.send({ t: "join", name: app.myName || "لاعب" });
        render();
      });
      conn.on("data", guestOnData);
      conn.on("close", function () {
        if (app.dead) retryJoin(attempt + 1);
      });
    }, 800 * attempt);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible") return;
    if (app.isHost || !app.peer || app.peer.destroyed || !app.code) return;
    if (app.conn && app.conn.open) return;
    app.dead = true;
    retryJoin(1);
  });

  function guestOnData(msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.t === "welcome") {
      app.meId = msg.you;
      app.room = msg.room;
      app.screen = msg.room.started ? "game" : "lobby";
      hideBanner();
      render();
    } else if (msg.t === "room") {
      app.room = msg.room;
      app.priv = msg.me;
      app.screen = msg.room.started ? "game" : "lobby";
      render();
    } else if (msg.t === "chat") {
      addChat(msg.name || "", msg.text || "", msg.sys);
    } else if (msg.t === "err") {
      showBanner(msg.msg || "حصلت مشكلة.");
    }
  }

  function leaveRoom() {
    try {
      if (app.isHost) broadcast({ t: "err", msg: "المضيف خرج من الغرفة." });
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
      if (p.order.length < 2) { p.phase = "end"; p.aborted = true; }
      else if (p.shooter === id || p.keeper === id) { p.turn++; penNext(); }
    } else if (app.g.type === "mafia") {
      app.g.alive = app.g.alive.filter(function (x) { return x !== id; });
      if (app.g.phase === "night" && app.g.roles[id] === "killer") mafCheckWin();
    }
  }

  function hostOnAction(pid, msg) {
    if (!app.room || !app.room.started || !app.g) return;
    if (app.g.type === "penalties") penAction(pid, msg);
    else if (app.g.type === "chess") chessAction(pid, msg);
    else if (app.g.type === "mafia") mafAction(pid, msg);
  }

  function publicState() {
    if (!app.g) return null;
    if (app.g.type === "penalties") return penPublic();
    if (app.g.type === "chess") return chessPublic();
    if (app.g.type === "mafia") return mafPublic();
    return null;
  }
  function privateFor(id) {
    if (!app.g) return null;
    if (app.g.type === "penalties") return penPriv(id);
    if (app.g.type === "chess") return chessPriv(id);
    if (app.g.type === "mafia") return mafPriv(id);
    return null;
  }

  function startGame(game) {
    if (!app.isHost || !game) return;
    var ids = app.room.players.filter(function (p) { return p.connected; }).map(function (p) { return p.id; });
    if (game === "penalties" && ids.length < 2) { showBanner("ضربات الجزاء محتاجة لاعبين على الأقل."); return; }
    if (game === "chess" && ids.length < 2) { showBanner("الشطرنج محتاج لاعبين."); return; }
    if (game === "mafia" && ids.length < 3) { showBanner("القاتل محتاج ٣ لاعبين على الأقل."); return; }
    hideBanner();
    app.room.game = game;
    app.room.started = true;
    if (game === "penalties") penInit(ids);
    else if (game === "chess") chessInit(ids);
    else mafInit(ids);
    app.screen = "game";
    pushRoom(true);   // host enters the game with everyone else, no wait
  }

  function restart() {
    if (!app.isHost) return;
    app.room.started = false;
    app.room.game = null;
    app.g = null;
    app.screen = "lobby";
    pushRoom(true);
  }

  function penInit(ids) {
    var order = shuffle(ids.slice());
    var goals = {};
    ids.forEach(function (id) { goals[id] = 0; });
    app.g = { type: "penalties", order: order, rounds: 3, round: 1, turn: 0, goals: goals, phase: "pick", shooter: null, keeper: null, sPick: null, kPick: null, last: null, aborted: false };
    penNext();
    addChat("الماتش بدأ — ٣ جولات", "", true);
  }
  function penNext() {
    var g = app.g;
    var n = g.order.length;
    if (!n || n < 2) { g.phase = "end"; g.aborted = true; return; }
    if (g.turn >= n) { g.turn = 0; g.round++; }
    if (g.round > g.rounds) { g.phase = "end"; return; }
    g.shooter = g.order[g.turn % n];
    g.keeper = g.order[(g.turn + 1) % n];
    g.sPick = null; g.kPick = null;
    g.phase = "pick";
  }
  function penAction(pid, msg) {
    var g = app.g;
    if (!g || g.phase !== "pick") return;
    var zone = parseInt(msg.zone, 10);
    if (isNaN(zone) || zone < 0 || zone > 4) return;
    if (pid === g.shooter && g.sPick == null) g.sPick = zone;
    else if (pid === g.keeper && g.kPick == null) g.kPick = zone;
    else return;
    if (g.sPick != null && g.kPick != null) {
      var goal = g.sPick !== g.kPick;
      if (goal) g.goals[g.shooter] = (g.goals[g.shooter] || 0) + 1;
      g.last = { shooter: g.shooter, keeper: g.keeper, s: g.sPick, k: g.kPick, goal: goal, round: g.round };
      g.phase = "reveal";
      setTimeout(function () {
        if (app.g === g && g.phase === "reveal") { g.turn++; penNext(); pushRoom(); }
      }, 3800);
    }
    pushRoom();
  }
  function penPublic() {
    var g = app.g;
    return {
      type: "penalties", round: g.round, rounds: g.rounds, phase: g.phase,
      shooter: g.shooter, keeper: g.keeper,
      sPicked: g.sPick != null, kPicked: g.kPick != null,
      goals: g.goals, last: g.last, aborted: g.aborted, order: g.order
    };
  }
  function penPriv(id) {
    var g = app.g;
    var role = id === g.shooter ? "shooter" : id === g.keeper ? "keeper" : "spec";
    return { role: role, pick: role === "shooter" ? g.sPick : role === "keeper" ? g.kPick : null };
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

  function render() {
    leaveBtn.hidden = app.screen === "home";
    if (app.screen === "home") renderHome();
    else if (app.screen === "lobby") renderLobby();
    else renderGame();
    var input = document.getElementById("chatInput");
    if (input && app.chatDraft) input.value = app.chatDraft;
    renderChatList();
  }

  function renderHome() {
    setPill("مش متصل");
    var name = getName();
    var prefill = "";
    var m = /room=([A-Za-z0-9]{4,6})/.exec(location.hash || "");
    if (m) prefill = m[1].toUpperCase();
    view.innerHTML =
      '<div class="on-card">' +
        "<h2>العب مع أصحابك</h2>" +
        "<p>الغرفة بتفتح من المتصفح على طول، من غير سيرفر ليك. لازم كلكم فاتحين الصفحة في نفس الوقت، وممكن الاتصال ما ينجحش على بعض الشبكات.</p>" +
        '<div class="on-field"><label>اسمك</label><input id="nameInput" class="on-input" maxlength="18" placeholder="اكتب اسمك" value="' + esc(name) + '"></div>' +
        '<button class="on-btn on-btn-primary" data-act="create">إنشاء غرفة</button>' +
      "</div>" +
      '<div class="on-card">' +
        "<h2>عندك كود؟</h2>" +
        '<div class="on-field"><label>كود الغرفة</label><input id="codeInput" class="on-input" maxlength="6" placeholder="ABC12" value="' + esc(prefill) + '" autocapitalize="characters"></div>' +
        '<button class="on-btn on-btn-blue" data-act="join">انضم للغرفة</button>' +
      "</div>" +
      '<div class="on-card"><p class="on-note">الغرف بتشيل لحد ١٠ لاعبين. ضربات الجزاء من ٢ لـ١٠، الشطرنج ٢، والقاتل من ٣ وأكتر. والباقي في الغرفة بيتفرج.</p></div>';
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
        '<p class="on-note">' + (app.isHost ? "اختار اللعبة واضغط ابدأ لما الكل يدخل." : "المضيف هو اللي بيختار ويبدأ.") + "</p>" +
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
    var body = st.type === "penalties" ? penView(st) : st.type === "chess" ? chessView(st) : mafView(st);
    view.innerHTML = head + body + chatBlock();
  }

  function zoneButtons(picked, act) {
    var html = '<div class="on-zones">';
    for (var i = 0; i < 5; i++) {
      html += '<button class="on-zone' + (i === 2 ? " is-center" : "") + (picked === i ? " is-picked" : "") + '" data-act="' + act + '" data-val="' + i + '">' + ZONES[i] + "</button>";
    }
    return html + "</div>";
  }

  function penView(st) {
    var me = app.priv || {};
    var rows = st.order.map(function (id) {
      return "<tr" + (id === app.meId ? ' class="is-me"' : "") + "><td>" + esc(playerName(id)) + "</td><td>" + (st.goals[id] || 0) + "</td></tr>";
    }).join("");
    var html = '<div class="on-card">';
    if (st.phase === "end") {
      var best = null, bestN = -1, tie = false;
      Object.keys(st.goals).forEach(function (id) {
        var n = st.goals[id];
        if (n > bestN) { bestN = n; best = id; tie = false; }
        else if (n === bestN) tie = true;
      });
      html += '<div class="on-result is-goal">' + (st.aborted ? "الماتش وقف" : tie ? "تعادل!" : "كسب " + esc(playerName(best))) + "</div>";
      html += '<p class="on-note on-center">' + (tie ? "النتيجة متساوية." : "بـ " + bestN + " هدف.") + "</p>";
      if (app.isHost) html += '<button class="on-btn on-btn-primary" data-act="again">لعبة تانية</button>';
    } else {
      html += '<div class="on-center"><b>الجولة ' + st.round + " من " + st.rounds + "</b></div>";
      if (st.phase === "reveal" && st.last) {
        var l = st.last;
        html += '<div class="on-result ' + (l.goal ? "is-goal" : "is-save") + '">' +
          (l.goal ? "جووول لـ " + esc(playerName(l.shooter)) : "تصدي! " + esc(playerName(l.keeper)) + " صدها") + "</div>";
        html += '<p class="on-note on-center">' + esc(playerName(l.shooter)) + " سدد " + ZONES[l.s] + " — " + esc(playerName(l.keeper)) + " غطى " + ZONES[l.k] + "</p>";
      } else if (st.phase === "pick") {
        if (me.role === "shooter") {
          html += '<p class="on-center">انت اللي بتسدد ضد ' + esc(playerName(st.keeper)) + " — اختار مكان الكورة.</p>";
          html += me.pick != null ? '<p class="on-center on-note">اخترت: ' + ZONES[me.pick] + " — مستنيين الحارس…</p>" : zoneButtons(me.pick, "shot");
        } else if (me.role === "keeper") {
          html += '<p class="on-center">انت الحارس قدام ' + esc(playerName(st.shooter)) + " — اختار ناحية التصدي.</p>";
          html += me.pick != null ? '<p class="on-center on-note">اخترت: ' + ZONES[me.pick] + " — مستنيين اللي بيسدد…</p>" : zoneButtons(me.pick, "dive");
        } else {
          html += '<p class="on-center on-note">' + esc(playerName(st.shooter)) + " بيسدد قدام " + esc(playerName(st.keeper)) + " — استنى النتيجة.</p>";
          html += '<p class="on-center on-note">' + (st.sPicked ? "اللي بيسدد اختار ✓" : "اللي بيسدد لسه بيختار…") + " · " + (st.kPicked ? "الحارس اختار ✓" : "الحارس لسه بيختار…") + "</p>";
        }
      }
    }
    html += '</div><div class="on-card"><h2>النتيجة</h2><table class="on-score"><tr><th>اللاعب</th><th>أهداف</th></tr>' + rows + "</table></div>";
    return html;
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
        (st.status.result === "checkmate" ? "كش مات — " + (st.status.winner === "w" ? "الأبيض" : "الأسود") + " كسب" : st.status.result === "stalemate" ? "تعادل — مفيش نقلات" : "تعادل") + "</div>";
      if (app.isHost) html += '<button class="on-btn on-btn-primary" data-act="again">لعبة تانية</button>';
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
      if (app.isHost) html += '<button class="on-btn on-btn-primary" data-act="again">لعبة تانية</button>';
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
    if (app.dead) { showBanner("الاتصال قطع — ارجع للرئيسية."); return; }
    if (act === "create") return createRoom();
    if (act === "join") {
      var ci = document.getElementById("codeInput");
      return joinRoom(ci ? ci.value : "");
    }
    if (act === "copycode") return copyText(app.room.code, "الكود اتنسخ");
    if (act === "copylink") return copyText(location.origin + location.pathname + "#room=" + app.room.code, "اللينك اتنسخ");
    if (act === "pick") { if (app.isHost) { app.room.game = val; pushRoom(); } return; }
    if (act === "start") return startGame(app.room.game);
    if (act === "again") return restart();
    if (act === "home") return leaveRoom();
    if (act === "shot" || act === "dive") {
      var zone = parseInt(val, 10);
      if (app.isHost) penAction(app.meId, { zone: zone });
      else if (app.conn && app.conn.open) app.conn.send({ t: "act", zone: zone });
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
    if (ev.target && ev.target.id === "chatInput") app.chatDraft = ev.target.value;
  });
  leaveBtn.addEventListener("click", leaveRoom);
  window.addEventListener("beforeunload", function () {
    try { if (app.peer) app.peer.destroy(); } catch (e) {}
  });

  render();
  window.__online = { app: app, create: createRoom, join: joinRoom, start: startGame, action: handleAction, sendChat: sendChat };
})();
