/* XẾP THỨ TỰ ĐỌC cho trang có bố cục KHÔNG phải một cột ngay ngắn: văn bản hành chính (quốc hiệu bên phải, cơ quan ban
   hành bên trái), báo nhiều cột có tít chạy ngang, menu / biểu mẫu dạng bảng.
   Cách làm theo XY-Cut++ (Liu, Li, Wei — arXiv:2504.10258): cắt đệ quy trang theo khoảng trắng dọc/ngang, nhưng trước khi
   cắt thì "che" các phần tử chạy ngang nhiều cột (tít, dòng thân bài rộng) để chúng không làm mất rãnh giữa các cột.
   Chỉ dùng hộp chữ của Tesseract, không thêm mô hình nào (bài báo cho thấy cách này nhanh và không thua mô hình học sâu
   LayoutReader). Với trang sách một cột, kết quả GIỮ NGUYÊN thứ tự của Tesseract.
   Thêm cho Việt Nam: nhận ra BẢNG (menu "Phở bò ..... 50.000", biểu mẫu "Họ tên: ... Ngày sinh: ...") để đọc theo HÀNG,
   không đọc hết cột tên rồi mới tới cột giá.
   Thuần JS, kiểm thử bằng Node (ocr_layout.test.js). */
(function (root) {
'use strict';

const CFG = {
  splitGap: 1.6,    // × cao dòng: khoảng trống giữa hai chữ trên một "dòng" Tesseract lớn hơn thế = hai cột bị gộp nhầm, tách ra
  gutter: 1.0,      // × cao dòng: rãnh dọc tối thiểu giữa hai cột
  gutterFrac: 0.02, // ...và ít nhất 2% bề rộng vùng
  bigGap: 1.0,      // × cao dòng: khoảng trống ngang đủ lớn để tách khối (giữa phần đầu và thân văn bản, giữa các mục)
  rowTol: 0.5,      // × cao dòng: hai mảnh coi là cùng một hàng (bảng) nếu tâm lệch nhau ít hơn thế
  tableAlign: 0.7,  // ≥ 70% mảnh cột phải nằm cùng hàng với cột trái...
  tableShort: 3,    // ...và cột phải toàn mảnh ngắn (≤ 3 chữ, hoặc là số / giá tiền) -> đọc theo hàng
  pageMin: 6,       // rãnh giữa hai trang: ít nhất 6 dòng có chữ ở cả hai bên...
  pageFrac: 0.3,    // ...và ≥ 30% số dòng...
  pageWeak: 80,     // trang có độ tin cậy trung bình < 80% trong khi trang kia ≥ 80% và hơn ít nhất pageGap: bỏ (trang khuất)
  pageGap: 12,
  pageCross: 0.3,   // ...và số dòng có chữ vắt qua ≤ 30% số đó (gáy cong: vài mẩu rác vắt qua; trang một cột thường ≥ 60%)
};

const med = a => { const s = a.slice().sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };
const box = us => ({ x0: Math.min(...us.map(u => u.bbox.x0)), y0: Math.min(...us.map(u => u.bbox.y0)), x1: Math.max(...us.map(u => u.bbox.x1)), y1: Math.max(...us.map(u => u.bbox.y1)) });
const cy = u => (u.bbox.y0 + u.bbox.y1) / 2;

/** Một dòng Tesseract [{text, confidence, bbox}] -> các MẢNH dòng, tách ở khoảng trống lớn (hai cột bị gộp vào một dòng). */
function splitLine(words, h, gx = null) {
  const ws = words.filter(w => w.bbox).slice().sort((a, b) => a.bbox.x0 - b.bbox.x0);
  if (!ws.length) return [];
  h = h || med(ws.map(w => w.bbox.y1 - w.bbox.y0)) || 1;
  const out = [[ws[0]]];
  for (let i = 1; i < ws.length; i++) {
    const mid = w => (w.bbox.x0 + w.bbox.x1) / 2;
    const across = gx !== null && mid(ws[i - 1]) < gx && mid(ws[i]) >= gx;            // hai bên rãnh giữa hai trang
    if (across || ws[i].bbox.x0 - ws[i - 1].bbox.x1 > CFG.splitGap * h) out.push([ws[i]]); else out[out.length - 1].push(ws[i]);
  }
  return out.map(g => ({ words: g, bbox: box(g.map(w => ({ bbox: w.bbox }))) }));
}

/* RÃNH GIỮA HAI TRANG (sách mở, chụp cả hai trang): Tesseract hay gộp dòng trang trái với dòng trang phải thành MỘT dòng
   ("ay các lớp ý nghị th PHAN TICH THO CA") khi chữ hai trang sát nhau ở gáy, khoảng trống không đủ để splitLine tách.
   Dấu hiệu: một vị trí x mà rất nhiều dòng có chữ ở CẢ HAI bên nhưng hầu như không chữ nào nằm vắt qua. Trang một cột thì
   ở mọi x, phần lớn dòng có một chữ vắt qua (khoảng trắng giữa các chữ ngẫu nhiên theo dòng). Trả x, hoặc null. */
function pageGutter(lines, H) {
  const ws = lines.flat().filter(w => w.bbox && String(w.text || '').trim());
  if (lines.length < 6 || ws.length < 20) return null;
  const X0 = Math.min(...ws.map(w => w.bbox.x0)), X1 = Math.max(...ws.map(w => w.bbox.x1)), W = X1 - X0, step = Math.max(1, H / 4);
  let best = null;
  for (let x = X0 + 0.15 * W; x <= X0 + 0.85 * W; x += step) {
    let both = 0, cross = 0;
    for (const l of lines) {
      let L = false, R = false, C = false;
      for (const w of l) { if (!w.bbox) continue; if (w.bbox.x1 <= x) L = true; else if (w.bbox.x0 >= x) R = true; else C = true; }
      if (C) cross++; else if (L && R) both++;
    }
    if (both < Math.max(CFG.pageMin, CFG.pageFrac * lines.length) || cross > CFG.pageCross * both) continue;
    const sc = cross / both - both / lines.length;
    if (!best || sc < best.sc) best = { x, sc };
  }
  return best && best.x;
}

// Các khoảng trống trên một trục: iv = [[a, b], ...] -> [[gapStart, gapEnd], ...] (chỉ khoảng nằm GIỮA các đoạn)
function gaps(iv) {
  const s = iv.slice().sort((p, q) => p[0] - q[0]), out = [];
  let end = s.length ? s[0][1] : 0;
  for (let i = 1; i < s.length; i++) { if (s[i][0] > end) out.push([end, s[i][0]]); end = Math.max(end, s[i][1]); }
  return out;
}

/* Bảng: các cột nằm cùng hàng với nhau và các cột sau cột đầu toàn mảnh ngắn. Trả các hàng (mỗi hàng: mảnh trái -> phải) hoặc null. */
function asTable(cols, H) {
  if (cols.length < 2) return null;
  const first = cols[0], rest = cols.slice(1).flat();
  if (first.length < 2 || rest.length < 2) return null;
  const words = u => u.words.map(w => w.text).join(' ').trim();
  const short = u => { const t = words(u); return t.split(/\s+/).length <= CFG.tableShort || /^[\d.,:\s%/-]*(?:đ|đồng|k|vnđ|vnd)?\.?$/iu.test(t); };
  const aligned = rest.filter(u => first.some(f => Math.abs(cy(f) - cy(u)) < CFG.rowTol * H)).length / rest.length;
  // Biểu mẫu nhãn – giá trị vẫn đọc theo hàng khi tên hoặc địa chỉ dài. Một mục "Nơi nhận:" riêng lẻ chưa đủ.
  const form = cols.length === 2 && first.every(u => /:\s*$/.test(words(u)));
  if (aligned < CFG.tableAlign || (!form && rest.filter(short).length < 0.8 * rest.length)) return null;
  const all = cols.flat().sort((a, b) => cy(a) - cy(b)), rows = [];
  for (const u of all) {
    const r = rows.find(r => Math.abs(r.y - cy(u)) < CFG.rowTol * H);
    if (r) r.units.push(u); else rows.push({ y: cy(u), units: [u] });
  }
  return rows.sort((a, b) => a.y - b.y).map(r => r.units.sort((a, b) => a.bbox.x0 - b.bbox.x0));
}

/* Tìm RÃNH CỘT kiểu XY-Cut++: chia trục ngang thành ô nhỏ, đếm số mảnh chữ phủ mỗi ô. Rãnh = dải ô gần như trống
   (chỉ vài phần tử "chạy ngang" như tít báo, dòng thân bài cắt qua), có chữ ở CẢ HAI bên. Các phần tử cắt qua rãnh được "che"
   (spanning): cắt ngang trang tại chúng trước, rồi mới chia cột. Trả { x, spanning: Set } hoặc null. */
function findGutter(units, H, R) {
  return gutterWith(units, H, R, units) || gutterWith(units, H, R, units.filter(u => u.bbox.x1 - u.bbox.x0 < 0.5 * (R.x1 - R.x0)));
}
/* Rãnh trống hẳn khi chỉ xét các mảnh `base`; mảnh không thuộc base (phần tử rộng ≥ nửa vùng) mà cắt qua rãnh = "che". */
function gutterWith(units, H, R, base) {
  if (base.length < 2 || units.length - base.length > base.length) return null;
  const W = R.x1 - R.x0, bin = Math.max(1, H / 4), n = Math.ceil(W / bin) + 1, cov = new Int32Array(n);
  for (const u of base) for (let i = Math.floor((u.bbox.x0 - R.x0) / bin); i <= Math.min(n - 1, Math.floor((u.bbox.x1 - R.x0) / bin)); i++) cov[i]++;
  const allow = 0, minBins = Math.ceil(Math.max(CFG.gutter * H, CFG.gutterFrac * W) / bin);
  let best = null;
  for (let i = 0; i < n;) {
    if (cov[i] > allow) { i++; continue; }
    let j = i, mx = 0; while (j < n && cov[j] <= allow) { mx = Math.max(mx, cov[j]); j++; }
    if (j - i >= minBins) {
      const xa = R.x0 + i * bin, xb = R.x0 + j * bin, mid = (xa + xb) / 2;
      const spanning = new Set(units.filter(u => u.bbox.x0 < xb && u.bbox.x1 > xa));
      const left = units.filter(u => !spanning.has(u) && u.bbox.x1 <= mid).length, right = units.filter(u => !spanning.has(u) && u.bbox.x0 >= mid).length;
      if (left && right && left + right >= 2 && spanning.size < left + right && (!best || mx < best.mx || (mx === best.mx && j - i > best.w))) best = { x: mid, spanning, mx, w: j - i };
    }
    i = j;
  }
  return best;
}

/* Cắt đệ quy. Trả danh sách nhóm theo thứ tự đọc: { units: [...] } (đọc từ trên xuống) hoặc { row: [...] } (một hàng của bảng). */
function cut(units, H, out, depth = 0) {
  if (units.length <= 1 || depth > 40) { if (units.length) out.push({ units: units.slice() }); return; }
  const R = box(units);
  const g = findGutter(units, H, R);
  // 1) Rãnh cột sạch: chia cột (hoặc đọc theo hàng nếu là bảng)
  if (g && !g.spanning.size) {
    const cols = [units.filter(u => (u.bbox.x0 + u.bbox.x1) / 2 < g.x), units.filter(u => (u.bbox.x0 + u.bbox.x1) / 2 >= g.x)];
    const t = asTable(cols, H);
    if (t) { for (const r of t) out.push({ row: r }); return; }
    for (const c of cols) cut(c, H, out, depth + 1);
    return;
  }
  // 2) Rãnh cột bị vài phần tử chạy ngang cắt qua: cắt ngang trang tại các phần tử đó trước (XY-Cut++ "che trước")
  if (g) {
    const wide = [...g.spanning].sort((a, b) => a.bbox.y0 - b.bbox.y0);
    let rest = units.filter(u => !g.spanning.has(u));
    for (const w of wide) {
      const above = rest.filter(u => cy(u) < cy(w)); rest = rest.filter(u => cy(u) >= cy(w));
      if (above.length) cut(above, H, out, depth + 1);
      const last = out[out.length - 1];
      if (!above.length && last && last.wide) last.units.push(w); else out.push({ units: [w], wide: true });   // các dòng rộng liền nhau: một khối
    }
    if (rest.length) cut(rest, H, out, depth + 1);
    return;
  }
  // 3) Khoảng trống ngang lớn (giữa phần đầu và thân văn bản, giữa các mục)
  const hg = gaps(units.map(u => [u.bbox.y0, u.bbox.y1])).filter(g => g[1] - g[0] >= CFG.bigGap * H);
  if (hg.length) {
    const ys = hg.map(g => (g[0] + g[1]) / 2), bands = ys.map(() => []).concat([[]]);
    for (const u of units) bands[ys.filter(y => cy(u) > y).length].push(u);
    for (const b of bands) if (b.length) cut(b, H, out, depth + 1);
    return;
  }
  // 4) Một khối liền: đọc từ trên xuống, cùng hàng thì trái trước
  out.push({ units: units.slice().sort((a, b) => (Math.abs(cy(a) - cy(b)) < CFG.rowTol * H ? a.bbox.x0 - b.bbox.x0 : cy(a) - cy(b))) });
}

/**
 * paragraphs: các đoạn Tesseract [{ lines: [{ words: [{text, confidence, bbox}] }] }] (thứ tự của Tesseract).
 * Trả { paragraphs: [{ lines: [{ words }] }] theo thứ tự đọc mới, changed: thứ tự có khác Tesseract không, tables, columns }.
 * Hai mảnh liền nhau cùng một đoạn Tesseract và cùng một khối thì vẫn chung đoạn (giữ cách ngắt câu như cũ).
 */
function order(paragraphs) {
  const units = [], lines = paragraphs.flatMap(p => (p.lines || []).map(l => l.words || []));
  const H0 = med(lines.flat().filter(w => w.bbox).map(w => w.bbox.y1 - w.bbox.y0)) || 1, gx = pageGutter(lines, H0);
  paragraphs.forEach((p, pi) => (p.lines || []).forEach(l => { for (const u of splitLine(l.words || [], undefined, gx)) units.push(Object.assign(u, { para: pi, seq: units.length })); }));
  if (units.length < 2) return { paragraphs, changed: false, tables: 0, columns: 0 };
  const H = med(units.map(u => u.bbox.y1 - u.bbox.y0)) || 1;
  const groups = [];
  // Hai trang: đọc hết trang trái rồi mới tới trang phải (mỗi trang tự xếp thứ tự như một trang riêng).
  let weak = null;
  if (gx !== null) {
    const side = u => ((u.bbox.x0 + u.bbox.x1) / 2 < gx ? 0 : 1);
    // Một trang đọc kém hẳn trang kia (trang bên bị khuất mép khung, cong sát gáy, bị ngón tay che, nền vải ...): bỏ trang đó,
    // bên gọi nhắc người dùng dịch máy. Đọc nửa dòng vụn của trang khuất chỉ ra chữ vô nghĩa.
    const conf = k => { const ws = units.filter(u => side(u) === k).flatMap(u => u.words).filter(w => /\p{L}/u.test(w.text)); return ws.length ? ws.reduce((a, w) => a + w.confidence, 0) / ws.length : 0; };
    const c = [conf(0), conf(1)];
    for (const k of [0, 1]) if (c[k] < CFG.pageWeak && c[1 - k] >= c[k] + CFG.pageGap && c[1 - k] >= CFG.pageWeak) weak = k ? 'right' : 'left';
    for (const k of [0, 1]) if (weak !== (k ? 'right' : 'left')) cut(units.filter(u => side(u) === k), H, groups);
  } else cut(units, H, groups);
  // Dòng CĂN GIỮA (tít, "QUYẾT ĐỊNH", "Về việc ...") không có dấu chấm cuối: tách thành đoạn riêng, kẻo bị đọc dính vào câu sau.
  const P = box(units), PW = P.x1 - P.x0;
  const centered = u => { const l = u.bbox.x0 - P.x0, r = P.x1 - u.bbox.x1; return l > 0.08 * PW && r > 0.08 * PW && Math.abs(l - r) < 0.12 * PW; };
  // Dòng căn giữa có thể đã nằm ở khối riêng do khoảng trống quanh ảnh; vẫn cần ngắt đoạn gốc ở dòng đó.
  const split = units.some(u => paragraphs[u.para].lines.length > 1 && centered(u));
  const out = []; let prev = null, tables = 0;
  for (const g of groups) {
    if (g.row) {
      tables++;
      // một hàng của bảng: một dòng riêng, các ô cách nhau bằng dấu phẩy
      const words = []; g.row.forEach((u, k) => u.words.forEach((w, j) => words.push(j === u.words.length - 1 && k < g.row.length - 1 && !/[.,;:!?]$/.test(w.text) ? Object.assign({}, w, { text: w.text + ',' }) : w)));
      out.push({ lines: [{ words }], row: true }); prev = null; continue;
    }
    const gw = g.units.length > 1 ? Math.max(...g.units.map(u => u.bbox.x1 - u.bbox.x0)) : 0;
    g.units.forEach((u, k) => {
      const brk = centered(u) || (prev && centered(prev));
      // Dòng trước dài, chưa có dấu kết câu và dòng này bắt đầu bằng chữ thường: câu còn tiếp, giữ chung đoạn dù Tesseract đã tách đoạn
      // (hay gặp sau khi tách hai cột bị gộp: câu bị ngắt đôi thành hai lần đọc).
      const cont = prev && k > 0 && !brk && prev.bbox.x1 - prev.bbox.x0 >= 0.6 * gw && !/[.!?:;…]["”’)]*$/.test(prev.words[prev.words.length - 1].text) && /^["“‘(]?\p{Ll}/u.test(u.words[0].text);
      if (prev && k > 0 && (u.para === prev.para || cont) && !brk) out[out.length - 1].lines.push({ words: u.words });
      else out.push({ lines: [{ words: u.words }] });
      prev = u;
    });
    prev = null;
  }
  const seq = groups.flatMap(g => g.row || g.units).map(u => u.seq);
  const changed = split || tables > 0 || !!weak || seq.some((s, i) => s !== i) || units.length !== paragraphs.reduce((n, p) => n + (p.lines || []).length, 0);
  return { paragraphs: changed ? out : paragraphs, changed, tables, columns: groups.length, gutter: gx, weak };
}

/** ĐOẠN ĐẦU CHẮC CHẮN của một DẢI ĐẦU TRANG (đọc tới đâu xử lý tới đó, ocr_engine.js readPage): các dòng đọc liền từ trên xuống.
 *  Dải chỉ là phần trên của trang nên hết phần trên của cột trái, thứ tự đọc nhảy NGƯỢC LÊN đầu cột phải — trong khi cả trang phải
 *  đọc hết cột trái đã. Vì vậy dừng ở chỗ nhảy lên (hoặc ở hàng bảng đầu tiên); phần giữ lại luôn là phần mở đầu của thứ tự đọc cả trang.
 *  paragraphs: kết quả order(). Trả { paragraphs, cut: có bỏ phần sau không, safe }. safe = false: phần bỏ đi nằm XEN trong cột đang
 *  giữ (Tesseract tách nhầm chữ đầu/cuối dòng thành cột riêng) hoặc một trong hai bên quá hẹp để là cột thật -> đọc sẽ rơi chữ, đừng đọc trước dải này. */
function headRun(paragraphs) {
  const H = med(paragraphs.flatMap(p => p.lines.flatMap(l => l.words)).filter(w => w.bbox).map(w => w.bbox.y1 - w.bbox.y0)) || 1;
  const out = [], kept = [], rest = []; let low = -Infinity, top = null, stop = false, swapped = false;
  for (const p of paragraphs) {
    const lines = [];
    for (const l of p.lines) {
      const ws = l.words.filter(w => w.bbox); if (!ws.length) continue;
      const b = box(ws), y = cy({ bbox: b });
      if (top === null) top = y;
      if (!stop && !p.row && y < low - H && ws.length <= 3 && Math.abs(y - top) < H) continue;   // số trang / đầu trang ngắn ở hàng trên cùng, xếp sau tít: bỏ qua
      if (stop || p.row || y < low - H) { stop = true; rest.push(b); continue; }
      // Cùng một hàng mà mảnh BÊN TRÁI lại đến sau mảnh bên phải: dòng cong bị Tesseract chặt đôi và xếp ngược -> đọc sẽ lộn chữ.
      const pr = kept[kept.length - 1];
      if (pr && b.x1 <= pr.x0 + H && Math.min(b.y1, pr.y1) - Math.max(b.y0, pr.y0) > 0.5 * Math.min(b.y1 - b.y0, pr.y1 - pr.y0)) swapped = true;
      low = Math.max(low, y); lines.push(l); kept.push(b);
    }
    if (lines.length) out.push({ lines });
  }
  let safe = kept.length > 0 && !swapped;
  if (stop && safe) {
    const xa = Math.min(...kept.map(b => b.x0)), xb = Math.max(...kept.map(b => b.x1)), all = kept.concat(rest);
    const W = Math.max(...all.map(b => b.x1)) - Math.min(...all.map(b => b.x0));
    const beside = rest.filter(b => (b.y0 + b.y1) / 2 < low + H / 2), wide = (a, b) => b - a >= 0.3 * W;
    // Cột thật thì cả hai bên đều đủ rộng (≥ 30%) và không chồng lên nhau. (Ảnh 1469: cột hẹp 5 chữ mỗi dòng, chữ cuối dòng thẳng hàng
    // nhau nên bị nhận nhầm là "trang bên phải" -> mỗi dòng rơi mất một chữ.)
    if (beside.length && (beside.some(b => b.x0 < xb - 2 * H) || !wide(xa, xb) || !wide(Math.min(...beside.map(b => b.x0)), Math.max(...beside.map(b => b.x1))))) safe = false;
  }
  return { paragraphs: out, cut: stop, safe };
}

/** Dải quá ít dòng (< pageMin) thì pageGutter chưa đủ bằng chứng để tách hai cột/hai trang bị gộp vào một dòng. Nghi ngờ khi có một vị
 *  trí x mà MỌI dòng dài đều có khoảng trống ≥ 0,6 cao dòng ở đó: khi ấy đừng đọc trước dải này, chờ dải dài hơn. lines = [[{bbox}]]. */
function maybeColumns(lines) {
  const ls = lines.map(l => l.filter(w => w.bbox).sort((a, b) => a.bbox.x0 - b.bbox.x0)).filter(l => l.length);
  if (!ls.length) return false;
  const H = med(ls.flat().map(w => w.bbox.y1 - w.bbox.y0)) || 1, X0 = Math.min(...ls.map(l => l[0].bbox.x0)), X1 = Math.max(...ls.map(l => l[l.length - 1].bbox.x1)), W = X1 - X0;
  const long = ls.filter(l => l[l.length - 1].bbox.x1 - l[0].bbox.x0 > 0.6 * W);
  if (long.length < 2) return false;
  for (let x = X0 + 0.15 * W; x <= X0 + 0.85 * W; x += H / 4) {
    if (long.every(l => l.some((w, i) => i && l[i - 1].bbox.x1 <= x && w.bbox.x0 >= x && w.bbox.x0 - l[i - 1].bbox.x1 >= 0.6 * H))) return true;
  }
  return false;
}

const api = { CFG, splitLine, pageGutter, order, headRun, maybeColumns, _cut: cut };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OcrLayout = api;
})(typeof window !== 'undefined' ? window : globalThis);
