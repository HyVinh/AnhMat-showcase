// Chạy: node --test test/ocr_layout.test.js — trang giả lập bằng hộp chữ (như Tesseract trả về), chữ cao 20 px.
const test = require('node:test');
const assert = require('node:assert');
const { order, splitLine } = require('../src/ocr_layout.js');

// Một dòng chữ tại (x, y): mỗi từ rộng 11 px/ký tự, cách nhau 8 px.
function line(text, x, y, h = 20) {
  const words = []; let cx = x;
  for (const t of text.split(' ')) { const w = t.length * 11; words.push({ text: t, confidence: 90, bbox: { x0: cx, y0: y, x1: cx + w, y1: y + h } }); cx += w + 8; }
  return { words };
}
const para = (...lines) => ({ lines });
const read = r => r.paragraphs.map(p => p.lines.map(l => l.words.map(w => w.text).join(' ')).join(' / '));

test('văn bản hành chính: đọc hết cột trái (cơ quan, số hiệu) rồi cột phải (quốc hiệu, ngày tháng), không xen kẽ từng dòng', () => {
  // Tesseract đọc theo hàng nên trả các dòng xen kẽ trái - phải; một dòng còn bị gộp cả hai cột.
  const tess = [
    para(line('ỦY BAN NHÂN DÂN', 60, 40), line('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 420, 40)),
    para({ words: [...line('THÀNH PHỐ ĐÀ NẴNG', 50, 70).words, ...line('Độc lập - Tự do - Hạnh phúc', 480, 70).words] }),
    para(line('Số: 123/QĐ-UBND', 70, 130), line('Đà Nẵng, ngày 15 tháng 11 năm 2026', 450, 130)),
    para(line('QUYẾT ĐỊNH', 360, 210)),
    para(line('Về việc hỗ trợ người khiếm thị đi lại trên vỉa hè thành phố năm 2026', 60, 260),
         line('Căn cứ Luật Tổ chức chính quyền địa phương ngày 19 tháng 6 năm 2015;', 60, 290)),
  ];
  const r = order(tess);
  assert.ok(r.changed);
  assert.deepStrictEqual(read(r), [
    'ỦY BAN NHÂN DÂN', 'THÀNH PHỐ ĐÀ NẴNG', 'Số: 123/QĐ-UBND',
    'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 'Độc lập - Tự do - Hạnh phúc', 'Đà Nẵng, ngày 15 tháng 11 năm 2026',
    'QUYẾT ĐỊNH',
    'Về việc hỗ trợ người khiếm thị đi lại trên vỉa hè thành phố năm 2026 / Căn cứ Luật Tổ chức chính quyền địa phương ngày 19 tháng 6 năm 2015;',
  ]);
});

test('trang sách một cột: giữ nguyên thứ tự và cách chia đoạn của Tesseract', () => {
  const tess = [
    para(line('Chương một', 300, 40)),
    para(line('Ngày ấy làng tôi còn nghèo lắm, mái nhà nào cũng lợp', 60, 100), line('tranh, đường làng lầy lội mỗi khi mưa xuống.', 60, 128)),
    para(line('Mẹ tôi dậy từ lúc gà gáy canh tư, nhóm bếp nấu', 90, 156), line('nồi cơm cho cả nhà.', 60, 184)),
  ];
  const r = order(tess);
  assert.strictEqual(r.changed, false);
  assert.strictEqual(r.paragraphs, tess);
});

test('báo hai cột có tít chạy ngang, các đoạn hai cột ngắt cùng độ cao: đọc hết cột trái rồi cột phải', () => {
  const L = (t, y) => line(t, 40, y), Rr = (t, y) => line(t, 420, y);
  const tess = [
    para(line('Đà Nẵng mở thêm lối đi riêng cho người khiếm thị', 60, 30)),
    para(L('Sáng nay thành phố khởi công', 90), Rr('Theo kế hoạch, các tuyến', 90)),
    para(L('tuyến vỉa hè có gạch dẫn', 118), Rr('phố trung tâm sẽ xong', 118)),
    para(L('Ông Nam cho biết sẽ làm', 190), Rr('trong năm sau, kinh phí từ', 190)),
    para(L('thêm ở các quận ven biển.', 218), Rr('ngân sách thành phố.', 218)),
  ];
  assert.deepStrictEqual(read(order(tess)).flatMap(s => s.split(' / ')), [
    'Đà Nẵng mở thêm lối đi riêng cho người khiếm thị',
    'Sáng nay thành phố khởi công', 'tuyến vỉa hè có gạch dẫn', 'Ông Nam cho biết sẽ làm', 'thêm ở các quận ven biển.',
    'Theo kế hoạch, các tuyến', 'phố trung tâm sẽ xong', 'trong năm sau, kinh phí từ', 'ngân sách thành phố.',
  ]);
});

test('menu (tên món bên trái, giá bên phải): đọc theo hàng, mỗi món kèm giá', () => {
  const tess = [
    para(line('Phở bò tái', 60, 50), line('Bún chả cá', 60, 85), line('Mì Quảng gà', 60, 120)),
    para(line('45.000', 480, 50), line('40.000', 480, 85), line('35.000', 480, 120)),
  ];
  assert.deepStrictEqual(read(order(tess)), ['Phở bò tái, 45.000', 'Bún chả cá, 40.000', 'Mì Quảng gà, 35.000']);
});

test('tách dòng bị gộp hai cột, không tách khoảng cách giữa các từ', () => {
  assert.strictEqual(splitLine(line('một hai ba bốn năm', 0, 0).words).length, 1);
  const two = splitLine([...line('trái', 0, 0).words, ...line('phải', 200, 0).words]);
  assert.deepStrictEqual(two.map(u => u.words.map(w => w.text).join(' ')), ['trái', 'phải']);
});

test('dòng tít căn giữa không bị đọc dính vào câu sau (cùng một đoạn Tesseract)', () => {
  const tess = [para(line('QUYẾT ĐỊNH', 360, 40), line('Về việc hỗ trợ người khiếm thị', 280, 75),
    line('Căn cứ Luật Tổ chức chính quyền địa phương ngày 19 tháng 6 năm 2015, căn cứ', 40, 120),
    line('Nghị định số 45/2020/NĐ-CP của Chính phủ về thủ tục hành chính;', 40, 150))];
  assert.deepStrictEqual(read(order(tess)), ['QUYẾT ĐỊNH', 'Về việc hỗ trợ người khiếm thị',
    'Căn cứ Luật Tổ chức chính quyền địa phương ngày 19 tháng 6 năm 2015, căn cứ / Nghị định số 45/2020/NĐ-CP của Chính phủ về thủ tục hành chính;']);
});

test('cột phải rộng hơn cột trái và lấn qua giữa trang vẫn tách đúng hai cột', () => {
  const tess = [para(line('ỦY BAN NHÂN DÂN', 100, 30), line('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 330, 30)),
    para(line('THÀNH PHỐ ĐÀ NẴNG', 90, 62), line('Độc lập - Tự do - Hạnh phúc', 420, 62))];
  assert.deepStrictEqual(read(order(tess)), ['ỦY BAN NHÂN DÂN', 'THÀNH PHỐ ĐÀ NẴNG', 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 'Độc lập - Tự do - Hạnh phúc']);
});

test('báo ba cột: tít chạy ngang hai cột đầu, cột ba bắt đầu ngang tít', () => {
  const title = 'Thành phố mở thêm nhiều tuyến phố đi bộ';
  const a = ['Cột trái mở đầu', 'với thông tin mới.', 'Việc sẽ làm sớm.'];
  const b = ['Cột giữa giải thích', 'thời điểm khởi công', 'và cách thực hiện.'];
  const c = ['Cột phải độc lập', 'có một bài khác.', 'Bài này nói về biển.'];
  const tess = [
    para(line(title, 40, 35), line(c[0], 730, 35)),
    para(line(a[0], 40, 70), line(b[0], 365, 70), line(c[1], 730, 70)),
    para(line(a[1], 40, 98), line(b[1], 365, 98), line(c[2], 730, 98)),
    para(line(a[2], 40, 126), line(b[2], 365, 126)),
  ];
  assert.deepStrictEqual(read(order(tess)).flatMap(s => s.split(' / ')), [title, ...a, ...b, ...c]);
});

test('biểu mẫu hai cột: đọc theo hàng dù giá trị nơi ở dài', () => {
  const tess = [
    para(line('Họ và tên:', 50, 80), line('Ngày sinh:', 50, 110), line('Nơi ở:', 50, 140)),
    para(line('Nguyễn Thị Ngọc Anh', 320, 80), line('12/03/1998', 320, 110),
      line('Phường Hải Châu thành phố Đà Nẵng', 320, 140)),
  ];
  const byRow = tess[0].lines.map((l, i) => para(l, tess[1].lines[i]));
  for (const input of [tess, byRow]) {
    const r = order(input);
    assert.strictEqual(r.tables, 3);
    assert.deepStrictEqual(read(r), ['Họ và tên: Nguyễn Thị Ngọc Anh', 'Ngày sinh: 12/03/1998',
      'Nơi ở: Phường Hải Châu thành phố Đà Nẵng']);
  }
});

test('khối ký: đọc hết nơi nhận rồi sang chức danh và tên người ký', () => {
  const left = ['Nơi nhận:', '- Như Điều 3;', '- Lưu: VT.'];
  const right = ['TM. ỦY BAN NHÂN DÂN', 'KT. CHỦ TỊCH', 'PHÓ CHỦ TỊCH', 'Nguyễn Văn An'];
  const tess = left.map((s, i) => para(line(s, 60, 550 + i * 28), line(right[i], 470, 550 + i * 28)));
  tess.push(para(line(right[3], 505, 634)));
  const r = order(tess);
  assert.strictEqual(r.tables, 0);
  assert.deepStrictEqual(read(r).flatMap(s => s.split(' / ')), [...left, ...right]);
});

test('chú thích ảnh căn giữa được đọc riêng giữa hai đoạn văn', () => {
  const above = 'Người dân cùng nhau giữ sạch dòng sông trong thành phố.';
  const caption = 'Hình 1. Bên sông Hàn';
  const below = 'Đến chiều, các nhóm tình nguyện thu gom nhiều bao rác.';
  const tess = [para(line(above, 60, 50), line(caption, 266, 320), line(below, 60, 370))];
  const r = order(tess);
  assert.strictEqual(r.changed, true);
  assert.deepStrictEqual(read(r), [above, caption, below]);
});

test('thơ căn giữa: mỗi dòng một đoạn đọc, giữ thứ tự', () => {
  const poem = ['Buổi sớm bên dòng sông', 'Gió qua vườn', 'Nắng lên trên phố', 'Bước chân người đi'];
  const center = s => Math.round((800 - (11 * s.length - 3 * (s.split(' ').length - 1))) / 2);
  const tess = [para(...poem.map((s, i) => line(s, center(s), 80 + i * 28)))];
  assert.deepStrictEqual(read(order(tess)), poem);
});

test('trang sách một cột: dòng cuối đoạn rất ngắn giữ nguyên đoạn và thứ tự', () => {
  const tess = [
    para(line('Buổi chiều người trong làng trở về từ những cánh đồng.', 65, 50),
      line('Chúng tôi đứng đợi họ cho đến khi trời tối.', 40, 78), line('Rất lâu.', 40, 106)),
    para(line('Sáng hôm sau tôi lại đi theo lối mòn dọc bờ sông.', 65, 150),
      line('Mọi thứ vẫn yên ắng như ngày hôm qua.', 40, 178)),
  ];
  const r = order(tess);
  assert.strictEqual(r.changed, false);
  assert.strictEqual(r.paragraphs, tess);
});

// Sách mở chụp cả hai trang: trang trái bị cắt ở mép khung (dòng vụn, Tesseract chấm thấp), sát gáy nên Tesseract gộp
// dòng hai trang làm một (khoảng trống ở gáy nhỏ hơn splitGap). Lấy từ ảnh thật IMG_1490.
function twoPages(leftConf) {
  const L = ['ác ôn đường tiếp', 'oy ống của những', 'thẩm mỹ phản tich', 'ay các lớp ý nghị', 'Sản ho cote pray', 'cũng đã góp mix', 'tien nghệ thuật có', 'h tư duy nghệ thuật'];
  const R = ['Như đã phân tích, bản thân ngữ âm là cái', 'ở cấp độ đầu tiên tức là tự thân chúng', 'không có ý nghĩa. Ở cấp độ ngữ âm không', 'có phương tiện tu từ. Tuy nhiên, phải thấy', 'rằng tính văn hóa trong ngôn ngữ dân tộc', 'đã khiến ngữ âm có khả năng tu từ không', 'nhỏ. Chúng tôi đã thử kiểm nghiệm đối với', 'sinh viên nước ngoài về ý nghĩa độc đáo.'];
  return [para(...L.map((t, i) => {
    const l = line(t, 0, 40 + 34 * i), r = line(R[i], 220, 40 + 34 * i);
    for (const w of l.words) w.confidence = leftConf;
    return { words: [...l.words, ...r.words] };      // một dòng Tesseract vắt qua gáy
  }))];
}
test('hai trang sát gáy, trang trái bị khuất: tách ở gáy, bỏ trang trái, đọc liền trang phải', () => {
  const r = order(twoPages(62));
  assert.strictEqual(r.weak, 'left');
  const text = read(r).join(' / ');
  assert.ok(text.startsWith('Như đã phân tích'), text);
  assert.ok(!/ống của|cote pray/.test(text), text);
});
test('hai trang đều rõ: đọc hết trang trái rồi mới tới trang phải, không bỏ trang nào', () => {
  const r = order(twoPages(91));
  assert.strictEqual(r.weak, null);
  const text = read(r).join(' / ');
  assert.ok(text.indexOf('h tư duy nghệ thuật') < text.indexOf('Như đã phân tích'), text);
});

/* ---- Dải đầu trang (đọc tới đâu xử lý tới đó) ---- */
const { headRun, maybeColumns } = require('../src/ocr_layout.js');
const texts = ps => ps.flatMap(p => p.lines.map(l => l.words.map(w => w.text).join(' ')));

test('dải đầu trang HAI CỘT: chỉ lấy phần trên cột trái, không nhảy sang đầu cột phải', () => {
  // Tesseract đã tự tách hai cột (thứ tự không đổi): trước đây dải này được đọc lẫn sang cột phải rồi bỏ mất phần dưới cột trái.
  const r = order([para(line('Nhưng đêm ấy trong khách điếm khi', 50, 40), line('người thợ mộc đi ngủ cây sồi cổ', 50, 70), line('hiện ra với ông trong giấc mộng', 50, 100)),
    para(line('sắp chết như ông thì biết thế nào', 520, 40), line('cái cây vô dụng', 520, 70), line('người thợ thức dậy và trầm tư', 520, 100))]);
  const h = headRun(r.paragraphs);
  assert.ok(h.cut); assert.ok(h.safe);
  assert.deepStrictEqual(texts(h.paragraphs), ['Nhưng đêm ấy trong khách điếm khi', 'người thợ mộc đi ngủ cây sồi cổ', 'hiện ra với ông trong giấc mộng']);
});

test('dải đầu trang MỘT CỘT có tít căn giữa và số trang: giữ nguyên, dù order() báo "xếp lại"', () => {
  const r = order([para(line('ĐIỂM ĐẾN CỦA CUỘC ĐỜI', 60, 20), line('105', 640, 20)), para(line('Chương một', 300, 60), line('Honda ba bánh về làng lại là một ác mộng thật sự của cả gia đình', 50, 100), line('có lần cô nói ước gì em có tiền đưa cả nhà ra Đà Nẵng chẳng ai', 50, 130))]);
  const h = headRun(r.paragraphs);
  assert.strictEqual(h.cut, false);                                   // số trang "105" bị xếp sau tít: bỏ qua, không coi là nhảy cột
  assert.strictEqual(texts(h.paragraphs).filter(t => t !== '105').length, 4);
});

test('dải đầu trang có bảng: dừng trước hàng bảng đầu tiên', () => {
  const rows = [['Phở bò', '50.000'], ['Bún chả', '45.000'], ['Cơm tấm', '40.000'], ['Trà đá', '5.000']];
  const r = order([para(line('Thực đơn hôm nay của quán chúng tôi có', 50, 20)), ...rows.map(([a, b], i) => para({ words: [...line(a, 50, 90 + 30 * i).words, ...line(b, 420, 90 + 30 * i).words] }))]);
  assert.ok(r.tables > 0);
  const h = headRun(r.paragraphs);
  assert.ok(h.cut);
  assert.deepStrictEqual(texts(h.paragraphs), ['Thực đơn hôm nay của quán chúng tôi có']);
});

test('dải đầu trang mà chữ đầu dòng bị tách thành cột riêng: safe = false (đọc sẽ rơi chữ)', () => {
  const lead = ['đã', 'thực', 'tiến'], body = ['nhân dân Pháp đã anh dũng', 'hiện một số cải cách lớn', 'bộ bảo vệ được nền dân chủ'];
  const main = body.map((t, i) => line(t, 120, 40 + 30 * i)), first = lead.map((t, i) => line(t, 50, 40 + 30 * i));
  assert.strictEqual(headRun([para(...main), para(...first)]).safe, false);      // giữ thân, bỏ chữ đầu dòng nằm bên trái
  assert.strictEqual(headRun([para(...first), para(...main)]).safe, false);      // giữ cột quá hẹp
  const tail = ['thực', 'tiến', 'dân'].map((t, i) => line(t, 420, 40 + 30 * i));
  assert.strictEqual(headRun([para(...main), para(...tail)]).safe, false);       // chữ cuối dòng bị coi là trang bên phải
});

test('dải đầu trang có dòng cong bị chặt đôi, nửa phải xếp trước nửa trái: safe = false', () => {
  const l1 = line('Honda ba bánh về làng lại', 50, 48), l1b = line('Có lần cô nói', 420, 40), l2 = line('Ước gì em có tiền đưa cả nhà ra Đà Nẵng', 50, 80);
  assert.strictEqual(headRun([para(l1b, l1, l2)]).safe, false);
  assert.strictEqual(headRun([para(l1, l1b, l2)]).safe, true);
});

test('maybeColumns: dải ít dòng mà mọi dòng đều hở cùng một chỗ thì nghi hai cột; văn xuôi thường thì không', () => {
  const two = [0, 1, 2].map(i => [...line('ay các lớp ý nghĩa thơ', 50, 30 * i).words, ...line('phân tích thơ ca hiện đại', 310, 30 * i).words]);
  assert.strictEqual(maybeColumns(two), true);
  const one = ['Nhưng đêm ấy trong khách điếm khi người thợ', 'mộc đi ngủ cây sồi cổ thụ hiện ra với ông', 'trong giấc mộng và nói ông lại đem so ta'].map((t, i) => line(t, 50, 30 * i).words);
  assert.strictEqual(maybeColumns(one), false);
});
