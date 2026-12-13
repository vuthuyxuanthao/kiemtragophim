/**
 * ============================================================================
 * HỆ THỐNG KIỂM TRA KỸ NĂNG GÕ BÀN PHÍM - BACKEND GOOGLE APPS SCRIPT
 * - Bài kiểm tra 2 phần:
 *   + Phần 1: Hàng phím cơ sở, Hàng phím trên, Hàng phím dưới
 *   + Phần 2: Bài gõ văn bản ngắn không dấu
 * - Lưu bảng điểm trên Google Sheets & ảnh "Kết quả thực hành của học sinh"
 *   vào thư mục Lớp học trên Google Drive của Giáo viên.
 * ============================================================================
 */

const DRIVE_ROOT_FOLDER_NAME = 'Ket Qua Thuc Hanh Go Ban Phim';
const SPREADSHEET_FALLBACK_NAME = 'Du Lieu Kiem Tra Go Ban Phim';

const SHEET_CONFIG = 'CauHinh';
const SHEET_STUDENTS = 'DanhSachHocSinh';
const SHEET_RESULTS = 'KetQua';

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'getPublicData';

    if (action === 'ping') {
      const env = ensureEnvironment_();
      return jsonResponse_({
        ok: true,
        message: 'Kết nối Google Drive & Google Sheets thành công!',
        spreadsheetUrl: env.ss.getUrl(),
        driveFolderUrl: env.rootFolder.getUrl()
      });
    }

    if (action === 'getPublicData') {
      return jsonResponse_(getPublicData_());
    }

    return jsonResponse_({ ok: false, error: 'Action GET không hợp lệ: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Không nhận được dữ liệu gửi lên.' });
    }

    const body = JSON.parse(e.postData.contents);
    const action = body.action || '';

    switch (action) {
      case 'submitResult':
        return jsonResponse_(submitStudentResult_(body));

      case 'verifyTeacher':
        return jsonResponse_(verifyTeacherPassword_(body.password));

      case 'getTeacherData':
        requireTeacherAuth_(body.password);
        return jsonResponse_(getTeacherFullData_());

      case 'saveExamConfig':
        requireTeacherAuth_(body.password);
        return jsonResponse_(saveExamConfig_(body.config, body.newPassword));

      case 'saveRoster':
        requireTeacherAuth_(body.password);
        return jsonResponse_(saveClassRoster_(body.classes));

      case 'resetStudentResult':
        requireTeacherAuth_(body.password);
        return jsonResponse_(resetStudentResult_(body.className, body.studentName, body.resetAllInClass));

      case 'getProofImage':
        requireTeacherAuth_(body.password);
        return jsonResponse_(getResultImageBase64_(body.driveFileId));

      default:
        return jsonResponse_({ ok: false, error: 'Action POST không hợp lệ: ' + action });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

/* ============================================================================
 * KHỞI TẠO MÔI TRƯỜNG GOOGLE SHEETS & GOOGLE DRIVE TỰ ĐỘNG
 * ============================================================================ */

function ensureEnvironment_() {
  const props = PropertiesService.getScriptProperties();

  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (ignore) {}

  if (!ss) {
    const savedSsId = props.getProperty('SPREADSHEET_ID');
    if (savedSsId) {
      try { ss = SpreadsheetApp.openById(savedSsId); } catch (ignore) { ss = null; }
    }
  }

  if (!ss) {
    ss = SpreadsheetApp.create(SPREADSHEET_FALLBACK_NAME);
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }

  let rootFolder = null;
  const savedFolderId = props.getProperty('DRIVE_FOLDER_ID');
  if (savedFolderId) {
    try {
      rootFolder = DriveApp.getFolderById(savedFolderId);
      if (rootFolder.isTrashed()) rootFolder = null;
    } catch (ignore) { rootFolder = null; }
  }

  if (!rootFolder) {
    const existing = DriveApp.getFoldersByName(DRIVE_ROOT_FOLDER_NAME);
    rootFolder = existing.hasNext() ? existing.next() : DriveApp.createFolder(DRIVE_ROOT_FOLDER_NAME);
    props.setProperty('DRIVE_FOLDER_ID', rootFolder.getId());
  }

  let configSheet = ss.getSheetByName(SHEET_CONFIG);
  if (!configSheet) {
    configSheet = ss.insertSheet(SHEET_CONFIG);
    configSheet.appendRow(['Key', 'Value']);
    configSheet.getRange('A1:B1').setFontWeight('bold').setBackground('#e0e7ff');

    const defaultConfig = [
      ['examTitle', 'Kiểm tra thực hành Kỹ năng Gõ bàn phím 10 ngón'],
      ['enableRowHome', 'true'],
      ['enableRowTop', 'true'],
      ['enableRowBottom', 'true'],
      ['rowHomeText', 'asdf jkl; asdf jkl; fjdk slaj ghfj dksla'],
      ['rowTopText', 'qwer uiop qwer uiop tyru eiwo qpty rtyu'],
      ['rowBottomText', 'zxcv m,./ zxcv m,./ bnm, zxcv vbnm cvm,'],
      ['sampleText', 'cong cha nhu nui thai son, nghia me nhu nuoc trong nguon chay ra. ren luyen ky nang go ban phim muoi ngon giup em hoc tap nhanh va chinh xac.'],
      ['maxScore', '5'],
      ['timeLimitEnabled', 'true'],
      ['timeLimitSeconds', '300'],
      ['showVirtualKeyboard', 'true'],
      ['showFingerHint', 'true'],
      ['allowPracticeMode', 'true'],
      ['allowExamMode', 'false'],
      ['examAllowedClasses', '[]'],
      ['schoolName', 'Phòng Thực hành Tin học'],
      ['teacherPassword', '123456']
    ];
    configSheet.getRange(2, 1, defaultConfig.length, 2).setValues(defaultConfig);
    configSheet.setColumnWidth(1, 200);
    configSheet.setColumnWidth(2, 550);
  }

  let studentSheet = ss.getSheetByName(SHEET_STUDENTS);
  if (!studentSheet) {
    studentSheet = ss.insertSheet(SHEET_STUDENTS);
    studentSheet.appendRow(['Lop', 'HoTen']);
    studentSheet.getRange('A1:B1').setFontWeight('bold').setBackground('#dcfce7');

    const sampleStudents = [
      ['6A1', 'Nguyễn Minh An'],
      ['6A1', 'Trần Ngọc Bảo Châu'],
      ['6A1', 'Lê Hoàng Dũng'],
      ['6A1', 'Phạm Thu Hà'],
      ['6A2', 'Võ Quốc Khánh'],
      ['6A2', 'Đặng Phương Linh'],
      ['6A2', 'Hoàng Gia Minh']
    ];
    studentSheet.getRange(2, 1, sampleStudents.length, 2).setValues(sampleStudents);
    studentSheet.setColumnWidth(1, 120);
    studentSheet.setColumnWidth(2, 280);
  }

  let resultSheet = ss.getSheetByName(SHEET_RESULTS);
  if (!resultSheet) {
    resultSheet = ss.insertSheet(SHEET_RESULTS);
    resultSheet.appendRow([
      'ThoiGianNop',
      'Lop',
      'HoTen',
      'DiemDatDuoc',
      'DiemToiDa',
      'TongSoKyTu',
      'SoKyTuDung',
      'SoKyTuSai',
      'SoKyTuChuaGo',
      'TiLeSaiPhanTram',
      'TocDoWPM',
      'TocDoCPM',
      'ThoiGianLamGiay',
      'LinkAnhKetQuaThucHanhDrive',
      'DriveFileId',
      'ChiTietBaiGoJSON'
    ]);
    resultSheet.getRange('A1:P1').setFontWeight('bold').setBackground('#fef3c7');
    resultSheet.setFrozenRows(1);
  }

  const defaultSheet1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('Trang tính1');
  if (defaultSheet1 && ss.getSheets().length > 3 && defaultSheet1.getLastRow() === 0) {
    try { ss.deleteSheet(defaultSheet1); } catch (ignore) {}
  }

  return { ss, rootFolder, configSheet, studentSheet, resultSheet };
}

/* ============================================================================
 * ĐỌC DỮ LIỆU CÔNG KHAI CHO HỌC SINH & DỮ LIỆU ĐẦY ĐỦ CHO GIÁO VIÊN
 * ============================================================================ */

function readConfigMap_(configSheet) {
  const lastRow = configSheet.getLastRow();
  const map = {};
  if (lastRow >= 2) {
    const rows = configSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    rows.forEach(function (r) {
      const k = String(r[0] || '').trim();
      if (k) map[k] = String(r[1] !== undefined && r[1] !== null ? r[1] : '');
    });
  }
  return map;
}

function readClassesMap_(studentSheet) {
  const lastRow = studentSheet.getLastRow();
  const classesMap = {};
  if (lastRow >= 2) {
    const rows = studentSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    rows.forEach(function (r) {
      const cls = String(r[0] || '').trim();
      const name = String(r[1] || '').trim();
      if (!cls) return;
      if (!classesMap[cls]) classesMap[cls] = [];
      if (name && classesMap[cls].indexOf(name) === -1) {
        classesMap[cls].push(name);
      }
    });
  }
  return classesMap;
}

function readResultsList_(resultSheet) {
  const lastRow = resultSheet.getLastRow();
  const results = [];
  if (lastRow >= 2) {
    const rows = resultSheet.getRange(2, 1, lastRow - 1, 16).getValues();
    rows.forEach(function (r, idx) {
      const cls = String(r[1] || '').trim();
      const name = String(r[2] || '').trim();
      if (!cls || !name) return;
      results.push({
        rowNumber: idx + 2,
        submittedAt: r[0] instanceof Date ? r[0].toISOString() : String(r[0] || ''),
        className: cls,
        studentName: name,
        score: Number(r[3]) || 0,
        maxScore: Number(r[4]) || 5,
        totalChars: Number(r[5]) || 0,
        correctChars: Number(r[6]) || 0,
        wrongChars: Number(r[7]) || 0,
        untypedChars: Number(r[8]) || 0,
        errorPercent: Number(r[9]) || 0,
        wpm: Number(r[10]) || 0,
        cpm: Number(r[11]) || 0,
        durationSeconds: Number(r[12]) || 0,
        proofUrl: String(r[13] || ''),
        driveFileId: String(r[14] || ''),
        charDetailsJson: String(r[15] || '[]')
      });
    });
  }
  return results;
}

function makeStudentKey_(className, studentName) {
  return String(className || '').trim().toLowerCase() + '||' +
         String(studentName || '').trim().toLowerCase();
}

function parseAllowedClassesConfig_(rawVal) {
  if (Array.isArray(rawVal)) {
    return rawVal.map(function (c) { return String(c || '').trim(); }).filter(Boolean);
  }
  const str = String(rawVal || '').trim();
  if (!str) return [];
  try {
    const parsed = JSON.parse(str);
    if (Array.isArray(parsed)) {
      return parsed.map(function (c) { return String(c || '').trim(); }).filter(Boolean);
    }
  } catch (ignore) {}
  return str.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
}

function stripToUnaccentedText_(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\s+/g, ' ')
    .trim();
}

function getPublicData_() {
  const env = ensureEnvironment_();
  const cfg = readConfigMap_(env.configSheet);
  const classesMap = readClassesMap_(env.studentSheet);
  const results = readResultsList_(env.resultSheet);

  const testedLookup = {};
  results.forEach(function (item) {
    const key = makeStudentKey_(item.className, item.studentName);
    testedLookup[key] = {
      score: item.score,
      maxScore: item.maxScore,
      submittedAt: item.submittedAt,
      wpm: item.wpm
    };
  });

  const classes = Object.keys(classesMap).map(function (cls) {
    return {
      className: cls,
      students: classesMap[cls].map(function (stuName) {
        const key = makeStudentKey_(cls, stuName);
        const tested = testedLookup[key] || null;
        return {
          name: stuName,
          hasTested: Boolean(tested),
          score: tested ? tested.score : null,
          maxScore: tested ? tested.maxScore : null,
          submittedAt: tested ? tested.submittedAt : null
        };
      })
    };
  });

  return {
    ok: true,
    config: {
      examTitle: cfg.examTitle || 'Kiểm tra thực hành Kỹ năng Gõ bàn phím 10 ngón',
      enableRowHome: cfg.enableRowHome !== 'false',
      enableRowTop: cfg.enableRowTop !== 'false',
      enableRowBottom: cfg.enableRowBottom !== 'false',
      rowHomeText: stripToUnaccentedText_(cfg.rowHomeText || 'asdf jkl; asdf jkl; fjdk slaj ghfj dksla'),
      rowTopText: stripToUnaccentedText_(cfg.rowTopText || 'qwer uiop qwer uiop tyru eiwo qpty rtyu'),
      rowBottomText: stripToUnaccentedText_(cfg.rowBottomText || 'zxcv m,./ zxcv m,./ bnm, zxcv vbnm cvm,'),
      sampleText: stripToUnaccentedText_(cfg.sampleText || ''),
      maxScore: Number(cfg.maxScore) || 5,
      timeLimitEnabled: cfg.timeLimitEnabled !== 'false',
      timeLimitSeconds: Number(cfg.timeLimitSeconds) || 300,
      showVirtualKeyboard: cfg.showVirtualKeyboard !== 'false',
      showFingerHint: cfg.showFingerHint !== 'false',
      allowPracticeMode: cfg.allowPracticeMode !== 'false',
      allowExamMode: cfg.allowExamMode === 'true',
      examAllowedClasses: parseAllowedClassesConfig_(cfg.examAllowedClasses),
      schoolName: cfg.schoolName || 'Phòng Thực hành Tin học'
    },
    classes: classes,
    serverTime: new Date().toISOString()
  };
}

function getTeacherFullData_() {
  const env = ensureEnvironment_();
  const pub = getPublicData_();
  const results = readResultsList_(env.resultSheet);

  return {
    ok: true,
    config: pub.config,
    classes: pub.classes,
    results: results,
    spreadsheetUrl: env.ss.getUrl(),
    driveFolderUrl: env.rootFolder.getUrl()
  };
}

/* ============================================================================
 * NỘP BÀI & LƯU ẢNH KẾT QUẢ THỰC HÀNH CỦA HỌC SINH LÊN GOOGLE DRIVE
 * ============================================================================ */

function submitStudentResult_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);

  try {
    const env = ensureEnvironment_();
    const className = String(payload.className || '').trim();
    const studentName = String(payload.studentName || '').trim();

    if (!className || !studentName) {
      return { ok: false, error: 'Thiếu thông tin Lớp hoặc Họ tên học sinh.' };
    }

    const existingResults = readResultsList_(env.resultSheet);
    const targetKey = makeStudentKey_(className, studentName);
    for (let i = 0; i < existingResults.length; i++) {
      const r = existingResults[i];
      if (makeStudentKey_(r.className, r.studentName) === targetKey) {
        return {
          ok: false,
          alreadyTested: true,
          error: 'Học sinh "' + studentName + '" (' + className + ') đã hoàn thành bài thi trước đó (' + r.score + '/' + r.maxScore + ' điểm) và không được thi lại.'
        };
      }
    }

    let proofUrl = '';
    let driveFileId = '';

    if (payload.proofImageBase64) {
      const classFolder = getOrCreateSubFolder_(env.rootFolder, 'Lop_' + sanitizeFileName_(className));
      const base64Clean = String(payload.proofImageBase64).replace(/^data:image\/\w+;base64,/, '');
      const decodedBytes = Utilities.base64Decode(base64Clean);

      const timestampStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Ho_Chi_Minh', 'yyyyMMdd_HHmmss');
      const scoreStr = String(payload.score).replace('.', '_');
      const fileName = 'KetQuaThucHanh_' + sanitizeFileName_(className) + '_' +
                       sanitizeFileName_(studentName) + '_' +
                       scoreStr + 'd_' + timestampStr + '.png';

      const blob = Utilities.newBlob(decodedBytes, 'image/png', fileName);
      const file = classFolder.createFile(blob);

      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (shareErr) {}

      driveFileId = file.getId();
      proofUrl = file.getUrl();
    }

    const submittedAt = new Date();
    env.resultSheet.appendRow([
      submittedAt,
      className,
      studentName,
      Number(payload.score) || 0,
      Number(payload.maxScore) || 5,
      Number(payload.totalChars) || 0,
      Number(payload.correctChars) || 0,
      Number(payload.wrongChars) || 0,
      Number(payload.untypedChars) || 0,
      Number(payload.errorPercent) || 0,
      Number(payload.wpm) || 0,
      Number(payload.cpm) || 0,
      Number(payload.durationSeconds) || 0,
      proofUrl,
      driveFileId,
      JSON.stringify(payload.charDetails || []).slice(0, 45000)
    ]);

    return {
      ok: true,
      message: 'Đã lưu Kết quả thực hành của học sinh về Google Drive của Giáo viên!',
      proofUrl: proofUrl,
      driveFileId: driveFileId,
      submittedAt: submittedAt.toISOString()
    };
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * CÁC THAO TÁC QUẢN TRỊ CỦA GIÁO VIÊN
 * ============================================================================ */

function verifyTeacherPassword_(inputPassword) {
  const env = ensureEnvironment_();
  const cfg = readConfigMap_(env.configSheet);
  const actualPassword = cfg.teacherPassword || '123456';
  const valid = String(inputPassword || '') === String(actualPassword);
  if (!valid) {
    return { ok: false, error: 'Mật khẩu Giáo viên không chính xác.' };
  }
  return { ok: true };
}

function requireTeacherAuth_(inputPassword) {
  const check = verifyTeacherPassword_(inputPassword);
  if (!check.ok) throw new Error(check.error);
}

function saveExamConfig_(newConfig, newPassword) {
  const env = ensureEnvironment_();
  const cfg = readConfigMap_(env.configSheet);

  if (newConfig) {
    if (newConfig.examTitle !== undefined) cfg.examTitle = String(newConfig.examTitle).trim();
    if (newConfig.enableRowHome !== undefined) cfg.enableRowHome = String(Boolean(newConfig.enableRowHome));
    if (newConfig.enableRowTop !== undefined) cfg.enableRowTop = String(Boolean(newConfig.enableRowTop));
    if (newConfig.enableRowBottom !== undefined) cfg.enableRowBottom = String(Boolean(newConfig.enableRowBottom));
    if (newConfig.rowHomeText !== undefined) cfg.rowHomeText = stripToUnaccentedText_(newConfig.rowHomeText);
    if (newConfig.rowTopText !== undefined) cfg.rowTopText = stripToUnaccentedText_(newConfig.rowTopText);
    if (newConfig.rowBottomText !== undefined) cfg.rowBottomText = stripToUnaccentedText_(newConfig.rowBottomText);
    if (newConfig.sampleText !== undefined) cfg.sampleText = stripToUnaccentedText_(newConfig.sampleText);
    if (newConfig.maxScore !== undefined) cfg.maxScore = String(Number(newConfig.maxScore) || 5);
    if (newConfig.timeLimitEnabled !== undefined) cfg.timeLimitEnabled = String(Boolean(newConfig.timeLimitEnabled));
    if (newConfig.timeLimitSeconds !== undefined) cfg.timeLimitSeconds = String(Number(newConfig.timeLimitSeconds) || 300);
    if (newConfig.showVirtualKeyboard !== undefined) cfg.showVirtualKeyboard = String(Boolean(newConfig.showVirtualKeyboard));
    if (newConfig.showFingerHint !== undefined) cfg.showFingerHint = String(Boolean(newConfig.showFingerHint));
    if (newConfig.allowPracticeMode !== undefined) cfg.allowPracticeMode = String(Boolean(newConfig.allowPracticeMode));
    if (newConfig.allowExamMode !== undefined) cfg.allowExamMode = String(Boolean(newConfig.allowExamMode));
    if (newConfig.examAllowedClasses !== undefined) {
      const classList = Array.isArray(newConfig.examAllowedClasses)
        ? newConfig.examAllowedClasses.map(function (c) { return String(c || '').trim(); }).filter(Boolean)
        : parseAllowedClassesConfig_(newConfig.examAllowedClasses);
      cfg.examAllowedClasses = JSON.stringify(classList);
    }
    if (newConfig.schoolName !== undefined) cfg.schoolName = String(newConfig.schoolName).trim();
  }

  if (newPassword && String(newPassword).trim().length >= 4) {
    cfg.teacherPassword = String(newPassword).trim();
  }

  const rows = Object.keys(cfg).map(function (k) {
    return [k, cfg[k]];
  });

  env.configSheet.clearContents();
  env.configSheet.appendRow(['Key', 'Value']);
  if (rows.length > 0) {
    env.configSheet.getRange(2, 1, rows.length, 2).setValues(rows);
  }

  return { ok: true, message: 'Đã lưu cấu hình bài kiểm tra 2 phần lên Google Drive!' };
}

function saveClassRoster_(classesArray) {
  const env = ensureEnvironment_();
  const rows = [];

  (classesArray || []).forEach(function (clsObj) {
    const clsName = String(clsObj.className || '').trim();
    if (!clsName) return;
    const students = Array.isArray(clsObj.students) ? clsObj.students : [];
    if (students.length === 0) {
      rows.push([clsName, '']);
    } else {
      students.forEach(function (s) {
        const sName = typeof s === 'string' ? s.trim() : String((s && s.name) || '').trim();
        if (sName) rows.push([clsName, sName]);
      });
    }
  });

  env.studentSheet.clearContents();
  env.studentSheet.appendRow(['Lop', 'HoTen']);
  if (rows.length > 0) {
    env.studentSheet.getRange(2, 1, rows.length, 2).setValues(rows);
  }

  return { ok: true, message: 'Đã cập nhật danh sách lớp & học sinh lên Google Drive!' };
}

function resetStudentResult_(className, studentName, resetAllInClass) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    const env = ensureEnvironment_();
    const lastRow = env.resultSheet.getLastRow();
    if (lastRow < 2) return { ok: true, removedCount: 0 };

    const rows = env.resultSheet.getRange(2, 1, lastRow - 1, 16).getValues();
    let removedCount = 0;

    for (let i = rows.length - 1; i >= 0; i--) {
      const rClass = String(rows[i][1] || '').trim().toLowerCase();
      const rName = String(rows[i][2] || '').trim().toLowerCase();
      const targetClass = String(className || '').trim().toLowerCase();
      const targetName = String(studentName || '').trim().toLowerCase();

      const shouldDelete = resetAllInClass
        ? (rClass === targetClass)
        : (rClass === targetClass && rName === targetName);

      if (shouldDelete) {
        const fileId = String(rows[i][14] || '').trim();
        if (fileId) {
          try { DriveApp.getFileById(fileId).setTrashed(true); } catch (ignore) {}
        }
        env.resultSheet.deleteRow(i + 2);
        removedCount++;
      }
    }

    return {
      ok: true,
      removedCount: removedCount,
      message: 'Đã xóa kết quả cũ và mở khóa cho phép thi lại (' + removedCount + ' lượt).'
    };
  } finally {
    lock.releaseLock();
  }
}

function getResultImageBase64_(driveFileId) {
  const id = String(driveFileId || '').trim();
  if (!id) {
    return { ok: false, error: 'Không có mã file ảnh trên Google Drive.' };
  }
  const file = DriveApp.getFileById(id);
  const blob = file.getBlob();
  const mime = blob.getContentType() || 'image/png';
  const b64 = Utilities.base64Encode(blob.getBytes());
  return {
    ok: true,
    fileName: file.getName(),
    fileUrl: file.getUrl(),
    dataUrl: 'data:' + mime + ';base64,' + b64
  };
}

function getOrCreateSubFolder_(parentFolder, subName) {
  const iter = parentFolder.getFoldersByName(subName);
  if (iter.hasNext()) return iter.next();
  return parentFolder.createFolder(subName);
}

function sanitizeFileName_(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Item';
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
