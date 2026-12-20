'use strict';
/* ---------- đọc CSV ở trình duyệt, máy chủ vẫn kiểm tra lại ---------- */
const ALIAS = { hoten: 'ho_ten', tenbn: 'ho_ten', name: 'ho_ten', ngaysinh: 'ngay_sinh', dob: 'ngay_sinh', gioitinh: 'gioi_tinh', sex: 'gioi_tinh',
  chandoan: 'chan_doan', chuyenkhoa: 'chuyen_khoa', lydo: 'ly_do', dinhdanh: 'dinh_danh', cccd: 'dinh_danh', diachi: 'dia_chi', bhyt: 'bhyt', sothebhyt: 'bhyt', icd: 'icd', icd10: 'icd' };
const nk = k => String(k).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');
function chk(y, mo, d) { const t = new Date(Date.UTC(y, mo - 1, d)); return (t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d) ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null; }
function toDate(v) {
  v = String(v).trim(); let m;
  if ((m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return chk(+m[3], +m[2], +m[1]);
  if ((m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return chk(+m[1], +m[2], +m[3]);
  if ((m = v.match(/^(\d{4})(\d{2})(\d{2})$/))) return chk(+m[1], +m[2], +m[3]);
  return null;
}
function normalizeRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) { const c = ALIAS[nk(k)]; if (c) out[c] = String(v).trim(); }
  if (!out.ho_ten) return { error: 'Lỗi: thiếu cột bắt buộc: họ tên' };
  if (out.ngay_sinh) { const d = toDate(out.ngay_sinh); if (d === null) return { error: `Lỗi dòng: ngày sinh không hợp lệ (${out.ngay_sinh})` }; out.ngay_sinh = d; }
  if (out.gioi_tinh) { const g = nk(out.gioi_tinh); out.gioi_tinh = ['nam', 'male', 'm', '1'].includes(g) ? 'Nam' : ['nu', 'female', 'f', '2'].includes(g) ? 'Nữ' : ''; }
  if (out.chuyen_khoa) { const g = nk(out.chuyen_khoa); out.chuyen_khoa = Object.keys(CFG.SP).find(c => nk(c) === g || nk(CFG.SP[c]) === g) || ''; }
  return { data: out };
}
function parseCSV(text) {
  text = String(text).replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delim = [',', ';', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let cur = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === delim) { cur.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(f); f = ''; if (cur.some(x => x.trim())) rows.push(cur); cur = []; }
    else f += c;
  }
  cur.push(f); if (cur.some(x => x.trim())) rows.push(cur);
  if (rows.length < 2) return null;
  const head = rows[0].map(x => x.trim());
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
function csvFill(text) {
  const rows = parseCSV(text), msg = $('#csv-msg');
  const say = m => { ui.csvMsg = m; if (msg) msg.textContent = m; };
  if (!rows) return say('Lỗi: cần ít nhất một dòng tiêu đề và một dòng dữ liệu');
  const res = normalizeRow(rows[0]); if (res.error) return say(res.error);
  const d = res.data, set = (id, v) => { const e = document.getElementById(id); if (e && v !== undefined) e.value = v; };
  ['ho_ten', 'ngay_sinh', 'gioi_tinh', 'dinh_danh', 'chuyen_khoa', 'chan_doan', 'ly_do', 'dia_chi', 'bhyt', 'icd'].forEach(k => set('f-' + k, d[k] || ''));
  refreshSuggest();
  say('Đã chuẩn hóa và điền vào biểu mẫu: ' + Object.entries(d).map(([k, v]) => k + '=' + v).join(' | '));
}

/* ---------- chế độ demo: bấm vào ô nào, ô đó tự gõ dữ liệu mẫu ----------
   Chỉ chạy khi máy chủ bật chế độ demo. Ô đã có chữ thì để nguyên; gõ phím bất kỳ là dừng tự gõ. */
const DEMO_PW = 'demo-trinh-bay';   // mật khẩu giả: chỉ được nhận ở chế độ demo, đổi sang đăng nhập nhanh
const DEMO_USERS = { 'bv-angiang': 'A', 'bv-choray': 'B', 'bv-giadinh': 'C', 'bv-115': 'D', 'quanly': 'manager', 'quantri': 'admin' };
/* Nhiều máy cùng trình bày, mỗi máy một vai: người dùng tự chọn vai, máy nhớ vai đó cho lần đăng nhập sau. */
const demoRole = () => { try { const u = localStorage.getItem('ct-demo-role'); return DEMO_USERS[u] ? u : ''; } catch (e) { return ''; } };
const roleName = u => { const f = DEMO_USERS[u]; return f === 'manager' ? 'Quản lý' : f === 'admin' ? 'Quản trị hệ thống' : `${f === 'A' ? 'Nơi gửi' : 'Nơi nhận'}: ${whoName(f)}`; };
const rolePicker = role => !DEMO_ON() ? '' : `
        <label class="fl" for="l-role">Vai trò<select id="l-role"><option value="">Chọn vai trò</option>${Object.keys(DEMO_USERS).map(u => `<option value="${u}" ${u === role ? 'selected' : ''}>${esc(roleName(u))}</option>`).join('')}<option value="patient">Người bệnh hoặc người nhà</option></select></label>`;
const pendingOptions = cur => `<option value="">${PENDING.length ? 'Chọn hồ sơ' : 'Chưa có hồ sơ nào đang chờ'}</option>` + PENDING.map(x => `<option value="${esc(x.id)}" ${x.id === cur ? 'selected' : ''}>${esc(x.id)} · ${esc(x.ho_ten)}</option>`).join('');
function pickRole(u) {
  if (typing) typing.stop();
  if (u === 'patient') return location.assign('/nguoi-benh');
  $('#l-user').value = u; $('#l-pass').value = u ? DEMO_PW : '';
}
function pickPending(id) {
  if (typing) typing.stop();
  const p = PENDING.find(x => x.id === id); $('#p-ref').value = p ? p.id : ''; $('#p-code').value = p ? p.code : '';
}
/* Trang người bệnh chưa đăng nhập: cập nhật danh sách chờ để thấy hồ sơ máy khác vừa gửi, không đụng vào ô đang nhập */
async function refreshPending() {
  const d = await api('GET', '/api/demo/pending'), el = $('#p-pick'); if (!d.ok || !el || document.activeElement === el) return;
  PENDING = d.refs || []; const cur = el.value; el.innerHTML = pendingOptions(cur);
  if (cur && !el.value) pickPending('');
}
/* Người bệnh mẫu cho form tạo hồ sơ. Mỗi lần bấm "Tạo hồ sơ mới" lấy người kế tiếp; mỗi người cho thấy một tình huống khác:
   cơ sở nhận còn khả năng, cơ sở nhận đang hạn chế (hệ thống gợi ý nơi thay thế), cơ sở chưa cập nhật năng lực, hồ sơ thiếu thông tin. */
const SAMPLES = [
  { ho_ten: 'Hoàng Văn Bình', ngay_sinh: '1958-07-21', gioi_tinh: 'Nam', dinh_danh: '089058004512', chuyen_khoa: 'TM', receiver: 'C',
    chan_doan: 'Suy tim cấp trên nền tăng huyết áp', ly_do: 'Khó thở tăng dần, cần theo dõi tại đơn vị hồi sức tim mạch' },
  { ho_ten: 'Phan Thị Hạnh', ngay_sinh: '1962-03-09', gioi_tinh: 'Nữ', dinh_danh: '089162002287', chuyen_khoa: 'TM', receiver: 'B',
    chan_doan: 'Hội chứng vành cấp không ST chênh lên', ly_do: 'Cần chụp mạch vành trong 24 giờ' },
  { ho_ten: 'Đỗ Thị Lan', ngay_sinh: '1949-11-03', gioi_tinh: 'Nữ', dinh_danh: '089149007781', chuyen_khoa: 'CT', receiver: 'B',
    chan_doan: 'Gãy liên mấu chuyển xương đùi phải', ly_do: 'Cần phẫu thuật kết hợp xương, có bệnh tim kèm theo nên nguy cơ gây mê cao' },
  { ho_ten: 'Ngô Minh Khang', ngay_sinh: '2020-02-14', gioi_tinh: 'Nam', dinh_danh: '089220001936', chuyen_khoa: 'NK', receiver: 'C',
    chan_doan: 'Viêm phổi tái diễn, nghi dị vật đường thở bỏ quên', ly_do: 'Đã ổn định, cần nội soi phế quản nhi' },
  { ho_ten: 'Trương Quốc Việt', ngay_sinh: '1995-12-02', gioi_tinh: 'Nam', dinh_danh: '089095006643', chuyen_khoa: 'CT', receiver: 'C',
    chan_doan: 'Gãy khung chậu do tai nạn giao thông, huyết động ổn định', ly_do: 'Cần phẫu thuật kết hợp xương chậu' },
  { ho_ten: 'Đoàn Văn Phúc', ngay_sinh: '1970-05-18', gioi_tinh: 'Nam', dinh_danh: '089070008810', chuyen_khoa: 'TM', receiver: 'D',
    chan_doan: 'Block nhĩ thất độ II, từng choáng váng', ly_do: 'Cần đánh giá đặt máy tạo nhịp vĩnh viễn' },
  { ho_ten: 'Lâm Bảo Ngọc', ngay_sinh: '2023-08-27', gioi_tinh: 'Nữ', dinh_danh: '', chuyen_khoa: 'NK', receiver: 'C',
    chan_doan: 'Tiêu chảy kéo dài, chậm tăng cân', ly_do: 'Cần tìm nguyên nhân tại khoa tiêu hóa nhi' },
  { ho_ten: 'Kiều Thị Thu', ngay_sinh: '', gioi_tinh: 'Nữ', dinh_danh: '', chuyen_khoa: 'CT', receiver: 'B',   // cố ý thiếu: xin đồng ý sẽ bị chặn
    chan_doan: 'Gãy xương cánh tay trái', ly_do: '' },
];
/* Kết quả xét nghiệm mẫu. Có mẫu đơn vị nằm ngoài danh mục, để thấy nhãn "Cần xem lại". */
const L1 = { don_vi: 0, nguoi_lam: 'KTV. Huỳnh Văn Lộc', nguoi_ky: 'BS. Cao Thị Mai' }, L2 = { don_vi: 1, nguoi_lam: 'KTV. Ngô Thị Bích', nguoi_ky: 'BS. Đoàn Hải Yến' },
  LX = { don_vi: 'Phòng khám tư nhân An Khang', nguoi_lam: 'KTV. Lê Thị Hoa', nguoi_ky: '' };   // ngoài danh mục và thiếu người ký
/* Mỗi người bệnh mẫu có bộ xét nghiệm khớp chẩn đoán; hồ sơ khác dùng bộ chung theo chuyên khoa. */
const XN = (ten, ket_qua, dvdo, kc, phuong_phap, who) => ({ ten, ket_qua, dvdo, kc, phuong_phap, ...who });
const XQ = (ten, ket_qua) => XN(ten, ket_qua, '', '', 'X-quang kỹ thuật số', L2), SA = (ten, ket_qua) => XN(ten, ket_qua, '', '', 'Siêu âm Doppler', L2);
const DM = XN('Đông máu cơ bản', 'PT 12,8', 'giây', '11,0 – 13,5', 'Đo thời gian đông', LX), URE = XN('Urê máu', '6,1', 'mmol/L', '2,5 – 7,5', 'Động học enzym', L1);
const BNP = XN('NT-proBNP', '4.820', 'pg/mL', '< 125', 'Miễn dịch phát quang', LX), NA = XN('Điện giải đồ', 'Natri 137', 'mmol/L', '135 – 145', 'Điện cực chọn lọc ion', LX);
const KALI = XN('Kali máu', '4,2', 'mmol/L', '3,5 – 5,0', 'Điện cực chọn lọc ion', L1), CTM = (kq, kc) => XN('Công thức máu', kq, 'G/L', kc, 'Đếm tế bào tự động', L1);
const LAB_SAMPLES = {
  TM: [KALI, XN('Creatinin máu', '78', 'µmol/L', '44 – 106', 'Enzym so màu', L1), DM],
  CT: [CTM('Bạch cầu 8,1', '4,0 – 10,0'), URE, DM],
  NK: [XN('CRP', '24', 'mg/L', '< 5', 'Miễn dịch đo độ đục', L1), CTM('Bạch cầu 12,6', '5,0 – 14,5'), NA],
  'Hoàng Văn Bình': [SA('Siêu âm tim', 'EF 38%, giảm động vách'), KALI, BNP],
  'Phan Thị Hạnh': [XN('Troponin T', '0,085', 'ng/mL', '< 0,014', 'Miễn dịch điện hóa phát quang', L1), SA('Siêu âm tim', 'EF 52%, giảm động thành dưới'), DM],
  'Đỗ Thị Lan': [XQ('X-quang khớp háng phải', 'Gãy liên mấu chuyển xương đùi phải'), URE, DM],
  'Ngô Minh Khang': [XQ('X-quang ngực thẳng', 'Đám mờ thùy dưới phổi phải'), CTM('Bạch cầu 13,8', '5,0 – 14,5'), NA],
  'Trương Quốc Việt': [XQ('X-quang khung chậu thẳng', 'Gãy ngành mu và cánh chậu trái'), XN('Công thức máu', 'Hemoglobin 118', 'g/L', '130 – 170', 'Đếm tế bào tự động', L1), DM],
  'Đoàn Văn Phúc': [KALI, SA('Siêu âm tim', 'EF 58%, không hẹp hở van đáng kể'), DM],
  'Lâm Bảo Ngọc': [XN('Điện giải đồ', 'Natri 133', 'mmol/L', '135 – 145', 'Điện cực chọn lọc ion', L1), CTM('Bạch cầu 9,4', '5,0 – 14,5'), XN('Albumin máu', '31', 'g/L', '35 – 50', 'So màu', LX)],
};
const FIELD_SAMPLES = { 'em-decider': ['BS. Nguyễn Hữu Phước, trưởng kíp trực'], 'em-contact': ['Đã gọi trực cấp cứu nơi nhận, số máy trực'], 'em-reason': ['Người bệnh hôn mê, chưa liên lạc được thân nhân'],
  'rc-note': ['Phiếu đồng ý có chữ ký, số 112/PĐY'], 'rc-name': ['Trần Minh Đức'], 'rc-relation': ['Em họ'], 'pa-name': ['Lê Thị Hồng'], 'pa-relation': ['Em họ'],
  'msg-text': ['Nhờ anh chị gửi thêm kết quả mới nhất trước khi chuyển.', 'Bên em đã bổ sung, nhờ kiểm tra lại giúp.'],
  'ap-dept': ['Khoa Nội tim mạch', 'Khoa Chấn thương chỉnh hình'], 'ap-room': ['Giường 08, phòng 412'], 'ap-contact': ['ĐD. Lê Thu Trang'], 'ap-note': ['Mang theo phim chụp và thẻ BHYT, nhịn ăn 6 giờ trước khi đến'],
  'tr-escort': ['ĐD. Phan Văn Nghĩa'], 'tr-phone': ['Số máy trực khoa'], 'tr-cond': ['Tỉnh, mạch 82, huyết áp 130/80'], 'tr-eta': ['210'],
  'oc-dx': ['Bệnh mạch vành hai nhánh'], 'oc-treat': ['Đặt một stent động mạch liên thất trước'], 'oc-follow': ['Uống thuốc đều, tái khám sau 1 tháng'],
  'us-username': ['bs.thanh', 'dd.hoa'], 'us-name': ['BS. Bùi Công Thành', 'ĐD. Mai Thị Hoa'] };
const LAB_NOTES = ['Gọi khoa xét nghiệm nơi gửi để đối chiếu', 'Cần chỉ số mới nhất trước can thiệp', 'Đã đối chiếu bản gốc qua điện thoại'];
const REASONS = { '': ['Hết giường, đề nghị chuyển cơ sở khác', 'Không có bác sĩ chuyên khoa trực trong 24 giờ tới'],
  TM: ['Bổ sung điện tâm đồ 12 chuyển đạo và siêu âm tim'], CT: ['Bổ sung phim chụp cắt lớp trước khi tiếp nhận'], NK: ['Bổ sung X-quang ngực và công thức máu'] };
const AUDIT_FILTERS = ['Bệnh viện Nhân dân 115', 'Từ chối tiếp nhận', 'Người bệnh', 'Truy cập trái phép', '-0014', 'Trần Quốc Huy'];
const CSV_SAMPLES = ['HoTen,NgaySinh,GioiTinh,ChuyenKhoa,LyDo\nĐặng Thị M,02/02/1958,2,Tim mạch,Khó thở khi gắng sức',
  'ho_ten;ngay_sinh;gioi_tinh;chuyen_khoa;ly_do\nNguyễn Hữu Tâm;1988-10-05;Nam;Chấn thương chỉnh hình;Gãy hở xương cẳng chân'];
let typing = null;
/* Mỗi lần bấm vào cùng một loại ô thì lấy mẫu kế tiếp, để người xem thấy nhiều tình huống */
const turn = key => { ui.turn = ui.turn || {}; const n = ui.turn[key] || 0; ui.turn[key] = n + 1; return n; };
const pick = (list, key) => list.length ? list[turn(key) % list.length] : null;
const sample = () => SAMPLES[(ui.sample || 0) % SAMPLES.length];
const visibleRows = () => [...document.querySelectorAll('[data-item]')].filter(r => !r.hidden);

function demoValue(el) {
  const id = el.id, fk = id.startsWith('f-') ? id.slice(2) : null;
  if (fk && fk in sample()) return sample()[fk] || null;
  if (fk && PRO_KEYS.includes(fk)) return (PRO_SAMPLES[sample().ho_ten] || [])[PRO_KEYS.indexOf(fk)] || null;
  const ref = ui.sel && R(ui.sel), sp = (ref && ref.data.chuyen_khoa) || (S && S.ref && S.ref.chuyen_khoa) || '', labs = LAB_SAMPLES[ref && ref.data.ho_ten] || LAB_SAMPLES[sp] || LAB_SAMPLES.TM;
  if (sp === 'NK' && /^(pa|rc)-(name|relation)$/.test(id)) return id.endsWith('name') ? 'Nguyễn Thị Hồng' : 'Mẹ';   // trẻ em: cha mẹ trả lời
  if (id === 'lb-ten') ui.labPick = turn('lab');                 // ba ô xét nghiệm dùng chung một mẫu
  const lab = labs[(ui.labPick || 0) % labs.length];
  if (FIELD_SAMPLES[id]) return pick(FIELD_SAMPLES[id], id);
  if (id.startsWith('ld-note-')) return pick(LAB_NOTES, 'ldn');
  if (id.startsWith('lb-') && id.slice(3) in lab && id !== 'lb-don_vi') return lab[id.slice(3)] || null;
  switch (id) {
    case 'l-pass': return DEMO_USERS[val('l-user').toLowerCase()] ? DEMO_PW : null;   // tên đăng nhập lấy từ ô Vai trò
    case 'p-code': { const p = PENDING.find(x => x.id === val('p-ref').toUpperCase()) ; return p ? p.code : null; }
    case 'lb-don_vi': return typeof lab.don_vi === 'number' ? CFG.DIRECTORY[lab.don_vi] : lab.don_vi;
    case 'lb-lay_mau': return new Date(now() + 6 * HOUR).toISOString().slice(0, 16);   // một giờ trước, giờ Việt Nam
    case 'why': return pick([REASONS[''][0], ...(REASONS[sp] || []), REASONS[''][1]], 'why');
    case 'csv-in': return pick(CSV_SAMPLES, 'csv');
    case 'q': { const r = pick(visibleRows(), 'q'); return r ? r.dataset.name : null; }
    case 'fs': return pick([...new Set(visibleRows().map(r => r.dataset.state))], 'fs');
    case 'qa': return pick(AUDIT_FILTERS, 'qa');
  }
  return null;
}
function typeInto(el, text) {
  if (typing) typing.stop();
  const fire = t => el.dispatchEvent(new Event(t, { bubbles: true }));
  if (el.tagName === 'SELECT' || el.type === 'date' || el.type === 'datetime-local') { el.value = text; fire('input'); fire('change'); return; }
  let i = 0, stopped = false;
  typing = { el, stop() { stopped = true; typing = null; } };
  const step = () => {
    if (stopped) return;
    i = Math.min(text.length, i + (text.length > 40 ? 2 : 1));
    el.value = text.slice(0, i); fire('input');
    if (i < text.length) setTimeout(step, 28); else { typing = null; fire('change'); }
  };
  step();
}
function demoFill(e) {
  const el = e.target;
  if (!CFG || !DEMO_ON() || !el || !el.id || (typing && typing.el === el)) return;
  if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.type === 'checkbox' || el.type === 'file') return;
  /* ô cơ sở nhận luôn có sẵn một lựa chọn, nên được tự chọn một lần theo người bệnh mẫu */
  if (el.value !== '' && !(el.id === 'f-receiver' && !el.dataset.demo)) return;
  if (el.id === 'f-receiver') el.dataset.demo = '1';
  const v = demoValue(el);
  if (v == null || (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v))) return;
  typeInto(el, v);
}
document.addEventListener('focusin', demoFill);   // bấm chuột hoặc Tab vào ô
document.addEventListener('click', demoFill);     // bấm lại vào ô đang chọn sau khi đã xóa chữ
document.addEventListener('keydown', e => { if (typing && e.target === typing.el) typing.stop(); }, true);

/* Phần thông tin thêm của bản Pro cho từng người bệnh mẫu. Số thẻ, địa chỉ đều là số giả. */
const PRO_KEYS = ['dia_chi', 'bhyt', 'dan_toc', 'nghe_nghiep', 'icd', 'lam_sang', 'dieu_tri', 'tinh_trang'];
const PRO_SAMPLES = {
  'Hoàng Văn Bình': ['Phường Châu Đốc, tỉnh An Giang', 'HT3890000004512', 'Kinh', 'Hưu trí', 'I50.1', 'Khó thở khi nằm, phù hai chân. Mạch 104, huyết áp 165/95, SpO2 92%.', 'Thở oxy, furosemid tiêm tĩnh mạch', 'Tỉnh, còn khó thở nhẹ'],
  'Phan Thị Hạnh': ['Phường Vĩnh Tế, tỉnh An Giang', 'GD4890000002287', 'Kinh', 'Buôn bán', 'I21.4', 'Đau ngực trái 40 phút, vã mồ hôi. Mạch 92, huyết áp 140/85.', 'Aspirin, clopidogrel, enoxaparin', 'Tỉnh, hết đau ngực'],
  'Đỗ Thị Lan': ['Xã An Phú, tỉnh An Giang', 'HT3890000007781', 'Kinh', 'Hưu trí', 'S72.1', 'Đau háng phải, chân ngắn và xoay ngoài. Mạch 88, huyết áp 150/80.', 'Kéo liên tục, giảm đau', 'Tỉnh, nằm cáng'],
  'Ngô Minh Khang': ['Xã Tri Tôn, tỉnh An Giang', 'TE1890000001936', 'Kinh', 'Trẻ em', 'J18.9', 'Ho kéo dài, ran nổ đáy phổi phải. Nhịp thở 34, SpO2 95%.', 'Kháng sinh tĩnh mạch 7 ngày', 'Tỉnh, tự thở'],
  'Trương Quốc Việt': ['Phường Tịnh Biên, tỉnh An Giang', 'DN4890000006643', 'Kinh', 'Công nhân', 'S32.8', 'Đau vùng chậu, không đứng được. Mạch 96, huyết áp 115/70.', 'Cố định khung chậu, truyền dịch', 'Tỉnh, huyết động ổn định'],
  'Đoàn Văn Phúc': ['Xã Phú Tân, tỉnh An Giang', 'GD4890000008810', 'Kinh', 'Nông dân', 'I44.1', 'Choáng váng hai lần trong tuần. Mạch 44, huyết áp 130/75.', 'Theo dõi điện tim liên tục', 'Tỉnh, nghỉ tại giường'],
  'Lâm Bảo Ngọc': ['Phường Châu Đốc, tỉnh An Giang', 'TE1890000000427', 'Hoa', 'Trẻ em', 'K52.9', 'Tiêu lỏng 5 lần mỗi ngày trong 3 tuần, sụt 0,8 kg.', 'Bù nước, kẽm', 'Tỉnh, còn mệt'],
  'Kiều Thị Thu': ['Xã An Phú, tỉnh An Giang', '', 'Kinh', 'Nông dân', 'S42.3', 'Sưng đau cánh tay trái, mạch quay rõ.', 'Nẹp bột', 'Tỉnh, tự đi lại được'],
};
/* Mã bệnh hay gặp của ba chuyên khoa trong đồ án, để gợi ý khi gõ. Bác sĩ vẫn gõ được mã khác. */
const ICD = { 'I10': 'Tăng huyết áp nguyên phát', 'I15.9': 'Tăng huyết áp thứ phát', 'I20.0': 'Cơn đau thắt ngực không ổn định', 'I20.8': 'Đau thắt ngực dạng khác', 'I21.4': 'Nhồi máu cơ tim cấp dưới nội tâm mạc',
  'I25.1': 'Bệnh tim do xơ vữa động mạch', 'I25.2': 'Nhồi máu cơ tim cũ', 'I35.0': 'Hẹp van động mạch chủ', 'I44.1': 'Block nhĩ thất độ II', 'I48': 'Rung nhĩ và cuồng nhĩ', 'I50.0': 'Suy tim sung huyết', 'I50.1': 'Suy thất trái', 'R00.1': 'Nhịp tim chậm',
  'S32.8': 'Gãy xương chậu', 'S42.3': 'Gãy thân xương cánh tay', 'S52.5': 'Gãy đầu dưới xương quay', 'S72.0': 'Gãy cổ xương đùi', 'S72.1': 'Gãy mấu chuyển xương đùi', 'S82.2': 'Gãy thân xương chày', 'S92.0': 'Gãy xương gót', 'T07': 'Đa tổn thương',
  'J18.1': 'Viêm phổi thùy', 'J18.9': 'Viêm phổi', 'K52.9': 'Viêm dạ dày ruột không do nhiễm khuẩn', 'R56.0': 'Co giật do sốt' };
