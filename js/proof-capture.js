/**
 * ============================================================================
 * BỘ CHỤP ẢNH "KẾT QUẢ THỰC HÀNH CỦA HỌC SINH" (PNG BASE64 LƯU GOOGLE DRIVE)
 * - Vẽ trực tiếp bằng HTML5 Canvas 2D: nhanh, chạy được trên máy yếu và không
 *   cần tải thư viện ngoài. Cùng một dữ liệu luôn vẽ ra cùng một ảnh, nên khi
 *   gửi lại chỉ cần lưu dữ liệu bài làm chứ không phải lưu cả ảnh.
 * ============================================================================
 */

(function () {
  const SECTION_NAMES = {
    p1_home: 'PHẦN 1 — HÀNG PHÍM CƠ SỞ',
    p1_top: 'PHẦN 1 — HÀNG PHÍM TRÊN',
    p1_bottom: 'PHẦN 1 — HÀNG PHÍM DƯỚI',
    p2_passage: 'PHẦN 2 — BÀI GÕ VĂN BẢN NGẮN'
  };

  const STATUS_CODES = { c: true, w: true, u: true };

  /** Gọn hóa chi tiết bài gõ: mỗi phần gồm [mã phần, nội dung đề, chuỗi trạng thái c/w/u]. */
  function encodeCharDetails(records) {
    const sections = [];
    (records || []).forEach(function (r) {
      let last = sections[sections.length - 1];
      if (!last || last[0] !== r.sectionId) {
        last = [r.sectionId, '', ''];
        sections.push(last);
      }
      last[1] += r.target;
      last[2] += r.hadError ? 'w' : (r.completed ? 'c' : 'u');
    });
    return { v: 2, s: sections };
  }

  /** Đọc được cả định dạng gọn mới và định dạng mảng của các bài đã lưu trước đây. */
  function decodeCharDetails(details) {
    if (Array.isArray(details)) return details;
    const out = [];
    ((details && details.s) || []).forEach(function (sec) {
      Array.from(sec[1]).forEach(function (ch, i) {
        const st = sec[2].charAt(i);
        out.push({ p: sec[0], t: ch, s: STATUS_CODES[st] ? st : 'u' });
      });
    });
    return out;
  }

  function renderNativeCanvasProof(data) {
    const W = 1100;
    const pad = 36;
    const fontSans = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
    const fontMono = '"JetBrains Mono", Consolas, monospace';

    const rawChars = decodeCharDetails(data.charDetails);
    const charW = 14;
    const maxContentWidth = W - pad * 2 - 36;
    const maxCharsPerLine = Math.max(20, Math.floor(maxContentWidth / charW));

    // Tách các ký tự theo từng phần (p1_home, p1_top, p1_bottom, p2_passage)
    const groupedOrder = [];
    const groupedMap = {};
    rawChars.forEach(function (item) {
      const secKey = item.p || 'p2_passage';
      if (!groupedMap[secKey]) {
        groupedMap[secKey] = [];
        groupedOrder.push(secKey);
      }
      const ch = item.t !== undefined ? item.t : item.target;
      const st = item.s !== undefined ? item.s : (item.status === 'correct' ? 'c' : (item.status === 'wrong' ? 'w' : 'u'));
      groupedMap[secKey].push({ ch: ch, st: st });
    });

    const renderedSections = groupedOrder.map(function (secKey) {
      const list = groupedMap[secKey];
      const wordChunks = [];
      let curChunk = [];
      list.forEach(function (c) {
        curChunk.push(c);
        if (c.ch === ' ') {
          wordChunks.push(curChunk);
          curChunk = [];
        }
      });
      if (curChunk.length > 0) wordChunks.push(curChunk);

      const lines = [[]];
      wordChunks.forEach(function (chunk) {
        const curLine = lines[lines.length - 1];
        if (curLine.length + chunk.length > maxCharsPerLine && curLine.length > 0) {
          lines.push(chunk.slice());
        } else {
          chunk.forEach(function (c) { curLine.push(c); });
        }
      });

      return {
        title: SECTION_NAMES[secKey] || secKey,
        lines: lines
      };
    });

    let totalRowsHeight = 52;
    renderedSections.forEach(function (sec) {
      totalRowsHeight += 24 + sec.lines.length * 29 + 10;
    });
    const evidenceBoxHeight = Math.max(110, totalRowsHeight);
    const H = 430 + evidenceBoxHeight;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    // Banner tiêu đề: KẾT QUẢ THỰC HÀNH CỦA HỌC SINH
    const grad = ctx.createLinearGradient(0, 0, W, 118);
    grad.addColorStop(0, '#1e3a8a');
    grad.addColorStop(1, '#2563eb');
    ctx.fillStyle = grad;
    ctx.fillRect(4, 4, W - 8, 118);

    ctx.fillStyle = '#bfdbfe';
    ctx.font = '700 13px ' + fontSans;
    ctx.fillText(String(data.schoolName || 'PHÒNG THỰC HÀNH TIN HỌC').toUpperCase(), pad, 34, W - pad * 3 - 195);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 25px ' + fontSans;
    ctx.fillText('KẾT QUẢ THỰC HÀNH CỦA HỌC SINH', pad, 68);

    ctx.fillStyle = '#dbeafe';
    ctx.font = '500 16px ' + fontSans;
    ctx.fillText(String(data.examTitle || 'Kiểm tra thực hành Kỹ năng Gõ bàn phím 10 ngón'), pad, 98, W - pad * 3 - 195);

    // Huy hiệu Điểm Đạt Được
    const sealW = 195;
    const sealH = 86;
    const sealX = W - pad - sealW;
    const sealY = 20;
    roundRect(ctx, sealX, sealY, sealW, sealH, 12, '#ffffff', null);

    ctx.fillStyle = '#64748b';
    ctx.font = '700 12px ' + fontSans;
    ctx.textAlign = 'center';
    ctx.fillText('ĐIỂM ĐẠT ĐƯỢC', sealX + sealW / 2, sealY + 24);

    ctx.fillStyle = '#dc2626';
    ctx.font = '800 32px ' + fontMono;
    ctx.fillText(formatScore(data.score) + ' / ' + data.maxScore, sealX + sealW / 2, sealY + 64);
    ctx.textAlign = 'left';

    // Thông tin Học sinh
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(4, 122, W - 8, 68);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(4, 190);
    ctx.lineTo(W - 4, 190);
    ctx.stroke();

    const metaCols = [
      ['Họ và tên Học sinh:', data.studentName || '--'],
      ['Lớp học:', data.className || '--'],
      ['Thời điểm nộp bài:', data.timestampFormatted || '--'],
      ['Thời gian hoàn thành:', data.durationFormatted || '--']
    ];
    const colW = (W - pad * 2) / 4;
    metaCols.forEach(function (m, idx) {
      const x = pad + idx * colW;
      ctx.fillStyle = '#64748b';
      ctx.font = '500 13px ' + fontSans;
      ctx.fillText(m[0], x, 148);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 16px ' + fontSans;
      ctx.fillText(String(m[1]), x, 173, colW - 12);
    });

    const totalChars = Number(data.totalChars) || 0;
    const correctChars = Number(data.correctChars) || 0;
    const wrongChars = Number(data.wrongChars) || 0;
    const untypedChars = Number(data.untypedChars) || 0;
    const totalFailed = wrongChars + untypedChars;
    const penaltyPerChar = data.penaltyPerChar !== undefined
      ? Number(data.penaltyPerChar)
      : (Number((window.TYPING_EXAM_CONFIG || {}).ERROR_PENALTY_PER_CHAR) || 0.1);
    const rawDeduction = data.rawDeduction !== undefined
      ? Number(data.rawDeduction)
      : Math.round(totalFailed * penaltyPerChar * 100) / 100;
    const wpm = Number(data.wpm) || Math.round((Number(data.cpm) || 0) / 5);

    const errSummaryVal = totalFailed === 0
      ? '0 lỗi'
      : (wrongChars > 0 && untypedChars > 0
          ? (wrongChars + ' sai + ' + untypedChars + ' trống')
          : (wrongChars > 0 ? (wrongChars + ' lỗi') : (untypedChars + ' trống')));

    const penaltyDisplayVal = data.floorApplied
      ? ('Sàn ' + formatScore(data.score) + 'đ')
      : (totalFailed === 0
          ? '-0đ (100%)'
          : ('-' + formatScore(rawDeduction) + 'đ (' + totalFailed + '×' + formatScore(penaltyPerChar) + ')'));

    const stats = [
      { label: 'Tổng ký tự (2 phần)', val: totalChars + ' ký tự', bg: '#f8fafc', border: '#cbd5e1', color: '#0f172a' },
      { label: 'Ký tự đúng (0 lỗi)', val: correctChars + ' ký tự', bg: '#f0fdf4', border: '#86efac', color: '#15803d' },
      { label: 'Lỗi sai / Chưa gõ', val: errSummaryVal, bg: '#fef2f2', border: '#fca5a5', color: '#b91c1c' },
      { label: 'Trừ lỗi / Điểm sàn', val: penaltyDisplayVal, bg: '#fffbeb', border: '#fcd34d', color: '#b45309' },
      { label: 'Tốc độ (Tham khảo)', val: wpm + ' WPM', bg: '#eff6ff', border: '#93c5fd', color: '#1d4ed8' }
    ];

    const boxGap = 12;
    const boxW = (W - pad * 2 - boxGap * 4) / 5;
    const boxY = 208;
    stats.forEach(function (st, idx) {
      const bx = pad + idx * (boxW + boxGap);
      roundRect(ctx, bx, boxY, boxW, 76, 10, st.bg, st.border);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#475569';
      ctx.font = '600 13px ' + fontSans;
      ctx.fillText(st.label, bx + boxW / 2, boxY + 26);
      ctx.fillStyle = st.color;
      ctx.font = (String(st.val).length > 15 ? '800 15px ' : '800 17.5px ') + fontMono;
      ctx.fillText(st.val, bx + boxW / 2, boxY + 56, boxW - 12);
    });
    ctx.textAlign = 'left';

    roundRect(ctx, pad, 298, W - pad * 2, 36, 6, '#eff6ff', '#bfdbfe');
    ctx.fillStyle = '#1e3a8a';
    const explainStr = String(
      data.formulaExplain ||
      'Không miễn lỗi; mỗi ký tự sai/trống trừ ' + formatScore(penaltyPerChar) + 'đ; làm tròn xuống 0.5; gõ >= 30% đề giữ sàn 1.5đ.'
    );
    ctx.font = (explainStr.length > 125 ? '600 11.5px ' : '600 12.5px ') + fontSans;
    ctx.fillText(explainStr, pad + 14, 321, W - pad * 2 - 28);

    // Khung chi tiết từng ký tự của 2 phần
    const evY = 348;
    roundRect(ctx, pad, evY, W - pad * 2, evidenceBoxHeight, 10, '#ffffff', '#cbd5e1');
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(pad + 1, evY + 1, W - pad * 2 - 2, 36);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 13px ' + fontSans;
    ctx.fillText('CHI TIẾT KẾT QUẢ THỰC HÀNH CỦA HỌC SINH (Xanh: Đúng ngay | Đỏ: Đã gõ sai 1 lỗi | Xám: Chưa gõ)', pad + 14, evY + 24);

    let cursorY = evY + 56;
    renderedSections.forEach(function (sec) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1e3a8a';
      ctx.font = '700 12px ' + fontSans;
      ctx.fillText(sec.title, pad + 18, cursorY);
      cursorY += 22;

      ctx.font = '700 15.5px ' + fontMono;
      ctx.textAlign = 'center';
      sec.lines.forEach(function (line) {
        let curX = pad + 18;
        line.forEach(function (cell) {
          let bg = '#f1f5f9';
          let fg = '#94a3b8';
          if (cell.st === 'c') {
            bg = '#dcfce7';
            fg = '#15803d';
          } else if (cell.st === 'w') {
            bg = '#ef4444';
            fg = '#ffffff';
          }
          roundRect(ctx, curX, cursorY - 16, charW - 1, 22, 3, bg, null);
          ctx.fillStyle = fg;
          const disp = cell.ch === ' ' ? '' : cell.ch;
          if (disp) ctx.fillText(disp, curX + (charW - 1) / 2, cursorY);
          curX += charW;
        });
        cursorY += 29;
      });
      cursorY += 8;
    });
    ctx.textAlign = 'left';

    ctx.fillStyle = '#64748b';
    ctx.font = '500 12px ' + fontSans;
    ctx.fillText('Mã bài thực hành: #' + (data.receiptCode || '') + '  |  Phần mềm Kiểm tra Kỹ năng Gõ bàn phím - Kết quả thực hành của học sinh', pad, H - 16);

    return canvas.toDataURL('image/png');
  }

  function roundRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function formatScore(num) {
    const n = Number(num) || 0;
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
  }

  window.ProofCapture = {
    encodeCharDetails: encodeCharDetails,
    renderNativeCanvasProof: renderNativeCanvasProof
  };
})();
