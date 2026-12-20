'use strict';
/* Các màn hình. Ý tưởng chung: mỗi hồ sơ là một chuyến đi trên một tuyến có sáu trạm. */

/* ---------- tuyến và trạm ---------- */
const STOPS = ['Tạo hồ sơ', 'Người bệnh đồng ý', 'Nơi nhận xem', 'Được tiếp nhận', 'Đến nơi', 'Hoàn tất'];
const AT = { 'Nháp': 0, 'Chờ đồng ý': 1, 'Đã gửi': 2, 'Gửi thất bại': 2, 'Đã nhận hồ sơ': 2, 'Đang xem xét': 2, 'Cần bổ sung': 2, 'Từ chối tiếp nhận': 2, 'Được tiếp nhận': 3, 'Người bệnh đã đến': 4, 'Hoàn tất': 5, 'Người bệnh từ chối': 1 };
const OFF = ['Từ chối tiếp nhận', 'Người bệnh từ chối', 'Đã hủy', 'Đã đóng'];         // đã rời tuyến
const isOff = r => OFF.includes(r.state);
/* Trạm hồ sơ đang đứng. Hồ sơ đã hủy hoặc đóng thì lấy trạm xa nhất từng tới. */
const stopOf = r => r.state in AT ? AT[r.state] : Math.max(0, ...r.history.map(h => AT[h] ?? 0));
const fsOf = r => r.purged ? 'off' : isOff(r) ? 'off' : String(stopOf(r));
function routeLine(r) {
  const at = stopOf(r), off = isOff(r), bad = off || r.state === 'Gửi thất bại', done = r.state === 'Hoàn tất';
  const time = i => { const s = r.steps.filter(x => AT[x.to] === i).pop(); return s ? fmtS(s.t) : ''; };
  return `<ol class="route" aria-label="Tiến trình hồ sơ">${STOPS.map((t, i) => {
    const c = i < at || done ? 'past' : i === at ? (bad ? 'stop' : 'here') : 'todo';
    return `<li class="${c}"${i === at ? ' aria-current="step"' : ''}><i>${c === 'past' ? ic('check') : c === 'stop' ? ic('x') : ''}</i><b>${t}</b><span>${i <= at ? time(i) : ''}</span></li>`;
  }).join('')}</ol>`;
}
const miniLine = r => { const at = stopOf(r), bad = isOff(r) || r.state === 'Gửi thất bại'; return `<span class="mini${bad ? ' bad' : ''}" aria-hidden="true">${STOPS.map((_, i) => `<i class="${i < at || r.state === 'Hoàn tất' ? 'p' : i === at ? 'h' : ''}"></i>`).join('')}</span>`; };
/* Hạn trả lời còn lại */
function due(r) {
  if (!r.dueAt) return '';
  const left = r.dueAt - now();
  return left <= 0 ? chip('bad', `${ic('clock')}Quá hạn ${span(-left)}`) : chip(left < r.slaH * HOUR / 4 ? 'warn' : 'mute', `${ic('clock')}Còn ${span(left)}`);
}
const nameOf = r => r.purged ? 'Nội dung đã bị xóa' : esc(r.data.ho_ten || (r.hidden.includes('hc') ? '(không chia sẻ họ tên)' : '(chưa có họ tên)'));

/* ---------- đăng nhập ---------- */
const heroMap = () => `<svg class="heromap" viewBox="0 0 640 420" fill="none" aria-hidden="true">
  <g stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><path class="l1" d="M-20 330H150L250 230H430L520 140H680"/><path class="l2" d="M-20 90H120L260 230"/><path class="l3" d="M430 230L540 340H680"/></g>
  <path class="run" d="M-20 330H150L250 230H430L520 140H680" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 46"/>
  <g class="st"><circle cx="70" cy="330" r="13"/><circle cx="150" cy="330" r="13"/><circle cx="60" cy="90" r="13"/><circle cx="340" cy="230" r="13"/><circle cx="580" cy="140" r="13"/><circle cx="590" cy="340" r="13"/></g>
  <circle class="hub" cx="256" cy="230" r="24"/><path d="M256 220v20M246 230h20" stroke="#07332c" stroke-width="5" stroke-linecap="round"/></svg>`;
function loginView() {
  if (onPatientPage()) return patientLogin();
  const role = DEMO_ON() ? demoRole() : '';
  return `<div class="auth"><section class="auth-brand">${logo()}
    <div><h1>Người bệnh lên đường khi nơi nhận đã sẵn sàng</h1>
    <p>Gửi hồ sơ, xin đồng ý, giữ giường và theo dõi chuyến đi giữa các bệnh viện trên cùng một tuyến.</p></div>
    ${heroMap()}<p class="foot">Đồ án MIS của sinh viên. Dữ liệu giả lập, không phải hệ thống chính thức của các bệnh viện.</p></section>
  <main class="auth-main"><div class="auth-card"><h2>Đăng nhập</h2><p class="sub">Dành cho nhân viên bệnh viện và quản trị hệ thống.</p>
      <form class="f" data-form="login">${rolePicker(role)}
        <label class="fl" for="l-user">Tên đăng nhập<input id="l-user" value="${esc(role)}" autocomplete="${DEMO_ON() ? 'off' : 'username'}" required></label>
        <label class="fl" for="l-pass">Mật khẩu<input id="l-pass" type="password" value="${role ? DEMO_PW : ''}" autocomplete="${DEMO_ON() ? 'new-password' : 'current-password'}" required></label>
        <button class="btn pri lg" type="submit">Đăng nhập</button></form>
    <a class="alt" href="/nguoi-benh">${ic('user')}<span><b>Bạn là người bệnh hoặc người nhà?</b>Trả lời yêu cầu chuyển tuyến tại đây</span>${ic('next')}</a></div></main></div>`;
}

/* ---------- trang người bệnh ---------- */
function patientLogin() {
  const ref = new URLSearchParams(location.search).get('ma') || '';
  return `<div class="pt"><div class="pt-top">${logo()}<a class="btn ghost" href="/">Nhân viên y tế</a></div>
    <main class="ticket"><section><h1>Trả lời yêu cầu chuyển tuyến</h1>
      <p>Nhập mã hồ sơ và mã xác nhận 6 số mà bệnh viện đưa cho bạn.</p>
      <form class="f big" data-form="plogin">${DEMO_ON() ? `<label class="fl" for="p-pick">Chọn hồ sơ đang chờ trả lời<select id="p-pick">${pendingOptions(ref)}</select></label>` : ''}
        <label class="fl" for="p-ref">Mã hồ sơ<input id="p-ref" value="${esc(ref)}" placeholder="Ví dụ ${refEx(2)}" autocomplete="off" autocapitalize="characters" required></label>
        <label class="fl" for="p-code">Mã xác nhận<input id="p-code" class="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required></label>
        <button class="btn pri lg" type="submit">Xem yêu cầu</button></form></section></main>
    <p class="pt-help">Mã chỉ dùng một lần, nhập sai nhiều lần sẽ bị khóa. Không đưa mã cho người lạ. Mất mã thì hỏi lại bác sĩ đang điều trị.</p>
    <p class="pt-help">Đồ án MIS của sinh viên, dữ liệu giả lập. Không nhập thông tin thật.</p></div>`;
}
/* Các ô chọn câu trả lời, dùng chung cho trang người bệnh (p = 'pa') và khi nhân viên ghi nhận tại quầy (p = 'rc').
   Không chọn sẵn ô nào: im lặng không phải là đồng ý. */
function answerFields(p, recv) {
  const staff = p === 'rc';
  return `<fieldset class="qs"><legend>${staff ? 'Người bệnh có đồng ý chuyển' : 'Bạn có đồng ý chuyển'} đến ${recv} không?</legend>
      <label class="opt"><input type="radio" name="${p}-t" id="${p}-yes" value="1"> Đồng ý chuyển</label>
      <label class="opt"><input type="radio" name="${p}-t" id="${p}-no" value="0"> Không chuyển</label></fieldset>
    <fieldset class="qs" data-if="${p}-yes"><legend>Cho ${recv} xem những phần nào?</legend>
      ${Object.keys(CFG.SCOPES).map(k => `<label class="opt"><input type="checkbox" id="${p}-s-${k}" value="${k}"> ${esc(CFG.SCOPES[k])}</label>`).join('')}
      <p class="sub">Không bắt buộc. Phần không chọn sẽ bị ẩn với nơi nhận.</p></fieldset>
    <fieldset class="qs"><legend>Ai đang trả lời?</legend>
      <label class="opt"><input type="radio" name="${p}-b" id="${p}-self" value="self" checked> ${staff ? 'Chính người bệnh' : 'Tôi là người bệnh'}</label>
      <label class="opt"><input type="radio" name="${p}-b" id="${p}-rep" value="rep"> ${staff ? 'Người đại diện' : 'Tôi là người đại diện'}</label>
      <div class="grid2" data-if="${p}-rep"><label class="fl" for="${p}-name">Họ tên người đại diện<input id="${p}-name" autocomplete="off"></label>
        <label class="fl" for="${p}-relation">Quan hệ với người bệnh<input id="${p}-relation" autocomplete="off"></label></div></fieldset>`;
}
function readAnswer(p) {
  if (!on(p + '-yes') && !on(p + '-no')) return null;
  return { transfer: on(p + '-yes'), share: Object.keys(CFG.SCOPES).filter(k => on(p + '-s-' + k)), by: on(p + '-rep') ? 'rep' : 'self', name: val(p + '-name'), relation: val(p + '-relation') };
}
const decisionList = ds => `<ol class="decs">${ds.slice().reverse().map((x, i) => `<li><b>${x.transfer ? 'Đồng ý chuyển' : 'Không chuyển'}</b>${i ? '' : ' ' + chip('good', 'Có hiệu lực')}
    ${x.transfer ? `<div>Chia sẻ: ${esc(shareText(x.share))}</div>` : ''}
    <div class="sub">${fmt(x.t)} · ${x.by === 'rep' ? `Người đại diện${x.name ? ' ' + esc(x.name) : ''}${x.relation ? ' (' + esc(x.relation.toLowerCase()) + ')' : ''}` : 'Người bệnh'} trả lời ${esc(x.channel)}${x.recorder ? ' · ' + esc(x.recorder) + ' ghi nhận' : ''}${x.note ? ' · ' + esc(x.note) : ''}</div></li>`).join('')}</ol>`;
const PT_STATE = { 'Chờ đồng ý': 'Đang chờ bạn trả lời', 'Đã nhận hồ sơ': 'Nơi nhận đã có hồ sơ, đang chờ xem', 'Đang xem xét': 'Bác sĩ nơi nhận đang xem hồ sơ', 'Cần bổ sung': 'Nơi nhận cần thêm thông tin từ bệnh viện đang điều trị', 'Được tiếp nhận': 'Nơi nhận đã đồng ý tiếp nhận bạn',
  'Từ chối tiếp nhận': 'Nơi nhận chưa nhận được. Bệnh viện đang điều trị sẽ tìm nơi khác', 'Gửi thất bại': 'Hồ sơ chưa gửi được, bệnh viện đang gửi lại', 'Người bệnh đã đến': 'Bạn đã đến nơi nhận', 'Hoàn tất': 'Việc chuyển tuyến đã xong', 'Người bệnh từ chối': 'Bạn đã chọn không chuyển', 'Đã hủy': 'Bệnh viện đã hủy yêu cầu này', 'Đã đóng': 'Hồ sơ đã đóng' };
function patientView() {
  const r = S.ref, pending = r.state === 'Chờ đồng ý' || (r.urgent && !r.decisions.length && r.canChange), recv = FN(r.receiver);
  const form = `<form class="f big" data-form="answer">${answerFields('pa', recv)}<button class="btn pri lg" type="submit">Gửi câu trả lời</button></form>`;
  const fake = { state: r.state, steps: r.steps, history: r.steps.map(s => s.to) };
  return `<div class="pt"><div class="pt-top">${logo()}<button class="btn ghost" data-act="logout">Thoát</button></div>
    <main class="ticket"><section class="tk-head"><div><b>${CODE(r.sender)}</b><span>${FN(r.sender)}</span></div><i>${ic('next')}</i><div><b>${CODE(r.receiver)}</b><span>${recv}</span></div></section>
      <section><p class="sub">Hồ sơ ${esc(r.id)}</p><h1>${pending ? 'Bạn có muốn chuyển đến ' + recv + '?' : PT_STATE[r.state] || esc(r.state)}</h1>
      ${r.parent ? `<p class="note n-info">Nơi nhận đã đổi vì nơi trước (hồ sơ ${esc(r.parent)}) từ chối, nên cần hỏi lại ý kiến của bạn.</p>` : ''}
      ${r.urgent ? '<p class="note n-info">Bạn được chuyển theo diện cấp cứu trước khi kịp hỏi ý kiến. Câu trả lời dưới đây được ghi bổ sung vào hồ sơ.</p>' : ''}
      ${r.appt ? `<div class="appt"><span>${ic('clock')}</span><div><b>${fmt(r.appt.at)}</b><p>${esc(r.appt.dept)}${r.appt.room ? ', ' + esc(r.appt.room) : ''}</p>${r.appt.contact ? `<p>Gặp: ${esc(r.appt.contact)}</p>` : ''}${r.appt.note ? `<p class="note n-warn">${esc(r.appt.note)}</p>` : ''}</div></div>` : ''}
      ${r.trip ? tripBar(r.trip, r.state) : ''}
      <dl class="kv"><div><dt>Người bệnh</dt><dd>${esc(r.ho_ten)}</dd></div><div><dt>Chuyên khoa</dt><dd>${SPN(r.chuyen_khoa) || '—'}</dd></div><div class="full"><dt>Lý do chuyển</dt><dd>${esc(r.ly_do) || '—'}</dd></div></dl>
      ${pending ? form : `${routeLine(fake)}${r.state === 'Được tiếp nhận' ? '<h2>Nhớ mang theo</h2><ul class="bring"><li>Căn cước hoặc giấy tờ tùy thân</li><li>Thẻ BHYT và phiếu chuyển cơ sở khám bệnh</li><li>Phim chụp, kết quả xét nghiệm và thuốc đang dùng</li></ul>' : ''}
        ${r.decisions.length ? `<h2>Câu trả lời của bạn</h2>${decisionList(r.decisions)}` : ''}
        ${r.canChange ? `<details class="inner" id="dt-change"><summary>Đổi câu trả lời</summary>${form}</details>` : ''}`}</section></main>
    <p class="pt-help">Muốn xem lại hoặc đổi ý sau này, hỏi bệnh viện đang điều trị để nhận mã mới.</p></div>`;
}

/* ---------- khung chung ---------- */
const navItem = (v, icon, label, count, hot) => `<button data-act="tab" data-v="${v}"${ui.tab === v ? ' aria-current="page"' : ''}>${ic(icon)}<span>${label}</span>${count ? `<em class="${hot ? 'hot' : ''}">${count}</em>` : ''}</button>`;
function shell(nav, title, sub, tools, body) {
  const me = S.me, isFac = me.kind === 'facility', who = isFac ? whoName(me.fac) : me.kind === 'admin' ? 'Quản trị hệ thống' : 'Quản lý';
  const ns = S.notices || [], fresh = ns.filter(n => !n.seen).length;
  const bell = isFac ? `<div class="bellw"><button class="btn ghost icon" data-act="bell" aria-expanded="${ui.bell}" aria-label="Thông báo, ${fresh} tin chưa đọc">${ic('bell')}${fresh ? `<em class="dot">${fresh}</em>` : ''}</button>
    ${ui.bell ? `<div class="pop"><header><b>Thông báo</b>${fresh ? '<button class="btn sm" data-act="seen">Đã đọc hết</button>' : ''}</header>
      <div>${ns.map(n => `<button class="nt${n.seen ? '' : ' new'}" data-act="open" data-id="${esc(n.ref)}"><b>${esc(n.msg)}</b><span>${esc(n.ref)} · ${fmtS(n.t)}</span></button>`).join('') || '<p class="empty">Chưa có thông báo.</p>'}</div></div>` : ''}</div>` : '';
  return `<div class="shell"><a class="skip" href="#noi-dung">Đến nội dung chính</a>
  <aside class="side">${logo()}<nav aria-label="Chức năng">${nav}</nav>
    <div class="me"><button data-act="account"><span class="av">${isFac ? CODE(me.fac) : me.kind === 'admin' ? 'QT' : 'QL'}</span><span><b>${esc(me.name || who)}</b>${esc(who)}</span></button></div></aside>
  <div class="main"><header class="bar"><div class="ttl">${title}${sub ? `<p>${sub}</p>` : ''}</div>
    <div class="tools">${tools}<button class="btn find" data-act="palette">${ic('search')}<span>${isFac ? 'Tìm hoặc mở mã hồ sơ' : 'Tìm chức năng'}</span><kbd>Ctrl K</kbd></button>${bell}
      <button class="btn ghost icon" data-act="help" aria-label="Cách dùng">${ic('help')}</button><button class="btn ghost icon" data-act="theme" aria-label="Đổi giao diện sáng, tối">${ic(themeNow() === 'dark' ? 'sun' : 'moon')}</button></div></header>
    <main id="noi-dung" class="content">${body}</main></div></div>`;
}
const H1 = t => `<h1>${t}</h1>`;

/* ---------- bệnh viện: việc cần làm ---------- */
function tasks(f) {
  const out = [], add = (r, w, what, k = 'info') => out.push({ r, w: w - (r.pri === 'capcuu' ? 4 : r.pri === 'khan' ? 2 : 0), what, k });
  for (const r of S.refs) {
    if (r.purged) continue;
    const st = r.state;
    if (r.unread) add(r, 2, `${r.unread} tin nhắn chưa đọc`);
    if (r.sender === f) {
      if (st === 'Gửi thất bại') add(r, 0, 'Gửi lại, lần trước mất kết nối', 'bad');
      else if (st === 'Từ chối tiếp nhận') add(r, 1, 'Chọn nơi nhận khác', 'bad');
      else if (st === 'Cần bổ sung') add(r, 1, 'Bổ sung rồi gửi lại', 'warn');
      else if (r.overdue) add(r, 1, 'Nơi nhận quá hạn trả lời, nên gọi nhắc', 'bad');
      else if (st === 'Được tiếp nhận' && !r.trip) add(r, 3, 'Báo người bệnh lên đường');
      else if (st === 'Người bệnh đã đến') add(r, 4, 'Bấm hoàn tất', 'good');
      else if (st === 'Nháp') add(r, 5, 'Xin đồng ý của người bệnh', 'mute');
      else if (st === 'Chờ đồng ý') add(r, 6, 'Nhắc người bệnh trả lời', 'mute');
    }
    if (r.receiver === f) {
      if (st === 'Đã nhận hồ sơ') add(r, r.overdue ? 0 : 1, 'Bắt đầu xem xét', r.overdue ? 'bad' : 'info');
      else if (st === 'Đang xem xét') add(r, r.overdue ? 0 : 2, 'Trả lời nơi gửi', r.overdue ? 'bad' : 'info');
      else if (st === 'Được tiếp nhận' && !r.appt) add(r, 3, 'Đặt lịch hẹn và giường');
      else if (st === 'Được tiếp nhận' && r.trip && r.trip.eta < now()) add(r, 2, 'Xác nhận người bệnh đã đến', 'warn');
      else if (['Người bệnh đã đến', 'Hoàn tất'].includes(st) && !r.outcome) add(r, 5, 'Phản hồi kết quả điều trị', 'mute');
    }
  }
  return out.sort((a, b) => a.w - b.w || b.r.overdueH - a.r.overdueH);
}
function tripBar(t, st) {
  const there = ['Người bệnh đã đến', 'Hoàn tất'].includes(st), p = there ? 100 : Math.min(96, Math.max(4, (now() - t.start) / (t.eta - t.start) * 100)), late = !there && t.eta < now();
  return `<div class="trip${late ? ' late' : ''}"><div class="road"><i style="width:${p}%"></i><span style="left:${p}%">${ic('truck')}</span></div>
    <p><span>Đi ${fmtT(t.start)}</span><b>${there ? 'Đã đến nơi' : late ? 'Quá giờ dự kiến ' + span(now() - t.eta) : 'Còn ' + span(t.eta - now())}</b><span>Đến ${fmtT(t.eta)}</span></p></div>`;
}
function homeView(f) {
  const ts = tasks(f), hot = ts.filter(t => t.w <= 1).length, live = S.refs.filter(r => !r.purged);
  const n = STOPS.map((_, i) => live.filter(r => fsOf(r) === String(i))), off = live.filter(isOff);
  const onRoad = live.filter(r => r.trip && ['Được tiếp nhận', 'Đã nhận hồ sơ', 'Đang xem xét', 'Cần bổ sung'].includes(r.state));
  const map = `<div class="big"><ol>${STOPS.map((t, i) => { const late = n[i].filter(r => r.overdue || ['Gửi thất bại', 'Cần bổ sung'].includes(r.state)).length; return `<li><button data-act="stopfs" data-v="${i}" class="${n[i].length ? '' : 'zero'}"><strong>${n[i].length}</strong><b>${t}</b><span>${late ? late + ' cần chú ý' : ''}</span></button></li>`; }).join('')}</ol>
    <button class="offline" data-act="stopfs" data-v="off">${ic('x')}<b>${off.length}</b> hồ sơ đã dừng giữa chừng</button></div>`;
  const row = t => `<button class="task" data-act="open" data-id="${esc(t.r.id)}"><span class="dotk c-${t.k}"></span><span class="t1"><b>${t.what}</b><span>${nameOf(t.r)} · ${esc(t.r.id)}</span></span><span class="t2">${priChip(t.r.pri)}${due(t.r)}</span>${ic('next')}</button>`;
  const beds = CFG.SUPPORT[f].length ? `<section class="panel"><header class="ph"><h2>Giường của bạn</h2><button class="btn sm" data-act="tab" data-v="net">Cập nhật</button></header>${CFG.SUPPORT[f].map(sp => bedLine(SPN(sp), bedsOf(f, sp))).join('')}</section>`
    : `<section class="panel"><header class="ph"><h2>Giường trống ở nơi nhận</h2><button class="btn sm" data-act="tab" data-v="net">Xem mạng lưới</button></header>${Object.keys(CFG.SP).map(sp => { const all = Object.keys(CFG.FAC).map(x => bedsOf(x, sp)).filter(Boolean); return bedLine(SPN(sp), all.length ? [all.reduce((a, b) => a + b[0], 0), all.reduce((a, b) => a + b[1], 0)] : null); }).join('')}</section>`;
  const body = `<section class="hero"><div><h1>${hot ? `${hot} việc cần xử lý ngay` : ts.length ? 'Không có việc gấp' : 'Đã xong hết việc'}</h1><p>${FN(f)} · ${fmt(now())}</p></div>
      ${!CFG.SUPPORT[f].length || live.some(r => r.sender === f) ? `<button class="btn amber lg" data-act="new">${ic('plus')}Tạo hồ sơ chuyển tuyến</button>` : ''}${map}</section>
    <div class="home"><section class="panel"><header class="ph"><h2>Việc cần làm</h2><span class="sub">${ts.length} việc, gấp xếp trước</span></header>
      <div class="tasks">${ts.slice(0, ui.allTasks ? 99 : 8).map(row).join('') || '<p class="empty">Chưa có việc nào. Hồ sơ mới sẽ hiện ở đây.</p>'}</div>${ts.length > 8 && !ui.allTasks ? `<button class="btn more" data-act="alltasks">Xem thêm ${ts.length - 8} việc</button>` : ''}</section>
    <div class="stack"><section class="panel"><header class="ph"><h2>Đang trên đường</h2><span class="sub">${onRoad.length ? onRoad.length + ' chuyến' : ''}</span></header>
      ${onRoad.map(r => `<button class="roadcard" data-act="open" data-id="${esc(r.id)}"><span><b>${nameOf(r)}</b>${priChip(r.pri)}</span><span class="sub">${CODE(r.sender)} → ${FN(r.receiver)}</span>${tripBar(r.trip, r.state)}</button>`).join('') || '<p class="empty">Chưa có chuyến nào đang đi.</p>'}</section>${beds}</div></div>`;
  return [H1('Hôm nay'), '', body];
}
const bedLine = (label, b) => `<div class="bed"><span>${label}</span>${b ? `<span class="meter" role="img" aria-label="Trống ${b[0]} trên ${b[1]} giường"><i style="width:${b[1] ? (b[1] - b[0]) / b[1] * 100 : 0}%"></i></span><b>${b[0]} trống</b>` : '<span class="sub">Chưa khai báo</span><b></b>'}</div>`;

/* ---------- bệnh viện: danh sách hồ sơ ---------- */
const searchOf = r => [r.id, r.data.ho_ten, whoName(r.sender), whoName(r.receiver), SPN(r.data.chuyen_khoa), r.state, r.owner].join(' ').toLowerCase();
const itemAttr = r => `data-item data-act="open" data-id="${esc(r.id)}" data-search="${esc(searchOf(r))}" data-name="${esc(r.data.ho_ten || r.id)}" data-state="${fsOf(r)}" data-pri="${r.pri}"`;
const other = (f, r) => r.sender === f ? 'Đến ' + FN(r.receiver) : 'Từ ' + FN(r.sender);
function card(f, r) {
  return `<button class="card${r.overdue ? ' late' : ''}" ${itemAttr(r)} ${r.purged ? 'disabled' : ''}><span class="cr"><span class="sub">${esc(r.id)}</span>${priChip(r.pri)}</span><b>${nameOf(r)}</b>
    <span class="sub">${other(f, r)}${r.data.chuyen_khoa ? ' · ' + SPN(r.data.chuyen_khoa) : ''}</span>
    <span class="cr">${pill(r.state)}${due(r)}</span>${r.owner || r.unread ? `<span class="cr sub">${r.owner ? `<span class="own">${ic('user')}${esc(r.owner)}</span>` : '<span></span>'}${r.unread ? `<span class="unread">${ic('chat')}${r.unread}</span>` : ''}</span>` : ''}</button>`;
}
function listView(f) {
  const sent = ui.tab === 'sent', list = S.refs.filter(r => (sent ? r.sender : r.receiver) === f).reverse();
  const cols = [...STOPS.map((t, i) => [String(i), t]), ['off', 'Đã dừng']];
  const sel = (id, label, opts, cur) => `<select id="${id}" aria-label="${label}">${opts.map(([v, t]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const bar = `<div class="filters"><label class="qbox">${ic('search')}<input id="q" type="search" placeholder="Tên, mã hồ sơ, bệnh viện" autocomplete="off" aria-label="Lọc hồ sơ" value="${esc(ui.q)}"></label>
    ${sel('fs', 'Lọc theo trạm', [['', 'Mọi trạm'], ...cols], ui.fs)}${sel('fp', 'Lọc theo mức ưu tiên', [['', 'Mọi mức ưu tiên'], ...Object.entries(PRI).map(([k, v]) => [k, v[1]])], ui.fp)}
    <span class="seg" role="group" aria-label="Cách hiển thị"><button data-act="view" data-v="bang" aria-pressed="${ui.view === 'bang'}">${ic('board')}Bảng</button><button data-act="view" data-v="ds" aria-pressed="${ui.view === 'ds'}">${ic('list')}Danh sách</button></span>
    <button class="btn" data-act="csvout">${ic('down')}Xuất CSV</button></div>`;
  const board = `<div class="board" data-keep="board">${cols.map(([k, t]) => { const rs = list.filter(r => fsOf(r) === k); return `<section class="col" data-col="${k}"><header><b>${t}</b><span>${rs.length}</span></header><div>${rs.map(r => card(f, r)).join('')}<p class="empty">Không có hồ sơ</p></div></section>`; }).join('')}</div>`;
  const table = `<div class="panel flush"><div class="scroll"><table class="tbl"><thead><tr><th>Người bệnh</th><th>${sent ? 'Nơi nhận' : 'Nơi gửi'}</th><th>Tiến trình</th><th>Trạng thái</th><th>Hạn trả lời</th><th>Cập nhật</th></tr></thead><tbody>
    ${list.map(r => `<tr ${itemAttr(r)}><td><button class="lk" ${r.purged ? 'disabled' : ''}>${nameOf(r)}</button> ${priChip(r.pri)}<div class="sub">${esc(r.id)}</div></td><td>${FN(sent ? r.receiver : r.sender)}<div class="sub">${SPN(r.data.chuyen_khoa)}</div></td><td>${miniLine(r)}</td><td>${pill(r.state)}</td><td>${due(r) || '<span class="sub">—</span>'}</td><td class="nw">${fmtS(r.changed)}</td></tr>`).join('')}</tbody></table></div></div>`;
  const none = `<div class="panel blank">${ic(sent ? 'send' : 'inbox')}<h2>${sent ? 'Chưa gửi hồ sơ nào' : 'Hộp thư đến đang trống'}</h2><p>${sent ? 'Tạo hồ sơ đầu tiên để bắt đầu.' : 'Hồ sơ hiện ở đây sau khi người bệnh đồng ý, hoặc khi là ca cấp cứu.'}</p></div>`;
  return [H1(sent ? 'Hồ sơ gửi đi' : 'Hồ sơ gửi đến'), `${list.length} hồ sơ`, `${bar}${list.length ? (ui.view === 'bang' ? board : table) : none}<p class="empty" id="nofilter" hidden>Không có hồ sơ khớp bộ lọc.</p>`];
}

/* ---------- gợi ý nơi nhận: luôn nói rõ lý do, bác sĩ vẫn chọn ---------- */
function rankFacs(sender, sp, skip) {
  return Object.keys(CFG.FAC).filter(x => x !== sender && x !== skip && CFG.SUPPORT[x].length && (!sp || CFG.SUPPORT[x].includes(sp))).map(x => {
    const c = capOf(x, sp), b = bedsOf(x, sp), n = (S.net || []).find(y => y.fac === x) || {}, why = [];
    let p = c === 'CO_THE' ? 4 : c === 'HAN_CHE' ? 1 : 2;
    why.push([capKind(c), capText(c)]);
    if (b) { p += Math.min(3, b[0] / 4); why.push([b[0] >= 5 ? 'good' : b[0] ? 'warn' : 'bad', b[0] ? `${b[0]} giường trống` : 'Hết giường']); if (!b[0]) p -= 3; }
    if (n.avgH != null) { p += n.avgH <= 4 ? 1.5 : n.avgH <= 12 ? 0.5 : -0.5; why.push([n.avgH <= 4 ? 'good' : 'mute', `Trả lời trung bình ${dec(n.avgH)} giờ`]); }
    if (n.overdue) { p -= 1; why.push(['bad', `${n.overdue} hồ sơ quá hạn`]); }
    return { x, p, why };
  }).sort((a, b) => b.p - a.p);
}
const recvOptions = (sender, sp, sel, skip) => rankFacs(sender, sp, skip).map(({ x }) => `<option value="${x}"${sel === x ? ' selected' : ''}>${FN(x)}${sp ? ' · ' + capText(capOf(x, sp)) : ''}</option>`).join('');
function refreshSuggest() {
  const sp = $('#f-chuyen_khoa'), rc = $('#f-receiver'), box = $('#suggest'); if (!sp) return;
  if (rc && box) {
    const cur = rc.value, rk = rankFacs(S.me.fac, sp.value);
    rc.innerHTML = recvOptions(S.me.fac, sp.value, cur); if (!rc.value && rc.options.length) rc.value = rc.options[0].value;
    box.innerHTML = !sp.value ? '<p class="empty">Chọn chuyên khoa để xem nơi nào còn nhận được.</p>'
      : rk.map((o, i) => `<button type="button" class="pickf${rc.value === o.x ? ' on' : ''}" data-act="pickf" data-v="${o.x}" aria-pressed="${rc.value === o.x}"><span><b>${FN(o.x)}</b>${i ? '' : chip('good solid', 'Nên chọn')}</span><span class="whys">${o.why.map(w => chip(w[0], w[1])).join('')}</span></button>`).join('') || '<p class="empty">Chưa có cơ sở nào nhận chuyên khoa này.</p>';
  }
  const need = [['ho_ten', 'họ tên', 1], ['ngay_sinh', 'ngày sinh', 1], ['chuyen_khoa', 'chuyên khoa', 1], ['ly_do', 'lý do chuyển', 1], ['gioi_tinh', 'giới tính'], ['bhyt', 'số thẻ BHYT'], ['dia_chi', 'địa chỉ'], ['chan_doan', 'chẩn đoán'], ['lam_sang', 'dấu hiệu lâm sàng'], ['dieu_tri', 'thuốc đã dùng'], ['tinh_trang', 'tình trạng hiện tại']];
  const miss = need.filter(([k]) => !val('f-' + k)), pct = Math.round((need.length - miss.length) / need.length * 100), el = $('#full');
  if (el) el.innerHTML = `<div class="ring" style="--p:${pct}"><b>${pct}%</b></div><div><b>${miss.some(m => m[2]) ? 'Còn thiếu mục bắt buộc' : miss.length ? 'Đủ để xin đồng ý' : 'Đã điền đủ'}</b><p class="sub">${miss.length ? 'Thiếu: ' + miss.map(m => m[2] ? `<b>${m[1]}</b>` : m[1]).join(', ') : 'Nơi nhận có đủ thông tin để quyết định.'}</p></div>`;
}
function formView(f, r) {
  const d = r ? r.data : {}, edit = !!r;
  const inp = (k, label, extra = '', req) => `<label class="fl" for="f-${k}">${label}${req ? ' <em>bắt buộc</em>' : ''}<input id="f-${k}" value="${esc(d[k])}" autocomplete="off" ${extra}></label>`;
  const area = (k, label, req) => `<label class="fl full" for="f-${k}">${label}${req ? ' <em>bắt buộc</em>' : ''}<textarea id="f-${k}" rows="2">${esc(d[k])}</textarea></label>`;
  const csv = edit ? '' : `<details class="inner" id="dt-csv"${ui.csvOpen ? ' open' : ''}><summary>Nhập từ tệp CSV</summary><p class="sub">Dán nội dung hoặc chọn tệp. Web tự nhận tên cột và lấy dòng dữ liệu đầu tiên.</p>
      <textarea id="csv-in" class="inp" rows="3" aria-label="Nội dung CSV"></textarea><div class="actions"><input type="file" id="csv-file" accept=".csv,text/csv" aria-label="Chọn tệp CSV"><button class="btn sm" type="button" data-act="csvsample">Chèn mẫu</button><button class="btn sm pri" type="button" data-act="csvfill">Điền vào biểu mẫu</button></div><p id="csv-msg" class="sub" role="status">${esc(ui.csvMsg)}</p></details>`;
  const body = `<form class="make" data-form="${edit ? 'edit' : 'create'}"><div class="stack">
    <section class="panel"><h2>Người bệnh</h2>${csv}<div class="grid2">${inp('ho_ten', 'Họ tên', '', 1)}${inp('ngay_sinh', 'Ngày sinh', 'type="date"', 1)}
      <label class="fl" for="f-gioi_tinh">Giới tính<select id="f-gioi_tinh"><option value="">—</option>${['Nam', 'Nữ'].map(x => `<option${d.gioi_tinh === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
      ${inp('dinh_danh', 'Số định danh', 'inputmode="numeric"')}${inp('bhyt', 'Số thẻ BHYT')}${inp('dia_chi', 'Địa chỉ')}${inp('dan_toc', 'Dân tộc')}${inp('nghe_nghiep', 'Nghề nghiệp')}</div></section>
    <section class="panel"><h2>Bệnh án tóm tắt</h2><div class="grid2"><label class="fl" for="f-chuyen_khoa">Chuyên khoa <em>bắt buộc</em><select id="f-chuyen_khoa" data-act="spec"><option value="">—</option>${Object.keys(CFG.SP).map(c => `<option value="${c}"${d.chuyen_khoa === c ? ' selected' : ''}>${SPN(c)}</option>`).join('')}</select></label>
      ${inp('icd', 'Mã bệnh ICD-10', 'list="icds"')}<datalist id="icds">${Object.entries(ICD).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</datalist>
      ${area('chan_doan', 'Chẩn đoán sơ bộ')}${area('ly_do', 'Lý do chuyển', 1)}${area('lam_sang', 'Dấu hiệu lâm sàng')}${area('dieu_tri', 'Thuốc và thủ thuật đã dùng')}${area('tinh_trang', 'Tình trạng hiện tại')}</div></section></div>
    <aside class="stack sticky"><section class="panel full" id="full" aria-live="polite"></section>
      <section class="panel"><h2>Mức ưu tiên</h2><div class="pris">${Object.entries(CFG.PRIORITY).map(([k, t]) => `<label class="opt"><input type="radio" name="f-pri" id="f-pri-${k}" value="${k}"${(r ? r.pri : 'thuong') === k ? ' checked' : ''}><span><b>${t}</b>Trả lời trong ${k === 'khan' ? CFG.URGENT_H : CFG.OVERDUE_H} giờ</span></label>`).join('')}</div><p class="sub">Ca cấp cứu: lưu nháp rồi bấm “Gửi cấp cứu” trong hồ sơ.</p></section>
      ${edit ? '' : `<section class="panel"><h2>Nơi nhận</h2><label class="fl" for="f-receiver"><span class="vh">Cơ sở nhận</span><select id="f-receiver" data-act="recv">${recvOptions(f, d.chuyen_khoa, '')}</select></label><div id="suggest" class="picks"></div><p class="sub">Gợi ý dựa trên năng lực, giường trống và tốc độ trả lời. Bác sĩ là người quyết định.</p></section>`}
      <div class="actions">${edit ? '<button class="btn pri lg" type="submit">Lưu thay đổi</button>' : '<button class="btn pri lg" type="submit" value="consent">Tạo và xin đồng ý</button><button class="btn lg" type="submit" value="draft">Lưu nháp</button>'}<button class="btn ghost lg" type="button" data-act="cancel">Bỏ</button></div></aside></form>`;
  return [`<button class="btn ghost icon" data-act="cancel" aria-label="Quay lại">${ic('back')}</button>` + H1(edit ? 'Sửa hồ sơ ' + esc(r.id) : 'Tạo hồ sơ chuyển tuyến'), edit ? 'Sửa sau khi người bệnh đã đồng ý thì phải xin đồng ý lại.' : '', body];
}

/* ---------- chi tiết một hồ sơ ---------- */
const LABF = { ma: 'Mã kết quả', lay_mau: 'Lấy mẫu', thoi_diem: 'Thực hiện', don_vi: 'Đơn vị thực hiện', nguoi_lam: 'Người thực hiện', nguoi_ky: 'Người ký duyệt', phuong_phap: 'Phương pháp' };
function labCard(l, i, can) {
  const c = l.check;
  return `<article class="lab"><header><div><h3>${esc(l.ten || '(chưa có tên)')}</h3><p><b class="res">${esc(l.ket_qua) || '—'} ${esc(l.dvdo)}</b>${l.kc ? ` <span class="sub">Tham chiếu ${esc(l.kc)}</span>` : ''}</p></div>${chip(labKind[c.label], esc(c.label))}</header>
    ${c.why.length ? `<ul class="why">${c.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${(l.decs || []).slice().reverse().map(x => `<p class="labd"><b>${esc(CFG.LABDEC[x.dec])}</b>${x.note ? ': ' + esc(x.note) : ''} <span class="sub">${esc(x.person)} · ${fmtS(x.t)}</span></p>`).join('')}
    <details id="lab-${i}"><summary>Nguồn gốc kết quả</summary><dl class="kv">${Object.entries(LABF).map(([k, n]) => `<div><dt>${n}</dt><dd>${esc(l[k]) || '—'}</dd></div>`).join('')}<div class="full"><dt>Mã băm lúc lưu</dt><dd class="hash">${esc(l.hash)}</dd></div></dl></details>
    ${can ? `<form class="labf" data-form="labdec" data-i="${i}"><select id="ld-dec-${i}" aria-label="Quyết định với ${esc(l.ten)}">${Object.entries(CFG.LABDEC).map(([k, n]) => `<option value="${k}"${k === (c.label === 'Đủ căn cứ' ? 'dung' : 'xac_minh') ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <input id="ld-note-${i}" placeholder="Lý do, bắt buộc nếu khác nhãn" aria-label="Lý do" autocomplete="off"><button class="btn" type="submit">Ghi quyết định</button></form>` : ''}</article>`;
}
/* Việc tiếp theo của người đang xem: một câu nói rõ đang ở đâu, và các nút làm được ngay */
function nextStep(f, r) {
  const isS = f === r.sender, isR = f === r.receiver, st = r.state, b = (act, t, c = '') => `<button class="btn ${c}" data-act="${act}">${t}</button>`;
  const em = !!r.emergency, road = st === 'Được tiếp nhận' || (em && ['Đã nhận hồ sơ', 'Đang xem xét', 'Cần bổ sung'].includes(st));
  let t = '', p = '', x = '';
  if (isS) {
    if (st === 'Nháp') { t = 'Xin đồng ý của người bệnh'; p = 'Kiểm tra thông tin, thêm xét nghiệm nếu có, rồi gửi câu hỏi cho người bệnh.'; x = b('consent', 'Xin đồng ý', 'pri') + b('edit', 'Sửa thông tin') + b('dlgem', 'Gửi cấp cứu', 'bad'); }
    else if (st === 'Chờ đồng ý') { t = 'Đang chờ người bệnh trả lời'; p = 'Nơi nhận chưa thấy hồ sơ này.'; x = b('dlgrec', 'Ghi nhận tại quầy') + b('dlgem', 'Gửi cấp cứu', 'bad'); }
    else if (st === 'Gửi thất bại') { t = 'Gửi lại hồ sơ'; p = 'Lần gửi trước mất kết nối. Mã hồ sơ giữ nguyên.'; x = b('retry', 'Gửi lại', 'pri'); }
    else if (st === 'Cần bổ sung') { t = 'Bổ sung rồi gửi lại'; p = r.reconsent ? 'Nội dung đã đổi nên người bệnh phải đồng ý lại.' : 'Thêm phần nơi nhận yêu cầu trước khi gửi.'; x = b('resend', r.reconsent ? 'Xin đồng ý lại' : 'Gửi lại', 'pri') + b('edit', 'Sửa thông tin'); }
    else if (st === 'Từ chối tiếp nhận') { t = 'Chọn nơi nhận khác'; p = 'Không phải nhập lại hồ sơ. Người bệnh được hỏi lại cho nơi mới.'; x = (rankFacs(f, r.data.chuyen_khoa, r.receiver).length ? b('dlgrd', 'Chuyển hướng', 'pri') : '') + b('close', 'Chỉ đóng hồ sơ'); }
    else if (st === 'Người bệnh đã đến') { t = 'Hoàn tất chuyển tuyến'; p = 'Nơi nhận báo người bệnh đã đến.'; x = b('finish', 'Hoàn tất', 'pri'); }
    else if (st === 'Người bệnh từ chối') { t = 'Người bệnh không chuyển'; p = 'Tư vấn lại, hoặc đóng hồ sơ.'; x = b('close', 'Đóng hồ sơ'); }
    else if (['Đã nhận hồ sơ', 'Đang xem xét'].includes(st)) { t = 'Chờ nơi nhận trả lời'; p = r.overdue ? 'Đã quá hạn. Nên gọi trực tiếp cho nơi nhận.' : `Hạn trả lời là ${fmt(r.dueAt)}.`; }
    if (road) { if (st === 'Được tiếp nhận') { t = r.trip ? 'Người bệnh đang trên đường' : 'Báo người bệnh lên đường'; p = r.appt ? `Hẹn ${fmt(r.appt.at)} tại ${esc(r.appt.dept)}.` : 'Nơi nhận chưa đặt giờ hẹn.'; } x = b('dlgtrip', r.trip ? 'Cập nhật chuyến đi' : 'Báo lên đường', r.trip || st !== 'Được tiếp nhận' ? '' : 'pri') + x; }
    if (['Nháp', 'Chờ đồng ý', 'Gửi thất bại', 'Đã nhận hồ sơ', 'Cần bổ sung'].includes(st)) x += b('cancelref', 'Hủy hồ sơ', 'ghost bad');
  }
  if (isR) {
    if (st === 'Đã nhận hồ sơ') { t = 'Bắt đầu xem xét'; p = `Hạn trả lời là ${fmt(r.dueAt)}.`; x = b('review', 'Bắt đầu xem xét', 'pri'); }
    else if (st === 'Đang xem xét') { t = 'Trả lời nơi gửi'; p = `Hạn trả lời là ${fmt(r.dueAt)}.`; x = b('dlgaccept', 'Tiếp nhận', 'pri') + b('dlgmore', 'Yêu cầu bổ sung') + b('dlgreject', 'Từ chối', 'bad'); }
    else if (st === 'Cần bổ sung') { t = 'Chờ nơi gửi bổ sung'; p = 'Hồ sơ sẽ quay lại hộp thư khi họ gửi.'; }
    else if (st === 'Được tiếp nhận') { t = r.trip ? 'Chuẩn bị đón người bệnh' : 'Chờ người bệnh đến'; p = r.appt ? `Đã hẹn ${fmt(r.appt.at)}.` : 'Nên đặt lịch hẹn và giường để nơi gửi sắp xếp xe.'; x = b('dlgappt', r.appt ? 'Đổi lịch hẹn' : 'Đặt lịch hẹn', r.appt ? '' : 'pri'); }
    else if (['Người bệnh đã đến', 'Hoàn tất'].includes(st)) { t = r.outcome ? 'Đã phản hồi nơi gửi' : 'Phản hồi kết quả điều trị'; p = 'Bác sĩ nơi gửi cần biết kết quả để theo dõi tiếp.'; x = b('dlgout', r.outcome ? 'Cập nhật kết quả' : 'Phản hồi kết quả', r.outcome ? '' : 'pri'); }
    if (road) x += b('arrive', 'Người bệnh đã đến', r.appt || r.trip ? 'pri' : '');
  }
  return { t: t || esc(st), p, x };
}
function detailView(f, r) {
  const d = r.data, isS = f === r.sender, isR = f === r.receiver, st = r.state, em = r.emergency, recv = FN(r.receiver), n = nextStep(f, r);
  const editable = isS && ['Nháp', 'Cần bổ sung'].includes(st), can = isR && ['Đang xem xét', 'Được tiếp nhận', 'Người bệnh đã đến'].includes(st);
  const last = r.steps.length ? r.steps[r.steps.length - 1].reason : r.reason, kv = (l, v, full) => `<div${full ? ' class="full"' : ''}><dt>${l}</dt><dd>${v || '—'}</dd></div>`;
  const link = `${location.origin}/nguoi-benh?ma=${encodeURIComponent(r.id)}`;
  const codeBox = r.code ? `<section class="panel code"><h2>Đưa cho người bệnh</h2><div>${QR.svg(link, 'Mã QR mở trang trả lời của người bệnh')}<div><p class="sub">Quét mã để mở trang trả lời, rồi nhập mã xác nhận</p><strong>${esc(r.code)}</strong>${r.codeLocked ? chip('bad', 'Đã khóa do nhập sai nhiều lần') : ''}</div></div>
      <div class="actions"><button class="btn sm" data-act="copymsg">${ic('copy')}Chép tin nhắn</button><button class="btn sm" data-act="newcode">Cấp mã mới</button></div></section>` : '';
  const tabs = [['tong', 'Tổng quan'], ['xn', 'Xét nghiệm', r.hidden.includes('xn') ? 0 : r.labs.length], ['trao', 'Trao đổi', r.unread, 1], ['di', 'Lịch hẹn và chuyến đi'], ['nk', 'Nhật ký']];
  const inp = (k, label, extra = '') => `<label class="fl" for="lb-${k}">${label}<input id="lb-${k}" autocomplete="off" ${extra}></label>`;
  const body = {
    tong: () => `<section class="panel"><h2>Người bệnh</h2><dl class="kv">${kv('Ngày sinh', fmtDate(d.ngay_sinh) + (d.ngay_sinh ? ` (${ageOf(d.ngay_sinh)})` : ''))}${kv('Giới tính', esc(d.gioi_tinh))}${kv('Số định danh' + (isS ? '' : ' (che một phần)'), esc(d.dinh_danh))}${kv('Số thẻ BHYT' + (isS ? '' : ' (che một phần)'), esc(d.bhyt))}${kv('Địa chỉ', esc(d.dia_chi))}${kv('Nghề nghiệp', esc(d.nghe_nghiep))}</dl></section>
      <section class="panel"><h2>Bệnh án tóm tắt</h2><dl class="kv">${kv('Chuyên khoa', SPN(d.chuyen_khoa))}${kv('Mã bệnh ICD-10', esc(d.icd) + (ICD[d.icd] ? ` <span class="sub">${ICD[d.icd]}</span>` : ''))}${kv('Chẩn đoán sơ bộ', esc(d.chan_doan), 1)}${kv('Lý do chuyển', esc(d.ly_do), 1)}${kv('Dấu hiệu lâm sàng', esc(d.lam_sang), 1)}${kv('Thuốc và thủ thuật đã dùng', esc(d.dieu_tri), 1)}${kv('Tình trạng hiện tại', esc(d.tinh_trang), 1)}</dl></section>
      <section class="panel"><h2>Các bước đã qua</h2><ol class="steps">${r.steps.map(x => `<li><span class="nw sub">${fmtS(x.t)}</span><div>${pill(x.to)} <span class="sub">${esc(whoName(x.who))}${x.person ? ', ' + esc(x.person) : ''}</span>${x.reason ? `<p>${esc(x.reason)}</p>` : ''}</div></li>`).join('')}</ol></section>`,
    xn: () => `${r.labs.length ? `<div class="stack">${r.labs.map((l, i) => labCard(l, i, can)).join('')}</div><p class="sub">Nhãn chỉ là gợi ý. Mã băm cho biết dữ liệu không đổi kể từ lúc lưu, không chứng minh ai tạo ra kết quả.</p>` : `<div class="panel blank">${ic('lab')}<h2>${r.hidden.includes('xn') ? 'Người bệnh không chia sẻ xét nghiệm' : 'Chưa có kết quả xét nghiệm'}</h2></div>`}
      ${editable ? `<form class="panel f" data-form="lab"><h2>Thêm kết quả</h2><div class="grid2">${inp('ten', 'Tên xét nghiệm')}${inp('ket_qua', 'Kết quả')}${inp('dvdo', 'Đơn vị đo')}${inp('kc', 'Khoảng tham chiếu')}${inp('lay_mau', 'Thời điểm lấy mẫu', `type="datetime-local" max="${simLocal()}"`)}${inp('thoi_diem', 'Thời điểm thực hiện', `type="datetime-local" value="${simLocal()}" max="${simLocal()}"`)}${inp('don_vi', 'Đơn vị thực hiện', 'list="dm"')}${inp('phuong_phap', 'Phương pháp')}${inp('nguoi_lam', 'Người thực hiện')}${inp('nguoi_ky', 'Người ký duyệt')}${inp('ten_nb', 'Tên người bệnh trên phiếu', `value="${esc(d.ho_ten)}"`)}${inp('ma', 'Mã kết quả, để trống thì tự sinh')}</div>
        <datalist id="dm">${CFG.DIRECTORY.map(x => `<option value="${esc(x)}">`).join('')}</datalist><div class="actions"><button class="btn pri" type="submit">Lưu kết quả</button></div></form>` : ''}`,
    trao: () => { const talk = ['Đã nhận hồ sơ', 'Đang xem xét', 'Cần bổ sung', 'Được tiếp nhận', 'Người bệnh đã đến', 'Hoàn tất'].includes(st); return `<section class="panel chat"><div class="msgs">${r.msgs.map(m => `<div class="msg${m.fac === f ? ' mine' : ''}"><p>${esc(m.text)}</p><span>${esc(m.person || whoName(m.fac))} · ${fmtS(m.t)}</span></div>`).join('') || `<p class="empty">${talk ? 'Chưa có tin nhắn. Hỏi đáp về ca này ở đây thay vì nhắn Zalo.' : 'Trao đổi được mở khi nơi nhận xem được hồ sơ.'}</p>`}</div>
      ${talk ? `<div class="quick">${(isR ? ['Nhờ gửi thêm kết quả mới nhất', 'Nhờ gọi lại cho kíp trực', 'Giường đã sẵn sàng'] : ['Đã bổ sung, nhờ kiểm tra lại', 'Nhờ xem giúp, ca đang nặng lên', 'Người bệnh đã ổn định']).map(x => `<button type="button" class="btn sm" data-act="quick">${x}</button>`).join('')}</div><form class="say" data-form="msg"><textarea id="msg-text" rows="1" maxlength="1000" aria-label="Tin nhắn" placeholder="Viết cho ${isS ? recv : FN(r.sender)}"></textarea><button class="btn pri" type="submit">${ic('send')}Gửi</button></form>` : ''}</section>`; },
    di: () => `<section class="panel"><h2>Lịch hẹn và giường</h2>${r.appt ? `<dl class="kv">${kv('Giờ hẹn', fmt(r.appt.at))}${kv('Khoa', esc(r.appt.dept))}${kv('Giường', esc(r.appt.room))}${kv('Người liên hệ', esc(r.appt.contact))}${kv('Dặn dò', esc(r.appt.note), 1)}</dl><p class="sub">${esc(r.appt.person)} đặt lúc ${fmtS(r.appt.t)}</p>` : '<p class="sub">Nơi nhận đặt sau khi tiếp nhận.</p>'}</section>
      <section class="panel"><h2>Chuyến đi</h2>${r.trip ? `${tripBar(r.trip, st)}<dl class="kv">${kv('Phương tiện', esc(r.trip.vehicle))}${kv('Người hộ tống', esc(r.trip.escort))}${kv('Số liên hệ', esc(r.trip.phone))}${kv('Tình trạng lúc đi', esc(r.trip.cond), 1)}</dl><p class="sub">Vị trí trên thanh tính theo giờ dự kiến, không phải GPS.</p>` : '<p class="sub">Nơi gửi báo khi người bệnh lên đường.</p>'}</section>
      <section class="panel"><h2>Kết quả điều trị</h2>${r.outcome ? `<dl class="kv">${kv('Tình trạng', esc(r.outcome.result))}${kv('Chẩn đoán', esc(r.outcome.dx), 1)}${kv('Xử trí', esc(r.outcome.treat), 1)}${kv('Dặn dò theo dõi', esc(r.outcome.follow), 1)}</dl><p class="sub">${esc(r.outcome.person)} gửi lúc ${fmtS(r.outcome.t)}</p>` : '<p class="sub">Nơi nhận phản hồi sau khi người bệnh đã đến.</p>'}</section>`,
    nk: () => `<section class="panel flush"><div class="scroll"><table class="tbl"><thead><tr><th>Thời điểm</th><th>Ai</th><th>Hành động</th><th>Kết quả</th></tr></thead><tbody>${r.audit.map(a => `<tr><td class="nw">${fmt(a.t)}</td><td>${who2(a.who, a.person)}</td><td>${esc(a.action)}</td><td>${chip(a.ok ? 'good' : 'bad', a.ok ? 'Cho phép' : 'Từ chối')}</td></tr>`).join('')}</tbody></table></div></section>`,
  };
  const live = ['Chờ đồng ý', 'Đã gửi', 'Gửi thất bại', 'Đã nhận hồ sơ', 'Đang xem xét', 'Cần bổ sung'].includes(st);
  const html = `<section class="panel rhead"><div class="rh"><div><p class="sub">${esc(r.id)}${r.parent ? ` · chuyển hướng từ ${esc(r.parent)}` : ''}</p><h1>${nameOf(r)}</h1><p>${FN(r.sender)} ${ic('next')} ${recv}${d.chuyen_khoa ? ' · ' + SPN(d.chuyen_khoa) : ''}</p></div>
      <div class="chips">${priChip(r.pri, 1)}${pill(st)}${due(r)}</div></div>${routeLine(r)}</section>
    ${em ? `<div class="note n-bad"><b>${esc(em.kind)}, không chờ người bệnh trả lời.</b> ${esc(em.reason)}<div>Quyết định: ${esc(em.decider)}. ${esc(em.contact)}.</div></div>` : ''}
    ${last ? `<div class="note ${['Từ chối tiếp nhận', 'Gửi thất bại'].includes(st) ? 'n-bad' : 'n-warn'}"><b>${st === 'Từ chối tiếp nhận' ? 'Lý do từ chối' : st === 'Gửi thất bại' ? 'Lỗi gửi' : 'Ghi chú của nơi nhận'}:</b> ${esc(last)}</div>` : ''}
    ${!isS && r.hidden.length ? `<div class="note n-info">Người bệnh không chia sẻ: ${esc(shareText(r.hidden).toLowerCase())}.</div>` : ''}
    <div class="detail"><div><div class="tabs" role="tablist">${tabs.map(([k, t, c, hot]) => `<button role="tab" data-act="dt" data-v="${k}" aria-selected="${ui.dt === k}">${t}${c ? `<em class="${hot ? 'hot' : ''}">${c}</em>` : ''}</button>`).join('')}</div><div class="stack" role="tabpanel">${body[ui.dt]()}</div></div>
    <aside class="stack sticky"><section class="panel act"><h2>${n.t}</h2>${n.p ? `<p>${n.p}</p>` : ''}${n.x ? `<div class="actions">${n.x}</div>` : ''}</section>${codeBox}
      ${isR && !['Hoàn tất'].includes(st) ? `<section class="panel line"><span>${ic('user')}</span><div><b>${esc(r.owner) || 'Chưa ai phụ trách'}</b><p class="sub">Bác sĩ phụ trách</p></div><button class="btn sm" data-act="claim">${r.owner === S.me.name ? 'Thôi phụ trách' : 'Tôi phụ trách'}</button></section>` : r.owner ? `<section class="panel line"><span>${ic('user')}</span><div><b>${esc(r.owner)}</b><p class="sub">Phụ trách ở nơi nhận</p></div></section>` : ''}
      <section class="panel"><h2>Ý kiến người bệnh</h2>${r.decisions.length ? decisionList(r.decisions) : `<p class="sub">${em ? 'Chưa có, cần bổ sung sau khi ổn định cấp cứu.' : 'Chưa có câu trả lời.'}</p>`}
        ${r.canAnswer && st !== 'Chờ đồng ý' ? `<div class="actions">${r.code ? '' : '<button class="btn sm" data-act="newcode">Cấp mã để đổi ý</button>'}<button class="btn sm" data-act="dlgrec">Ghi nhận tại quầy</button></div>` : ''}</section>
      ${isS ? `<button class="btn" data-act="print">${ic('print')}In phiếu chuyển</button>` : ''}
      <p class="sub">${live ? 'Hồ sơ đang xử lý nên chưa bị xóa theo hạn lưu.' : `Nội dung tự xóa sau ${r.keepDays} ngày (${r.leftDays > 0 ? 'còn ' + r.leftDays + ' ngày' : 'đã đến hạn'}).`}</p></aside></div>`;
  return [`<button class="btn ghost icon" data-act="back" aria-label="Quay lại danh sách">${ic('back')}</button><b>${isS ? 'Hồ sơ gửi đi' : 'Hồ sơ gửi đến'}</b>`, '', html];
}

/* ---------- mạng lưới ---------- */
function netMap(net) {
  const recv = Object.keys(CFG.FAC).filter(x => CFG.SUPPORT[x].length), send = Object.keys(CFG.FAC).filter(x => !CFG.SUPPORT[x].length);
  const h = Math.max(recv.length, send.length) * 96 + 24, yS = i => h / 2 + (i - (send.length - 1) / 2) * 96, yR = i => h / 2 + (i - (recv.length - 1) / 2) * 96;
  const max = Math.max(1, ...net.map(n => n.received)), hub = h / 2;
  const row = x => net.find(n => n.fac === x) || { received: 0, accepted: 0, open: 0, overdue: 0 };
  return `<div class="scroll"><svg class="netmap" viewBox="0 0 900 ${h}" role="img" aria-label="Sơ đồ luồng hồ sơ trong mạng lưới"><g fill="none" stroke-linecap="round" stroke-linejoin="round">
    ${send.map((x, i) => `<path class="ln" stroke-width="12" d="M250 ${yS(i)}H330L${330 + Math.abs(hub - yS(i))} ${hub}H450"/>`).join('')}
    ${recv.map((x, i) => { const n = row(x), dy = yR(i) - hub, w = 4 + n.received / max * 12; return `<path class="ln${n.overdue ? ' late' : ''}" stroke-width="${w}" d="M450 ${hub}L${450 + Math.abs(dy)} ${yR(i)}H610"/><path class="flow" d="M450 ${hub}L${450 + Math.abs(dy)} ${yR(i)}H610"/>`; }).join('')}</g>
    <circle class="hub" cx="450" cy="${hub}" r="17"/>
    ${send.map((x, i) => `<circle class="st" cx="250" cy="${yS(i)}" r="11"/><text x="228" y="${yS(i) - 3}" text-anchor="end" class="nm">${CODE(x)}</text><text x="228" y="${yS(i) + 17}" text-anchor="end">${FN(x).replace('BVĐK khu vực tỉnh', 'BVĐK KV')}</text>`).join('')}
    ${recv.map((x, i) => { const n = row(x); return `<circle class="st" cx="610" cy="${yR(i)}" r="11"/><text x="634" y="${yR(i) - 10}" class="nm">${FN(x).replace('Bệnh viện', 'BV')}</text><text x="634" y="${yR(i) + 9}">${n.received} hồ sơ đến, ${n.accepted} tiếp nhận</text><text x="634" y="${yR(i) + 27}" class="${n.overdue ? 'bad' : ''}">${n.overdue ? n.overdue + ' quá hạn trả lời' : n.open ? n.open + ' đang chờ trả lời' : 'Không có hồ sơ chờ'}</text>`; }).join('')}</svg></div>`;
}
function netView(f) {
  const sps = Object.keys(CFG.SP), facs = Object.keys(CFG.FAC).filter(x => CFG.SUPPORT[x].length);
  const mine = CFG.SUPPORT[f].length ? `<section class="panel"><h2>Cập nhật khả năng của bạn</h2><p class="sub">Nơi gửi nhìn vào đây để chọn. Đổi là có hiệu lực ngay.</p><div class="caps">${CFG.SUPPORT[f].map(sp => { const b = bedsOf(f, sp) || ['', '']; return `<form class="cap" data-form="beds" data-sp="${sp}"><b>${SPN(sp)}</b><label class="fl" for="cap-${sp}">Khả năng tiếp nhận<select id="cap-${sp}" data-act="cap" data-sp="${sp}">${['CO_THE', 'HAN_CHE', ''].map(v => `<option value="${v}"${(capOf(f, sp) || '') === v ? ' selected' : ''}>${capText(v || null)}</option>`).join('')}</select></label>
      <div class="grid2"><label class="fl" for="bf-${sp}">Giường trống<input id="bf-${sp}" type="number" min="0" value="${b[0]}"></label><label class="fl" for="bt-${sp}">Tổng số giường<input id="bt-${sp}" type="number" min="0" value="${b[1]}"></label></div><button class="btn" type="submit">Lưu số giường</button></form>`; }).join('')}</div></section>` : '';
  const cell = (x, sp) => { if (!CFG.SUPPORT[x].includes(sp)) return '<span class="sub">Không có khoa</span>'; const b = bedsOf(x, sp), c = capOf(x, sp); return `${chip(capKind(c), capText(c))}<div class="sub">${b ? `${b[0]}/${b[1]} giường trống` : 'Chưa khai báo giường'}</div>`; };
  return [H1('Mạng lưới'), 'Số liệu năng lực và giường là dữ liệu mô phỏng', `${mine}<section class="panel"><h2>Luồng hồ sơ</h2><p class="sub">Đường càng dày thì càng nhiều hồ sơ gửi đến.</p>${netMap(S.net)}</section>
    <section class="panel flush"><div class="scroll"><table class="tbl"><thead><tr><th>Cơ sở</th>${sps.map(sp => `<th>${SPN(sp)}</th>`).join('')}<th>Trả lời trung bình</th></tr></thead><tbody>${facs.map(x => { const n = S.net.find(y => y.fac === x) || {}; return `<tr><td><b>${FN(x)}</b></td>${sps.map(sp => `<td>${cell(x, sp)}</td>`).join('')}<td>${n.avgH == null ? '—' : dec(n.avgH) + ' giờ'}</td></tr>`; }).join('')}</tbody></table></div></section>`];
}
function facilityView(f) {
  if (!['home', 'sent', 'inbox', 'net'].includes(ui.tab)) ui.tab = 'home';
  const sent = S.refs.filter(r => r.sender === f), inbox = S.refs.filter(r => r.receiver === f), ts = tasks(f).filter(t => t.w <= 1).length;
  const wait = inbox.filter(r => ['Đã nhận hồ sơ', 'Đang xem xét'].includes(r.state)).length, attn = sent.filter(r => ['Từ chối tiếp nhận', 'Cần bổ sung', 'Gửi thất bại'].includes(r.state) || r.overdue).length;
  const both = [['sent', 'send', 'Hồ sơ gửi đi', attn], ['inbox', 'inbox', 'Hồ sơ gửi đến', wait]], order = CFG.SUPPORT[f].length && !sent.length ? both.reverse() : both;
  const nav = navItem('home', 'home', 'Hôm nay', ts, 1) + order.map(x => navItem(...x, 1)).join('') + navItem('net', 'net', 'Mạng lưới');
  const ref = ui.sel && R(ui.sel);
  const v = ui.mode === 'new' ? formView(f, null) : ui.mode === 'edit' && ref ? formView(f, ref) : ref ? detailView(f, ref) : ui.tab === 'home' ? homeView(f) : ui.tab === 'net' ? netView(f) : listView(f);
  return shell(nav, v[0], v[1], ui.tab === 'sent' && !ui.sel && !ui.mode ? `<button class="btn pri" data-act="new">${ic('plus')}Tạo hồ sơ</button>` : '', v[2]);
}

/* ---------- quản lý, quản trị ---------- */
/* Cột chồng theo ngày: phần được tiếp nhận ở dưới, phần còn lại ở trên */
function trendChart(t) {
  const W = 760, H = 230, L = 30, B = 26, max = Math.max(4, ...t.map(x => x.n)), top = Math.ceil(max / 4) * 4, w = (W - L - 8) / t.length, y = v => (H - B) * (1 - v / top) + 6;
  const firstReal = t.findIndex((x, i) => !x.sim && t.slice(i).every(z => !z.sim)), d = s => s.slice(8) + '/' + s.slice(5, 7);
  const bar = (x, i) => { const X = L + i * w + w * 0.18, bw = w * 0.64, rest = x.n - x.acc, a = y(x.acc), b = y(x.n); return `<g data-tip="${d(x.d)}: ${x.n} hồ sơ tạo, ${x.acc} được tiếp nhận${x.sim ? ' (mô phỏng)' : ''}">
      <rect x="${L + i * w}" y="0" width="${w}" height="${H - B + 6}" fill="transparent"/>${x.acc ? `<rect class="s1" x="${X}" y="${a}" width="${bw}" height="${y(0) - a}" rx="2"/>` : ''}${rest > 0 ? `<rect class="s2" x="${X}" y="${b}" width="${bw}" height="${Math.max(1, a - b - (x.acc ? 2 : 0))}" rx="2"/>` : ''}</g>`; };
  const real = firstReal > 0 ? `<line class="cut" x1="${L + firstReal * w}" x2="${L + firstReal * w}" y1="4" y2="${y(0)}"/>` : '';
  return `<div class="legend"><span><i class="s1"></i>Được tiếp nhận</span><span><i class="s2"></i>Chưa hoặc không được nhận</span></div><div class="scroll"><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Số hồ sơ tạo mỗi ngày trong ${t.length} ngày">
    ${[0, 1, 2, 3, 4].map(i => `<line class="grid" x1="${L}" x2="${W}" y1="${y(top * i / 4)}" y2="${y(top * i / 4)}"/><text x="${L - 8}" y="${y(top * i / 4) + 4}" text-anchor="end">${top * i / 4}</text>`).join('')}${t.map(bar).join('')}${real}
    ${t.map((x, i) => (t.length - 1 - i) % 5 ? '' : `<text x="${L + i * w + w / 2}" y="${H - 4}" text-anchor="middle">${d(x.d)}</text>`).join('')}</svg></div>
    ${firstReal > 0 ? `<p class="sub">Bên trái vạch đứt là số mô phỏng để biểu đồ có đủ ${t.length} ngày. Bên phải lấy từ hồ sơ đang có trên web.</p>` : ''}
    <details id="dt-trend"><summary>Xem dạng bảng</summary><div class="scroll"><table class="tbl"><thead><tr><th>Ngày</th><th class="num">Tạo</th><th class="num">Được tiếp nhận</th><th class="num">Bị từ chối</th><th>Nguồn</th></tr></thead><tbody>${t.slice().reverse().map(x => `<tr><td>${fmtDate(x.d)}</td><td class="num">${x.n}</td><td class="num">${x.acc}</td><td class="num">${x.rej}</td><td>${x.sim ? 'Mô phỏng' : 'Hồ sơ trên web'}</td></tr>`).join('')}</tbody></table></div></details>`;
}
const bars = (rows, max) => `<div class="bars">${rows.map(([k, n, html]) => `<div><span>${html || esc(k)}</span><span class="bx"><i style="width:${max ? n / max * 100 : 0}%"></i></span><b>${n}</b></div>`).join('')}</div>`;
const barPanel = (title, obj, html) => { const e = Object.entries(obj); return `<section class="panel"><h2>${title}</h2>${bars(e.map(([k, n]) => [k, n, html && html(k)]), Math.max(1, ...Object.values(obj)))}</section>`; };
function statsBody(s) {
  const kpi = (n, t, k = '') => `<div class="${k}"><strong>${n}</strong><span>${t}</span></div>`;
  return `<section class="kpis">${kpi(s.total, 'Tổng hồ sơ')}${kpi(s.waiting, 'Đang chờ nơi nhận')}${kpi(s.overdue, 'Quá hạn trả lời', s.overdue ? 'bad' : '')}${kpi(s.avgResponseH === null ? '—' : dec(s.avgResponseH) + ' giờ', 'Trả lời trung bình')}${kpi(s.emergency, 'Ca cấp cứu')}${kpi(s.failed, 'Gửi thất bại', s.failed ? 'bad' : '')}${kpi(s.redirects, 'Chuyển hướng')}${kpi(s.blocked, 'Truy cập bị chặn', s.blocked ? 'bad' : '')}</section>
    <div class="two w"><section class="panel"><h2>Hồ sơ tạo mỗi ngày</h2>${trendChart(s.trend)}</section>
    <section class="panel"><h2>Từ lúc tạo đến lúc xong</h2>${bars(s.funnel.map(([k, n]) => [k, n]), s.funnel[0][1])}<p class="sub">${s.feedback} hồ sơ đã có phản hồi kết quả điều trị.</p></section></div>
    <section class="panel"><h2>Luồng hồ sơ trong mạng lưới</h2>${netMap(s.byFac)}</section>
    <section class="panel flush"><div class="scroll"><table class="tbl"><thead><tr><th>Cơ sở nhận</th><th class="num">Hồ sơ đến</th><th class="num">Tiếp nhận</th><th class="num">Từ chối</th><th class="num">Quá hạn</th><th class="num">Trả lời trung bình</th></tr></thead><tbody>${s.byFac.map(x => `<tr><td><b>${FN(x.fac)}</b></td><td class="num">${x.received}</td><td class="num">${x.accepted}</td><td class="num">${x.rejected}</td><td class="num">${x.overdue}</td><td class="num">${x.avgH === null ? '—' : dec(x.avgH) + ' giờ'}</td></tr>`).join('')}</tbody></table></div></section>
    <div class="two">${barPanel('Theo trạng thái', Object.fromEntries(Object.keys(kind).filter(k => s.byState[k]).map(k => [k, s.byState[k]])), pill)}<div class="stack">${barPanel('Theo chuyên khoa', s.bySp)}${barPanel('Câu trả lời của người bệnh', s.answers)}${barPanel('Nhãn xét nghiệm', s.labels, k => chip(labKind[k], esc(k)))}</div></div>`;
}
function managerView() {
  ui.tab = 'stats';
  return shell(navItem('stats', 'chart', 'Tổng quan'), H1('Tổng quan'), 'Số liệu toàn mạng lưới, không có nội dung hồ sơ', '', statsBody(S.stats));
}
function configView() {
  const num = (id, label, v, max) => `<label class="fl" for="${id}">${label}<input id="${id}" type="number" min="1" max="${max}" value="${v}" required></label>`;
  const rows = Object.entries(CFG.FAC).map(([id, f]) => ({ id, ...f })).concat(Array.from({ length: ui.addFac || 0 }, () => ({ id: '', name: '', code: '', support: [], link: true })));
  return `<form class="stack" data-form="config"><section class="panel"><h2>Hạn nơi nhận phải trả lời</h2><div class="grid2">${num('cf-emerg', 'Ca cấp cứu (giờ)', CFG.EMERG_H, 720)}${num('cf-urgent', 'Ca khẩn (giờ)', CFG.URGENT_H, 720)}${num('cf-overdue', 'Ca thường (giờ)', CFG.OVERDUE_H, 720)}</div></section>
    <section class="panel"><h2>Thời hạn lưu hồ sơ và xét nghiệm</h2><div class="grid2">${num('cf-keepAccepted', 'Hồ sơ được tiếp nhận (ngày)', CFG.KEEP_ACCEPTED, 3650)}${num('cf-keepOther', 'Hồ sơ còn lại (ngày)', CFG.KEEP_OTHER, 3650)}${num('cf-stale', 'Xét nghiệm, mức chung (giờ)', CFG.STALE_H, 8760)}</div>
    <div class="grid2"><label class="fl" for="cf-by">Thời hạn riêng theo xét nghiệm, mỗi dòng: tên = số giờ<textarea id="cf-by" rows="5">${esc(CFG.STALE_BY.map(x => `${x.ten} = ${x.h}`).join('\n'))}</textarea></label><label class="fl" for="cf-dir">Danh mục đơn vị xét nghiệm, mỗi dòng một đơn vị<textarea id="cf-dir" rows="5">${esc(CFG.DIRECTORY.join('\n'))}</textarea></label></div></section>
    <section class="panel flush"><header class="ph pad"><h2>Danh bạ cơ sở</h2><button class="btn sm" type="button" data-act="addfac">${ic('plus')}Thêm cơ sở</button></header><div class="scroll"><table class="tbl"><thead><tr><th>Tên cơ sở</th><th>Mã</th>${Object.keys(CFG.SP).map(k => `<th>${SPN(k)}</th>`).join('')}<th>Kết nối</th></tr></thead><tbody>
      ${rows.map((f, i) => `<tr data-fac="${esc(f.id)}"><td><input class="inp" id="cfn-${i}" value="${esc(f.name)}" aria-label="Tên cơ sở"></td><td><input class="inp code5" id="cfc-${i}" value="${esc(f.code)}" maxlength="5" aria-label="Mã cơ sở"></td>${Object.keys(CFG.SP).map(k => `<td><input type="checkbox" id="cfs-${i}-${k}" ${f.support.includes(k) ? 'checked' : ''} aria-label="${SPN(k)}"></td>`).join('')}<td><input type="checkbox" id="cfl-${i}" ${f.link !== false ? 'checked' : ''} aria-label="Đang kết nối"></td></tr>`).join('')}</tbody></table></div></section>
    <div class="actions"><button class="btn pri lg" type="submit">Lưu cấu hình</button></div></form>`;
}
const ROLE = { facility: 'Nhân viên cơ sở', manager: 'Quản lý', admin: 'Quản trị' };
function usersView() {
  return `<section class="panel flush"><div class="scroll"><table class="tbl"><thead><tr><th>Người dùng</th><th>Vai</th><th>Cơ sở</th><th>Tình trạng</th><th></th></tr></thead><tbody>
    ${S.users.map(u => `<tr><td><b>${esc(u.name)}</b><div class="sub">${esc(u.username)}</div></td><td>${ROLE[u.role]}</td><td>${u.fac ? FN(u.fac) : '—'}</td><td>${chip(u.active ? 'good' : 'bad', u.active ? 'Hoạt động' : 'Đã khóa')}</td>
      <td><div class="actions end"><button class="btn sm" data-act="ureset" data-u="${esc(u.username)}">Cấp lại mật khẩu</button>${u.username === S.me.user ? '' : `<button class="btn sm${u.active ? ' bad' : ''}" data-act="utoggle" data-u="${esc(u.username)}">${u.active ? 'Khóa' : 'Mở khóa'}</button>`}</div></td></tr>`).join('')}</tbody></table></div></section>
  <form class="panel f" data-form="user"><h2>Thêm tài khoản</h2><div class="grid2"><label class="fl" for="us-username">Tên đăng nhập<input id="us-username" autocomplete="off" required></label><label class="fl" for="us-name">Họ tên<input id="us-name" autocomplete="off" required></label>
    <label class="fl" for="us-role">Vai<select id="us-role">${Object.entries(ROLE).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><label class="fl" for="us-fac">Cơ sở, chỉ với nhân viên<select id="us-fac">${Object.keys(CFG.FAC).map(f => `<option value="${f}">${FN(f)}</option>`).join('')}</select></label></div><div class="actions"><button class="btn pri" type="submit">Tạo tài khoản</button></div></form>`;
}
function adminView() {
  if (!['stats', 'audit', 'config', 'users'].includes(ui.tab)) ui.tab = 'stats';
  const s = S.stats, nav = navItem('stats', 'chart', 'Tổng quan') + navItem('audit', 'shield', 'Nhật ký truy cập', s.blocked, 1) + navItem('config', 'gear', 'Cấu hình') + navItem('users', 'users', 'Tài khoản');
  const chain = S.chain.ok ? `<div class="note n-good line">${ic('shield')}<span>Nhật ký toàn vẹn: chưa dòng nào bị sửa hay xóa.</span></div>` : `<div class="note n-bad line">${ic('alert')}<span>Nhật ký bị can thiệp từ dòng số ${S.chain.badSeq}.</span></div>`;
  if (ui.tab === 'config') return shell(nav, H1('Cấu hình'), 'Lưu xong có hiệu lực ngay và được ghi nhật ký', '', configView());
  if (ui.tab === 'users') return shell(nav, H1('Tài khoản'), 'Mỗi người một tài khoản để nhật ký ghi đúng tên', '', usersView());
  if (ui.tab === 'stats') return shell(nav, H1('Tổng quan'), 'Số liệu toàn mạng lưới, không có nội dung hồ sơ', '', `${chain}${statsBody(s)}<section class="panel"><h2>Lưu trữ và xóa dữ liệu</h2><p class="sub">Giữ ${CFG.KEEP_ACCEPTED} ngày với hồ sơ được tiếp nhận hoặc hoàn tất, ${CFG.KEEP_OTHER} ngày với hồ sơ còn lại. Hồ sơ đang xử lý chưa bị xóa, nhật ký được giữ nguyên.</p>
    <div class="actions"><button class="btn" data-act="purge">Chạy xóa hết hạn</button>${DEMO_ON() ? '<button class="btn bad" data-act="reset">Đặt lại dữ liệu mẫu</button>' : ''}</div></section>`);
  const rows = S.audit.filter(a => !ui.onlyBlocked || !a.ok);
  return shell(nav, H1('Nhật ký truy cập'), '300 dòng gần nhất, gồm cả lượt bị chặn', '', `${chain}<div class="filters"><label class="qbox">${ic('search')}<input id="qa" type="search" placeholder="Bệnh viện, hành động, mã hồ sơ" autocomplete="off" aria-label="Lọc nhật ký" value="${esc(ui.qa)}"></label><label class="opt sm"><input type="checkbox" id="onlyb" data-act="onlyb" ${ui.onlyBlocked ? 'checked' : ''}> Chỉ lượt bị chặn</label></div>
    <section class="panel flush"><div class="scroll"><table class="tbl"><thead><tr><th>Dòng</th><th>Thời điểm</th><th>Ai</th><th>Hành động</th><th>Hồ sơ</th><th>Kết quả</th></tr></thead><tbody>${rows.map(a => `<tr data-search="${esc([whoName(a.who), a.person || '', a.action, a.ref].join(' ').toLowerCase())}"><td class="num">${a.seq}</td><td class="nw">${fmt(a.t)}</td><td>${who2(a.who, a.person)}</td><td>${esc(a.action)}</td><td class="nw">${esc(a.ref)}</td><td>${chip(a.ok ? 'good' : 'bad', a.ok ? 'Cho phép' : 'Từ chối')}</td></tr>`).join('')}</tbody></table></div><p class="empty" id="nofilter-a" hidden>Không có dòng khớp bộ lọc.</p></section>`);
}

/* ---------- phiếu chuyển, theo bố cục Phụ lục VI Thông tư 01/2025/TT-BYT ---------- */
function phieu(r) {
  const d = r.data, v = x => esc(x) || '<span class="dots"></span>', sp = r.steps, sign = new Date((r.trip ? r.trip.start : now()) + 7 * HOUR);
  const labs = r.labs.map(l => `${esc(l.ten)}: ${esc(l.ket_qua)} ${esc(l.dvdo)}`).join('; ');
  return `<div class="phieu"><header><div>SỞ Y TẾ TỈNH AN GIANG<br><b>${FN(r.sender).toUpperCase()}</b><br>Số: ....../${sign.getUTCFullYear()}/PCCSKBCB</div><div><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br><b><u>Độc lập - Tự do - Hạnh phúc</u></b></div><div>Số hồ sơ: ${esc(r.id)}<br>Vào sổ chuyển số: ......</div></header>
    <p class="mock">BẢN MÔ PHỎNG CỦA ĐỒ ÁN, KHÔNG CÓ GIÁ TRỊ SỬ DỤNG</p><h1>PHIẾU CHUYỂN CƠ SỞ KHÁM BỆNH, CHỮA BỆNH BẢO HIỂM Y TẾ</h1><p class="c">Kính gửi: <b>${FN(r.receiver)}</b></p>
    <p>Cơ sở khám bệnh, chữa bệnh: <b>${FN(r.sender)}</b> trân trọng giới thiệu:</p>
    <p>- Họ và tên người bệnh: <b>${v(d.ho_ten)}</b> &emsp; Nam/Nữ: ${v(d.gioi_tinh)} &emsp; Năm sinh: ${v((d.ngay_sinh || '').slice(0, 4))}</p><p>- Địa chỉ: ${v(d.dia_chi)}</p><p>- Dân tộc: ${v(d.dan_toc)} &emsp; Quốc tịch: <span class="dots"></span> &emsp; Nghề nghiệp: ${v(d.nghe_nghiep)}</p><p>- Số thẻ bảo hiểm y tế: ${v(d.bhyt)} &emsp; Thời hạn sử dụng đến: <span class="dots"></span></p>
    <h2>TÓM TẮT BỆNH ÁN</h2><p>- Tóm tắt dấu hiệu lâm sàng: ${v(d.lam_sang)}</p><p>- Kết quả xét nghiệm, cận lâm sàng chính: ${labs || '<span class="dots"></span>'}</p><p>- Chẩn đoán (bệnh chính): ${v(d.chan_doan)}${d.icd ? ` (${esc(d.icd)})` : ''}</p><p>- Kỹ thuật, thuốc điều trị chính đã sử dụng: ${v(d.dieu_tri)}</p><p>- Tình trạng người bệnh lúc chuyển: ${v(r.trip && r.trip.cond || d.tinh_trang)}</p>
    <p>- Lý do chuyển: ${v(d.ly_do)}</p><p>&emsp;(1) Đủ điều kiện chuyển: &nbsp; ☐ a) Phù hợp với quy định chuyển cấp chuyên môn kỹ thuật &nbsp; ☐ b) Không phù hợp với khả năng đáp ứng của cơ sở</p><p>&emsp;(2) ☐ Theo yêu cầu của người bệnh hoặc người đại diện hợp pháp</p>
    <p>- Hướng điều trị: <span class="dots"></span></p><p>- Chuyển hồi: ${r.trip ? fmt(r.trip.start) : '<span class="dots"></span>'}</p><p>- Phương tiện vận chuyển: ${v(r.trip && r.trip.vehicle)}</p><p>- Người hộ tống: ${v(r.trip && r.trip.escort)}</p>
    <footer><div>${QR.svg(`${location.origin}/nguoi-benh?ma=${encodeURIComponent(r.id)}`, 'Mã QR của hồ sơ')}<small>Phiếu có giá trị 10 ngày làm việc kể từ ngày ký<br>(Thông tư 01/2025/TT-BYT, Điều 12)</small></div><div>Ngày ${sign.getUTCDate()} tháng ${sign.getUTCMonth() + 1} năm ${sign.getUTCFullYear()}<br><b>ĐẠI DIỆN CƠ SỞ KCB / BS ĐIỀU TRỊ</b><br><i>(Ký tên, đóng dấu)</i></div></footer></div>`;
}

/* ---------- cách dùng ---------- */
const GUIDES = {
  send: ['Khi bạn gửi người bệnh đi', ['<b>Tạo hồ sơ</b>, chọn mức ưu tiên và nơi nhận. Web gợi ý nơi còn giường.', '<b>Xin đồng ý</b>: cho người bệnh quét mã QR hoặc ghi nhận tại quầy.', '<b>Theo dõi</b>: nơi nhận có hạn trả lời. Cần hỏi nhanh thì vào tab Trao đổi.', '<b>Báo lên đường</b> khi đã được tiếp nhận, rồi <b>Hoàn tất</b> khi người bệnh đã đến.', '<b>Bị từ chối</b>: bấm Chuyển hướng, không phải nhập lại.']],
  recv: ['Khi bạn nhận người bệnh', ['<b>Bắt đầu xem xét</b> hồ sơ mới. Bấm “Tôi phụ trách” để cả khoa biết ai đang lo.', '<b>Xem xét nghiệm</b> và ghi quyết định. Khác với nhãn thì phải ghi lý do.', '<b>Tiếp nhận</b> kèm giờ hẹn và giường, hoặc yêu cầu bổ sung, hoặc từ chối có lý do.', '<b>Người bệnh đã đến</b>, rồi <b>phản hồi kết quả</b> điều trị cho nơi gửi.', '<b>Mạng lưới</b>: cập nhật số giường trống mỗi ca trực.']],
  manager: ['Việc của quản lý', ['Xem xu hướng, hồ sơ quá hạn và tình hình từng bệnh viện.', 'Quản lý không mở được nội dung hồ sơ.']],
  admin: ['Việc của quản trị', ['<b>Nhật ký</b>: xem ai làm gì, kể cả lượt bị chặn.', '<b>Cấu hình</b>: đổi hạn trả lời, thời hạn lưu, danh bạ bệnh viện.', '<b>Tài khoản</b>: thêm, khóa, cấp lại mật khẩu.', 'Quản trị không mở được nội dung hồ sơ.']],
};
function helpBody() {
  const k = S.me.kind, gs = k === 'facility' ? (CFG.SUPPORT[S.me.fac].length ? ['recv', 'send'] : ['send']) : [k];
  return gs.map(g => `<h3>${GUIDES[g][0]}</h3><ol class="help">${GUIDES[g][1].map(x => `<li>${x}</li>`).join('')}</ol>`).join('') + '<h3>Phím tắt</h3><p><kbd>Ctrl K</kbd> tìm hoặc mở hồ sơ, <kbd>Esc</kbd> đóng hộp thoại.</p>';
}
