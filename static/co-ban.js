'use strict';
/* Phần nền: trạng thái, gọi máy chủ, tiện ích, biểu tượng, hộp thoại, lời nhắc.
   Trình duyệt chỉ hiển thị và gửi yêu cầu. Mọi quy tắc (ai được xem, ai được làm gì) do máy chủ kiểm tra. */

let CFG = null;    // cấu hình chung từ máy chủ
let S = null;      // trạng thái từ máy chủ, đã lọc theo quyền của người đang đăng nhập
let PENDING = [];  // chế độ demo: hồ sơ đang chờ người bệnh trả lời
const HOUR = 3600e3;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* trình duyệt chặn lưu thì thôi */ } },
};
const ui = { tab: 'home', sel: null, mode: null, dt: 'tong', view: store.get('ct-view') || 'bang', q: '', fs: '', fp: '', qa: '', onlyBlocked: false, csvMsg: '', bell: false };
ui.demoView = store.get('ct-demo-view') !== '0';
const DEMO_ON = () => !!(CFG && CFG.demo && ui.demoView);

/* ---------- giao diện sáng, tối ---------- */
const themeNow = () => document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
function setTheme(t) { document.documentElement.dataset.theme = t; store.set('ct-theme', t); }
if (store.get('ct-theme')) document.documentElement.dataset.theme = store.get('ct-theme');

/* ---------- tiện ích ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const VNTZ = { timeZone: 'Asia/Ho_Chi_Minh', hour12: false };
const dtf = new Intl.DateTimeFormat('vi-VN', { ...VNTZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const stf = new Intl.DateTimeFormat('vi-VN', { ...VNTZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const htf = new Intl.DateTimeFormat('vi-VN', { ...VNTZ, hour: '2-digit', minute: '2-digit' });
const fmt = ms => dtf.format(new Date(ms)), fmtS = ms => stf.format(new Date(ms)).replace('-', '/'), fmtH = ms => htf.format(new Date(ms));
/* Cùng ngày thì chỉ ghi giờ */
const fmtT = ms => local(ms).slice(0, 10) === local(now()).slice(0, 10) ? fmtH(ms) : fmtS(ms);
const fmtDate = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : esc(s || ''); };
const now = () => (S && S.now) || Date.now();
const local = ms => new Date(ms + 7 * HOUR).toISOString().slice(0, 16);      // giờ Việt Nam, dạng datetime-local
const simLocal = () => local(now());
const dec = n => String(n).replace('.', ',');
/* Khoảng thời gian đọc được: "3 giờ 20 phút" */
function span(ms) {
  const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), p = m % 60;
  return d ? `${d} ngày${h ? ` ${h} giờ` : ''}` : h ? `${h} giờ${p ? ` ${p} phút` : ''}` : `${p} phút`;
}
const ageOf = s => { const y = /^\d{4}-/.test(s || '') ? Math.floor((now() - Date.parse(s)) / (365.25 * 864e5)) : -1; return y < 0 ? '' : y ? y + ' tuổi' : 'dưới 1 tuổi'; };
const whoName = w => CFG.FAC[w] ? CFG.FAC[w].name : w;
const FN = f => esc(whoName(f));          // tên cơ sở do quản trị nhập nên luôn thoát ký tự
const CODE = f => esc(CFG.FAC[f] ? CFG.FAC[f].code : f);
const SPN = c => CFG.SP[c] || '';
const R = id => (S && S.refs || []).find(r => r.id === id);
const val = id => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };
const on = id => { const e = document.getElementById(id); return !!(e && e.checked); };
const refEx = n => `CT-${CFG.FAC.A.code}-${new Date(now() + 7 * HOUR).getUTCFullYear()}-${String(n).padStart(4, '0')}`;
const kind = { 'Nháp': 'mute', 'Chờ đồng ý': 'warn', 'Đã gửi': 'info', 'Gửi thất bại': 'bad', 'Đã nhận hồ sơ': 'info', 'Đang xem xét': 'info', 'Cần bổ sung': 'warn', 'Được tiếp nhận': 'good', 'Từ chối tiếp nhận': 'bad', 'Người bệnh đã đến': 'good', 'Hoàn tất': 'good', 'Người bệnh từ chối': 'bad', 'Đã đóng': 'mute', 'Đã hủy': 'mute' };
const chip = (k, t) => `<span class="chip c-${k}">${t}</span>`;
const pill = s => chip(kind[s] || 'mute', esc(s));
const labKind = { 'Đủ căn cứ': 'good', 'Cần xem lại': 'warn', 'Chưa đủ thông tin': 'mute' };
const capText = c => c === 'CO_THE' ? 'Còn khả năng' : c === 'HAN_CHE' ? 'Hạn chế' : 'Chưa cập nhật';
const capKind = c => c === 'CO_THE' ? 'good' : c === 'HAN_CHE' ? 'warn' : 'mute';
const capOf = (f, sp) => (S && S.cap || {})[f + '|' + sp] || null;
const bedsOf = (f, sp) => (S && S.beds || {})[f + '|' + sp] || null;
const shareText = a => a && a.length ? a.map(k => CFG.SCOPES[k]).join(', ') : 'Không chia sẻ dữ liệu';
const PRI = { capcuu: ['bad', 'Cấp cứu'], khan: ['warn', 'Khẩn'], thuong: ['mute', 'Thường'] };
const priChip = (p, all) => p === 'thuong' && !all ? '' : chip(PRI[p][0] + ' solid', PRI[p][1]);
const who2 = (w, p) => esc(whoName(w)) + (p ? `<div class="sub">${esc(p)}</div>` : '');

/* ---------- gọi máy chủ ---------- */
async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, { method, credentials: 'same-origin', headers: method === 'POST' ? { 'Content-Type': 'application/json' } : {}, body: method === 'POST' ? JSON.stringify(body || {}) : undefined });
  } catch (e) { return { status: 0, ok: false, msg: 'Lỗi: không kết nối được máy chủ' }; }
  let data = {}; try { data = await res.json(); } catch (e) { /* phản hồi không phải JSON */ }
  return Object.assign({ status: res.status }, data);
}
const refOp = (op, body) => api('POST', `/api/refs/${encodeURIComponent(ui.sel)}/${op}`, body);

/* ---------- đang xử lý ---------- */
let busy = false, lastBtn = null;
function setBusy(v) {
  busy = v;
  document.documentElement.classList.toggle('busy', v);
  $$('.btn.wait').forEach(b => b.classList.remove('wait'));
  if (v && lastBtn && lastBtn.isConnected) lastBtn.classList.add('wait');
  lastBtn = null;
}
document.addEventListener('click', e => { if (!busy) lastBtn = e.target.closest('.btn'); }, true);

/* ---------- lời nhắc ngắn ---------- */
let toastTimer;
function toast(msg) {
  if (!msg) return;
  const k = /^Chặn|^Lỗi|^Chưa đăng nhập/.test(msg) ? 'bad' : /^Cảnh báo/.test(msg) ? 'warn' : 'good', el = $('#toast');
  el.innerHTML = `${ic(k === 'good' ? 'check' : 'alert')}<span>${esc(msg)}</span>`; el.className = 'toast t-' + k; el.hidden = false;
  if (el.showPopover) { try { el.hidePopover(); } catch (e) { /* chưa mở */ } el.showPopover(); }      // nằm trên cả hộp thoại
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, k === 'good' ? 4200 : 6500);
}

/* ---------- hộp thoại ---------- */
function openDlg(title, body, { form = '', submit = '', bad = false, wide = false, note = '' } = {}) {
  const d = $('#dlg');
  d.className = wide ? 'wide' : '';
  d.innerHTML = `<form class="dlg-in" data-form="${form}" novalidate><header><h2 id="dlg-t">${title}</h2><button class="btn ghost icon" type="button" data-act="dlgclose" aria-label="Đóng">${ic('x')}</button></header>
    ${note ? `<p class="sub">${note}</p>` : ''}<div class="dlg-b">${body}</div>
    ${submit ? `<footer><button class="btn" type="button" data-act="dlgclose">Thôi</button><button class="btn ${bad ? 'bad solid' : 'pri'}" type="submit">${submit}</button></footer>` : ''}</form>`;
  if (!d.open) d.showModal();
  syncIf();
}
const closeDlg = () => { const d = $('#dlg'); if (d.open) d.close(); };
let askDone = null;
/* Hỏi lại trước khi làm việc không hoàn tác được */
function ask(title, body, submit, bad = true) {
  return new Promise(res => { openDlg(esc(title), `<p>${esc(body)}</p>`, { form: 'ask', submit, bad }); askDone = res; });
}
$('#dlg').addEventListener('close', () => { if (askDone) { askDone(false); askDone = null; } });
$('#dlg').addEventListener('click', e => { if (e.target === e.currentTarget) closeDlg(); });
/* Ẩn phần chưa cần trả lời theo ô đang chọn */
function syncIf() { $$('[data-if]').forEach(e => { e.hidden = !on(e.dataset.if); }); }

/* ---------- chú thích khi rê chuột vào biểu đồ ---------- */
function tip(e) {
  const t = e.target.closest && e.target.closest('[data-tip]'), el = $('#tip');
  if (!t) { el.hidden = true; return; }
  el.textContent = t.dataset.tip; el.hidden = false;
  const b = t.getBoundingClientRect(), w = el.offsetWidth;
  el.style.left = Math.min(innerWidth - w - 8, Math.max(8, b.left + b.width / 2 - w / 2)) + 'px';
  el.style.top = Math.max(8, b.top - el.offsetHeight - 8) + 'px';
}
document.addEventListener('mouseover', tip);
document.addEventListener('focusin', tip);

/* ---------- biểu tượng ---------- */
const ICONS = {
  home: '<path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-7A2 2 0 0 0 16.700 4H7.300a2 2 0 0 0-1.800 1z"/>',
  net: '<circle cx="5" cy="12" r="2.500"/><circle cx="19" cy="5" r="2.500"/><circle cx="19" cy="19" r="2.500"/><path d="M7.500 12H12l4.800-5.700M12 12l4.800 5.700"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  board: '<rect x="3" y="4" width="5" height="16" rx="1.500"/><rect x="10" y="4" width="5" height="10" rx="1.500"/><rect x="17" y="4" width="4" height="13" rx="1.500"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.300 3.900 1.800 18a2 2 0 0 0 1.700 3h17a2 2 0 0 0 1.700-3L13.700 3.900a2 2 0 0 0-3.400 0z"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.700 21a2 2 0 0 1-3.400 0"/>',
  gear: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.900M16 3.100a4 4 0 0 1 0 7.800"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.300-4.300"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m4 12 5 5L20 6"/>', back: '<path d="M19 12H5M12 19l-7-7 7-7"/>', next: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  moon: '<path d="M21 12.800A9 9 0 1 1 11.200 3a7 7 0 0 0 9.800 9.800z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.900 4.900l1.400 1.400M17.700 17.700l1.400 1.400M2 12h2M20 12h2M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  truck: '<path d="M1 5h13v11H1zM14 9h4l4 4v3h-8z"/><circle cx="6" cy="18.500" r="2"/><circle cx="18" cy="18.500" r="2"/><path d="M7.500 8v5M5 10.500h5"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  down: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9a2.500 2.500 0 0 1 5 .5c0 1.700-2.500 2-2.500 3.500M12 17h.01"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>', key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H3V3h12v2"/>',
  lab: '<path d="M9 3h6M10 3v6L4.500 18.500A1.700 1.700 0 0 0 6 21h12a1.700 1.700 0 0 0 1.500-2.500L14 9V3M7 15h10"/>', file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>',
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const mark = '<span class="mark"><svg viewBox="0 0 24 24" fill="none" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 5v14M3 12h16" stroke="#fff"/><path d="M15.500 7.200 20.600 12l-5.100 4.800" stroke="#ffd27a"/></svg></span>';
const logo = () => `<div class="logo">${mark}<div><b>Cổng chuyển tuyến</b><span>Điều phối liên bệnh viện</span></div></div>`;
const onPatientPage = () => location.pathname === '/nguoi-benh';
