// Agent HQ online: this page is empty art. The news comes from a private folder that only opens with Pro's key,
// and the key is saved on this device only. It goes to api.github.com and nowhere else.
(() => {
  const API = "https://api.github.com/repos/laggercannon/agent-hq-data/contents/", OFF_AFTER = 12 * 60;
  const real = window.fetch.bind(window), $ = id => document.getElementById(id);
  let key = localStorage.getItem("hq-key") || "", news = null, got = 0, busy = null, build = "", buildAt = 0;
  window.HQ_ONLINE = true;
  const head = () => ({ Authorization: "Bearer " + key, Accept: "application/vnd.github.raw+json", "X-GitHub-Api-Version": "2022-11-28" });
  const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json" } });
  const b64 = s => btoa(unescape(encodeURIComponent(s)));
  // Taps (check-offs, MAP BOT's pick, clearing an alert) are saved as small files in the private folder. The PC copies them
  // into HQ within a minute, or when it's turned on. Until then this page shows them as if they were done already.
  const TAPS = ["/brief-check", "/map-pick", "/alert-done", "/mail-check", "/idea-answer", "/money-paid"];
  let pend = []; try { pend = JSON.parse(localStorage.getItem("hq-taps") || "[]"); } catch (e) {}
  const keep = () => localStorage.setItem("hq-taps", JSON.stringify(pend));
  const file = (path, branch) => real(API + path + "?ref=" + branch, { cache: "no-cache", headers: head(), signal: AbortSignal.timeout(15000) });

  function load() {                         // everything HQ shows is one file; ask for it at most every 25 s
    if (news && Date.now() - got < 25000) return Promise.resolve(news);
    return busy = busy || (async () => {
      const r = await file("hq.json", "data");
      if (r.status === 401 || r.status === 403 || r.status === 404) { ask(r.status === 403 ? "GitHub said no. Check that the key is for agent-hq-data, or try again in a few minutes." : "That key didn't open your HQ. It may be old, or made for a different folder."); throw 0; }
      if (!r.ok) throw 0;
      news = await r.json(); got = Date.now(); window.HQ_SPONSORS = news.sponsors;
      const gone = new Set(news.applied || []), old = Date.now() - 7 * 864e5; pend = pend.filter(p => !gone.has(p.id) && p.at > old); keep();
      return news;
    })().finally(() => { busy = null; });
  }
  async function newest() {                 // a newer page was uploaded? then the open one reloads itself
    if (Date.now() - buildAt > 300000) { buildAt = Date.now(); try { build = (await (await real("build.txt", { cache: "no-store" })).text()).trim(); } catch (e) {} }
    return /^\d+$/.test(build) ? build : "";
  }
  async function tap(path, body) {
    let data = {}; try { data = JSON.parse(body || "{}"); } catch (e) {}
    const t = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), at: Date.now(), path, data };
    const r = await real(API + "taps/" + t.at + "-" + t.id + ".json", { method: "PUT", headers: { ...head(), Accept: "application/vnd.github+json" },
      body: JSON.stringify({ message: "Tap", branch: "main", content: b64(JSON.stringify(t)) }), signal: AbortSignal.timeout(20000) });
    if (!r.ok) return json({ ok: false }, r.status === 403 || r.status === 404 ? 403 : 500);
    pend.push(t); keep(); return json({ ok: true });
  }
  function briefFix(b) {
    b = structuredClone(b);
    for (const p of pend) if (p.path === "/brief-check" && p.data.d === b.day) {
      if (p.data.key === "posting") b.posting_done = !!p.data.done;
      else { const n = (b.needs || []).find(n => n.key === p.data.key); if (n) n.done = !!p.data.done; }
    }
    return b;
  }
  function mailFix(m) {
    if (!m || !m.mails) return m; m = structuredClone(m);
    for (const p of pend) if (p.path === "/mail-check") { const x = m.mails.find(x => x.id === p.data.mail); if (x) x.done = !!p.data.done; }
    return m;
  }
  const SAYS = { yes: "YES", more: "MORE LIKE THIS", new: "NO - try something new", seen: "seen, no answer yet" };
  function ideasFix(b) {
    if (!b || !b.ideas) return b; b = structuredClone(b);
    for (const p of pend) if (p.path === "/idea-answer") { const x = b.ideas.find(x => x.key === p.data.key);
      if (x && (!x.answer || x.mine)) { x.answer = p.data.pick === "undo" ? "" : SAYS[p.data.pick] || x.answer; x.mine = !!x.answer; } }
    return b;
  }
  function moneyFix(m) {
    if (!m || !m.bills) return m; m = structuredClone(m);
    for (const p of pend) if (p.path === "/money-paid") { const x = m.bills.find(x => x.key === p.data.key); if (x) x.paid = !!p.data.paid; }
    return m;
  }
  const lastPick = () => [...pend].reverse().find(p => p.path === "/map-pick");
  function statusFix(s, d) {
    const bot = id => s.agents.find(a => a.id === id && a.state === "needs_you");
    const top = d.briefs[0] && d.brief[d.briefs[0].day], br = bot("daily-brief");
    if (br && top && /LEFT TO CHECK/.test(br.tag)) {
      const left = briefFix(top).needs.filter(n => !n.done).length;
      if (left) br.tag = `${left} THING${left > 1 ? "S" : ""} LEFT TO CHECK`; else { br.state = "idle"; br.tag = "ALL CHECKED OFF"; }
    }
    const mb = bot("sponsors-inbox-refresh");
    if (mb && d.mailbox && /LEFT TO CHECK/.test(mb.tag)) {
      const left = mailFix(d.mailbox).mails.filter(m => !m.done).length;
      if (left) mb.tag = `${left} EMAIL${left > 1 ? "S" : ""} LEFT TO CHECK`; else { mb.state = "idle"; mb.tag = "ALL MAIL CHECKED"; }
    }
    const ib = bot("idea-lab");
    if (ib && d.ideas && /TO READ/.test(ib.tag)) {
      const left = ideasFix(d.ideas).ideas.filter(x => !x.answer).length;
      if (left) ib.tag = `${left} NEW IDEA${left > 1 ? "S" : ""} TO READ`; else { ib.state = "idle"; ib.tag = "ALL IDEAS ANSWERED"; }
    }
    const mo = bot("money-bot");
    if (mo && d.money && / DUE |OVERDUE/.test(mo.tag)) {   // the next unpaid bill due within 5 days (same rule as on the PC)
      const day = x => Math.round((new Date(x + "T12:00") - new Date(new Date().toDateString() + " 12:00")) / 864e5);
      const b = moneyFix(d.money).bills.find(b => !b.paid && b.due && day(b.due) >= -3 && day(b.due) <= 5);
      if (!b) { mo.state = "idle"; mo.tag = "BILLS UP TO DATE"; }
      else { const n = day(b.due); mo.tag = b.name.toUpperCase() + (n < 0 ? " OVERDUE" : " DUE " + (n === 0 ? "TODAY" : n === 1 ? "TOMORROW" : `IN ${n} DAYS`)); }
    }
    const pick = lastPick(), kart = bot("content-roadmap-refresh");
    if (pick && kart) { kart.state = "done"; kart.tag = "THIS WEEK: " + String(pick.data.pick).toUpperCase(); }
    for (const p of pend) if (p.path === "/alert-done") { const a = bot(p.data.id); if (a) { a.state = "done"; a.tag = "PRO TOOK CARE OF IT"; } }
    return s;
  }
  function mapFix(q) {
    const p = lastPick(); if (!p) return q;
    q = structuredClone(q); const pick = String(p.data.pick);
    q.picked = pick; q.options.forEach(o => { o.plan = o.title === pick; });
    if (!q.options.some(o => o.plan)) q.options.unshift({ title: pick, note: "", ready: true, plan: true });
    q.options.sort((a, b) => b.plan - a.plan); return q;
  }
  const when = s => { const d = new Date(s * 1000), t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ", " + t; };

  window.fetch = async (url, opt = {}) => {
    const u = String(url); if (u[0] !== "/") return real(url, opt);
    if (!key) { ask(""); throw new Error("no key yet"); }
    const d = await load(), path = u.split("?")[0], q = new URLSearchParams(u.split("?")[1]);
    if (opt.method === "POST") return TAPS.includes(path) ? tap(path, opt.body) : json({ ok: false }, 404);
    if (path === "/status.json") {
      const s = statusFix(structuredClone(d.status), d); s.build = await newest();
      if (Date.now() / 1000 - d.saved > OFF_AFTER) {
        const n = pend.length; s.pc_off = when(d.saved) + (n ? `. ${n} tap${n > 1 ? "s" : ""} saved, your PC adds ${n > 1 ? "them" : "it"} when it's on` : ""); s.live = "UNKNOWN";
      }
      bell(); return json(s);
    }
    if (path === "/briefs.json") return json({ briefs: d.briefs });
    if (path === "/brief") return d.brief[q.get("d")] ? json(briefFix(d.brief[q.get("d")])) : json({}, 404);
    if (path === "/mapq.json") return d.mapq ? json(mapFix(d.mapq)) : json({}, 404);
    if (path === "/mailbox.json") return json(mailFix(d.mailbox));
    if (path === "/money.json") return d.money ? json(moneyFix(d.money)) : json({}, 404);
    if (path === "/ideas.json") return d.ideas ? json(ideasFix(d.ideas)) : json({}, 404);
    if (path === "/note") return json(q.get("p") === "Content Roadmap.md" && d.roadmap ? { rel: "Content Roadmap.md", name: "Content Roadmap", text: d.roadmap } : { rel: "", name: "On your PC", text: "This note stays on your PC. Only the Content Roadmap is online." });
    if (path === "/brain.json") return json({ notes: d.roadmap ? [{ name: "Content Roadmap", rel: "Content Roadmap.md", folder: "", links: [], changed: "", size: d.roadmap.length }] : [], log: [] });
    if (path === "/tv.json") return json({ items: [] });                  // the videos stay on the PC
    if (path === "/reveal.mp3") { const r = await file("reveal.mp3", "data"); if (!r.ok) throw 0; return r; }
    return json({}, 404);
  };

  // ---------- the key card ----------
  const IOS = /iPhone|iPad/.test(navigator.userAgent), APP = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  function card(html) { const c = $("hqcard"); c.innerHTML = `<div>${html}</div>`; c.style.display = "flex"; return c; }
  function ask(why) {
    if ($("hqkey")) { if (why) $("hqwhy").textContent = why; return; }
    if (IOS && !APP) { card(`<h1>Add Agent HQ first</h1><p>Tap the <b>Share</b> button, then <b>Add to Home Screen</b>.</p><p>Then open Agent HQ from the new icon and paste your key there.</p>`); return; }
    card(`<h1>Agent HQ</h1><p>Paste your GitHub key. It stays on this device.</p><form><input id="hqkey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="GitHub key"><button>Open HQ</button></form><p id="hqwhy" role="alert"></p>`);
    $("hqwhy").textContent = why;
    $("hqcard").querySelector("form").onsubmit = async e => {
      e.preventDefault(); const k = $("hqkey").value.trim(); if (!k) return;
      $("hqwhy").textContent = "Checking…"; key = k; news = null;
      try { await load(); localStorage.setItem("hq-key", k); $("hqcard").style.display = "none"; $("hqcard").innerHTML = ""; location.reload(); }
      catch (x) { key = ""; if ($("hqwhy").textContent === "Checking…") $("hqwhy").textContent = "Couldn't reach GitHub. Check your internet and try again."; }
    };
  }

  // ---------- phone notifications: "turn your PC on" ----------
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  async function signUp() {                 // saves this device's notification address in the private folder
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(news.push_key) });
    if (localStorage.getItem("hq-push") === sub.endpoint) return;
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint)))].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
    const r = await real(API + "phone/" + h + ".json", { method: "PUT", headers: { ...head(), Accept: "application/vnd.github+json" }, body: JSON.stringify({ message: "Notifications on", branch: "main", content: btoa(JSON.stringify(sub)) }) });
    if (!r.ok && r.status !== 422) throw new Error(r.status === 403 || r.status === 404 ? "Your key can only read. Make it Read and write for Contents." : "GitHub didn't save it. Try again.");   // 422 = already saved
    localStorage.setItem("hq-push", sub.endpoint);
  }
  let rung = false;
  function bell() {
    if (rung || !news.push_key || !("Notification" in window) || !("PushManager" in window)) return; rung = true;
    if (Notification.permission === "granted") { signUp().catch(() => {}); return; }
    if (Notification.permission === "denied" || localStorage.getItem("hq-bell") === "no") return;
    const c = card(`<h1>Turn on notifications?</h1><p>You'll get one when a bot has a job and your PC is off.</p><p id="hqwhy" role="alert"></p><div class="row"><button id="hqyes">Turn on</button><button id="hqno">Not now</button></div>`);
    $("hqno").onclick = () => { localStorage.setItem("hq-bell", "no"); c.style.display = "none"; };
    $("hqyes").onclick = async () => {
      try { if (await Notification.requestPermission() !== "granted") { $("hqwhy").textContent = "Notifications are blocked for HQ. You can allow them in your phone's Settings."; return; }
        $("hqwhy").textContent = "Saving…"; await signUp(); c.style.display = "none"; }
      catch (e) { $("hqwhy").textContent = e.message || "That didn't work. Try again."; }
    };
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
