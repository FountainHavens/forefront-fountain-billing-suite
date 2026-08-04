function createBillingGenerator(deps, assets) {
  const { PDFDocument, rgb, LineCapStyle, fontkit } = deps;

  function wrap(font, text, size, maxW, maxLines) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (font.widthOfTextAtSize(t, size) <= maxW) cur = t;
      else {
        if (cur) lines.push(cur);
        cur = w;
        if (lines.length === maxLines) break;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    if (words.join(' ') !== lines.join(' ') && lines.length === maxLines) {
      let last = lines[maxLines - 1];
      while (font.widthOfTextAtSize(last + '\u2026', size) > maxW && last.length) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '\u2026';
    }
    return lines;
  }

  function roundedRectPath(w, h, r) {
    return 'M ' + r + ' 0 H ' + (w - r) + ' Q ' + w + ' 0 ' + w + ' ' + r +
      ' V ' + (h - r) + ' Q ' + w + ' ' + h + ' ' + (w - r) + ' ' + h +
      ' H ' + r + ' Q 0 ' + h + ' 0 ' + (h - r) + ' V ' + r + ' Q 0 0 ' + r + ' 0 Z';
  }

  // =========================================================
  // FOREFRONT DEVELOPMENT (top band letterhead)
  // =========================================================
  async function generateForefront(data) {
    const W = 841.92, H = 595.92;
    const navy = rgb(16 / 255, 27 / 255, 61 / 255);
    const boxBg = rgb(244 / 255, 246 / 255, 249 / 255);
    const white = rgb(1, 1, 1);
    const ink = rgb(0.13, 0.15, 0.18);
    const gray = rgb(0.45, 0.48, 0.52);
    const lineGray = rgb(0.78, 0.8, 0.84);
    const isReceipt = data.type === 'receipt';

    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const F = await pdf.embedFont(assets.fontReg, { subset: true });
    const FB = await pdf.embedFont(assets.fontBold, { subset: true });
    const FI = await pdf.embedFont(assets.fontItal, { subset: true });
    const page = pdf.addPage([W, H]);
    const T = (yTop) => H - yTop;

    const headerImg = await pdf.embedPng(isReceipt ? assets.ffHeaderReceipt : assets.ffHeaderInvoice);
    const footerImg = await pdf.embedPng(assets.ffFooter);
    const headerH = (106 / 707) * H;
    page.drawImage(headerImg, { x: 0, y: H - headerH, width: W, height: headerH });
    const footTop = (617 / 707) * H, footBot = (680 / 707) * H;
    page.drawImage(footerImg, { x: 0, y: H - footBot, width: W, height: footBot - footTop });

    const label = (t, x, yTop, size = 9, font = FB, color = navy) => page.drawText(t, { x, y: T(yTop), size, font, color });
    const right = (t, xR, yTop, size = 9, font = FB, color = navy) => page.drawText(t, { x: xR - font.widthOfTextAtSize(t, size), y: T(yTop), size, font, color });
    const ML = 48, MR = 806;

    right(isReceipt ? 'Receipt No.' : 'Invoice No.', 712, 128);
    right(data.number || '', MR, 128, 9, F, ink);
    right('Date', 712, 147);
    right(data.date || '', MR, 147, 9, F, ink);

    const boxTop = 165, boxBot = 272;
    page.drawRectangle({ x: ML, y: T(boxBot), width: MR - ML, height: boxBot - boxTop, color: boxBg, borderColor: lineGray, borderWidth: 0.6 });
    const dashed = (yTop) => page.drawLine({ start: { x: ML + 20, y: T(yTop) }, end: { x: MR - 20, y: T(yTop) }, thickness: 0.6, color: lineGray, dashArray: [1.5, 2], lineCap: LineCapStyle.Round });
    if (isReceipt) {
      const L = [['Customer ID', data.customerId], ["Customer's Name", data.customerName], ['Invoice Reference No.', data.invoiceRef]];
      const R = [['Relationship Manager', data.relationshipManager], ['Payment Method', data.paymentMethod]];
      for (let i = 0; i < 3; i++) {
        const yTop = 183 + i * 32;
        label(L[i][0], ML + 20, yTop + 8);
        label(L[i][1] || '', 218, yTop + 8, 9, F, ink);
        if (i < R.length) { label(R[i][0], 460, yTop + 8); label(R[i][1] || '', 600, yTop + 8, 9, F, ink); }
        if (i < 2) dashed(yTop + 20);
      }
    } else {
      const L = [['Customer ID', data.customerId], ["Customer's Name", data.customerName]];
      for (let i = 0; i < 2; i++) {
        const yTop = 189 + i * 40;
        label(L[i][0], ML + 20, yTop + 8);
        label(L[i][1] || '', 218, yTop + 8, 9, F, ink);
        if (i < 1) dashed(yTop + 22);
      }
    }

    const thTop = 288, thBot = 310;
    page.drawRectangle({ x: ML, y: T(thBot), width: MR - ML, height: thBot - thTop, color: navy });
    page.drawText('DESCRIPTION', { x: ML + 14, y: T(thBot - 7), size: 8, font: FB, color: white });
    right('TOTAL AMOUNT', MR - 14, thBot - 7, 8, FB, white);
    const nRows = isReceipt ? 2 : 3;
    const rowH = 90 / nRows;
    const tbBot = thBot + 90;
    const divX = 645;
    page.drawRectangle({ x: ML, y: T(tbBot), width: MR - ML, height: 90, color: white, borderColor: lineGray, borderWidth: 0.6 });
    page.drawLine({ start: { x: divX, y: T(thBot) }, end: { x: divX, y: T(tbBot) }, thickness: 0.6, color: lineGray });
    const maxLines = isReceipt ? 3 : 2;
    for (let i = 0; i < nRows; i++) {
      const rTop = thBot + i * rowH;
      const it = (data.items || [])[i];
      if (it && it.description) {
        const lines = wrap(F, it.description, 8.5, divX - ML - 24, maxLines);
        lines.forEach((ln, k) => page.drawText(ln, { x: ML + 12, y: T(rTop + 15 + k * 11), size: 8.5, font: F, color: ink }));
      }
      if (it && it.amount) right(data.currencySymbol + ' ' + it.amount, MR - 14, rTop + 17, 10, F, ink);
      if (i < nRows - 1) page.drawLine({ start: { x: ML, y: T(rTop + rowH) }, end: { x: MR, y: T(rTop + rowH) }, thickness: 0.6, color: lineGray });
    }

    const bandTop = 414;
    label('Amount in Words', ML, bandTop + 12);
    page.drawRectangle({ x: 152, y: T(bandTop + 17), width: 400, height: 20, color: boxBg });
    const awLines = wrap(FB, data.amountInWords, 9, 388, 1);
    if (awLines[0]) page.drawText(awLines[0], { x: 158, y: T(bandTop + 11.5), size: 9, font: FB, color: ink });
    page.drawRectangle({ x: 580, y: T(bandTop + 22), width: MR - 580, height: 26, color: navy });
    page.drawText(isReceipt ? 'Total Paid' : 'Total Due', { x: 592, y: T(bandTop + 14.5), size: 11, font: FB, color: white });
    right(data.currencySymbol + ' ' + (data.total || ''), MR - 10, bandTop + 15, 12, F, white);

    if (!isReceipt) {
      label('BANK DETAILS', ML, 458, 9);
      page.drawRectangle({ x: ML, y: T(512), width: 470 - ML, height: 48, color: boxBg, borderColor: lineGray, borderWidth: 0.6 });
      const b = data.bank || {};
      [['Bank Name', b.name], ['Account Name', b.accountName], ['Account Number', b.accountNumber]].forEach(([lab, val], i) => {
        const yTop = 476 + i * 14;
        label(lab, ML + 14, yTop, 8);
        label(val || '', 165, yTop, 8, F, ink);
      });
    } else {
      page.drawText('NB: Please for the purpose of allocation, you must provide this receipt with a photocopy of', { x: ML, y: T(470), size: 7.5, font: FI, color: gray });
      page.drawText('the bank teller. Thank you for doing business with us.', { x: ML, y: T(481), size: 7.5, font: FI, color: gray });
    }

    await drawSignature(pdf, page, data, { x0: 660, x1: MR, lineY: T(499), labelY: T(509), labelFont: F, labelColor: ink, italFont: FI, ink, gray, labelText: 'Authorized Signature', labelSize: 8.5, bold: false });
    return pdf.save();
  }

  // =========================================================
  // FOUNTAIN HAVENS (navy sidebar letterhead, gold accents)
  // =========================================================
  async function generateFountain(data) {
    const W = 841.92, H = 600;
    const navy = rgb(0.0392, 0.0392, 0.3216);
    const gold = rgb(0.7765, 0.5843, 0.1647);
    const cream = rgb(0.976, 0.968, 0.937);
    const creamLine = rgb(0.9333, 0.9255, 0.8941);
    const softGray = rgb(0.878, 0.878, 0.898);
    const nbGray = rgb(0.5412, 0.5412, 0.6);
    const footGray = rgb(0.4784, 0.4784, 0.5333);
    const white = rgb(1, 1, 1);
    const isReceipt = data.type === 'receipt';

    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const F = await pdf.embedFont(assets.fontReg, { subset: true });
    const FB = await pdf.embedFont(assets.fontBold, { subset: true });
    const PB = await pdf.embedFont(assets.fontPopBold, { subset: true });
    const PM = await pdf.embedFont(assets.fontPopMed, { subset: true });
    const page = pdf.addPage([W, H]);
    const T = (yTop) => H - yTop;

    // sidebar
    const sidebar = await pdf.embedPng(assets.fhSidebar);
    page.drawImage(sidebar, { x: 0, y: 0, width: 132, height: H });

    const label = (t, x, yTop, size = 9, font = FB, color = navy) => page.drawText(t, { x, y: T(yTop), size, font, color });
    const right = (t, xR, yTop, size = 9, font = FB, color = navy) => page.drawText(t, { x: xR - font.widthOfTextAtSize(t, size), y: T(yTop), size, font, color });
    const tracked = (t, x, yTop, size, font, color, tr) => {
      let cx = x;
      for (const ch of t) { page.drawText(ch, { x: cx, y: T(yTop), size, font, color }); cx += font.widthOfTextAtSize(ch, size) + tr; }
      return cx - tr;
    };
    const rounded = (x, yTop, w, h, r, opts) =>
      page.drawSvgPath(roundedRectPath(w, h, r), Object.assign({ x, y: T(yTop) }, opts));

    // title + split divider
    page.drawText(isReceipt ? 'RECEIPT' : 'INVOICE', { x: 172, y: T(72), size: 33, font: PB, color: navy });
    page.drawRectangle({ x: 171.7, y: T(92.2), width: 630, height: 1.5, color: navy });
    page.drawRectangle({ x: 474, y: T(92.2), width: 327.7, height: 1.5, color: gold });

    // meta
    right(isReceipt ? 'Receipt No.' : 'Invoice No.', 691.5, 50);
    label(data.number || '', 700, 50, 9, F, rgb(0.2, 0.2, 0.28));
    right('Date', 691.5, 70);
    label(data.date || '', 700, 70, 9, F, rgb(0.2, 0.2, 0.28));

    // info box (rounded, hairline border)
    rounded(166.1, 107.8, 641.5, 128.4, 8, { borderColor: softGray, borderWidth: 1, color: white });
    const dashed = (x0, x1, yTop) => page.drawLine({ start: { x: x0, y: T(yTop) }, end: { x: x1, y: T(yTop) }, thickness: 0.6, color: creamLine, dashArray: [1.5, 2], lineCap: LineCapStyle.Round });
    if (isReceipt) {
      const L = [['Customer ID', data.customerId], ["Customer's Name", data.customerName], ['Invoice Ref. No.', data.invoiceRef]];
      const R = [['Relationship Mgr.', data.relationshipManager], ['Payment Method', data.paymentMethod]];
      L.forEach(([lab, val], i) => {
        const yTop = 147 + i * 28.3;
        label(lab, 196.7, yTop);
        label(val || '', 320, yTop, 9, F, navy);
        if (i < 2) dashed(196.7, 470, yTop + 10);
      });
      R.forEach(([lab, val], i) => {
        const yTop = 147 + i * 28.3;
        label(lab, 510.3, yTop);
        label(val || '', 618, yTop, 9, F, navy);
        if (i < 1) dashed(510.3, 790, yTop + 10);
      });
      page.drawRectangle({ x: 485.2, y: T(212.2), width: 0.8, height: 83.2, color: rgb(0.9333, 0.9333, 0.9333) });
    } else {
      const L = [['Customer ID', data.customerId], ["Customer's Name", data.customerName]];
      const b = data.bank || {};
      const R = [['Bank Name', b.name], ['Account Name', b.accountName], ['Account No.', b.accountNumber]];
      L.forEach(([lab, val], i) => {
        const yTop = 155 + i * 34;
        label(lab, 196.7, yTop);
        label(val || '', 320, yTop, 9, F, navy);
        if (i < 1) dashed(196.7, 470, yTop + 12);
      });
      R.forEach(([lab, val], i) => {
        const yTop = 147 + i * 28.3;
        label(lab, 510.3, yTop);
        label(val || '', 618, yTop, 9, F, navy);
        if (i < 2) dashed(510.3, 790, yTop + 10);
      });
      page.drawRectangle({ x: 485.2, y: T(212.2), width: 0.8, height: 83.2, color: rgb(0.9333, 0.9333, 0.9333) });
    }

    // description table
    rounded(172.5, 252, 628.5, 104.2, 6, { borderColor: softGray, borderWidth: 1, color: white });
    page.drawSvgPath('M 6 0 H 622.5 Q 628.5 0 628.5 6 V 29.2 H 0 V 6 Q 0 0 6 0 Z', { x: 172.5, y: T(252), color: navy });
    tracked('DESCRIPTION', 196.7, 271, 9, FB, white, 2.2);
    const taW = 'TOTAL AMOUNT'.split('').reduce((s, c) => s + FB.widthOfTextAtSize(c, 9) + 2.2, -2.2);
    tracked('TOTAL AMOUNT', 774.7 - taW, 271, 9, FB, gold, 2.2);
    const nRows = isReceipt ? 2 : 3;
    const bodyTop = 281.2, bodyH = 75;
    const rowH = bodyH / nRows;
    page.drawRectangle({ x: 621, y: T(356.2), width: 0.7, height: bodyH, color: creamLine });
    const maxLines = isReceipt ? 2 : 1;
    for (let i = 0; i < nRows; i++) {
      const rTop = bodyTop + i * rowH;
      const it = (data.items || [])[i];
      if (it && it.description) {
        const lines = wrap(F, it.description, 8.5, 615 - 190 - 8, maxLines);
        lines.forEach((ln, k) => page.drawText(ln, { x: 190, y: T(rTop + 15 + k * 11), size: 8.5, font: F, color: navy }));
      }
      if (it && it.amount) label(data.currencySymbol + ' ' + it.amount, 634, rTop + 15, 9, F, navy);
      if (i < nRows - 1) page.drawRectangle({ x: 172.5, y: T(rTop + rowH), width: 628.5, height: 0.7, color: creamLine });
    }

    // amount in words + total bar
    label('Amount in Words', 172, 386, 9.5);
    rounded(167.5, 391.2, 382.8, 46.1, 8, { color: cream, borderColor: rgb(0.88, 0.86, 0.8), borderWidth: 1 });
    const awLines = wrap(FB, data.amountInWords, 9, 360, 2);
    awLines.forEach((ln, k) => page.drawText(ln, { x: 180, y: T(409 + k * 12), size: 9, font: FB, color: navy }));
    rounded(564, 388.3, 246, 53.8, 8, { color: navy });
    label(isReceipt ? 'Total Paid' : 'Total Due', 589.9, 418.5, 10, FB, white);
    label(data.currencySymbol, 660, 419, 13, F, gold);
    right(data.total || '', 792, 419, 13, F, gold);

    // NB (receipt) — invoice keeps the space clean
    if (isReceipt) {
      label('NB:', 172, 466, 8.5);
      page.drawText('Please for the purpose of allocation, you must provide this receipt with a photocopy of the bank teller.', { x: 190, y: T(466), size: 8.5, font: F, color: nbGray });
      page.drawText('Thank you for doing business with us.', { x: 172, y: T(478), size: 8.5, font: F, color: nbGray });
    }

    await drawSignature(pdf, page, data, { x0: 591.7, x1: 801.7, lineY: T(516), labelY: T(532), labelFont: FB, labelColor: navy, italFont: F, ink: navy, gray: rgb(0.702, 0.702, 0.749), labelText: 'Authorized Signature', labelSize: 9, bold: true });

    // footer strip
    page.drawRectangle({ x: 132, y: T(560.2), width: 709.5, height: 0.7, color: rgb(0.9137, 0.9059, 0.8745) });
    page.drawText('Fountain Havens', { x: 172, y: T(578), size: 7.5, font: PM, color: footGray });
    const foot2 = 'Please retain for your records';
    const w2 = PM.widthOfTextAtSize(foot2, 7.5);
    page.drawText(foot2, { x: 801.5 - w2, y: T(578), size: 7.5, font: PM, color: footGray });
    const diamondX = 801.5 - w2 - 12;
    page.drawText('\u25C6', { x: diamondX, y: T(578), size: 7, font: F, color: gold });
    const foot1 = 'Thank you for your business';
    page.drawText(foot1, { x: diamondX - 5 - PM.widthOfTextAtSize(foot1, 7.5), y: T(578), size: 7.5, font: PM, color: footGray });

    return pdf.save();
  }

  // shared signature block
  async function drawSignature(pdf, page, data, s) {
    if (data.signatureImage && data.signatureImage.bytes && data.signatureImage.bytes.length) {
      const img = await (data.signatureImage.mime === 'image/png' ? pdf.embedPng(data.signatureImage.bytes) : pdf.embedJpg(data.signatureImage.bytes));
      const boxW = s.x1 - s.x0, boxH = 40;
      const sc = Math.min(boxW / img.width, boxH / img.height);
      const w = img.width * sc, h = img.height * sc;
      page.drawImage(img, { x: s.x0 + (boxW - w) / 2, y: s.lineY + 3, width: w, height: h });
    } else if (data.signatureName) {
      page.drawText(data.signatureName, { x: s.x0 + 4, y: s.lineY + 6, size: 13, font: s.italFont, color: s.ink });
    }
    page.drawLine({ start: { x: s.x0, y: s.lineY }, end: { x: s.x1, y: s.lineY }, thickness: 0.8, color: s.gray });
    const f = s.labelFont;
    page.drawText(s.labelText, { x: s.x1 - f.widthOfTextAtSize(s.labelText, s.labelSize), y: s.labelY, size: s.labelSize, font: f, color: s.labelColor });
  }

  return function generate(data) {
    return data.company === 'fountain' ? generateFountain(data) : generateForefront(data);
  };
}
if (typeof module !== 'undefined') module.exports = { createBillingGenerator };
