'use strict';
/* Vẽ trang, xử lý thao tác, hộp thoại, tìm nhanh và tự cập nhật. */

async function refresh() {
  const [d, c] = await Promise.all([api('GET', '/api/state'), api('GET', '/api/config')]);
  if (c.status === 200) CFG = c;
  if (d.status !== 0) S = d.status === 200 ? d : null;       // mất mạng thoáng qua thì giữ màn hình đang xem
  if (!S && CFG && CFG.demo) { const p = await api('GET', '/api/demo/pending'); PENDING = p.refs || []; }
  if (S && ui.sel && S.me.kind === 'facility' && !R(ui.sel)) { ui.sel = null; if (ui.mode === 'edit') ui.mode = null; }
}
/* Gửi một thao tác, tải lại trạng thái, vẽ lại và báo kết quả */
async function act(promise, keep) {
  setBusy(true);
  try {
    const d = await promise;
    await refresh(); render(keep);
    if (d && d.msg) toast(d.msg);
    return d || {};
  } finally { setBusy(false); }
}
/* Thao tác từ hộp thoại: chỉ đóng khi máy chủ nhận, để không mất chữ đã gõ */
const dlgAct = p => act(p, true).then(d => { if (d.ok) { closeDlg(); render(); } return d; });

/* ---------- vẽ trang ---------- */
function render(keep) {
  if (!CFG) return;
  const focus = document.activeElement && document.activeElement.id, same = ui.lastSel === ui.sel && ui.lastTab === ui.tab;
  const snap = keep ? $$('#app input[id],#app textarea[id],#app select[id]').filter(e => e.type !== 'file' && e.type !== 'password').map(e => /^(checkbox|radio)$/.test(e.type) ? [e.id, e.checked, 1] : [e.id, e.value]) : [];
  const opened = $$('#app details[id]').map(e => [e.id, e.open]), board = $('[data-keep=board]'), left = board ? board.scrollLeft : 0;
  ui.lastSel = ui.sel; ui.lastTab = ui.tab;
  if (S) { const want = S.me.kind === 'patient' ? '/nguoi-benh' : '/'; if (location.pathname !== want) history.replaceState(null, '', want); }
  const k = S && S.me.kind, app = $('#app');
  app.innerHTML = (!S ? loginView() : k === 'facility' ? facilityView(S.me.fac) : k === 'patient' ? patientView() : k === 'manager' ? managerView() : adminView())
    + (CFG.demo && (!S || k === 'patient') ? `<button class="fab" data-act="demoview" role="switch" aria-checked="${ui.demoView}" title="Ctrl Shift D"><i></i>Demo</button>` : '');
  app.classList.toggle('enter', !keep && !same);
  snap.forEach(([id, v, box]) => { const e = document.getElementById(id); if (!e) return; if (box) e.checked = v; else if (e.value !== v) e.value = v; });
  if (same) opened.forEach(([id, o]) => { const e = document.getElementById(id); if (e) e.open = o; });
  if (same && $('[data-keep=board]')) $('[data-keep=board]').scrollLeft = left;
  const ms = $('.msgs'); if (ms) ms.scrollTop = ms.scrollHeight;
  syncIf();
  if (ui.mode) refreshSuggest();
  applyFilters();
  if (focus) { const el = document.getElementById(focus); if (el && app.contains(el) && (el.tagName === 'SELECT' || keep)) el.focus({ preventScroll: true }); }
}
function applyFilters() {
  const q = ui.q.trim().toLowerCase(), rows = $$('[data-item]'); let shown = 0;
  rows.forEach(r => { r.hidden = !((!q || r.dataset.search.includes(q)) && (!ui.fs || r.dataset.state === ui.fs) && (!ui.fp || r.dataset.pri === ui.fp)); if (!r.hidden) shown++; });
  $$('.col').forEach(c => { const n = c.querySelectorAll('[data-item]:not([hidden])').length; c.querySelector('header span').textContent = n; c.querySelector('.empty').hidden = !!n; c.hidden = !!ui.fs && c.dataset.col !== ui.fs; });
  const nf = $('#nofilter'); if (nf) nf.hidden = !(rows.length && !shown);
  const qa = ui.qa.trim().toLowerCase(), trs = $$('tr[data-search]:not([data-item])'); let na = 0;
  trs.forEach(tr => { tr.hidden = !!qa && !tr.dataset.search.includes(qa); if (!tr.hidden) na++; });
  const n2 = $('#nofilter-a'); if (n2) n2.hidden = !(trs.length && !na);
}
const PRO_FORM = ['ho_ten', 'ngay_sinh', 'gioi_tinh', 'dinh_danh', 'chuyen_khoa', 'chan_doan', 'ly_do', 'dia_chi', 'bhyt', 'dan_toc', 'nghe_nghiep', 'icd', 'lam_sang', 'dieu_tri', 'tinh_trang'];
const formData = () => Object.fromEntries(PRO_FORM.map(k => [k, val('f-' + k)]));
const formPri = () => on('f-pri-khan') ? 'khan' : 'thuong';

async function openRef(id, tab) {
  setBusy(true);
  try {
    const d = await api('GET', '/api/refs/' + encodeURIComponent(id));
    await refresh();
    if (d.status !== 200 || !R(d.id)) { ui.sel = null; ui.mode = null; render(); return toast(d.msg || 'Lỗi: không mở được hồ sơ'); }
    if (!ui.sel) history.pushState({ ref: 1 }, '');          // nút quay lại của điện thoại trở về danh sách
    if (ui.tab === 'net') ui.tab = R(d.id).sender === S.me.fac ? 'sent' : 'inbox';
    Object.assign(ui, { sel: d.id, mode: null, dt: tab || 'tong' });
    render(); scrollTo(0, 0);
  } finally { setBusy(false); }
}
function goBack() { if (history.state && history.state.ref) history.back(); else { ui.sel = null; ui.mode = null; render(); } }
addEventListener('popstate', () => { ui.sel = null; ui.mode = null; closeDlg(); render(); });

/* ---------- các hộp thoại ---------- */
const fld = (id, label, extra = '', full) => `<label class="fl${full ? ' full' : ''}" for="${id}">${label}<input id="${id}" autocomplete="off" ${extra}></label>`;
const area = (id, label, v = '') => `<label class="fl full" for="${id}">${label}<textarea id="${id}" rows="3">${esc(v)}</textarea></label>`;
const opts = (list, cur) => list.map(x => `<option${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('');
const apptFields = a => `<div class="grid2">${fld('ap-at', 'Giờ hẹn', `type="datetime-local" min="${simLocal()}" value="${local(a ? a.at : Math.ceil((now() + 4 * HOUR) / (HOUR / 2)) * (HOUR / 2))}"`)}
  ${fld('ap-dept', 'Khoa tiếp nhận', `value="${esc(a && a.dept)}"`)}${fld('ap-room', 'Giường', `value="${esc(a && a.room)}"`)}${fld('ap-contact', 'Người liên hệ', `value="${esc(a && a.contact)}"`)}${area('ap-note', 'Dặn dò người bệnh', a && a.note)}</div>`;
const readAppt = () => ({ at: val('ap-at'), dept: val('ap-dept'), room: val('ap-room'), contact: val('ap-contact'), note: val('ap-note') });
const DLG = {
  dlgrec: r => openDlg('Ghi nhận trả lời tại quầy', answerFields('rc', FN(r.receiver)) + area('rc-note', 'Căn cứ: số phiếu có chữ ký, người chứng kiến'), { form: 'record', submit: 'Lưu câu trả lời' }),
  dlgem: () => openDlg('Gửi theo luồng cấp cứu', `<div class="grid2"><label class="fl" for="em-kind">Loại ngoại lệ<select id="em-kind"><option>Cấp cứu</option><option>Bắt buộc chữa bệnh</option></select></label>${fld('em-decider', 'Người quyết định')}${fld('em-contact', 'Đã liên hệ ai ở nơi nhận', '', 1)}${area('em-reason', 'Lý do không chờ người bệnh trả lời')}</div>`,
    { form: 'emergency', submit: 'Gửi cấp cứu', bad: true, note: 'Hồ sơ đi ngay, không chờ người bệnh trả lời. Ý kiến người bệnh được bổ sung sau.' }),
  dlgaccept: () => openDlg('Tiếp nhận người bệnh', `<label class="opt"><input type="checkbox" id="ap-on" checked> Đặt luôn giờ hẹn và giường</label><div data-if="ap-on">${apptFields()}</div>`, { form: 'accept', submit: 'Tiếp nhận' }),
  dlgmore: () => openDlg('Yêu cầu bổ sung', area('why', 'Cần nơi gửi bổ sung gì?'), { form: 'more', submit: 'Gửi yêu cầu' }),
  dlgreject: () => openDlg('Từ chối tiếp nhận', area('why', 'Lý do, nơi gửi sẽ đọc để chọn nơi khác'), { form: 'reject', submit: 'Từ chối', bad: true }),
  dlgrd: r => openDlg('Chuyển sang nơi nhận khác', `<div class="picks">${rankFacs(r.sender, r.data.chuyen_khoa, r.receiver).map((o, i) => `<label class="pickf"><span><input type="radio" name="rd" id="rd-${o.x}" value="${o.x}"${i ? '' : ' checked'}> <b>${FN(o.x)}</b>${i ? '' : chip('good solid', 'Nên chọn')}</span><span class="whys">${o.why.map(w => chip(w[0], w[1])).join('')}</span></label>`).join('')}</div>`,
    { form: 'redirect', submit: 'Chuyển hướng', note: 'Web tạo hồ sơ mới từ hồ sơ này và hỏi lại ý kiến người bệnh.' }),
  dlgtrip: r => openDlg(r.trip ? 'Cập nhật chuyến đi' : 'Báo người bệnh lên đường', `<div class="grid2"><label class="fl" for="tr-vehicle">Phương tiện<select id="tr-vehicle">${opts(CFG.VEHICLES, r.trip && r.trip.vehicle)}</select></label>
    ${fld('tr-eta', 'Còn bao nhiêu phút thì đến', `type="number" min="10" max="1440" value="${r.trip ? Math.max(10, Math.round((r.trip.eta - now()) / 60000)) : 240}"`)}${fld('tr-escort', 'Người hộ tống', `value="${esc(r.trip && r.trip.escort)}"`)}${fld('tr-phone', 'Số liên hệ trên xe', `value="${esc(r.trip && r.trip.phone)}"`)}${area('tr-cond', 'Tình trạng lúc đi', r.trip && r.trip.cond)}</div>`, { form: 'trip', submit: r.trip ? 'Cập nhật' : 'Báo lên đường' }),
  dlgappt: r => openDlg(r.appt ? 'Đổi lịch hẹn' : 'Đặt lịch hẹn và giường', apptFields(r.appt), { form: 'appt', submit: 'Lưu lịch hẹn', note: 'Nơi gửi và người bệnh đều thấy lịch này.' }),
  dlgout: r => openDlg('Phản hồi kết quả điều trị', `<div class="grid2"><label class="fl full" for="oc-result">Tình trạng hiện tại<select id="oc-result">${opts(CFG.RESULTS, r.outcome && r.outcome.result)}</select></label>${area('oc-dx', 'Chẩn đoán', r.outcome && r.outcome.dx)}${area('oc-treat', 'Xử trí', r.outcome && r.outcome.treat)}${area('oc-follow', 'Dặn dò để nơi gửi theo dõi', r.outcome && r.outcome.follow)}</div>`, { form: 'outcome', submit: 'Gửi cho nơi gửi' }),
};
function accountDlg() {
  const me = S.me;
  openDlg(esc(me.name || 'Tài khoản'), `<p class="sub">${me.kind === 'facility' ? FN(me.fac) : me.kind === 'admin' ? 'Quản trị hệ thống' : 'Quản lý'}${me.user ? ' · ' + esc(me.user) : ''}</p>
    ${CFG.demo ? `<label class="opt"><input type="checkbox" id="demo-on" data-act="demoview"${ui.demoView ? ' checked' : ''}><span><b>Chế độ trình diễn</b>Bấm vào ô nào, ô đó tự điền dữ liệu mẫu</span></label>` : ''}
    <h3>Đổi mật khẩu</h3><div class="grid2"><label class="fl" for="pw-old">Mật khẩu hiện tại<input id="pw-old" type="password" autocomplete="current-password"></label><label class="fl" for="pw-new">Mật khẩu mới, từ 8 ký tự<input id="pw-new" type="password" autocomplete="new-password"></label></div>
    <div class="actions"><button class="btn" type="submit">Đổi mật khẩu</button></div><hr><button class="btn bad" type="button" data-act="logout">${ic('out')}Đăng xuất</button>`, { form: 'pw' });
}

/* ---------- tìm nhanh, Ctrl K ---------- */
function palItems(q) {
  const k = nk(q), out = [], fac = S.me.kind === 'facility', has = (...a) => !k || a.some(x => nk(x).includes(k));
  const cmds = $$('.side nav button').map(b => ['Mở ' + b.querySelector('span').textContent, 'tab', b.dataset.v]).concat(fac ? [['Tạo hồ sơ chuyển tuyến', 'new', '']] : [], [['Đổi giao diện sáng, tối', 'theme', ''], ['Cách dùng', 'help', ''], ['Tài khoản và đăng xuất', 'account', '']]);
  if (fac) S.refs.filter(r => !r.purged && has(r.id, r.data.ho_ten || '', whoName(r.sender), whoName(r.receiver), r.state)).reverse().slice(0, k ? 8 : 5).forEach(r => out.push([`<b>${nameOf(r)}</b><span class="sub">${esc(r.id)} · ${esc(r.state)}</span>`, 'open', r.id, 'file']));
  cmds.filter(c => has(c[0])).forEach(c => out.push([`<b>${esc(c[0])}</b>`, c[1], c[2], 'next']));
  if (fac && /^ct-/i.test(q.trim()) && !out.length) out.push([`<b>Mở mã ${esc(q.trim().toUpperCase())}</b><span class="sub">Mở mã không thuộc quyền sẽ bị chặn và ghi nhật ký</span>`, 'open', q.trim().toUpperCase(), 'search']);
  return out;
}
function drawPal() {
  const it = palItems(val('pal')); ui.pal = Math.max(0, Math.min(ui.pal, it.length - 1));
  $('#pal-list').innerHTML = it.map((x, i) => `<button type="button" id="pal-${i}" class="${i === ui.pal ? 'on' : ''}" data-act="${x[1]}" data-v="${esc(x[2])}" data-id="${esc(x[2])}">${ic(x[3])}<span>${x[0]}</span></button>`).join('') || '<p class="empty">Không tìm thấy. Gõ đủ mã CT để mở trực tiếp.</p>';
  const el = $('#pal-' + ui.pal); if (el) el.scrollIntoView({ block: 'nearest' });
}
function openPalette() {
  if (!S || S.me.kind === 'patient') return;
  openDlg('Tìm nhanh', `<label class="qbox">${ic('search')}<input id="pal" type="search" placeholder="Tên, mã hồ sơ hoặc chức năng" autocomplete="off" aria-label="Tìm nhanh"></label><div id="pal-list" class="pal"></div>`, { form: 'pal' });
  ui.pal = 0; drawPal(); $('#pal').focus();
}
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); return openPalette(); }
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') { e.preventDefault(); return toggleDemo(); }
  if (e.target.id === 'pal' && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); ui.pal += e.key === 'ArrowDown' ? 1 : -1; return drawPal(); }
  if (e.key === 'Escape' && ui.bell) { ui.bell = false; return render(true); }
  if (e.target.id === 'msg-text' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit(); }
});

/* ---------- xuất tệp, in, chép ---------- */
async function exportCsv() {
  const ids = new Set($$('[data-item]').filter(e => !e.hidden).map(e => e.dataset.id)), rows = S.refs.filter(r => ids.has(r.id));
  if (!rows.length) return toast('Chặn: không có hồ sơ nào để xuất');
  const cell = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };      // chặn công thức khi mở bằng Excel
  const head = ['Mã hồ sơ', 'Họ tên', 'Ngày sinh', 'Nơi gửi', 'Nơi nhận', 'Chuyên khoa', 'Ưu tiên', 'Trạng thái', 'Tạo lúc', 'Cập nhật'];
  const csv = [head, ...rows.map(r => [r.id, r.data.ho_ten, fmtDate(r.data.ngay_sinh), whoName(r.sender), whoName(r.receiver), SPN(r.data.chuyen_khoa), PRI[r.pri][1], r.state, fmt(r.created), fmt(r.changed)])].map(x => x.map(cell).join(',')).join('\r\n');
  const d = await api('POST', '/api/export'); if (!d.ok) return toast(d.msg);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); a.download = `ho-so-${simLocal().slice(0, 10)}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast(d.msg);
}
async function copyMsg(r) {
  const t = `${whoName(r.sender)} mời bạn trả lời yêu cầu chuyển đến ${whoName(r.receiver)}.\nMở: ${location.origin}/nguoi-benh?ma=${encodeURIComponent(r.id)}\nMã xác nhận: ${r.code}`;
  try { await navigator.clipboard.writeText(t); toast('Đã chép tin nhắn cho người bệnh'); } catch (e) { toast('Lỗi: trình duyệt không cho chép'); }
}
async function toggleDemo() {
  if (!CFG || !CFG.demo) return;
  if (typing) typing.stop();
  ui.demoView = !ui.demoView; store.set('ct-demo-view', ui.demoView ? '1' : '0');
  if (ui.demoView) await refresh();
  render(true);
  toast(ui.demoView ? 'Trình diễn bật: bấm vào ô nào, ô đó tự điền' : 'Trình diễn tắt: không tự điền nữa');
}

/* ---------- bấm nút ---------- */
const SIMPLE = ['retry', 'arrive', 'consent', 'resend', 'finish', 'close', 'newcode', 'review', 'claim'];
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (ui.bell && !e.target.closest('.bellw')) { ui.bell = false; if (!b) return render(true); }
  if (!b || busy || b.tagName === 'SELECT' || (b.tagName === 'INPUT' && b.type !== 'checkbox')) return;
  const a = b.dataset.act, v = b.dataset.v, r = ui.sel && S && S.refs && R(ui.sel);
  if (b.closest('#pal-list')) closeDlg();
  if (DLG[a] && r) return DLG[a](r);
  if (SIMPLE.includes(a)) return act(refOp(a));
  switch (a) {
    case 'dlgclose': return closeDlg();
    case 'palette': return openPalette();
    case 'account': return accountDlg();
    case 'help': return openDlg('Cách dùng', helpBody(), { wide: true });
    case 'theme': setTheme(themeNow() === 'dark' ? 'light' : 'dark'); return render(true);
    case 'logout': closeDlg(); return act(api('POST', '/api/logout')).then(() => { Object.assign(ui, { tab: 'home', sel: null, mode: null, q: '', fs: '', fp: '', qa: '', allTasks: false }); render(); });
    case 'bell': ui.bell = !ui.bell; return render(true);
    case 'seen': return act(api('POST', '/api/notices/seen'), true);
    case 'tab': Object.assign(ui, { tab: v, sel: null, mode: null, addFac: 0, fs: '', fp: '', q: '' }); render(); return scrollTo(0, 0);
    case 'stopfs': { const hit = side => S.refs.some(x => x[side] === S.me.fac && fsOf(x) === v); Object.assign(ui, { tab: hit('sender') ? 'sent' : 'inbox', fs: v, q: '', fp: '', sel: null }); render(); return scrollTo(0, 0); }
    case 'alltasks': ui.allTasks = true; return render();
    case 'view': ui.view = v; store.set('ct-view', v); return render();
    case 'dt': ui.dt = v; if (v === 'trao' && r && r.unread) await api('GET', '/api/refs/' + encodeURIComponent(r.id)); if (v === 'trao') await refresh(); return render();
    case 'open': ui.bell = false; return openRef(b.dataset.id, r && r.id === b.dataset.id ? ui.dt : (R(b.dataset.id) || {}).unread ? 'trao' : 'tong');
    case 'back': return goBack();
    case 'new': Object.assign(ui, { sample: (ui.sample ?? -1) + 1, mode: 'new', sel: null, csvMsg: '', csvOpen: false }); render(); return scrollTo(0, 0);
    case 'edit': ui.mode = 'edit'; render(); return scrollTo(0, 0);
    case 'cancel': ui.mode = null; return render();
    case 'pickf': $('#f-receiver').value = v; $('#f-receiver').dataset.demo = '1'; return refreshSuggest();
    case 'cancelref': if (await ask('Hủy hồ sơ này?', 'Nơi nhận và người bệnh sẽ không dùng được hồ sơ này nữa. Không hoàn tác được.', 'Hủy hồ sơ')) act(refOp('cancel')); return;
    case 'quick': $('#msg-text').value = b.textContent; return $('#msg-text').focus();
    case 'copymsg': return copyMsg(r);
    case 'print': $('#print').innerHTML = phieu(r); return print();
    case 'csvout': return exportCsv();
    case 'csvsample': $('#csv-in').value = CSV_SAMPLES[0]; return;
    case 'csvfill': return csvFill($('#csv-in').value);
    case 'addfac': ui.addFac = (ui.addFac || 0) + 1; return render(true);
    case 'onlyb': ui.onlyBlocked = b.checked; return render(true);
    case 'demoview': return toggleDemo();
    case 'ureset': if (await ask('Cấp lại mật khẩu?', `Mật khẩu cũ của ${b.dataset.u} hết dùng được ngay.`, 'Cấp lại')) userAct({ act: 'reset', username: b.dataset.u }); return;
    case 'utoggle': return userAct({ act: 'toggle', username: b.dataset.u });
    case 'purge': return act(api('POST', '/api/admin/purge'));
    case 'reset': if (await ask('Đặt lại dữ liệu mẫu?', 'Xóa toàn bộ hồ sơ và nhật ký hiện có, rồi nạp lại dữ liệu mẫu.', 'Đặt lại')) act(api('POST', '/api/admin/reset')); return;
  }
});
const userAct = body => act(api('POST', '/api/admin/user', body), true).then(d => {
  if (d.ok) render();
  if (d.ok && d.password) openDlg('Mật khẩu mới', `<p>Tài khoản <b>${esc(d.username)}</b></p><p class="pwshow">${esc(d.password)}</p><p class="sub">Chỉ hiện một lần. Chuyển cho người dùng rồi đóng lại.</p>`);
  return d;
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { ui.q = t.value; applyFilters(); }
  if (t.id === 'qa') { ui.qa = t.value; applyFilters(); }
  if (t.id === 'pal') { ui.pal = 0; drawPal(); }
  if (t.id.startsWith('f-') && ui.mode) { clearTimeout(ui.sgT); ui.sgT = setTimeout(refreshSuggest, 150); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (/^(radio|checkbox)$/.test(t.type)) syncIf();
  if (t.id === 'l-role') return pickRole(t.value);
  if (t.id === 'p-pick') return pickPending(t.value);
  if (t.id === 'l-user' && $('#l-role')) $('#l-role').value = DEMO_USERS[t.value.trim().toLowerCase()] ? t.value.trim().toLowerCase() : '';
  if (t.id === 'csv-file' && t.files[0]) { const fr = new FileReader(); fr.onload = () => { $('#csv-in').value = fr.result; csvFill(fr.result); }; fr.readAsText(t.files[0]); return; }
  if (t.dataset.act === 'spec' || t.dataset.act === 'recv') refreshSuggest();
  if (t.id === 'fs' || t.id === 'fp') { ui[t.id] = t.value; applyFilters(); }
  if (t.dataset.act === 'cap' && !busy) act(api('POST', '/api/caps', { sp: t.dataset.sp, val: t.value }));
});

/* ---------- gửi biểu mẫu ---------- */
document.addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return;
  const el = e.target, k = el.dataset.form;
  switch (k) {
    case 'ask': { const f = askDone; askDone = null; closeDlg(); return f && f(true); }
    case 'pal': { const b = $('#pal-' + ui.pal); return b && b.click(); }
    case 'login': case 'plogin': {
      setBusy(true);
      try {
        const u = val('l-user').toLowerCase(), pw = k === 'login' ? $('#l-pass').value : '';
        const d = k === 'plogin' ? await api('POST', '/api/patient/login', { ref: val('p-ref'), code: val('p-code') })
          : DEMO_ON() && pw === DEMO_PW && DEMO_USERS[u] ? await api('POST', '/api/demo/login', { as: DEMO_USERS[u] }) : await api('POST', '/api/login', { username: u, password: pw });
        if (!d.ok) return toast(d.msg || 'Lỗi: không đăng nhập được');
        if (k === 'login' && DEMO_USERS[u]) store.set('ct-demo-role', u);
        Object.assign(ui, { tab: 'home', sel: null, mode: null, q: '', fs: '', fp: '', qa: '' });
        await refresh(); render(); scrollTo(0, 0);
      } finally { setBusy(false); }
      return;
    }
    case 'pw': return dlgAct(api('POST', '/api/password', { old: $('#pw-old').value, new: $('#pw-new').value }));
    case 'create': {
      const rc = val('f-receiver'); if (!rc) return toast('Chặn: chưa chọn cơ sở nhận');
      const d = await act(api('POST', '/api/refs', { receiver: rc, data: formData(), priority: formPri(), consent: !!e.submitter && e.submitter.value === 'consent' }), true);
      if (d.ok) { ui.mode = null; ui.tab = 'sent'; history.pushState({ ref: 1 }, ''); Object.assign(ui, { sel: d.id, dt: 'tong' }); render(); scrollTo(0, 0); }
      return;
    }
    case 'edit': { const d = await act(refOp('edit', { data: formData(), priority: formPri() }), true); if (d.ok) { ui.mode = null; render(); } return; }
    case 'lab': { const d = await act(refOp('lab', { lab: Object.fromEntries(['ten', 'ket_qua', 'dvdo', 'kc', 'lay_mau', 'thoi_diem', 'don_vi', 'phuong_phap', 'nguoi_lam', 'nguoi_ky', 'ten_nb', 'ma'].map(x => [x, val('lb-' + x)])) }), true); if (d.ok) render(); return; }
    case 'labdec': { const i = +el.dataset.i, d = await act(refOp('labdec', { i, dec: val('ld-dec-' + i), note: val('ld-note-' + i) }), true); if (d.ok) render(); return; }
    case 'msg': { if (!val('msg-text')) return; if (typing) typing.stop(); const d = await act(refOp('msg', { text: val('msg-text') }), true); if (d.ok) render(); return; }
    case 'beds': { const sp = el.dataset.sp, n = id => val(id) === '' ? null : Number(val(id)); return act(api('POST', '/api/beds', { sp, free: n('bf-' + sp), total: n('bt-' + sp) }), true); }
    case 'emergency': return dlgAct(refOp('emergency', { kind: val('em-kind'), decider: val('em-decider'), reason: val('em-reason'), contact: val('em-contact') }));
    case 'accept': return dlgAct(refOp('accept', on('ap-on') ? { appt: readAppt() } : {}));
    case 'appt': return dlgAct(refOp('appt', readAppt()));
    case 'more': case 'reject': return dlgAct(refOp(k, { reason: val('why') }));
    case 'trip': return dlgAct(refOp('trip', { vehicle: val('tr-vehicle'), eta: Number(val('tr-eta')), escort: val('tr-escort'), phone: val('tr-phone'), cond: val('tr-cond') }));
    case 'outcome': return dlgAct(refOp('outcome', { result: val('oc-result'), dx: val('oc-dx'), treat: val('oc-treat'), follow: val('oc-follow') }));
    case 'redirect': { const f = $('input[name=rd]:checked'); if (!f) return; const d = await dlgAct(refOp('redirect', { newFac: f.value })); if (d.ok && d.id) { ui.sel = d.id; ui.dt = 'tong'; render(); scrollTo(0, 0); } return; }
    case 'answer': case 'record': {
      const ans = readAnswer(k === 'answer' ? 'pa' : 'rc');
      if (!ans) return toast('Chặn: chưa chọn đồng ý hay không chuyển');
      if (k === 'record') return dlgAct(refOp('record', Object.assign(ans, { note: val('rc-note') })));
      if (ans.transfer && !ans.share.length && !await ask('Bạn chưa chọn phần dữ liệu nào', 'Nơi nhận sẽ không xem được nội dung hồ sơ. Vẫn gửi?', 'Vẫn gửi', false)) return;
      if (!ans.transfer && !await ask('Không chuyển tuyến?', 'Bệnh viện đang điều trị sẽ được báo ngay.', 'Không chuyển')) return;
      const d = await act(api('POST', '/api/patient/answer', ans), true); if (d.ok) { render(); scrollTo(0, 0); } return;
    }
    case 'user': return userAct({ act: 'add', username: val('us-username'), name: val('us-name'), role: val('us-role'), fac: val('us-fac') });
    case 'config': {
      const lines = id => val(id).split('\n').map(x => x.trim()).filter(Boolean), n = id => Number(val(id));
      const body = { overdue: n('cf-overdue'), urgent: n('cf-urgent'), emerg: n('cf-emerg'), stale: n('cf-stale'), keepAccepted: n('cf-keepAccepted'), keepOther: n('cf-keepOther'), directory: lines('cf-dir'),
        staleBy: lines('cf-by').map(x => { const p = x.lastIndexOf('='); return { ten: p < 0 ? x : x.slice(0, p).trim(), h: p < 0 ? null : Number(x.slice(p + 1)) }; }),
        facs: [...el.querySelectorAll('tr[data-fac]')].map((tr, i) => ({ id: tr.dataset.fac || null, name: val('cfn-' + i), code: val('cfc-' + i), support: Object.keys(CFG.SP).filter(sp => on(`cfs-${i}-${sp}`)), link: on('cfl-' + i) })).filter(f => f.id || f.name || f.code) };
      const d = await act(api('POST', '/api/admin/config', body), true); if (d.ok) { ui.addFac = 0; render(); } return;
    }
  }
});

/* ---------- khởi động và tự cập nhật ---------- */
(async function boot() {
  const c = await api('GET', '/api/config');
  if (c.status !== 200) { $('#app').innerHTML = `<div class="splash" role="alert">${mark}<h1>Không kết nối được máy chủ</h1><p>Kiểm tra mạng rồi thử lại.</p><button class="btn lg" id="reload">Tải lại trang</button></div>`; $('#reload').onclick = () => location.reload(); return; }
  CFG = c;
  await refresh(); render();
  setInterval(async () => {
    if (busy || document.hidden || $('#dlg').open) return;
    if (!S) return DEMO_ON() && onPatientPage() ? refreshPending() : undefined;
    const a = document.activeElement;
    if (ui.mode || ui.tab === 'config' || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    await refresh();
    if (!busy && !$('#dlg').open && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) render(true);
  }, (CFG.poll || 15) * 1000);
})();
