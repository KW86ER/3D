// The PDF check sheet. A small writer of our own, so nothing extra has to be downloaded or licensed:
// drawings go in as pictures, text and the QC table as real PDF text. Letter size, points.

const PAGE = [612, 792],
  MARGIN = 40,
  WIDE = PAGE[0] - 2 * MARGIN;

// an SVG drawing as a JPEG on white, about 220 dpi across the page
export async function svgImage(markup, width, height) {
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width, height }),
      g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, width, height);
    g.drawImage(img, 0, 0, width, height);
    return { url: canvas.toDataURL('image/jpeg', 0.92), w: width, h: height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// WinAnsi, which the built-in PDF fonts use
const SPECIAL = { '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '−': 45, '✓': 0 };
const bytes = s => Uint8Array.from([...s], c => SPECIAL[c] ?? (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63)).filter(b => b);
const escape = s => s.replace(/[\\()]/g, '\\$&');

const ruler = document.createElement('canvas').getContext('2d');
function measure(text, size, bold) {
  ruler.font = `${bold ? 'bold ' : ''}100px Helvetica, Arial, sans-serif`;
  return (ruler.measureText(text).width * size) / 100;
}
// break at spaces, and inside a word only when it cannot fit (share links)
function wrap(text, size, bold, width) {
  const lines = [];
  let line = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined, size, bold) <= width) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    while (measure(word, size, bold) > width) {
      let n = word.length - 1;
      while (n > 1 && measure(word.slice(0, n), size, bold) > width) n--;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

// blocks: {text, size, bold, gap, link}  {image, height}  {table: rows, widths}  {page: true}
export function makePdf(blocks) {
  const pages = [];
  let page, y;
  const newPage = () => {
    page = { ops: [], images: [], links: [] };
    pages.push(page);
    y = PAGE[1] - MARGIN;
  };
  const room = h => {
    if (y - h < MARGIN) newPage();
  };
  const write = (text, x, at, size, bold) =>
    page.ops.push(`BT /${bold ? 'B' : 'R'} ${size} Tf ${x.toFixed(2)} ${at.toFixed(2)} Td (${escape(text)}) Tj ET`);
  newPage();
  for (const b of blocks) {
    if (b.page) newPage();
    else if (b.image) {
      const h = Math.min(b.height, (WIDE * b.image.h) / b.image.w),
        w = (h * b.image.w) / b.image.h;
      room(h);
      y -= h;
      page.images.push(b.image);
      page.ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((PAGE[0] - w) / 2).toFixed(2)} ${y.toFixed(2)} cm /I${page.images.length} Do Q`);
      y -= 8;
    } else if (b.table) {
      b.table.forEach((row, i) => {
        const cells = row.map((t, k) => wrap(String(t), 9, i === 0, b.widths[k] - 8)),
          h = Math.max(1, ...cells.map(c => c.length)) * 11 + 9;
        room(h);
        let x = MARGIN;
        cells.forEach((lines, k) => {
          page.ops.push(`0.6 w ${x} ${(y - h).toFixed(2)} ${b.widths[k]} ${h} re S`);
          lines.forEach((t, n) => write(t, x + 4, y - 12 - n * 11, 9, i === 0));
          x += b.widths[k];
        });
        y -= h;
      });
      y -= 8;
    } else {
      const size = b.size || 10;
      y -= b.gap || 0;
      for (const line of wrap(b.text, size, b.bold, WIDE)) {
        room(size * 1.35);
        y -= size * 1.35;
        write(line, MARGIN, y + size * 0.3, size, b.bold);
        if (b.link) page.links.push({ url: b.link, rect: [MARGIN, y, MARGIN + measure(line, size), y + size * 1.3] });
      }
    }
  }

  const objects = []; // each: [dictionary text, stream bytes or null]
  const add = (dict, stream = null) => objects.push([dict, stream]);
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // page tree, filled in below
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = [];
  pages.forEach((pg, n) => {
    pg.ops.push(`BT /R 8 Tf ${PAGE[0] - MARGIN - 40} 24 Td (Page ${n + 1} of ${pages.length}) Tj ET`);
    const images = pg.images.map((im, i) => {
      const data = Uint8Array.from(atob(im.url.split(',')[1]), c => c.charCodeAt(0));
      const id = add(
        `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>`,
        data
      );
      return `/I${i + 1} ${id} 0 R`;
    });
    const links = pg.links.map(l => {
      const url = escape(l.url);
      return `${add(`<< /Type /Annot /Subtype /Link /Rect [${l.rect.map(v => v.toFixed(2)).join(' ')}] /Border [0 0 0] /A << /S /URI /URI (${url}) >> >>`)} 0 R`;
    });
    const content = bytes(pg.ops.join('\n'));
    const stream = add(`<< /Length ${content.length} >>`, content);
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.join(' ')}] /Resources << /Font << /R 3 0 R /B 4 0 R >> /XObject << ${images.join(' ')} >> >> /Contents ${stream} 0 R /Annots [${links.join(' ')}] >>`
      )
    );
  });
  objects[1][0] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  const out = [];
  let size = 0;
  const push = chunk => {
    out.push(chunk);
    size += chunk.length;
  };
  push(bytes('%PDF-1.4\n'));
  const offsets = objects.map(([dict, stream], i) => {
    const at = size;
    push(bytes(`${i + 1} 0 obj\n${dict}\n`));
    if (stream) {
      push(bytes('stream\n'));
      push(stream);
      push(bytes('\nendstream\n'));
    }
    push(bytes('endobj\n'));
    return at;
  });
  const xref = size;
  push(
    bytes(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}` +
        `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
    )
  );
  return new Blob(out, { type: 'application/pdf' });
}
