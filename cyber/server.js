// ============================================================
//  سايبر النور — سيرفر الكاشير
//  كل حاجة في ملف واحد: بيشغل الصفحات، وبيحفظ البيانات في data/db.json
//  التشغيل:  node server.js
// ============================================================

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const PORT = 3000;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// ---------- البيانات ----------

// أول مرة بس: بنعمل ملف البيانات بقيم مبدئية
function firstData() {
  const devices = [];
  for (let i = 1; i <= 8; i++) {
    devices.push({ id: 'PC-0' + i, note: '', locked: false });
  }
  return {
    settings: {
      cafeName: 'سايبر النور',
      graceSeconds: 300,   // سماح 5 دقائق بعد انتهاء الوقت قبل القفل
      warnSeconds: 600,    // تنبيه قبل 10 دقائق
      // أزرار إضافة الوقت السريعة في شاشة الكاشير
      addOns: [
        { minutes: 15, price: 5 },
        { minutes: 30, price: 8 },
        { minutes: 60, price: 15 }
      ]
    },
    packages: [
      { id: 'p60',   name: 'ساعة كمبيوتر', minutes: 60,  price: 15 },
      { id: 'p180',  name: '3 ساعات',      minutes: 180, price: 40 },
      { id: 'p300',  name: '5 ساعات',      minutes: 300, price: 60 },
      { id: 'pnight', name: 'باقة الليل',  minutes: 480, price: 70 }
    ],
    devices,
    sessions: [],   // الجلسات (المفتوحة والمقفولة)
    log: []         // سجل كل حركة
  };
}

let db;
if (fs.existsSync(DB_FILE)) {
  db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
} else {
  db = firstData();
  save();
}

// الحفظ: بنكتب ملف مؤقت الأول وبعدين نغير اسمه، عشان الكهربا لو قطعت
// الملف القديم يفضل سليم وميتلخبطش.
function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function addLog(text) {
  db.log.unshift({ at: Date.now(), text });
  if (db.log.length > 500) db.log.length = 500;
}

// ---------- حسابات الوقت ----------

const now = () => Date.now();

function openSessionOf(deviceId) {
  return db.sessions.find(s => s.device === deviceId && s.status === 'open') || null;
}

// حالة الجهاز بتتحسب من الوقت نفسه، مش من مؤقت في المتصفح
function deviceState(device) {
  const s = openSessionOf(device.id);
  // الجهاز المقفول ممكن يكون لسه فيه وقت، فبنبعت الوقت الباقي مع الحالة
  if (device.locked) {
    const left = s ? Math.round((s.endsAt - now()) / 1000) : null;
    return { status: 'locked', left, session: s };
  }
  if (!s) return { status: 'free', session: null };

  const left = Math.round((s.endsAt - now()) / 1000); // ثواني
  if (left > db.settings.warnSeconds) return { status: 'run', left, session: s };
  if (left > 0) return { status: 'ending', left, session: s };
  if (left > -db.settings.graceSeconds) return { status: 'grace', left, session: s };
  return { status: 'locked', left, session: s };
}

function sessionTotal(s) {
  const extras = (s.extras || []).reduce((a, e) => a + e.price, 0);
  return s.price + extras;
}

// ---------- الرد على الطلبات ----------

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); }
    });
  });
}

// آخر مرة كل جهاز سأل فيها السيرفر (عشان نعرف الصفحة مقفولة ولا لأ)
const seen = {};

function stateForCashier() {
  const devices = db.devices.map(d => {
    const st = deviceState(d);
    const s = st.session;
    return {
      id: d.id,
      note: d.note,
      locked: !!d.locked,
      callAt: d.callAt || 0,
      status: st.status,
      left: st.left ?? null,
      seenSecondsAgo: seen[d.id] ? Math.round((now() - seen[d.id]) / 1000) : null,
      session: s ? {
        id: s.id, customer: s.customer, packageName: s.packageName,
        startedAt: s.startedAt, endsAt: s.endsAt,
        total: sessionTotal(s), extras: s.extras || []
      } : null
    };
  });

  const open = db.sessions.filter(s => s.status === 'open');
  const today = startOfDay(now());
  const closedToday = db.sessions.filter(s => s.status === 'closed' && s.closedAt >= today);

  return {
    settings: db.settings,
    packages: db.packages,
    devices,
    kpis: {
      openCount: open.length,
      freeCount: devices.filter(d => d.status === 'free').length,
      lockedCount: devices.filter(d => d.status === 'locked').length,
      revenueToday: closedToday.reduce((a, s) => a + s.total, 0),
      sessionsToday: closedToday.length
    },
    log: db.log.slice(0, 12),
    now: now()
  };
}

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// ---------- المسارات ----------

const routes = {

  // حالة الشاشة كلها (الكاشير بيسأل عليها كل ثانيتين)
  'GET /api/state': (req, res) => json(res, 200, stateForCashier()),

  // صفحة جهاز العميل
  'GET /api/device': (req, res, url) => {
    const id = url.searchParams.get('id');
    const dev = db.devices.find(d => d.id === id);
    if (!dev) return json(res, 404, { error: 'device_not_found' });
    seen[id] = now();
    const st = deviceState(dev);
    const s = st.session;
    json(res, 200, {
      id: dev.id,
      status: st.status,
      left: st.left ?? null,
      cafeName: db.settings.cafeName,
      graceSeconds: db.settings.graceSeconds,
      session: s ? {
        customer: s.customer,
        packageName: s.packageName,
        startedAt: s.startedAt,
        endsAt: s.endsAt,
        total: sessionTotal(s)
      } : null
    });
  },

  // فتح جلسة
  'POST /api/session/open': async (req, res) => {
    const b = await readBody(req);
    const dev = db.devices.find(d => d.id === b.device);
    if (!dev) return json(res, 404, { error: 'device_not_found' });
    if (openSessionOf(dev.id)) return json(res, 409, { error: 'device_busy' });

    let minutes = Number(b.minutes);
    let price = Number(b.price);
    let packageName = 'وقت مخصص';

    if (b.packageId) {
      const p = db.packages.find(x => x.id === b.packageId);
      if (!p) return json(res, 404, { error: 'package_not_found' });
      minutes = p.minutes;
      price = p.price;
      packageName = p.name;
    }
    if (!(minutes > 0) || !(price >= 0)) return json(res, 422, { error: 'bad_input' });

    const startedAt = now();
    const session = {
      id: 's' + startedAt,
      device: dev.id,
      customer: (b.customer || 'عميل').slice(0, 40),
      packageName,
      minutes,
      price,
      startedAt,
      endsAt: startedAt + minutes * 60000,
      extras: [],
      status: 'open',
      closedAt: null,
      total: null,
      method: null
    };
    db.sessions.push(session);
    dev.locked = false;
    addLog(`بدأ جلسة ${dev.id} · ${session.customer} · ${packageName}`);
    save();
    json(res, 200, { ok: true, session });
  },

  // إضافة وقت
  'POST /api/session/add': async (req, res) => {
    const b = await readBody(req);
    const s = openSessionOf(b.device);
    if (!s) return json(res, 404, { error: 'no_session' });
    const minutes = Number(b.minutes);
    const price = Number(b.price);
    if (!(minutes > 0)) return json(res, 422, { error: 'bad_input' });

    // لو الوقت خلص خالص، الزيادة تبدأ من دلوقتي
    const base = Math.max(s.endsAt, now());
    s.endsAt = base + minutes * 60000;
    s.price += price || 0;
    const dev = db.devices.find(d => d.id === b.device);
    if (dev) dev.locked = false;
    addLog(`زود ${minutes} دقيقة على ${b.device} · ${price || 0} ج`);
    save();
    json(res, 200, { ok: true });
  },

  // إضافة طلب كافيه على الحساب
  'POST /api/session/extra': async (req, res) => {
    const b = await readBody(req);
    const s = openSessionOf(b.device);
    if (!s) return json(res, 404, { error: 'no_session' });
    const price = Number(b.price);
    if (!(price > 0)) return json(res, 422, { error: 'bad_input' });
    s.extras.push({ name: (b.name || 'طلب').slice(0, 40), price, at: now() });
    addLog(`طلب كافيه على ${b.device} · ${price} ج`);
    save();
    json(res, 200, { ok: true, total: sessionTotal(s) });
  },

  // إنهاء الجلسة والتحصيل
  'POST /api/session/end': async (req, res) => {
    const b = await readBody(req);
    const s = openSessionOf(b.device);
    if (!s) return json(res, 404, { error: 'no_session' });
    const discount = Math.max(0, Number(b.discount) || 0);
    const total = Math.max(0, sessionTotal(s) - discount);
    s.status = 'closed';
    s.closedAt = now();
    s.total = total;
    s.discount = discount;
    s.method = b.method || 'cash';
    const dev = db.devices.find(d => d.id === b.device);
    if (dev) dev.locked = false;
    const methodName = { cash: 'كاش', wallet: 'محفظة', vodafone: 'فودافون كاش' }[s.method] || s.method;
    addLog(`قفل جلسة ${b.device} · ${s.customer} · ${total} ج · ${methodName}`);
    save();
    json(res, 200, { ok: true, total, minutes: Math.round((s.closedAt - s.startedAt) / 60000) });
  },

  // قفل/فتح الجهاز (زرار "قفل الجهاز" و"افتح الجهاز" في شاشة الكاشير)
  'POST /api/device/lock': async (req, res) => {
    const b = await readBody(req);
    const dev = db.devices.find(d => d.id === b.device);
    if (!dev) return json(res, 404, { error: 'device_not_found' });
    const wantLocked = !!b.locked;

    // فتح جهاز وقته خلص مش هيفيد: الوقت هو اللي مقفله، مش الزرار.
    // لازم وقت جديد (إضافة وقت أو جلسة جديدة) عشان الجهاز يرجع.
    if (!wantLocked) {
      const s = openSessionOf(dev.id);
      if (s && s.endsAt <= now()) return json(res, 409, { error: 'no_time_left' });
    }

    dev.locked = wantLocked;
    addLog(`${dev.locked ? 'قفل' : 'فتح'} الجهاز ${dev.id}`);
    save();
    json(res, 200, { ok: true, locked: dev.locked });
  },

  // إعدادات التشغيل (دقايق السماح واسم الكافيه)
  'POST /api/settings/update': async (req, res) => {
    const b = await readBody(req);
    if (b.graceMinutes !== undefined && b.graceMinutes !== null && b.graceMinutes !== '') {
      const g = Math.max(0, Math.min(120, Number(b.graceMinutes) || 0));
      db.settings.graceSeconds = Math.round(g * 60);
      addLog(`دقايق السماح بقت ${g} دقيقة`);
    }
    if (b.cafeName) db.settings.cafeName = String(b.cafeName).slice(0, 40);
    save();
    json(res, 200, { ok: true, settings: db.settings });
  },

  // العميل بيطلب العامل
  'POST /api/device/call': async (req, res) => {
    const b = await readBody(req);
    const dev = db.devices.find(d => d.id === b.device);
    if (!dev) return json(res, 404, { error: 'device_not_found' });
    dev.callAt = now();
    addLog(`طلب مساعدة من ${dev.id}`);
    save();
    json(res, 200, { ok: true });
  },

  'POST /api/device/call-clear': async (req, res) => {
    const b = await readBody(req);
    const dev = db.devices.find(d => d.id === b.device);
    if (dev) dev.callAt = 0;
    save();
    json(res, 200, { ok: true });
  },

  // الباقات: تعديل سعر أو إضافة باقة
  'POST /api/packages/update': async (req, res) => {
    const b = await readBody(req);
    const p = db.packages.find(x => x.id === b.id);
    if (!p) return json(res, 404, { error: 'package_not_found' });
    if (b.name) p.name = String(b.name).slice(0, 40);
    if (b.minutes) p.minutes = Math.max(1, Number(b.minutes));
    if (b.price !== undefined) p.price = Math.max(0, Number(b.price));
    addLog(`تعديل باقة ${p.name} · ${p.price} ج`);
    save();
    json(res, 200, { ok: true, package: p });
  },

  'POST /api/packages/add': async (req, res) => {
    const b = await readBody(req);
    const minutes = Number(b.minutes);
    const price = Number(b.price);
    if (!(minutes > 0) || !(price >= 0)) return json(res, 422, { error: 'bad_input' });
    const p = { id: 'p' + now(), name: (b.name || 'باقة').slice(0, 40), minutes, price };
    db.packages.push(p);
    addLog(`باقة جديدة ${p.name} · ${price} ج`);
    save();
    json(res, 200, { ok: true, package: p });
  },

  // تقرير اليوم
  'GET /api/report': (req, res, url) => {
    const day = url.searchParams.get('date'); // 2026-12-11 أو فاضي = النهاردة
    let start, end;
    if (day) {
      const [y, m, d] = day.split('-').map(Number);
      start = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
    } else {
      start = startOfDay(now());
    }
    end = start + 24 * 3600 * 1000;

    const closed = db.sessions.filter(s => s.status === 'closed' && s.closedAt >= start && s.closedAt < end);
    const open = db.sessions.filter(s => s.status === 'open');

    const byMethod = {};
    const byHour = {};
    const byDevice = {};
    let revenue = 0, minutes = 0, extras = 0;

    for (const s of closed) {
      revenue += s.total;
      minutes += Math.round((s.closedAt - s.startedAt) / 60000);
      extras += (s.extras || []).reduce((a, e) => a + e.price, 0);
      byMethod[s.method] = (byMethod[s.method] || 0) + s.total;
      const h = new Date(s.closedAt).getHours();
      byHour[h] = (byHour[h] || 0) + s.total;
      const d = byDevice[s.device] || (byDevice[s.device] = { sessions: 0, minutes: 0, revenue: 0 });
      d.sessions++; d.minutes += Math.round((s.closedAt - s.startedAt) / 60000); d.revenue += s.total;
    }

    const hours = [];
    for (let h = 0; h < 24; h++) hours.push({ hour: h, revenue: byHour[h] || 0 });

    json(res, 200, {
      date: new Date(start).toISOString().slice(0, 10),
      revenue,
      sessions: closed.length,
      minutes,
      extras,
      openSessions: open.length,
      byMethod,
      byHour: hours,
      byDevice: Object.entries(byDevice)
        .map(([id, v]) => ({ id, ...v }))
        .sort((a, b) => b.revenue - a.revenue),
      rows: closed.slice().reverse().map(s => ({
        device: s.device, customer: s.customer, packageName: s.packageName,
        startedAt: s.startedAt, closedAt: s.closedAt, total: s.total, method: s.method
      }))
    });
  }
};

// ---------- تشغيل السيرفر ----------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const key = req.method + ' ' + url.pathname;

  if (routes[key]) {
    try {
      await routes[key](req, res, url);
    } catch (e) {
      console.error(e);
      json(res, 500, { error: 'server_error' });
    }
    return;
  }

  // ملفات ثابتة من مجلد public
  let filePath = url.pathname === '/' ? '/cashier.html' : url.pathname;
  filePath = path.join(PUBLIC, path.normalize(filePath).replace(/^(\.\.[\/\\])+/, ''));
  if (!filePath.startsWith(PUBLIC)) { res.writeHead(403); return res.end('forbidden'); }

  fs.readFile(filePath, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('مش موجود'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(buf);
  });
});

server.listen(PORT, () => {
  console.log('');
  console.log('  ' + db.settings.cafeName + ' — السيرفر شغال');
  console.log('  --------------------------------------------------');
  console.log('  شاشة الكاشير:      http://localhost:' + PORT + '/');
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log('  من أجهزة العملاء:  http://' + net.address + ':' + PORT + '/device.html?id=PC-01');
      }
    }
  }
  console.log('  --------------------------------------------------');
  console.log('  سيب الشاشة دي مفتوحة. عشان تقفل: Ctrl + C');
  console.log('');
});
