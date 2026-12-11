// ============================================================
//  شاشة الكاشير — كل المنطق هنا
//  الفكرة: الصفحة بتسأل السيرفر كل ثانيتين، والسيرفر هو اللي
//  بيحسب الوقت. كده لو الصفحة اتقفلت الوقت بيكمل عادي.
// ============================================================

let state = null;      // آخر رد من السيرفر
let tab = 'devices';   // التبويب المفتوح

// ---------- أدوات صغيرة ----------

async function api(path, body, opts) {
  const opt = body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : {};
  const r = await fetch(path, opt);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    // opts.quiet: الصفحة اللي بتنادي هي اللي هتشرح الغلط بنفسها
    if (!(opts && opts.quiet)) alert('حصلت مشكلة: ' + (data.error || r.status));
    const err = new Error(data.error || 'request_failed');
    err.status = r.status;
    throw err;
  }
  return data;
}

const money = n => Number(n || 0).toFixed(2);

function clock(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const p = x => String(x).padStart(2, '0');
  return h > 0 ? h + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s);
}

function timeOf(ts) {
  return new Date(ts).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
}

const STATUS_TEXT = {
  run: 'شغال',
  ending: 'قرب يخلص',
  grace: 'وقت السماح',
  free: 'فاضي',
  locked: 'مقفول'
};

// ---------- الرسم ----------

function renderGrid() {
  const grid = document.getElementById('grid');
  grid.innerHTML = state.devices.map(d => {
    const s = d.session;
    const calling = d.callAt && Date.now() - d.callAt < 60000;

    let big = '<div class="big" style="font-size:24px;color:#5b6875">فاضي</div>';
    let bar = '<div class="bar"><i style="width:0"></i></div>';
    let ft = '<span>اضغط عشان تفتح جلسة</span><span></span>';
    if (d.locked) {
      big = '<div class="big" style="font-size:24px;color:#ff8b95">مقفول</div>';
    }

    if (s) {
      const total = Math.max(1, Math.round((s.endsAt - s.startedAt) / 1000));
      const left = d.left;
      const pct = Math.max(0, Math.min(100, (left / total) * 100));
      const color = d.status === 'run' ? '#fff' : (d.status === 'locked' ? '#ff8b95' : '#ffd08a');
      const barColor = d.status === 'run' ? '#2ee6c5' : (d.status === 'locked' ? '#ff5f6d' : '#f7b955');
      big = '<div class="big num" style="color:' + color + '">' + clock(left) + '<small>متبقي</small></div>';
      // الوقت خلص: بنكتبها بالكلام بدل 00:00 عشان تبان من نظرة
      // (الجهاز المقفول اللي لسه فيه وقت بيفضل يعرض الوقت الباقي)
      if ((d.status === 'grace' || d.status === 'locked') && !(left > 0)) {
        big = '<div class="big" style="font-size:26px;color:' + (d.status === 'locked' ? '#ff8b95' : '#ffd08a') + '">خلص الوقت</div>';
      }
      bar = '<div class="bar"><i style="width:' + pct + '%;background:' + barColor + '"></i></div>';
      ft = '<span>بدأ ' + timeOf(s.startedAt) + '</span><span>' + money(s.total) + ' ج</span>';
      // اتقفل بالوقت مش بالزرار: نقول للكاشير يعمل إيه
      if (d.status === 'locked' && !d.locked) {
        ft = '<span>خلص الوقت · اضغط عشان تجدد</span><span>' + money(s.total) + ' ج</span>';
      }
    }

    // جهاز مقفول: زرار فتح على الكارت نفسه، من غير ما تفتح النافذة
    if (d.locked) {
      ft = '<span>' + (s ? 'مقفول · ' + money(s.total) + ' ج' : 'مقفول من الكاشير') + '</span>' +
        '<button class="btn small" onclick="event.stopPropagation();ui.unlock(\'' + d.id + '\')">افتح الجهاز</button>';
    }

    let who = '<span>جاهز للتشغيل</span><em>' + (state.packages.length ? state.packages[0].price : 15) + ' ج / ساعة</em>';
    if (s) {
      who = '<span>' + esc(s.customer) + '</span><em>' + esc(s.packageName) + '</em>';
    } else if (d.locked) {
      who = '<span>مقفول من الكاشير</span><em>—</em>';
    }

    // لو الصفحة على جهاز العميل اتقفلت، السيرفر بيسجل آخر مرة كلمته
    const pageClosed = s && (d.seenSecondsAgo === null
      ? Date.now() - s.startedAt > 60000
      : d.seenSecondsAgo > 15);
    const warn = pageClosed
      ? '<div class="ft" style="color:#f7b955">الصفحة مش مفتوحة على الجهاز</div>'
      : '';

    return '' +
      '<div class="dev ' + d.status + (calling ? ' call' : '') + '" onclick="ui.device(\'' + d.id + '\')">' +
        '<div class="hd"><div class="name">' + d.id + '</div>' +
          '<div class="chip ' + d.status + '">' + (calling ? 'طلب مساعدة' : STATUS_TEXT[d.status]) + '</div></div>' +
        '<div class="who">' + who + '</div>' +
        big + bar + ft + warn +
      '</div>';
  }).join('');

  document.getElementById('kpiRevenue').textContent = money(state.kpis.revenueToday);
  document.getElementById('kpiSessions').textContent = state.kpis.sessionsToday + ' جلسة مقفولة';
  document.getElementById('kpiOpen').textContent = state.kpis.openCount;
  document.getElementById('kpiFree').textContent = state.kpis.freeCount;
  document.getElementById('kpiLocked').textContent = state.kpis.lockedCount;
  document.getElementById('navDevices').textContent = state.kpis.openCount;

  document.getElementById('log').innerHTML = state.log.map(l =>
    '<div class="row"><span class="t">' + timeOf(l.at) + '</span><span>' + esc(l.text) + '</span></div>'
  ).join('') || '<div class="row"><span>لسه مفيش حركات النهاردة</span></div>';
}

function renderPackages() {
  document.getElementById('packages').innerHTML = state.packages.map(p =>
    '<div class="dev" style="cursor:default">' +
      '<div class="hd"><div class="name">' + esc(p.name) + '</div>' +
        '<button class="btn small" onclick="ui.editPackage(\'' + p.id + '\')">تعديل</button></div>' +
      '<div class="big num">' + p.price + '<small>ج.م</small></div>' +
      '<div class="ft"><span>' + p.minutes + ' دقيقة</span><span>' + (p.price / (p.minutes / 60)).toFixed(0) + ' ج / ساعة</span></div>' +
    '</div>'
  ).join('');
}

// إعدادات التشغيل: دقايق السماح في مكان واحد
function renderSettings() {
  const g = document.getElementById('setGrace');
  const c = document.getElementById('setCafe');
  if (!g || !c) return;
  if (document.activeElement !== g) g.value = Math.round((state.settings.graceSeconds || 0) / 60);
  if (document.activeElement !== c) c.value = state.settings.cafeName || '';
}

async function renderReport() {
  const r = await api('/api/report');
  document.getElementById('repRevenue').textContent = money(r.revenue);
  document.getElementById('repSessions').textContent = r.sessions;
  document.getElementById('repHours').textContent = (r.minutes / 60).toFixed(1);
  document.getElementById('repExtras').textContent = money(r.extras);

  // الرسم البياني
  const hours = r.byHour.slice(8, 24);
  const max = Math.max(1, ...hours.map(h => h.revenue));
  document.getElementById('chart').innerHTML = hours.map(h =>
    '<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%">' +
      '<div style="font-size:11px;color:#64717f;text-align:center">' + (h.revenue || '') + '</div>' +
      '<div style="height:' + Math.round((h.revenue / max) * 100) + '%;background:' +
        (h.revenue === max ? '#2ee6c5' : '#1f4a45') + ';border-radius:5px 5px 0 0"></div>' +
    '</div>'
  ).join('');
  document.getElementById('chartLabels').innerHTML = hours.map(h =>
    '<div style="flex:1;text-align:center">' + h.hour + '</div>'
  ).join('');

  const methods = { cash: 'كاش', wallet: 'محفظة', vodafone: 'فودافون كاش' };
  document.getElementById('byMethod').innerHTML = Object.keys(methods).map(k =>
    '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #1a2430">' +
      '<span style="color:#93a1b1">' + methods[k] + '</span>' +
      '<b class="num">' + money(r.byMethod[k] || 0) + ' ج</b></div>'
  ).join('');

  document.getElementById('reportRows').innerHTML = r.rows.length
    ? '<table><tr><th>الجهاز</th><th>العميل</th><th>الباقة</th><th>من</th><th>لـ</th><th>الإجمالي</th></tr>' +
      r.rows.map(s =>
        '<tr><td><b>' + s.device + '</b></td><td>' + esc(s.customer) + '</td><td>' + esc(s.packageName) +
        '</td><td>' + timeOf(s.startedAt) + '</td><td>' + timeOf(s.closedAt) +
        '</td><td><b>' + money(s.total) + ' ج</b></td></tr>'
      ).join('') + '</table>'
    : '<div style="color:#64717f">لسه مفيش جلسات مقفولة النهاردة</div>';
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// ---------- النافذة ----------

function openModal(title, sub, bodyHtml, actionsHtml) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalSub').textContent = sub;
  document.getElementById('modalBody').innerHTML = bodyHtml;
  document.getElementById('modalActions').innerHTML = actionsHtml;
  document.getElementById('mask').classList.remove('hide');
}

function closeModal() {
  document.getElementById('mask').classList.add('hide');
}

// ---------- أفعال الكاشير ----------

const ui = {

  // الضغط على جهاز
  device(id) {
    const d = state.devices.find(x => x.id === id);
    if (!d) return;

    if (!d.session) {
      // جهاز فاضي → فتح جلسة
      const opts = state.packages.map(p =>
        '<option value="' + p.id + '">' + esc(p.name) + ' — ' + p.minutes + ' دقيقة — ' + p.price + ' ج</option>'
      ).join('');
      openModal('فتح جلسة على ' + id, d.locked ? 'الجهاز مقفول دلوقتي، لو فتحت جلسة هيتفتح لوحده.' : 'اختار الباقة واسم العميل',
        '<div class="field"><label>اسم العميل</label><input id="mCustomer" value="عميل" maxlength="40"></div>' +
        '<div class="field"><label>الباقة</label><select id="mPackage">' + opts + '<option value="custom">وقت مخصص</option></select></div>' +
        '<div class="row2 hide" id="customRow">' +
          '<div class="field"><label>دقايق</label><input id="mMinutes" type="number" min="1" value="60"></div>' +
          '<div class="field"><label>السعر</label><input id="mPrice" type="number" min="0" value="15"></div>' +
        '</div>',
        '<button class="btn" onclick="closeModal()">إلغاء</button>' +
        (d.locked ? '<button class="btn" onclick="ui.unlock(\'' + id + '\')">افتح الجهاز</button>' : '') +
        '<button class="btn primary" onclick="ui.openSession(\'' + id + '\')">ابدأ الجلسة</button>'
      );
      document.getElementById('mPackage').onchange = (e) => {
        document.getElementById('customRow').classList.toggle('hide', e.target.value !== 'custom');
      };
      return;
    }

    // فيه جلسة → التفاصيل
    const s = d.session;
    const timeUp = d.left != null && d.left <= 0;   // الوقت خلص (سماح أو مقفول)
    const addOns = (state.settings.addOns || []).map((a, i) =>
      '<button class="btn" onclick="ui.addTime(\'' + id + '\',' + a.minutes + ',' + a.price + ')">+' + a.minutes + ' د · ' + a.price + ' ج</button>'
    ).join('');

    openModal(id + ' · ' + s.customer,
      s.packageName + ' · ' + (timeUp ? 'الوقت خلص' : 'باقي ' + clock(d.left)) + ' · الحساب ' + money(s.total) + ' ج',
      '<div class="field"><label>إضافة وقت</label><div class="row3">' + addOns + '</div></div>' +
      '<div class="row2">' +
        '<div class="field"><label>دقايق مخصصة</label><input id="mAddMin" type="number" min="1" value="30"></div>' +
        '<div class="field"><label>سعرها</label><input id="mAddPrice" type="number" min="0" value="8"></div>' +
      '</div>' +
      '<button class="btn small" onclick="ui.addCustom(\'' + id + '\')">أضف الوقت ده</button>' +
      '<div class="field" style="margin-top:14px"><label>طلب كافيه على الحساب</label>' +
        '<div class="row3"><input id="mExtraName" placeholder="اسم الطلب" value="مشروب">' +
        '<input id="mExtraPrice" type="number" min="0" value="10">' +
        '<button class="btn" onclick="ui.addExtra(\'' + id + '\')">أضف</button></div></div>' +
      (d.callAt ? '<div class="hint" style="color:#f7b955">العميل طلب العامل من شاشته.</div>' : '') +
      (d.locked ? '<div class="hint" style="color:#ff8b95">الجهاز مقفول دلوقتي. الوقت بيكمل وهو مقفول — القفل بيمنع العميل من الاستخدام بس.</div>' : '') +
      (timeUp && !d.locked ? '<div class="hint" style="color:#ff8b95">الوقت خلص على الجهاز ده. زوّد وقت من فوق عشان يرجع للعميل.</div>' : ''),
      '<button class="btn" onclick="closeModal()">إغلاق</button>' +
      (d.callAt ? '<button class="btn" onclick="ui.clearCall(\'' + id + '\')">تم الرد</button>' : '') +
      (d.locked
        ? '<button class="btn" onclick="ui.unlock(\'' + id + '\')">افتح الجهاز</button>'
        : (d.status === 'locked' ? '' : '<button class="btn danger" onclick="ui.lock(\'' + id + '\')">قفل الجهاز</button>')) +
      '<button class="btn primary" onclick="ui.endSession(\'' + id + '\')">إنهاء وتحصيل</button>'
    );
  },

  async openSession(id) {
    const packageId = document.getElementById('mPackage').value;
    const body = {
      device: id,
      customer: document.getElementById('mCustomer').value || 'عميل'
    };
    if (packageId === 'custom') {
      body.minutes = Number(document.getElementById('mMinutes').value);
      body.price = Number(document.getElementById('mPrice').value);
    } else {
      body.packageId = packageId;
    }
    await api('/api/session/open', body);
    closeModal();
    refresh();
  },

  async addTime(id, minutes, price) {
    await api('/api/session/add', { device: id, minutes, price });
    closeModal();
    refresh();
  },

  async addCustom(id) {
    const minutes = Number(document.getElementById('mAddMin').value);
    const price = Number(document.getElementById('mAddPrice').value);
    if (!minutes) return;
    await api('/api/session/add', { device: id, minutes, price });
    closeModal();
    refresh();
  },

  async addExtra(id) {
    const name = document.getElementById('mExtraName').value || 'طلب';
    const price = Number(document.getElementById('mExtraPrice').value);
    if (!price) return;
    await api('/api/session/extra', { device: id, name, price });
    closeModal();
    refresh();
  },

  // قفل الجهاز فورًا، من غير ما نستنى وقت السماح
  async lock(id) {
    await api('/api/device/lock', { device: id, locked: true });
    closeModal();
    refresh();
  },

  async unlock(id) {
    try {
      await api('/api/device/lock', { device: id, locked: false }, { quiet: true });
    } catch (e) {
      if (e.message === 'no_time_left') {
        // الوقت خلص: فتح الجهاز لوحده مش هيفيد، لازم وقت جديد
        alert('وقت الجهاز ده خلص. الفتح لوحده مش كفاية — زوّد وقت عشان يرجع للعميل.');
        ui.device(id);
      } else {
        alert('حصلت مشكلة: ' + e.message);
      }
      return;
    }
    closeModal();
    refresh();
  },

  async clearCall(id) {
    await api('/api/device/call-clear', { device: id });
    closeModal();
    refresh();
  },

  endSession(id) {
    const d = state.devices.find(x => x.id === id);
    const s = d.session;
    openModal('إنهاء الجلسة · ' + id, s.customer + ' · ' + s.packageName,
      '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #1a2430"><span>الباقة</span><b>' + money(s.total - (s.extras || []).reduce((a, e) => a + e.price, 0)) + ' ج</b></div>' +
      '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #1a2430"><span>طلبات الكافيه</span><b>' + money((s.extras || []).reduce((a, e) => a + e.price, 0)) + ' ج</b></div>' +
      '<div class="row2" style="margin-top:12px">' +
        '<div class="field"><label>خصم</label><input id="mDiscount" type="number" min="0" value="0"></div>' +
        '<div class="field"><label>طريقة الدفع</label><select id="mMethod"><option value="cash">كاش</option><option value="wallet">محفظة</option><option value="vodafone">فودافون كاش</option></select></div>' +
      '</div>',
      '<button class="btn" onclick="closeModal()">رجوع</button>' +
      '<button class="btn primary" onclick="ui.confirmEnd(\'' + id + '\')">تحصيل وإنهاء</button>'
    );
  },

  async confirmEnd(id) {
    const discount = Number(document.getElementById('mDiscount').value) || 0;
    const method = document.getElementById('mMethod').value;
    const r = await api('/api/session/end', { device: id, discount, method });
    closeModal();
    refresh();
    alert('تم التحصيل: ' + money(r.total) + ' ج');
  },

  async saveSettings() {
    await api('/api/settings/update', {
      graceMinutes: Number(document.getElementById('setGrace').value),
      cafeName: document.getElementById('setCafe').value
    });
    refresh();
    alert('تم حفظ الإعدادات.');
  },

  // الباقات
  editPackage(id) {
    const p = state.packages.find(x => x.id === id);
    openModal('تعديل باقة', esc(p.name),
      '<div class="field"><label>الاسم</label><input id="pName" value="' + esc(p.name) + '"></div>' +
      '<div class="row2">' +
        '<div class="field"><label>الدقايق</label><input id="pMinutes" type="number" min="1" value="' + p.minutes + '"></div>' +
        '<div class="field"><label>السعر</label><input id="pPrice" type="number" min="0" value="' + p.price + '"></div>' +
      '</div>',
      '<button class="btn" onclick="closeModal()">إلغاء</button>' +
      '<button class="btn primary" onclick="ui.savePackage(\'' + p.id + '\')">حفظ</button>'
    );
  },

  async savePackage(id) {
    await api('/api/packages/update', {
      id,
      name: document.getElementById('pName').value,
      minutes: Number(document.getElementById('pMinutes').value),
      price: Number(document.getElementById('pPrice').value)
    });
    closeModal();
    refresh();
  },

  addPackage() {
    openModal('باقة جديدة', 'اكتب اسم الباقة ومدتها وسعرها',
      '<div class="field"><label>الاسم</label><input id="pName" value="باقة جديدة"></div>' +
      '<div class="row2">' +
        '<div class="field"><label>الدقايق</label><input id="pMinutes" type="number" min="1" value="120"></div>' +
        '<div class="field"><label>السعر</label><input id="pPrice" type="number" min="0" value="30"></div>' +
      '</div>',
      '<button class="btn" onclick="closeModal()">إلغاء</button>' +
      '<button class="btn primary" onclick="ui.createPackage()">أضف الباقة</button>'
    );
  },

  async createPackage() {
    await api('/api/packages/add', {
      name: document.getElementById('pName').value,
      minutes: Number(document.getElementById('pMinutes').value),
      price: Number(document.getElementById('pPrice').value)
    });
    closeModal();
    refresh();
  }
};

// ---------- التشغيل ----------

function switchTab(name) {
  tab = name;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  document.getElementById('tab-devices').style.display = name === 'devices' ? '' : 'none';
  document.getElementById('tab-packages').style.display = name === 'packages' ? '' : 'none';
  document.getElementById('tab-report').style.display = name === 'report' ? '' : 'none';
  document.getElementById('pageTitle').textContent =
    name === 'devices' ? 'الأجهزة' : name === 'packages' ? 'الباقات' : 'تقرير اليوم';
  if (name === 'report') renderReport();
}

// عشان تقدر تفتح أي تبويب من اللينك مباشرة:  http://localhost:3000/#report
function tabFromHash() {
  const h = (location.hash || '').replace('#', '');
  if (['devices', 'packages', 'report'].includes(h)) switchTab(h);
}
window.addEventListener('hashchange', tabFromHash);

async function refresh() {
  state = await api('/api/state');
  document.getElementById('cafeName').textContent = state.settings.cafeName;
  renderGrid();
  renderPackages();
  renderSettings();
  if (tab === 'report') renderReport();
}

function tickClock() {
  const d = new Date();
  document.getElementById('clock').textContent = d.toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
  document.getElementById('date').textContent = d.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
}

document.querySelectorAll('nav button').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
document.getElementById('mask').onclick = (e) => { if (e.target.id === 'mask') closeModal(); };

tickClock();
setInterval(tickClock, 15000);
refresh().then(tabFromHash);
setInterval(refresh, 2000);   // كل ثانيتين بنسأل السيرفر
