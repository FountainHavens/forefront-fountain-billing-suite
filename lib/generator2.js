/* Forefront + Fountain Havens document generator — environment-agnostic core.
   deps: { PDFDocument, rgb, LineCapStyle, fontkit }
   assets: { ffHeaderInvoice, ffHeaderReceipt, ffFooter, fhSidebar,
             fontReg, fontBold, fontItal, fontPopBold, fontPopMed } (Uint8Array) */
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

    const boxTop = 165, boxBot = isReceipt ? 300 : 234;
    page.drawRectangle({ x: ML, y: T(boxBot), width: MR - ML, height: boxBot - boxTop, color: boxBg, borderColor: lineGray, borderWidth: 0.6 });
    const dashed = (yTop) => page.drawLine({ start: { x: ML + 20, y: T(yTop) }, end: { x: MR - 20, y: T(yTop) }, thickness: 0.6, color: lineGray, dashArray: [1.5, 2], lineCap: LineCapStyle.Round });
    // name gets its own full-width line; auto-shrink for very long names
    const nameValueX = 218, nameMaxX = MR - 24;
    const drawName = (yTop) => {
      label("Customer's Name", ML + 20, yTop + 8);
      let sz = 9;
      const maxW = nameMaxX - nameValueX;
      while (sz > 6.5 && F.widthOfTextAtSize(data.customerName || '', sz) > maxW) sz -= 0.5;
      label(data.customerName || '', nameValueX, yTop + 8, sz, F, ink);
    };
    // ID + Code share one line -- receipt only; the invoice draws its own
    // version of this row below with a third field (Project Name) added in.
    const drawIdCode = (yTop) => {
      label('Customer ID', ML + 20, yTop + 8);
      label(data.customerId || '', 218, yTop + 8, 9, F, ink);
      label('Project Code', 460, yTop + 8);
      label(data.customerCode || '', 570, yTop + 8, 9, F, ink);
    };
    const shrinkToFit = (val, maxW) => {
      let sz = 9;
      while (sz > 6.5 && F.widthOfTextAtSize(val || '', sz) > maxW) sz -= 0.5;
      return sz;
    };
    if (isReceipt) {
      // four evenly spaced rows, each with breathing room
      const r0 = 180, gap = 27;
      drawName(r0); dashed(r0 + 19);
      drawIdCode(r0 + gap); dashed(r0 + gap + 19);
      const y2 = r0 + gap * 2;
      label('Invoice Reference No.', ML + 20, y2 + 8); label(data.invoiceRef || '', 218, y2 + 8, 9, F, ink);
      label('Relationship Manager', 460, y2 + 8); label(data.relationshipManager || '', 600, y2 + 8, 9, F, ink);
      dashed(y2 + 19);
      const y3 = r0 + gap * 3;
      label('Payment Method', ML + 20, y3 + 8); label(data.paymentMethod || '', 218, y3 + 8, 9, F, ink);
      // Project Name sits right under Relationship Manager, same right
      // column, so Payment Method/Project Name mirror Customer ID/Project
      // Code above them -- a complete 4x2 grid instead of a lopsided one.
      label('Project Name', 460, y3 + 8); label(data.projectName || '', 600, y3 + 8, 9, F, ink);
    } else {
      drawName(178); dashed(199);
      // Three fields on one line (Customer ID, Project Code, Project Name)
      // need tighter, deliberately measured column stops instead of
      // drawIdCode's two-field spacing -- a value column pulled right up
      // to its own label, and Project Name's value shrinking to fit
      // whatever room is left before the box's right edge.
      const yTop = 211;
      label('Customer ID:', ML + 20, yTop + 8);
      label(data.customerId || '', 150, yTop + 8, 9, F, ink);
      label('Project Code:', 260, yTop + 8);
      label(data.customerCode || '', 345, yTop + 8, 9, F, ink);
      label('Project Name:', 460, yTop + 8);
      const pnSz = shrinkToFit(data.projectName, MR - 20 - 545);
      label(data.projectName || '', 545, yTop + 8, pnSz, F, ink);
    }

    const thTop = (isReceipt ? 316 : 250), thBot = thTop + 22;
    page.drawRectangle({ x: ML, y: T(thBot), width: MR - ML, height: thBot - thTop, color: navy });
    page.drawText('DESCRIPTION', { x: ML + 14, y: T(thBot - 7), size: 8, font: FB, color: white });
    right('TOTAL AMOUNT', MR - 14, thBot - 7, 8, FB, white);
    const nRows = isReceipt ? 2 : 3;
    const tbH = isReceipt ? 76 : 90;
    const rowH = tbH / nRows;
    const tbBot = thBot + tbH;
    const divX = 645;
    page.drawRectangle({ x: ML, y: T(tbBot), width: MR - ML, height: tbH, color: white, borderColor: lineGray, borderWidth: 0.6 });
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

    const bandTop = isReceipt ? 414 : 376;
    label('Amount in Words', ML, bandTop + 12);
    page.drawRectangle({ x: 152, y: T(bandTop + 17), width: 400, height: 20, color: boxBg });
    const awLines = wrap(FB, data.amountInWords, 9, 388, 1);
    if (awLines[0]) page.drawText(awLines[0], { x: 158, y: T(bandTop + 11.5), size: 9, font: FB, color: ink });
    page.drawRectangle({ x: 580, y: T(bandTop + 22), width: MR - 580, height: 26, color: navy });
    page.drawText(isReceipt ? 'Total Paid' : 'Total Due', { x: 592, y: T(bandTop + 14.5), size: 11, font: FB, color: white });
    right(data.currencySymbol + ' ' + (data.total || ''), MR - 10, bandTop + 15, 12, F, white);

    if (!isReceipt) {
      const bdTop = 418, bdBot = 508;
      label('BANK DETAILS', ML + 2, bdTop, 9.5);
      page.drawRectangle({ x: ML, y: T(bdBot), width: 520 - ML, height: bdBot - (bdTop + 8), color: boxBg, borderColor: lineGray, borderWidth: 0.6 });
      const b = data.bank || {};
      const rows = [['Bank Name', b.name], ['Account Name', b.accountName], ['Account Number', b.accountNumber]];
      rows.forEach(([lab, val], i) => {
        const yTop = bdTop + 26 + i * 24;
        label(lab, ML + 18, yTop, 9.5);
        label(val || '', 185, yTop, 9.5, F, ink);
        if (i < rows.length - 1) page.drawLine({ start: { x: ML + 18, y: T(yTop + 11) }, end: { x: 520 - 18, y: T(yTop + 11) }, thickness: 0.6, color: lineGray, dashArray: [1.5, 2], lineCap: LineCapStyle.Round });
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
    const isReceipt = data.type === 'receipt';
    const W = 841.92, H = isReceipt ? 600 : 649;
    const navy = rgb(0.0392, 0.0392, 0.3216);
    const gold = rgb(0.7765, 0.5843, 0.1647);
    const cream = rgb(0.976, 0.968, 0.937);
    const creamLine = rgb(0.9333, 0.9255, 0.8941);
    const softGray = rgb(0.878, 0.878, 0.898);
    const nbGray = rgb(0.5412, 0.5412, 0.6);
    const footGray = rgb(0.4784, 0.4784, 0.5333);
    const white = rgb(1, 1, 1);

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
    // Website/phone/email/address were baked into the sidebar graphic as a
    // raster font (not Georgia/Gelasio like the rest of the document) --
    // the image was patched to blank that area out, and all four are
    // redrawn here as real text in the same Gelasio face, positioned/sized
    // from the source graphic's pixel geometry (550x2500 source, scaled to
    // this page's 132pt-wide, H-tall sidebar).
    const sbScale = H / 2500;
    const sbWhite = rgb(228 / 255, 228 / 255, 238 / 255);
    page.drawText('www.fountainhavens.com', { x: 31.2, y: T(1961 * sbScale), size: 30 * sbScale, font: F, color: sbWhite });
    page.drawText('0702 505 0011', { x: 31.4, y: T(2061 * sbScale), size: 30 * sbScale, font: F, color: sbWhite });
    page.drawText('info@fountainhavens.com', { x: 31.4, y: T(2161 * sbScale), size: 30 * sbScale, font: F, color: sbWhite });
    page.drawText('33A Adebisi Ogunniyi', { x: 31.4, y: T(2256 * sbScale), size: 30 * sbScale, font: F, color: sbWhite });
    page.drawText('Crescent, Lekki Phase 1', { x: 31.4, y: T(2296 * sbScale), size: 30 * sbScale, font: F, color: sbWhite });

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

    const dashed = (x0, x1, yTop) => page.drawLine({ start: { x: x0, y: T(yTop) }, end: { x: x1, y: T(yTop) }, thickness: 0.6, color: creamLine, dashArray: [1.5, 2], lineCap: LineCapStyle.Round });
    const fhNameShrink = (val, maxW) => { let sz = 9; while (sz > 6.5 && F.widthOfTextAtSize(val || '', sz) > maxW) sz -= 0.5; return sz; };

    if (!isReceipt) {
      // ===== APPROVED INVOICE LAYOUT (page H=649) =====
      // info box: simple stacked rows — Customer's Name, Customer ID, Project
      // Code. Each label gets a trailing colon so the value can sit right
      // up against it (closer than the old 320/580 gap) while still
      // reading as clearly demarcated -- the colon does the separating
      // instead of empty space.
      rounded(166.1, 107.8, 641.5, 101.5, 8, { borderColor: softGray, borderWidth: 1, color: white });
      const irows = [["Customer's Name", data.customerName], ['Customer ID', data.customerId], ['Project Code', data.customerCode]];
      irows.forEach(([lab, val], i) => {
        const y = 139 + i * 28.5;
        label(lab + ':', 196.7, y);
        const sz = lab === "Customer's Name" ? fhNameShrink(val, 807.6 - 300) : 9;
        label(val || '', 300, y, sz, F, navy);
        if (lab === 'Project Code') {
          label('Project Name:', 440, y);
          const pnSz = fhNameShrink(data.projectName, 807.6 - 545);
          label(data.projectName || '', 545, y, pnSz, F, navy);
        }
        if (i < irows.length - 1) dashed(196.7, 790, y + 11);
      });

      // description table
      rounded(172.5, 225.7, 628.5, 141.8, 6, { borderColor: softGray, borderWidth: 1, color: white });
      page.drawSvgPath('M 6 0 H 622.5 Q 628.5 0 628.5 6 V 29.3 H 0 V 6 Q 0 0 6 0 Z', { x: 172.5, y: T(225.7), color: navy });
      tracked('DESCRIPTION', 196.7, 244.7, 9, FB, white, 2.2);
      const taW = 'TOTAL AMOUNT'.split('').reduce((s, c) => s + FB.widthOfTextAtSize(c, 9) + 2.2, -2.2);
      tracked('TOTAL AMOUNT', 774.7 - taW, 244.7, 9, FB, gold, 2.2);
      const bodyTop = 264.5, rowH = 37.5, nRows = 3;
      page.drawRectangle({ x: 621, y: T(367.5), width: 0.7, height: 112.5, color: creamLine });
      for (let i = 0; i < nRows; i++) {
        const rTop = bodyTop + i * rowH;
        const it = (data.items || [])[i];
        if (it && it.description) {
          const lines = wrap(F, it.description, 8.5, 615 - 190 - 8, 2);
          lines.forEach((ln, k) => page.drawText(ln, { x: 190, y: T(rTop + 14 + k * 11), size: 8.5, font: F, color: navy }));
        }
        if (it && it.amount) label(data.currencySymbol + ' ' + it.amount, 634, rTop + 14, 9, F, navy);
        if (i < nRows - 1) page.drawRectangle({ x: 172.5, y: T(rTop + rowH), width: 628.5, height: 0.7, color: creamLine });
      }

      // amount in words + total bar
      // Total Due box narrowed (329.8 -> 239.8) and that width handed to the
      // Amount in Words box (300 -> 390) so long spelled-out amounts wrap
      // across more horizontal space instead of truncating -- same combined
      // footprint and gap, box positions shifted to match.
      label('Amount in Words', 172, 396, 9.5);
      rounded(167.5, 401.2, 390, 40, 8, { color: cream, borderColor: rgb(0.88, 0.86, 0.8), borderWidth: 1 });
      const awLines = wrap(FB, data.amountInWords, 9, 370, 2);
      awLines.forEach((ln, k) => page.drawText(ln, { x: 178, y: T(416 + k * 12), size: 8.5, font: FB, color: navy }));
      rounded(573.1, 379.7, 239.8, 67.2, 8, { color: navy });
      label('Total Due', 605.9, 417, 11, FB, white);
      label(data.currencySymbol, 690, 418, 13, F, gold);
      right(data.total || '', 800, 418, 13, F, gold);

      // separate BANK DETAILS card (bottom-left)
      rounded(172.5, 464, 420, 108, 8, { borderColor: softGray, borderWidth: 1, color: white });
      tracked('BANK DETAILS', 196.7, 483, 9, FB, gold, 1.8);
      const b = data.bank || {};
      const brows = [['Bank Name', b.name], ['Account Name', b.accountName], ['Account Number', b.accountNumber]];
      brows.forEach(([lab, val], i) => {
        const y = 507 + i * 24;
        label(lab, 196.7, y, 9);
        label(val || '', 360, y, 9, F, navy);
        if (i < brows.length - 1) dashed(196.7, 570, y + 11);
      });

      await drawSignature(pdf, page, data, { x0: 625, x1: 801.7, lineY: T(534), labelY: T(550), labelFont: FB, labelColor: navy, italFont: F, ink: navy, gray: rgb(0.702, 0.702, 0.749), labelText: 'Authorized Signature', labelSize: 9, bold: true });

      // footer strip
      page.drawRectangle({ x: 132, y: T(608.7), width: 709.5, height: 0.7, color: rgb(0.9137, 0.9059, 0.8745) });
      page.drawText('Fountain Havens', { x: 172, y: T(624), size: 7.5, font: PM, color: footGray });
      const foot2 = 'Please retain for your records', w2 = PM.widthOfTextAtSize(foot2, 7.5);
      page.drawText(foot2, { x: 801.5 - w2, y: T(624), size: 7.5, font: PM, color: footGray });
      const dX = 801.5 - w2 - 12;
      page.drawText('\u25C6', { x: dX, y: T(624), size: 7, font: F, color: gold });
      const foot1 = 'Thank you for your business';
      page.drawText(foot1, { x: dX - 5 - PM.widthOfTextAtSize(foot1, 7.5), y: T(624), size: 7.5, font: PM, color: footGray });
      return pdf.save();
    }

    // ===== RECEIPT LAYOUT (approved, unchanged, H=600) =====
    // info box (rounded, hairline border)
    rounded(166.1, 107.8, 641.5, 128.4, 8, { borderColor: softGray, borderWidth: 1, color: white });
    // customer name spans the full box width on its own line; auto-shrink if very long
    const fhName = (yTop) => {
      label("Customer's Name", 196.7, yTop);
      const sz = fhNameShrink(data.customerName, 790 - 320);
      label(data.customerName || '', 320, yTop, sz, F, navy);
    };
    {
      fhName(147); dashed(196.7, 790, 157);
      // divider only spans the gridded rows below the name
      page.drawRectangle({ x: 485.2, y: T(212.2), width: 0.8, height: 46, color: rgb(0.9333, 0.9333, 0.9333) });
      const Lrows = [['Customer ID', data.customerId], ['Project Code', data.customerCode], ['Invoice Ref. No.', data.invoiceRef]];
      // Project Name sits under Payment Method -- keeps both columns the
      // same 3-row height instead of leaving the right one shorter.
      const Rrows = [['Relationship Mgr.', data.relationshipManager], ['Payment Method', data.paymentMethod], ['Project Name', data.projectName]];
      Lrows.forEach(([lab, val], i) => { const y = 173 + i * 20.5; label(lab, 196.7, y); label(val || '', 320, y, 9, F, navy); if (i < Lrows.length - 1) dashed(196.7, 470, y + 8); });
      Rrows.forEach(([lab, val], i) => { const y = 173 + i * 20.5; label(lab, 510.3, y); label(val || '', 618, y, 9, F, navy); if (i < Rrows.length - 1) dashed(510.3, 790, y + 8); });
    }

    // description table
    rounded(172.5, 252, 628.5, 104.2, 6, { borderColor: softGray, borderWidth: 1, color: white });
    page.drawSvgPath('M 6 0 H 622.5 Q 628.5 0 628.5 6 V 29.2 H 0 V 6 Q 0 0 6 0 Z', { x: 172.5, y: T(252), color: navy });
    tracked('DESCRIPTION', 196.7, 271, 9, FB, white, 2.2);
    const taW = 'TOTAL AMOUNT'.split('').reduce((s, c) => s + FB.widthOfTextAtSize(c, 9) + 2.2, -2.2);
    tracked('TOTAL AMOUNT', 774.7 - taW, 271, 9, FB, gold, 2.2);
    const nRows = 2;
    const bodyTop = 281.2, bodyH = 75;
    const rowH = bodyH / nRows;
    page.drawRectangle({ x: 621, y: T(356.2), width: 0.7, height: bodyH, color: creamLine });
    for (let i = 0; i < nRows; i++) {
      const rTop = bodyTop + i * rowH;
      const it = (data.items || [])[i];
      if (it && it.description) {
        const lines = wrap(F, it.description, 8.5, 615 - 190 - 8, 2);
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
    label('Total Paid', 589.9, 418.5, 10, FB, white);
    label(data.currencySymbol, 660, 419, 13, F, gold);
    right(data.total || '', 792, 419, 13, F, gold);

    // NB
    label('NB:', 172, 466, 8.5);
    page.drawText('Please for the purpose of allocation, you must provide this receipt with a photocopy of the bank teller.', { x: 190, y: T(466), size: 8.5, font: F, color: nbGray });
    page.drawText('Thank you for doing business with us.', { x: 172, y: T(478), size: 8.5, font: F, color: nbGray });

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

  // =========================================================
  // MAYVEES FACILITY MANAGEMENT COMPANY (clean seal-logo letterhead)
  // Rebuilt from the client's real reference PDFs (mvi1.pdf/mvr1.pdf) --
  // exact colors/positions/fonts extracted via PyMuPDF text+drawing
  // introspection, not eyeballed. The reference used "Georgia" web font;
  // this reuses the same embedded serif faces as the other two companies
  // (proven to already carry the ₦ glyph) rather than sourcing a new
  // font file.
  // =========================================================
  async function generateMayvees(data) {
    const W = 841.92, H = 595.92;
    const isReceipt = data.type === 'receipt';

    const deep = rgb(46 / 255, 14 / 255, 92 / 255);
    const accent = rgb(110 / 255, 25 / 255, 235 / 255);
    const labelGray = rgb(160 / 255, 155 / 255, 176 / 255);
    const bodyGray = rgb(90 / 255, 86 / 255, 112 / 255);
    const darkText = rgb(42 / 255, 39 / 255, 64 / 255);
    const lightLine = rgb(238 / 255, 236 / 255, 244 / 255);
    const boxBorder = rgb(232 / 255, 228 / 255, 242 / 255);
    const boxBg = rgb(247 / 255, 246 / 255, 251 / 255);
    const subtotalValue = rgb(201 / 255, 166 / 255, 255 / 255);
    const subtotalLabel = rgb(193 / 255, 182 / 255, 218 / 255);
    const white = rgb(1, 1, 1);

    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const F = await pdf.embedFont(assets.fontReg, { subset: true });
    const FB = await pdf.embedFont(assets.fontBold, { subset: true });
    const FI = await pdf.embedFont(assets.fontItal, { subset: true });
    const logo = await pdf.embedPng(assets.mvLogo);
    const page = pdf.addPage([W, H]);
    const T = (yTop) => H - yTop;

    const label = (t, x, yTop, size = 9, font = F, color = labelGray) => page.drawText(t, { x, y: T(yTop), size, font, color });
    const right = (t, xR, yTop, size = 9, font = FB, color = deep) => page.drawText(t, { x: xR - font.widthOfTextAtSize(t, size), y: T(yTop), size, font, color });
    const center = (t, xC, yTop, size = 9, font = FB, color = darkText) => page.drawText(t, { x: xC - font.widthOfTextAtSize(t, size) / 2, y: T(yTop), size, font, color });
    // The reference's small-caps tracked labels turned out to be literal
    // space-joined characters (single space within a word, double
    // between words), not CSS letter-spacing -- confirmed against the
    // source PDF's actual text content, so this reproduces it exactly.
    const spaceOut = (t) => String(t || '').split(' ').map((w) => w.split('').join(' ')).join('  ');
    // "Invisible grid line": each meta row has one shared reference y
    // (the label's yTop). The label and value use different sizes on
    // purpose (small tracked caps vs a larger prominent value), so lining
    // up their raw baselines makes the row look crooked -- what needs to
    // line up is their optical *centers*. CAP_CENTER is capHeight / 2 /
    // unitsPerEm, measured directly from the embedded fontReg.ttf
    // (capHeight 1419, unitsPerEm 2048) -- centering on cap-height (not
    // full ascent/descent) is correct here since both the tracked-caps
    // labels and the mostly-numeral values have few/no descenders.
    const CAP_CENTER = 1419 / 2048 / 2;
    const valueYTop = (labelYTop, labelSize, valueSize) => labelYTop + CAP_CENTER * (valueSize - labelSize);

    const ML = 48, MR = 793.5;

    // header: logo + wordmark, title, thin deep rule
    const logoAspect = logo.height / logo.width;
    const logoW = 58, logoH = logoW * logoAspect;
    page.drawImage(logo, { x: ML, y: T(32 + logoH), width: logoW, height: logoH });
    page.drawText('Mayvees', { x: 117, y: T(64), size: 15, font: FB, color: deep });
    page.drawText(spaceOut('FACILITY MANAGEMENT COMPANY'), { x: 117, y: T(77.4), size: 7.5, font: F, color: accent });

    const title = isReceipt ? 'Receipt' : 'Invoice';
    right(title, MR, isReceipt ? 80.4 : 73.7, 31.5, FB, deep);
    if (!isReceipt) {
      right(spaceOut(data.number || ''), MR, 85.8, 8.2, F, accent);
    }

    page.drawRectangle({ x: ML, y: T(108), width: MR - ML, height: 1.5, color: deep });

    // Bill To -- Name / Project / Address / Phone, matching the approved
    // design exactly except for the Project line, which is this app's own
    // addition. It's driven entirely by the unit's own project_name, so a
    // new Mayvees project automatically shows up here with no code change --
    // nothing to update when one gets added later. Project/address/phone
    // each only take a line when present, so the stack never leaves a gap
    // where a missing one would have been.
    label(spaceOut('BILL TO'), ML, 132, 6.8);
    page.drawText(data.customerName || '', { x: ML, y: T(151.1), size: 12, font: FB, color: deep });
    let billToY = 167.8;
    if (data.projectName) {
      page.drawText(data.projectName, { x: ML, y: T(billToY), size: 9.4, font: FB, color: accent });
      billToY += 15.8;
    }
    if (data.customerAddress) {
      page.drawText(data.customerAddress, { x: ML, y: T(billToY), size: 9.4, font: F, color: bodyGray });
      billToY += 15.8;
    }
    if (data.customerPhone) {
      page.drawText(data.customerPhone, { x: ML, y: T(billToY), size: 9.4, font: F, color: bodyGray });
      billToY += 15.8;
    }

    // right-side meta block -- differs by doc type, matching the reference exactly
    if (isReceipt) {
      const rows = [
        ['RECEIPT NUMBER', data.number || ''],
        ['DATE', data.date || ''],
        ['PAYMENT METHOD', data.paymentMethod || ''],
        ['INVOICE REFERENCE', data.invoiceRef || ''],
      ];
      rows.forEach(([lab, val], i) => {
        const yTop = 133.5 + i * 18;
        label(spaceOut(lab), 602.4, yTop, 6.8);
        right(val, MR, valueYTop(yTop, 6.8, 9.8), 9.8, F, deep);
      });
    } else {
      // DATE / DUE DATE / UNIT NUMBER, matching the approved design exactly.
      // Billing Period is an additional row shown only when set -- covers
      // "what period this covers" alongside "when it's due", not a
      // replacement for either.
      const rows = [
        ['DATE', data.date || ''],
        ['DUE DATE', data.dueDate || ''],
        ['UNIT NUMBER', data.customerCode || ''],
      ];
      if (data.billingPeriod) rows.push(['BILLING PERIOD', data.billingPeriod]);
      rows.forEach(([lab, val], i) => {
        const yTop = 133.5 + i * 18;
        // "BILLING PERIOD" is the widest label in this block (and not part
        // of the approved reference at all -- it's this app's own addition),
        // so it gets a slightly smaller size to clear the value column.
        const labelSize = lab === 'BILLING PERIOD' ? 5.8 : 6.8;
        label(spaceOut(lab), 629.2, yTop, labelSize);
        right(val, MR, valueYTop(yTop, labelSize, 9.8), 9.8, F, deep);
      });
    }

    // table -- real Quantity/Price columns alongside Description/Total,
    // matching the approved design exactly. Quantity is center-aligned,
    // Price and Total right-aligned (confirmed against the reference's own
    // text positions).
    const QTY_CENTER = 516.3, PRICE_RIGHT = 663, TOTAL_RIGHT = 783;
    const theadBottom = 214.5;
    label(spaceOut('DESCRIPTION'), 58.5, theadBottom, 6.8);
    center(spaceOut('QUANTITY'), QTY_CENTER, theadBottom, 6.8, F, labelGray);
    right(spaceOut('PRICE'), PRICE_RIGHT, theadBottom, 6.8, F, labelGray);
    right(spaceOut('TOTAL'), TOTAL_RIGHT, theadBottom, 6.8, F, labelGray);
    page.drawRectangle({ x: ML, y: T(theadBottom + 6.75), width: MR - ML, height: 0.75, color: deep });

    const rowH = 27;
    const nRows = 4;
    const rowsTop = theadBottom + 6.75;
    for (let i = 0; i < nRows; i++) {
      const rTop = rowsTop + i * rowH;
      const it = (data.items || [])[i];
      if (it && it.description) {
        const lines = wrap(F, it.description, 9.4, 480 - 58.5 - 10, 1);
        if (lines[0]) page.drawText(lines[0], { x: 58.5, y: T(rTop + 22.8), size: 9.4, font: F, color: darkText });
      }
      if (it && it.quantity != null) center(String(it.quantity), QTY_CENTER, rTop + 22.8, 9.4, F, darkText);
      if (it && it.unitPrice) right((data.currencySymbol || '') + it.unitPrice, PRICE_RIGHT, rTop + 22.8, 9.4, F, darkText);
      if (it && it.amount) right((data.currencySymbol || '') + it.amount, TOTAL_RIGHT, rTop + 22.8, 9.4, FB, deep);
      if (i < nRows - 1) page.drawRectangle({ x: ML, y: T(rTop + rowH), width: MR - ML, height: 0.75, color: lightLine });
    }
    const tableBottom = rowsTop + rowH * nRows;

    // amount in words + subtotal bar -- positioned relative to the table
    // bottom so it holds together regardless of how many rows rendered
    const bandTop = tableBottom + 22;
    label(spaceOut('TOTAL IN WORDS'), 59.2, bandTop, 6.8);
    page.drawRectangle({
      x: 48.375, y: T(bandTop + 34.5), width: 426.75, height: 42,
      borderColor: boxBorder, borderWidth: 0.75, color: white,
    });
    const awLines = wrap(FI, data.amountInWords, 10.9, 400, 1);
    if (awLines[0]) page.drawText(awLines[0], { x: 59.2, y: T(bandTop + 25.3), size: 10.9, font: FI, color: deep });

    page.drawRectangle({ x: 493.5, y: T(bandTop + 34.5), width: MR - 493.5, height: 34.5, color: deep });
    label(spaceOut('SUBTOTAL'), 504, bandTop + 19, 6.8, F, subtotalLabel);
    right((data.currencySymbol || '') + (data.total || ''), MR - 10.5, bandTop + 20.4, 18, FB, subtotalValue);

    if (!isReceipt) {
      page.drawRectangle({ x: ML, y: T(bandTop + 51.75), width: MR - ML, height: 0.75, color: lightLine });
      const b = data.bank || {};
      const bankRows = [['BANK NAME', b.name], ['ACCOUNT NAME', b.accountName], ['ACCOUNT NUMBER', b.accountNumber]];
      // Boxed, shaded card -- matching Forefront's bordered/tinted BANK
      // DETAILS block instead of sitting as bare text on the page. Sized to
      // the actual content (not the full page width) so it ends just past
      // whichever label/value is longest, with a sensible floor for short
      // values.
      const boxLeft = ML, boxPad = 14, valueX = 159.7;
      const contentRight = Math.max(
        ...bankRows.map(([lab, val]) =>
          Math.max(boxLeft + boxPad + F.widthOfTextAtSize(spaceOut(lab), 6.8), valueX + F.widthOfTextAtSize(val || '', 9.4))
        )
      );
      const boxRight = Math.max(contentRight + boxPad, boxLeft + 220);
      const boxTop = bandTop + 60.75, boxBot = bandTop + 123.75;
      page.drawRectangle({ x: boxLeft, y: T(boxBot), width: boxRight - boxLeft, height: boxBot - boxTop, color: boxBg, borderColor: boxBorder, borderWidth: 0.75 });
      bankRows.forEach(([lab, val], i) => {
        // Pushed down an extra row-height so it doesn't sit right under
        // the divider line above it.
        const yTop = bandTop + 64.35 + 15 + i * 15;
        label(spaceOut(lab), boxLeft + boxPad, yTop, 6.8);
        page.drawText(val || '', { x: valueX, y: T(yTop - 2.4), size: 9.4, font: F, color: deep });
      });
    } else {
      label(spaceOut('NB'), ML, bandTop + 69, 6.8);
      const nbLines = wrap(F, 'For proper allocation of payment, kindly provide this receipt together with a photocopy of the corresponding bank teller or proof of payment.', 9, 509, 2);
      nbLines.forEach((ln, i) => page.drawText(ln, { x: 76.5, y: T(bandTop + 67 + i * 15), size: 9, font: F, color: bodyGray }));
      page.drawText('Thank you for doing business with us.', { x: 76.5, y: T(bandTop + 100.5), size: 9, font: F, color: deep });
    }

    // signature -- the line sits mid-block with the caption below it (like
    // the shared drawSignature() helper used by the other two companies),
    // but the signature itself -- typed name or uploaded image -- renders
    // just above the line, the way an actual signature sits on the line
    // it's signed on. A typed name used to render below the caption,
    // detached from the line entirely; fixed to mirror the image case,
    // which already sat 3pt above the line.
    const sigX0 = 643.5, sigX1 = MR, sigLineY = 500.25;
    const sigCenter = (sigX0 + sigX1) / 2;
    if (data.signatureImage && data.signatureImage.bytes && data.signatureImage.bytes.length) {
      const img = await (data.signatureImage.mime === 'image/png' ? pdf.embedPng(data.signatureImage.bytes) : pdf.embedJpg(data.signatureImage.bytes));
      const boxW = sigX1 - sigX0, boxH = 36;
      const sc = Math.min(boxW / img.width, boxH / img.height);
      const w = img.width * sc, h = img.height * sc;
      page.drawImage(img, { x: sigX0 + (boxW - w) / 2, y: T(sigLineY) + 3, width: w, height: h });
    } else if (data.signatureName) {
      center(data.signatureName, sigCenter, sigLineY - 3, 9.4, FB, deep);
    }
    page.drawRectangle({ x: sigX0, y: T(sigLineY + 0.75), width: sigX1 - sigX0, height: 0.75, color: rgb(207 / 255, 202 / 255, 218 / 255) });
    const sigLabel = spaceOut('AUTHORIZED SIGNATURE');
    center(sigLabel, sigCenter, 513.9, 7.5, F, labelGray);

    // footer
    page.drawRectangle({ x: ML, y: T(532.5), width: MR - ML, height: 0.75, color: boxBorder });
    page.drawText('Mayvees Facility Management Company', { x: ML, y: T(554.6), size: 8.6, font: FB, color: deep });
    page.drawText('37b Landbridge Avenue, Oniru, Victoria Island, Lagos', { x: ML, y: T(570.3), size: 8.2, font: F, color: bodyGray });
    right('02014541480  ·  +234 805 581 6370', MR, 556.8, 8.2, F, labelGray);
    right('mayveesfmcl@gmail.com', MR, 570.3, 8.2, F, accent);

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
    const labelW = f.widthOfTextAtSize(s.labelText, s.labelSize);
    page.drawText(s.labelText, { x: s.x0 + (s.x1 - s.x0 - labelW) / 2, y: s.labelY, size: s.labelSize, font: f, color: s.labelColor });
  }

  return function generate(data) {
    if (data.company === 'fountain') return generateFountain(data);
    if (data.company === 'mayvees') return generateMayvees(data);
    return generateForefront(data);
  };
}
if (typeof module !== 'undefined') module.exports = { createBillingGenerator };
