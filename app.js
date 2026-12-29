const el = id => document.getElementById(id);
const fmt = n => n.toFixed(n < 10 ? 2 : 1);
const pauseFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
const random = () => Math.random().toString(36).slice(2);
let running = false;

function gauge(mbps) {
  el('live').textContent = fmt(mbps);
  const fraction = Math.max(0, Math.min(1, Math.log10(1 + mbps) / Math.log10(1001)));
  el('arc').style.strokeDashoffset = String(100 * (1 - fraction));
}
function progress(percent) {
  el('progress-fill').style.width = Math.min(100, percent) + '%';
}
function median(values) {
  const sorted = [...values].sort((a,b) => a-b);
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i-1] + sorted[i]) / 2;
}
async function pingTest() {
  const samples = [];
  for (let i = 0; i < 9; i++) {
    const t = performance.now();
    const response = await fetch('/measure/ping?t=' + random(), { cache:'no-store' });
    if (!response.ok) throw Error('تعذر الاتصال بخادم الاختبار.');
    await response.text();
    if (i > 0) samples.push(performance.now() - t);
  }
  const changes = samples.slice(1).map((v,i) => Math.abs(v - samples[i]));
  return { latency:median(samples), jitter:median(changes) };
}
async function throughput(direction, baseProgress) {
  const duration = 4500;
  const byteLimit = 256 * 1024 * 1024;
  const controller = new AbortController();
  let bytes = 0;
  let failure = null;
  const payload = new Uint8Array(512 * 1024);
  for (let i = 0; i < payload.length; i += 65536)
    crypto.getRandomValues(payload.subarray(i, i + 65536));
  const start = performance.now();
  const deadline = start + duration;
  const timeout = setTimeout(() => controller.abort(), duration);
  const ticker = setInterval(() => {
    const elapsed = Math.max(1, performance.now() - start);
    gauge(bytes * 8 / (elapsed * 1000));
    progress(baseProgress + Math.min(35, elapsed / duration * 35));
  }, 150);
  async function stream() {
    try {
      while (!controller.signal.aborted && performance.now() < deadline) {
        if (direction === 'download') {
          const response = await fetch('/measure/download?t=' + random(), {
            cache:'no-store', signal:controller.signal
          });
          if (!response.ok || !response.body) throw Error('تعذر قياس التحميل.');
          const reader = response.body.getReader();
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes >= byteLimit) { controller.abort(); break; }
          }
        } else {
          const response = await fetch('/measure/upload?t=' + random(), {
            method:'POST', body:payload, cache:'no-store', signal:controller.signal
          });
          if (!response.ok) throw Error('تعذر قياس الرفع.');
          const result = await response.json();
          bytes += result.bytes;
          if (bytes >= byteLimit) controller.abort();
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        failure = error;
        controller.abort();
      }
    }
  }
  try {
    await Promise.all([stream(), stream(), stream()]);
  } finally {
    clearTimeout(timeout);
    clearInterval(ticker);
  }
  if (failure) throw failure;
  const elapsed = performance.now() - start;
  if (!bytes || elapsed <= 0) throw Error('لم تصل بيانات كافية للقياس. حاول مجددًا.');
  return bytes * 8 / (elapsed * 1000);
}
function historyData() {
  try { return JSON.parse(localStorage.getItem('netpulseHistory') || '[]'); }
  catch { return []; }
}
function showHistory() {
  const list = historyData();
  const container = el('history-list');
  container.replaceChildren();
  el('clear').hidden = !list.length;
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'ستظهر نتائجك هنا بعد أول اختبار.';
    container.append(p);
    return;
  }
  for (const item of list.slice(0,10)) {
    const row = document.createElement('div');
    row.className = 'history-row';
    const date = document.createElement('span');
    date.textContent = new Date(item.date).toLocaleString('ar');
    const result = document.createElement('b');
    result.dir = 'ltr';
    result.textContent = '↓ ' + fmt(item.down) + ' Mbps · ↑ ' + fmt(item.up) + ' Mbps · ' + item.ping.toFixed(1) + ' ms';
    row.append(date, result);
    container.append(row);
  }
}
el('start').onclick = async () => {
  if (running) return;
  running = true;
  el('start').disabled = true;
  el('start').textContent = 'جارٍ الاختبار';
  ['download','upload','latency','jitter'].forEach(id => el(id).textContent = '—');
  el('live').textContent = '—';
  el('arc').style.strokeDashoffset = '100';
  progress(0);
  try {
    el('status').textContent = 'قياس زمن الاستجابة…';
    const ping = await pingTest();
    el('latency').textContent = ping.latency.toFixed(1);
    el('jitter').textContent = ping.jitter.toFixed(1);
    progress(15);
    el('status').textContent = 'قياس سرعة التحميل…';
    await pauseFrame();
    const down = await throughput('download', 15);
    el('download').textContent = fmt(down);
    progress(50);
    el('status').textContent = 'قياس سرعة الرفع…';
    const up = await throughput('upload', 50);
    el('upload').textContent = fmt(up);
    gauge(down);
    progress(100);
    el('status').textContent = 'اكتمل الاختبار · العداد يعرض سرعة التحميل';
    try {
      const list = [{ date:Date.now(), down, up, ping:ping.latency }, ...historyData()].slice(0,10);
      localStorage.setItem('netpulseHistory', JSON.stringify(list));
    } catch {}
    showHistory();
  } catch (error) {
    el('status').textContent = error.message || 'تعذر الاختبار. حاول مجددًا.';
  } finally {
    running = false;
    el('start').disabled = false;
    el('start').textContent = 'إعادة الاختبار';
  }
};
el('clear').onclick = () => {
  try { localStorage.removeItem('netpulseHistory'); } catch {}
  showHistory();
};
showHistory();
