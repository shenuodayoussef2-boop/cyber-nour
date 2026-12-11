// ============================================================
//  شاشة العميل — بتسأل السيرفر كل ثانيتين وتعرض الوقت الباقي
//  ملحوظة مهمة: الصفحة دي في المتصفح، يعني العميل يقدر يقفلها.
//  السيرفر بيسجل آخر مرة الصفحة كلمته، والكاشير بيشوف "الصفحة اتقفلت".
// ============================================================

const params = new URLSearchParams(location.search);
const deviceId = params.get('id') || 'PC-01';

let lastLeft = 0;        // الثواني اللي السيرفر قالها
let syncedAt = 0;        // وقتها بالساعة المحلية
let status = 'free';
let session = null;

function clock(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const p = x => String(x).padStart(2, '0');
  return h > 0 ? h + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s);
}

const money = n => Number(n || 0).toFixed(2);
const timeOf = ts => new Date(ts).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });

async function poll() {
  try {
    const r = await fetch('/api/device?id=' + encodeURIComponent(deviceId));
    const d = await r.json();
    status = d.status;
    session = d.session;
    lastLeft = d.left == null ? 0 : d.left;
    syncedAt = Date.now();

    document.getElementById('cafeName').textContent = d.cafeName;
    document.getElementById('devName').textContent = d.id;
    document.getElementById('footDevice').textContent = d.id;
  } catch (e) {
    // لو الشبكة قطعت، بنسيب العداد شغال بالحساب المحلي
  }
  draw();
}

function draw() {
  const left = lastLeft - (Date.now() - syncedAt) / 1000;

  // الساعة
  document.getElementById('clock').textContent =
    new Date().toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });

  const lock = document.getElementById('lock');
  const showLock = status === 'locked' || (session && left <= 0);

  if (!session) {
    document.getElementById('label').textContent = 'الجهاز جاهز';
    document.getElementById('time').textContent = '—';
    document.getElementById('time').className = 'time small';
    document.getElementById('meta').textContent =
      status === 'locked' ? 'الجهاز مقفول من الكاشير' : 'قول للكاشير يفتحلك جلسة';
    lock.classList.toggle('hide', status !== 'locked');
    if (status === 'locked') {
      document.getElementById('lockTitle').textContent = 'الجهاز مقفول';
      document.getElementById('lockText').textContent = 'الكاشير قفل الجهاز ده. اسأله يفتحه.';
      document.getElementById('lockDevice').textContent = deviceId;
      document.getElementById('lockPackage').textContent = '—';
      document.getElementById('lockTotal').textContent = '—';
    }
    return;
  }

  // فيه جلسة
  document.getElementById('label').textContent = 'وقتك الباقي';
  document.getElementById('time').className = 'time';
  document.getElementById('time').textContent = clock(left);
  document.getElementById('meta').textContent =
    session.customer + ' · ' + session.packageName + ' · ينتهي ' + timeOf(session.endsAt) +
    ' · الحساب ' + money(session.total) + ' ج';

  document.getElementById('lockDevice').textContent = deviceId;
  document.getElementById('lockPackage').textContent = session.packageName;
  document.getElementById('lockTotal').textContent = money(session.total) + ' ج';

  if (status === 'locked') {
    // الكاشير قفل الجهاز (ممكن يكون لسه فيه وقت) أو الوقت خلص وعدّى وقت السماح
    document.getElementById('time').style.color = '#ff8b95';
    document.getElementById('lockTitle').textContent = left > 0 ? 'الجهاز مقفول' : 'الوقت خلص';
    document.getElementById('lockText').textContent = left > 0
      ? 'الكاشير قفل الجهاز. اسأله يفتحه.'
      : 'الجهاز مقفول لحد ما تجدد الوقت من الكاشير.';
    lock.classList.remove('hide');
  } else if (left > 0) {
    document.getElementById('time').style.color = left < 600 ? '#ffd08a' : '#fff';
    lock.classList.add('hide');
  } else if (status !== 'locked') {
    // وقت السماح: الوقت خلص بس لسه فيه دقايق قبل القفل
    document.getElementById('time').style.color = '#ff8b95';
    document.getElementById('lockTitle').textContent = 'الوقت خلص';
    document.getElementById('lockText').textContent =
      'خلص وقتك، الجهاز هيتقفل خلال دقايق. جدد من الكاشير عشان تكمل.';
    lock.classList.remove('hide');
  } else {
    document.getElementById('time').style.color = '#ff8b95';
    document.getElementById('lockTitle').textContent = 'الوقت خلص';
    document.getElementById('lockText').textContent = 'الجهاز مقفول لحد ما تجدد الوقت من الكاشير.';
    lock.classList.remove('hide');
  }
}

function fullscreen() {
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
}

async function callStaff() {
  await fetch('/api/device/call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device: deviceId })
  });
  alert('تم نداء الكاشير.');
}

poll();
setInterval(poll, 2000);    // كل ثانيتين نسأل السيرفر
setInterval(draw, 250);     // والعداد بيتحرك كل ربع ثانية
