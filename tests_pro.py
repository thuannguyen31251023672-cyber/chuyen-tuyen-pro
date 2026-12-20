"""Kiểm thử các chức năng chỉ có ở bản Pro, trên đủ 18 hồ sơ mẫu.
Chạy:  python tests_pro.py     (dùng cơ sở dữ liệu tạm, không đụng tới data.db)
"""
import http.cookiejar
import json
import os
import sys
import tempfile
import threading
import urllib.error
import urllib.request

TMP = tempfile.mkdtemp()
os.environ.update(DB_PATH=os.path.join(TMP, 't.db'), ACCOUNTS_FILE=os.path.join(TMP, 'a.txt'), DEMO='1', SEED_EXTRA='1')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import server  # noqa: E402

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
server.Handler.log_message = lambda *a: None
server.init_db(write_accounts=False)
srv = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}'
passed = failed = 0


def check(name, cond, extra=''):
    global passed, failed
    passed, failed = passed + bool(cond), failed + (not cond)
    print('  ĐẠT  ' if cond else '  HỎNG ', name, '' if cond else extra)


class Client:
    def __init__(self, who=None):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        if who:
            self.call('POST', '/api/demo/login', {'as': who})

    def call(self, method, path, body=None):
        req = urllib.request.Request(BASE + path, data=json.dumps(body or {}).encode() if method == 'POST' else None, method=method,
                                     headers={'Content-Type': 'application/json'} if method == 'POST' else {})
        try:
            with self.op.open(req) as res:
                return res.status, json.loads(res.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b'{}')

    def op_(self, n, op, body=None):
        return self.call('POST', f'/api/refs/{I(n) if isinstance(n, int) else n}/{op}', body)

    def state(self):
        return self.call('GET', '/api/state')[1]

    def ref(self, n):
        rid = I(n) if isinstance(n, int) else n
        return next((r for r in self.state()['refs'] if r['id'] == rid), None)


I = lambda n: server.make_id('A', n)
A, B, C, D, M, X = (Client(x) for x in ('A', 'B', 'C', 'D', 'manager', 'admin'))
PT = {'ho_ten': 'Thử Pro', 'ngay_sinh': '1990-01-02', 'chuyen_khoa': 'TM', 'ly_do': 'Khó thở', 'bhyt': 'gd4890000001234', 'icd': 'i21.4'}
soon = server.fmt_vn(server.now() + 3 * server.HOUR)

print('Hồ sơ mở rộng và mức ưu tiên')
st, res = A.call('POST', '/api/refs', {'receiver': 'B', 'data': PT, 'priority': 'khan', 'consent': True})
N = res.get('id')
r = A.ref(N)
check('tạo hồ sơ khẩn, chuẩn hóa thẻ BHYT và mã ICD', st == 200 and r['pri'] == 'khan' and r['data']['bhyt'] == 'GD4890000001234' and r['data']['icd'] == 'I21.4', res)
check('thẻ BHYT sai dạng bị chặn', A.call('POST', '/api/refs', {'receiver': 'B', 'data': dict(PT, bhyt='12')})[0] == 400)
check('mã ICD sai dạng bị chặn', A.call('POST', '/api/refs', {'receiver': 'B', 'data': dict(PT, icd='abc')})[0] == 400)
check('mức ưu tiên lạ bị chặn, không để lại hồ sơ', A.call('POST', '/api/refs', {'receiver': 'B', 'data': PT, 'priority': 'x'})[0] == 400 and A.ref(19 + 1) is None)
check('chưa có đồng ý thì không nhắn tin được', A.op_(N, 'msg', {'text': 'chào'})[0] == 409)
P = Client()
P.call('POST', '/api/patient/login', {'ref': N, 'code': r['code']})
P.call('POST', '/api/patient/answer', {'transfer': True, 'share': ['ls']})
r = B.ref(N)
check('nơi nhận có hạn 4 giờ với ca khẩn', r['slaH'] == 4 and r['dueAt'] and not r['overdue'])
check('phần hành chính không chia sẻ thì ẩn cả địa chỉ và thẻ BHYT', not any(r['data'].get(k) for k in ('ho_ten', 'dia_chi', 'bhyt', 'nghe_nghiep')), r['data'])
check('thẻ BHYT bị che với nơi nhận được xem', '•' in B.ref(1)['data']['bhyt'])

print('Trao đổi')
check('nơi nhận nhắn', B.op_(N, 'msg', {'text': 'Gửi thêm phim <b>'})[0] == 200)
check('nơi gửi thấy 1 tin chưa đọc', A.ref(N)['unread'] == 1)
check('mở hồ sơ thì hết chưa đọc', A.call('GET', f'/api/refs/{N}')[0] == 200 and A.ref(N)['unread'] == 0)
check('thông báo không lộ nội dung tin', all('phim' not in n['msg'] for n in A.state()['notices']))
check('tin trống bị chặn', A.op_(N, 'msg', {'text': '  '})[0] == 400)
check('bệnh viện ngoài cuộc không nhắn được', D.op_(N, 'msg', {'text': 'x'})[0] == 403)
check('quản trị và quản lý không nhắn được', X.op_(N, 'msg', {'text': 'x'})[0] == 403 and M.op_(N, 'msg', {'text': 'x'})[0] == 403)

print('Phụ trách, lịch hẹn, chuyến đi, phản hồi')
check('nơi gửi không nhận phụ trách thay', A.op_(N, 'claim')[0] == 409)
check('nơi nhận nhận phụ trách', B.op_(N, 'claim')[0] == 200 and A.ref(N)['owner'])
check('chưa tiếp nhận thì chưa đặt lịch được', B.op_(N, 'appt', {'at': soon, 'dept': 'Tim mạch'})[0] == 409)
check('chưa tiếp nhận thì chưa báo lên đường được', A.op_(N, 'trip', {'vehicle': server.VEHICLES[0], 'eta': 200})[0] == 409)
B.op_(N, 'review')
check('tiếp nhận với lịch hẹn sai thì hoàn tác cả hai', B.op_(N, 'accept', {'appt': {'at': '2020-01-01 08:00', 'dept': 'Tim mạch'}})[0] == 400 and B.ref(N)['state'] == 'Đang xem xét')
check('tiếp nhận kèm lịch hẹn', B.op_(N, 'accept', {'appt': {'at': soon.replace(' ', 'T'), 'dept': 'Tim mạch', 'note': 'Nhịn ăn'}})[0] == 200 and A.ref(N)['appt']['dept'] == 'Tim mạch')
check('nơi gửi không đổi lịch được', A.op_(N, 'appt', {'at': soon, 'dept': 'x'})[0] == 409)
check('thời gian đi vô lý bị chặn', A.op_(N, 'trip', {'vehicle': server.VEHICLES[0], 'eta': 5})[0] == 400)
check('báo lên đường, nơi nhận thấy', A.op_(N, 'trip', {'vehicle': server.VEHICLES[0], 'eta': 200, 'escort': 'ĐD. Thử'})[0] == 200 and B.ref(N)['trip']['escort'] == 'ĐD. Thử')
pid = A.op_(N, 'newcode')[0]
P = Client(); P.call('POST', '/api/patient/login', {'ref': N, 'code': A.ref(N)['code']})
pr = P.state()['ref']
check('người bệnh thấy lịch hẹn và chuyến đi, không thấy tin nhắn', pid == 200 and pr['appt']['note'] == 'Nhịn ăn' and pr['trip'] and 'msgs' not in pr and 'escort' not in pr['trip'], pr)
check('chưa đến nơi thì chưa phản hồi kết quả được', B.op_(N, 'outcome', {'result': 'Ra viện', 'dx': 'a', 'treat': 'b'})[0] == 409)
B.op_(N, 'arrive')
check('phản hồi thiếu chẩn đoán bị chặn', B.op_(N, 'outcome', {'result': 'Ra viện'})[0] == 400)
check('phản hồi kết quả về nơi gửi', B.op_(N, 'outcome', {'result': 'Ra viện', 'dx': 'a', 'treat': 'b'})[0] == 200 and A.ref(N)['outcome']['dx'] == 'a')

print('Mất quyền xem và xóa')
B.op_(1, 'msg', {'text': 'tin cũ'})
B.op_(1, 'reject', {'reason': 'Hết giường'})
check('từ chối rồi thì nơi nhận không còn thấy tin nhắn', B.ref(1) is None and B.op_(1, 'msg', {'text': 'x'})[0] == 403)
nid = A.op_(1, 'redirect', {'newFac': 'C'})[1]['id']
check('chuyển hướng không mang tin nhắn cũ sang nơi mới', A.ref(nid)['msgs'] == [] and len(A.ref(1)['msgs']) == 1)

print('Giường, gợi ý, số liệu')
check('cập nhật giường', B.call('POST', '/api/beds', {'sp': 'TM', 'free': 7, 'total': 60})[0] == 200 and A.state()['beds']['B|TM'] == [7, 60])
check('giường trống nhiều hơn tổng bị chặn', B.call('POST', '/api/beds', {'sp': 'TM', 'free': 70, 'total': 60})[0] == 400)
check('nơi không có khoa không khai giường được', A.call('POST', '/api/beds', {'sp': 'TM', 'free': 1, 'total': 2})[0] == 400)
check('xóa mức năng lực vẫn giữ số giường', B.call('POST', '/api/caps', {'sp': 'TM', 'val': ''})[0] == 200 and 'B|TM' not in A.state()['cap'] and A.state()['beds']['B|TM'] == [7, 60])
s = M.state()['stats']
check('xu hướng 30 ngày, phần mô phỏng có đánh dấu', len(s['trend']) == 30 and any(x['sim'] for x in s['trend']) and not s['trend'][-1]['sim'])
check('phễu không tăng từ trên xuống', all(a[1] >= b[1] for a, b in zip(s['funnel'], s['funnel'][1:])), s['funnel'])
check('xuất CSV được ghi nhật ký', A.call('POST', '/api/export')[0] == 200 and any('Xuất danh sách' in a['action'] for a in X.state()['audit']))
check('số liệu cho quản lý không chứa tên người bệnh', 'Thử Pro' not in json.dumps(M.state(), ensure_ascii=False))
check('chuỗi nhật ký nguyên vẹn', X.state()['chain']['ok'])
for _ in range(3):
    X.call('POST', '/api/admin/tick', {'hours': 744})
X.call('POST', '/api/admin/purge')
r = A.ref(N)
check('hết hạn lưu thì tin nhắn, lịch hẹn, kết quả đều bị xóa', r['purged'] and not r['msgs'] and not r['appt'] and not r['trip'] and not r['outcome'])

srv.shutdown()
print(f'\nKết quả: {passed} đạt, {failed} hỏng')
sys.exit(1 if failed else 0)
