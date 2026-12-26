// Chạy: node test/seat_logic.test.js
const assert = require('node:assert/strict');
const { evaluateSeats, SeatStabilizer, describeSeats, Status } = require('../src/seat_logic.js');

const box = (label, x1, y1, x2, y2, score = 0.9) => ({ label, score, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1 });
const statusOf = dets => evaluateSeats(dets)[0].status;
const chair = box('chair', 0.30, 0.40, 0.60, 0.80);
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok -', name); };

test('ghế không ai -> trống', () => assert.equal(statusOf([chair]), Status.EMPTY));
test('người ngồi -> có người', () => assert.equal(statusOf([chair, box('person', 0.28, 0.15, 0.62, 0.85)]), Status.OCCUPIED));
test('balo trên ghế -> có đồ', () => assert.equal(statusOf([chair, box('backpack', 0.38, 0.45, 0.52, 0.60)]), Status.HAS_ITEM));
test('balo dưới sàn -> trống', () => assert.equal(statusOf([chair, box('backpack', 0.38, 0.84, 0.52, 0.95)]), Status.EMPTY));
test('balo thấp sát đáy ghế -> trống', () => assert.equal(statusOf([chair, box('backpack', 0.38, 0.72, 0.52, 0.80)]), Status.EMPTY));
test('người đứng trước ghế -> trống', () => assert.equal(statusOf([chair, box('person', 0.40, 0.05, 0.52, 0.98)]), Status.EMPTY));
test('người ở xa -> trống', () => assert.equal(statusOf([chair, box('person', 0.75, 0.2, 0.95, 0.8)]), Status.EMPTY));

const bench = box('bench', 0.05, 0.50, 0.95, 0.75);
test('ghế dài không ai -> trống', () => assert.equal(evaluateSeats([bench])[0].status, Status.EMPTY));
test('ghế dài 1 người đầu ghế -> còn chỗ', () => {
  const r = evaluateSeats([bench, box('person', 0.08, 0.2, 0.28, 0.80)])[0];
  assert.equal(r.status, Status.PARTLY_FREE); assert.ok(r.freeSlots >= 1);
});
test('ghế dài kín người -> hết chỗ', () => {
  const ppl = [box('person', 0.05, 0.2, 0.35, 0.8), box('person', 0.35, 0.2, 0.65, 0.8), box('person', 0.65, 0.2, 0.95, 0.8)];
  const r = evaluateSeats([bench, ...ppl])[0];
  assert.equal(r.status, Status.OCCUPIED); assert.equal(r.freeSlots, 0);
});

const run = seq => { const st = new SeatStabilizer(); let out = []; for (const s of seq) out = st.update([{ seat: chair, status: s, freeSlots: 1 }]); return out; };
test('khung nhiễu không đổi kết quả', () => assert.equal(run(['occupied', 'occupied', 'occupied', 'empty', 'occupied'])[0].status, Status.OCCUPIED));
test('ưu tiên an toàn', () => {
  const r = run(['empty', 'empty', 'empty', 'empty', 'occupied', 'occupied', 'occupied'])[0];
  assert.ok(r.status !== Status.EMPTY && r.status !== Status.PARTLY_FREE);
});

test('lời nói', () => {
  assert.equal(describeSeats([]), 'Chưa thấy ghế.');
  assert.match(describeSeats([{ seat: chair, status: Status.OCCUPIED, freeSlots: 0 }]), /đều có người/);
  assert.match(describeSeats([{ seat: box('chair', 0.02, 0.4, 0.25, 0.8), status: Status.EMPTY, freeSlots: 1 }]), /bên trái/);
});
console.log(`\n${n} test đạt`);
