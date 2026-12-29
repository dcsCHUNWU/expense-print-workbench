// Standalone A4 layout in millimetres. Signature lines deliberately stay empty.
function drawSlip(g, c) {
  const s = rules.slip, u = W / 210, a = s.marginMm, z = 210 - a;
  g.save();
  try {
    g.scale(u, u);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    function line(x, y, end, color = s.accent) {
      g.fillStyle = color;
      g.fillRect(x, y, end - x, .28);
    }
    function label(text, x, y, width, size = 4, bold = false) {
      if (text == null || text === '') return;
      g.fillStyle = bold ? s.accent : '#1c2528';
      for (let h = size; h >= 2.6; h -= .15) {
        g.font = (bold ? 'bold ' : '') + h + 'px "Microsoft YaHei","PingFang SC",sans-serif';
        if (g.measureText(text).width <= width) {
          g.fillText(text, x, y);
          return;
        }
      }
      throw Error('整理页文字过长，请缩短后重试');
    }
    label(s.title, a, 20, z-a, 7, true);
    line(a, 28, z);
    label('报销人', a, 37, 20);
    label(c.person, a+21, 37, 51, 4.4, true);
    label('张数', a+75, 37, 13);
    label(c.count, a+89, 37, 17, 4.4, true);
    label('合计 / 元', a+108, 37, 20);
    label(fmt(cents(c.amount)), a+130, 37, z-a-130, 5.2, true);
    label('金额大写', a, 48, 20);
    label(c.words, a+21, 48, z-a-21);
    line(a, 56, z);
    label(s.note, a, 64, z-a, 3.3);
    g.strokeStyle = '#9da7ac';
    g.lineWidth = .25;
    g.setLineDash([2, 1.5]);
    g.strokeRect(a, 70, z-a, 186);
    s.signatures.forEach((name,i) => {
      const x = a + i*(z-a)/2;
      label(name, x, 272, 29);
      line(x+31, 275, x+(z-a)/2-6);
    });
  } finally {
    g.restore();
  }
}
