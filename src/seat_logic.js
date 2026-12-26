/* Luật tìm ghế trống — cổng JS của flutter_app/lib/seat_logic.dart (giữ nguyên ngưỡng và hành vi).
   Chạy được cả trong trình duyệt (global SeatLogic) lẫn Node (module.exports) để kiểm thử. */
(function (root) {
  const CFG = {
    seatLabels: ['chair', 'bench', 'couch'],
    multiSeatLabels: ['bench', 'couch'],
    itemLabels: ['backpack', 'handbag', 'suitcase'],
    personOverlapOfSeat: 0.25,   // người chiếm ghế nếu phần giao / diện tích ghế vượt ngưỡng này
    hipFromBottom: 0.25,         // điểm hông cách đáy hộp người 25% chiều cao
    standingAspect: 2.4,         // người đứng: cao/rộng (pixel thật) vượt ngưỡng này
    standingFeetBelowSeat: 0.05, //   VÀ chân thấp hơn đáy ghế quá mức này
    itemMaxDepthInSeat: 0.75,    // đồ để trên ghế: tâm không thấp hơn 75% chiều cao ghế
    slotFitRatio: 0.9,
    imageAspect: 3 / 4,
  };

  const Status = { EMPTY: 'empty', PARTLY_FREE: 'partlyFree', HAS_ITEM: 'hasItem', OCCUPIED: 'occupied' };

  const x1 = d => d.cx - d.w / 2, x2 = d => d.cx + d.w / 2;
  const y1 = d => d.cy - d.h / 2, y2 = d => d.cy + d.h / 2;
  const area = d => d.w * d.h;
  const isAvailable = r => r.status === Status.EMPTY || r.status === Status.PARTLY_FREE;

  function intersect(a, b) {
    const iw = Math.max(0, Math.min(x2(a), x2(b)) - Math.max(x1(a), x1(b)));
    const ih = Math.max(0, Math.min(y2(a), y2(b)) - Math.max(y1(a), y1(b)));
    return iw * ih;
  }

  function isSitting(p, seat, imageAspect) {
    const pw = p.w * imageAspect, ph = p.h;
    const aspect = pw <= 0 ? 0 : ph / pw;
    const feetBelow = y2(p) > y2(seat) + CFG.standingFeetBelowSeat;
    if (aspect > CFG.standingAspect && feetBelow) return false;
    const hipX = p.cx, hipY = y2(p) - CFG.hipFromBottom * p.h;
    const hipInside = hipX >= x1(seat) && hipX <= x2(seat) && hipY >= y1(seat) && hipY <= y2(seat);
    return hipInside || intersect(p, seat) / area(seat) >= CFG.personOverlapOfSeat;
  }

  function isOnSeat(it, seat) {
    const inside = it.cx >= x1(seat) && it.cx <= x2(seat) && it.cy >= y1(seat) && it.cy <= y2(seat);
    const depth = seat.h <= 0 ? 1 : (it.cy - y1(seat)) / seat.h;
    return inside && depth <= CFG.itemMaxDepthInSeat;
  }

  const fit = (gap, slotW) => (gap <= 0 ? 0 : Math.floor(gap / slotW + (1 - CFG.slotFitRatio)));

  function freeSlots(seat, people, items) {
    const slotW = people.length
      ? people.reduce((s, p) => s + p.w, 0) / people.length
      : seat.h * CFG.imageAspect;
    if (slotW <= 0) return 0;
    const spans = [...people, ...items]
      .map(d => [Math.max(x1(seat), x1(d)), Math.min(x2(seat), x2(d))])
      .filter(s => s[1] > s[0])
      .sort((a, b) => a[0] - b[0]);
    let free = 0, cursor = x1(seat);
    for (const s of spans) { free += fit(s[0] - cursor, slotW); cursor = Math.max(cursor, s[1]); }
    return free + fit(x2(seat) - cursor, slotW);
  }

  function evaluateOne(seat, people, items, imageAspect) {
    const sitting = people.filter(p => isSitting(p, seat, imageAspect));
    const onSeat = items.filter(it => isOnSeat(it, seat));
    if (CFG.multiSeatLabels.includes(seat.label)) {
      const free = freeSlots(seat, sitting, onSeat);
      if (!sitting.length && !onSeat.length) return { seat, status: Status.EMPTY, freeSlots: free };
      if (free > 0) return { seat, status: Status.PARTLY_FREE, freeSlots: free };
      return { seat, status: sitting.length ? Status.OCCUPIED : Status.HAS_ITEM, freeSlots: 0 };
    }
    if (sitting.length) return { seat, status: Status.OCCUPIED, freeSlots: 0 };
    if (onSeat.length) return { seat, status: Status.HAS_ITEM, freeSlots: 0 };
    return { seat, status: Status.EMPTY, freeSlots: 1 };
  }

  function evaluateSeats(dets, imageAspect = CFG.imageAspect) {
    const people = dets.filter(d => d.label === 'person');
    const items = dets.filter(d => CFG.itemLabels.includes(d.label));
    return dets.filter(d => CFG.seatLabels.includes(d.label)).map(s => evaluateOne(s, people, items, imageAspect));
  }

  /* Bỏ phiếu đa số qua `windowSize` khung gần nhất. */
  class SeatStabilizer {
    constructor({ windowSize = 7, minVotes = 4, matchDistance = 0.15, maxMissed = 5 } = {}) {
      Object.assign(this, { windowSize, minVotes, matchDistance, maxMissed });
      this.tracks = []; this.frame = 0;
    }
    update(results) {
      this.frame++;
      for (const r of results) {
        let best = null, bestD = this.matchDistance;
        for (const t of this.tracks) {
          const d = Math.hypot(t.seat.cx - r.seat.cx, t.seat.cy - r.seat.cy);
          if (d < bestD && t.lastSeen !== this.frame) { bestD = d; best = t; }
        }
        if (!best) { best = { seat: r.seat, history: [], freeSlots: 0, lastSeen: 0 }; this.tracks.push(best); }
        best.seat = r.seat; best.freeSlots = r.freeSlots; best.lastSeen = this.frame;
        best.history.push(r.status);
        if (best.history.length > this.windowSize) best.history.shift();
      }
      this.tracks = this.tracks.filter(t => this.frame - t.lastSeen <= this.maxMissed);

      const out = [];
      for (const t of this.tracks) {
        if (this.frame - t.lastSeen > 0) continue;
        const counts = {};
        for (const s of t.history) counts[s] = (counts[s] || 0) + 1;
        let top = null;
        for (const [s, n] of Object.entries(counts)) if (!top || n >= top[1]) top = [s, n];
        if (top[1] < Math.min(this.minVotes, t.history.length)) continue;
        let status = top[0];
        const blocked = (counts[Status.OCCUPIED] || 0) + (counts[Status.HAS_ITEM] || 0);
        // An toàn: nhiều phiếu "có người/có đồ" thì không báo trống.
        if ((status === Status.EMPTY || status === Status.PARTLY_FREE) && blocked * 3 >= t.history.length) status = Status.OCCUPIED;
        out.push({ seat: t.seat, status, freeSlots: t.freeSlots });
      }
      return out;
    }
  }

  const side = s => (s.cx < 0.33 ? 'bên trái' : s.cx > 0.66 ? 'bên phải' : 'phía trước');
  const near = s => (s.h > 0.35 ? 'rất gần' : s.h > 0.18 ? 'gần' : 'hơi xa');

  /* Mọi câu có thể nói đều phải có bản ghi sẵn bằng giọng tự nhiên (tools/voice_phrases.js): Tìm ghế không được dùng giọng máy
     và không nạp model giọng (~1,2 GB RAM) giữa lúc đang chạy model tìm ghế. Nên số ghế > 8 nói "Nhiều ghế", số chỗ > 4 nói "nhiều chỗ"
     (khác bản Dart ở đúng hai chỗ này). */
  const MAX_COUNT = 8, MAX_SLOTS = 4;
  function describeSeats(results) {
    if (!results.length) return 'Chưa thấy ghế.';
    const free = results.filter(isAvailable).sort((a, b) => Math.abs(a.seat.cx - 0.5) - Math.abs(b.seat.cx - 0.5));
    if (!free.length) {
      const n = results.length > MAX_COUNT ? 'Nhiều' : results.length;
      return results.some(r => r.status === Status.HAS_ITEM)
        ? `${n} ghế, đều có người hoặc có đồ.`
        : `${n} ghế, đều có người.`;
    }
    const best = free[0];
    const what = CFG.multiSeatLabels.includes(best.seat.label) ? 'ghế dài' : 'ghế';
    const slots = best.status === Status.PARTLY_FREE ? `, còn ${best.freeSlots > MAX_SLOTS ? 'nhiều' : best.freeSlots} chỗ` : '';
    return `${what[0].toUpperCase() + what.slice(1)} trống ${side(best.seat)}, ${near(best.seat)}${slots}.`;
  }

  const api = { CFG, Status, evaluateSeats, SeatStabilizer, describeSeats, isAvailable };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SeatLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
