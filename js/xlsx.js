/* ==========================================================================
   Gym Fernando — Pure JS OpenXML (.xlsx) Generator
   Generates genuine multi-sheet Excel workbooks 100% offline with zero
   external dependencies. Compatible with Microsoft Excel, Google Sheets,
   and LibreOffice Calc.
   ========================================================================== */

(function (global) {
  'use strict';

  const GymApp = (global.GymApp = global.GymApp || {});

  // Precompute CRC-32 lookup table
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function utf8Bytes(str) {
    return new TextEncoder().encode(str);
  }

  function escapeXml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colLetter(index) {
    let n = index + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  /**
   * Builds an uncompressed ZIP archive (STORE method) from an array of
   * { name: string, data: Uint8Array } entries.
   */
  function buildZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    const now = new Date();
    const dosTime =
      ((now.getHours() & 0x1f) << 11) |
      ((now.getMinutes() & 0x3f) << 5) |
      ((now.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
      (((now.getMonth() + 1) & 0x0f) << 5) |
      (now.getDate() & 0x1f);

    for (const entry of entries) {
      const nameBytes = utf8Bytes(entry.name);
      const dataBytes = entry.data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header (30 bytes + name)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true);         // version needed
      lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
      lv.setUint16(8, 0, true);          // method 0 = STORE
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, dataBytes);

      // Central directory header (46 bytes + name)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + dataBytes.length;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const part of centralParts) centralSize += part.length;

    // End of central directory (22 bytes)
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralOffset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const result = new Uint8Array(totalLen);
    let pos = 0;
    for (const part of localParts) {
      result.set(part, pos);
      pos += part.length;
    }
    for (const part of centralParts) {
      result.set(part, pos);
      pos += part.length;
    }
    result.set(eocd, pos);
    return result;
  }

  /**
   * Builds worksheet XML.
   * Each cell can be a primitive (string/number) or { v: value, t?: 's'|'n', s?: styleId }
   * Style IDs:
   *  0 = default text
   *  1 = header (bold white on dark charcoal)
   *  2 = currency ($#,##0.00)
   *  3 = integer (#,##0)
   *  4 = bold total label
   *  5 = bold total currency
   */
  function buildSheetXml(sheet) {
    const colWidths = sheet.colWidths || [];
    let colsXml = '';
    if (colWidths.length > 0) {
      colsXml = '<cols>' +
        colWidths.map((w, i) =>
          `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
        ).join('') +
        '</cols>';
    }

    const rowsXml = sheet.rows.map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const isHeader = rIdx === 0;
      const cells = row.map((cell, cIdx) => {
        const ref = colLetter(cIdx) + rowNum;
        let val = cell;
        let style = isHeader ? 1 : 0;
        let type = null;

        if (cell !== null && typeof cell === 'object' && 'v' in cell) {
          val = cell.v;
          if (cell.s !== undefined) style = cell.s;
          if (cell.t) type = cell.t;
        }

        if (val === null || val === undefined || val === '') {
          return `<c r="${ref}" s="${style}"/>`;
        }

        const isNum = type === 'n' || (type !== 's' && typeof val === 'number' && Number.isFinite(val));
        if (isNum) {
          return `<c r="${ref}" s="${style}"><v>${val}</v></c>`;
        }

        return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
      }).join('');

      const heightAttr = isHeader ? ' ht="24" customHeight="1"' : '';
      return `<row r="${rowNum}"${heightAttr}>${cells}</row>`;
    }).join('');

    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      colsXml +
      '<sheetData>' + rowsXml + '</sheetData>' +
      '</worksheet>'
    );
  }

  /**
   * Generates a complete .xlsx Uint8Array from an array of sheets:
   * [{ name: 'Clientes', colWidths: [28, ...], rows: [[...], ...] }, ...]
   */
  function createWorkbookBytes(sheets) {
    const safeSheets = sheets.map((s, idx) => ({
      ...s,
      safeName: String(s.name || `Hoja${idx + 1}`).replace(/[\\/?*[\]:]/g, '').slice(0, 31)
    }));

    const contentTypes =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      safeSheets.map((_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      ).join('') +
      '</Types>';

    const rootRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    const workbookXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets>' +
      safeSheets.map((s, i) =>
        `<sheet name="${escapeXml(s.safeName)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
      ).join('') +
      '</sheets></workbook>';

    const workbookRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      safeSheets.map((_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      ).join('') +
      `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      '</Relationships>';

    const stylesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="2">' +
      '<numFmt numFmtId="164" formatCode="$#,##0.00"/>' +
      '<numFmt numFmtId="165" formatCode="#,##0"/>' +
      '</numFmts>' +
      '<fonts count="3">' +
      '<font><sz val="11"/><color rgb="FF17191E"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FF17191E"/><name val="Calibri"/></font>' +
      '</fonts>' +
      '<fills count="4">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF16181D"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF4F2ED"/><bgColor indexed="64"/></patternFill></fill>' +
      '</fills>' +
      '<borders count="2">' +
      '<border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border>' +
      '<left style="thin"><color rgb="FFE7E3DB"/></left>' +
      '<right style="thin"><color rgb="FFE7E3DB"/></right>' +
      '<top style="thin"><color rgb="FFE7E3DB"/></top>' +
      '<bottom style="thin"><color rgb="FFE7E3DB"/></bottom>' +
      '<diagonal/>' +
      '</border>' +
      '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="6">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"><alignment vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"><alignment vertical="center" horizontal="right"/></xf>' +
      '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"><alignment vertical="center" horizontal="right"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>' +
      '<xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"><alignment vertical="center" horizontal="right"/></xf>' +
      '</cellXfs>' +
      '</styleSheet>';

    const entries = [
      { name: '[Content_Types].xml', data: utf8Bytes(contentTypes) },
      { name: '_rels/.rels', data: utf8Bytes(rootRels) },
      { name: 'xl/workbook.xml', data: utf8Bytes(workbookXml) },
      { name: 'xl/_rels/workbook.xml.rels', data: utf8Bytes(workbookRels) },
      { name: 'xl/styles.xml', data: utf8Bytes(stylesXml) }
    ];

    safeSheets.forEach((sheet, idx) => {
      entries.push({
        name: `xl/worksheets/sheet${idx + 1}.xml`,
        data: utf8Bytes(buildSheetXml(sheet))
      });
    });

    return buildZip(entries);
  }

  /**
   * High-level Gym workbook exporter.
   */
  function buildGymWorkbookBlob(state, helpers) {
    const members = state.members || [];
    const payments = state.payments || [];
    const alertDays = (state.settings && state.settings.alertDays) || 7;

    // Sheet 1: Clientes
    const clientRows = [
      [
        'ID',
        'Nombre Completo',
        'Edad',
        'Fecha de Cumpleaños',
        'Teléfono',
        'Plan',
        'Estado',
        'Días Restantes',
        'Fecha Inscripción',
        'Fecha Vencimiento',
        'Mensualidad',
        'Saldo Pendiente',
        'Tiene Foto',
        'Notas'
      ]
    ];

    members.forEach((m) => {
      const days = helpers.daysRemaining(m.expirationDate);
      const status = days < 0 ? 'Vencido' : days <= alertDays ? 'Por vencer' : 'Activo';
      clientRows.push([
        m.id,
        m.fullName,
        { v: Number(m.age) || 0, t: 'n', s: 3 },
        m.birthDate || '',
        m.phone || '',
        m.planName || 'Mensualidad',
        status,
        { v: days, t: 'n', s: 3 },
        m.joinDate || '',
        m.expirationDate || '',
        { v: Number(m.monthlyFee) || 0, t: 'n', s: 2 },
        { v: Number(m.pendingBalance) || 0, t: 'n', s: 2 },
        m.photo ? 'Sí' : 'No',
        m.notes || ''
      ]);
    });

    // Sheet 2: Pagos
    const paymentRows = [
      [
        'ID Pago',
        'Fecha de Pago',
        'Cliente',
        'Concepto',
        'Meses',
        'Método',
        'Monto',
        'Nuevo Vencimiento',
        'Notas'
      ]
    ];

    const sortedPayments = [...payments].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    let totalPaymentsAmount = 0;
    sortedPayments.forEach((p) => {
      const amount = Number(p.amount) || 0;
      totalPaymentsAmount += amount;
      paymentRows.push([
        p.id,
        p.date || '',
        p.memberName || '',
        p.concept || 'Mensualidad',
        { v: Number(p.months) || 1, t: 'n', s: 3 },
        p.method || 'Efectivo',
        { v: amount, t: 'n', s: 2 },
        p.newExpirationDate || '',
        p.notes || ''
      ]);
    });
    paymentRows.push([
      { v: 'TOTAL', s: 4 },
      { v: '', s: 4 },
      { v: `${sortedPayments.length} pagos`, s: 4 },
      { v: '', s: 4 },
      { v: '', s: 4 },
      { v: '', s: 4 },
      { v: totalPaymentsAmount, t: 'n', s: 5 },
      { v: '', s: 4 },
      { v: '', s: 4 }
    ]);

    // Sheet 3: Ingresos Mensuales (aggregated across all years present)
    const monthNames = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    const monthlyMap = new Map();
    payments.forEach((p) => {
      if (!p.date || p.date.length < 7) return;
      const ym = p.date.slice(0, 7);
      const cur = monthlyMap.get(ym) || { ym, count: 0, total: 0, clients: new Set() };
      cur.count += 1;
      cur.total += Number(p.amount) || 0;
      if (p.memberId) cur.clients.add(p.memberId);
      monthlyMap.set(ym, cur);
    });

    const monthlyRows = [
      ['Año', 'Mes', 'Periodo', 'Cantidad de Pagos', 'Clientes Únicos', 'Ingresos del Mes']
    ];
    const sortedMonths = Array.from(monthlyMap.values()).sort((a, b) => b.ym.localeCompare(a.ym));
    let grandTotal = 0;
    let grandCount = 0;
    sortedMonths.forEach((entry) => {
      const [yStr, mStr] = entry.ym.split('-');
      const mIdx = Math.max(0, Math.min(11, parseInt(mStr, 10) - 1));
      grandTotal += entry.total;
      grandCount += entry.count;
      monthlyRows.push([
        { v: parseInt(yStr, 10), t: 'n', s: 3 },
        monthNames[mIdx],
        entry.ym,
        { v: entry.count, t: 'n', s: 3 },
        { v: entry.clients.size, t: 'n', s: 3 },
        { v: entry.total, t: 'n', s: 2 }
      ]);
    });
    monthlyRows.push([
      { v: 'TOTAL', s: 4 },
      { v: '', s: 4 },
      { v: '', s: 4 },
      { v: grandCount, t: 'n', s: 4 },
      { v: '', s: 4 },
      { v: grandTotal, t: 'n', s: 5 }
    ]);

    const bytes = createWorkbookBytes([
      {
        name: 'Clientes',
        colWidths: [14, 28, 8, 19, 16, 15, 14, 16, 16, 18, 14, 16, 12, 28],
        rows: clientRows
      },
      {
        name: 'Pagos',
        colWidths: [14, 15, 26, 20, 9, 15, 14, 18, 26],
        rows: paymentRows
      },
      {
        name: 'Ingresos Mensuales',
        colWidths: [10, 16, 12, 20, 18, 20],
        rows: monthlyRows
      }
    ]);

    return new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  GymApp.XLSX = {
    createWorkbookBytes,
    buildGymWorkbookBlob
  };
})(window);
