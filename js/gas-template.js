/**
 * FILE TỰ ĐỘNG TẠO từ google-apps-script/Code.gs - KHÔNG sửa trực tiếp tại đây.
 * Tạo lại bằng lệnh: node tools/dong-bo-gas-template.js
 */
window.GAS_CODE_TEMPLATE = `/**
 * ============================================================================
 * HỆ THỐNG KIỂM TRA KỸ NĂNG GÕ BÀN PHÍM - BACKEND GOOGLE APPS SCRIPT
 * - Bài kiểm tra 2 phần:
 *   + Phần 1: Hàng phím cơ sở, Hàng phím trên, Hàng phím dưới
 *   + Phần 2: Bài gõ văn bản ngắn không dấu
 * - Lưu bảng điểm trên Google Sheets & ảnh "Kết quả thực hành của học sinh"
 *   vào thư mục Lớp học trên Google Drive của Giáo viên.
 * - Nộp bài gồm 2 bước để cả phòng máy nộp cùng lúc không bị nghẽn:
 *   + submitResult: ghi ĐIỂM trước (rất nhanh, có khóa tuần tự)
 *   + uploadProof : tải ẢNH minh chứng lên Drive sau (chạy song song)
 * - Hỗ trợ "Đề hòa nhập" riêng cho từng học sinh (cột LoaiDe).
 * ============================================================================
 */

const DRIVE_ROOT_FOLDER_NAME = 'Ket Qua Thuc Hanh Go Ban Phim';
const SPREADSHEET_FALLBACK_NAME = 'Du Lieu Kiem Tra Go Ban Phim';

const SHEET_CONFIG = 'CauHinh';
const SHEET_STUDENTS = 'DanhSachHocSinh';
const SHEET_RESULTS = 'KetQua';

// Tăng số này mỗi khi thay đổi Code.gs để trang web nhận biết bản triển khai cũ
const API_VERSION = 3;

const PUBLIC_CACHE_KEY = 'public_data_v3';
const PUBLIC_CACHE_SECONDS = 20;
const LOCK_WAIT_MS = 20000;

const CONFIG_HEADERS = ['Key', 'Value'];
const STUDENT_HEADERS = ['Lop', 'HoTen', 'LoaiDe'];
const RESULT_HEADERS = [
  'ThoiGianNop', 'Lop', 'HoTen', 'DiemDatDuoc', 'DiemToiDa',
  'TongSoKyTu', 'SoKyTuDung', 'SoKyTuSai', 'SoKyTuChuaGo', 'TiLeSaiPhanTram',
  'TocDoWPM', 'TocDoCPM', 'ThoiGianLamGiay', 'LinkAnhKetQuaThucHanhDrive', 'DriveFileId',
  'ChiTietBaiGoJSON', 'LoaiDe', 'TruMoiLoi', 'MaNopBai'
];
const COL_CLASS = 2;
const COL_PROOF_URL = 14;
const COL_FILE_ID = 15;
const COL_SUBMISSION_ID = 19;

const LABEL_ALT_EXAM = 'Hòa nhập';

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'getPublicData';

    if (action === 'ping') {
      const env = ensureSheets_();
      return jsonResponse_({
        ok: true,
        apiVersion: API_VERSION,
        message: 'Kết nối Google Drive & Google Sheets thành công!',
        spreadsheetUrl: env.ss.getUrl(),
        driveFolderUrl: ensureRootFolder_().getUrl()
      });
    }

    if (action === 'getPublicData') {
      return ContentService
        .createTextOutput(getPublicDataJsonCached_())
        .setMimeType(ContentService.MimeType.JSON);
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

      case 'uploadProof':
        return jsonResponse_(uploadProofImage_(body));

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

      case 'renameClass':
        requireTeacherAuth_(body.password);
        return jsonResponse_(renameClass_(body.oldName, body.newName));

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

function getSpreadsheet_() {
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
  return ss;
}

/** Chạy fn trong khóa tuần tự toàn hệ thống. Không gọi lồng nhau. */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) {
    const err = new Error('Hệ thống đang xử lý nhiều bài cùng lúc, vui lòng thử lại sau giây lát.');
    err.busy = true;
    throw err;
  }
  try {
    const out = fn();
    SpreadsheetApp.flush();
    return out;
  } finally {
    lock.releaseLock();
  }
}

/** Lấy 3 sheet dữ liệu, tự tạo nếu thiếu & tự bổ sung cột mới cho bảng điểm của bản cũ. */
function ensureSheets_() {
  const ss = getSpreadsheet_();
  let env = findSheets_(ss);
  const ready = env.configSheet && env.studentSheet && env.resultSheet &&
    env.resultSheet.getLastColumn() >= RESULT_HEADERS.length;
  if (!ready) {
    withLock_(function () { createMissingSheets_(ss); });
    env = findSheets_(ss);
  }
  return env;
}

function findSheets_(ss) {
  return {
    ss: ss,
    configSheet: ss.getSheetByName(SHEET_CONFIG),
    studentSheet: ss.getSheetByName(SHEET_STUDENTS),
    resultSheet: ss.getSheetByName(SHEET_RESULTS)
  };
}

function createMissingSheets_(ss) {
  if (!ss.getSheetByName(SHEET_CONFIG)) {
    const configSheet = ss.insertSheet(SHEET_CONFIG);
    writeRows_(configSheet, 1, [CONFIG_HEADERS].concat([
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
    ]));
    configSheet.getRange('A1:B1').setFontWeight('bold').setBackground('#e0e7ff');
    configSheet.setColumnWidth(1, 200);
    configSheet.setColumnWidth(2, 550);
  }

  if (!ss.getSheetByName(SHEET_STUDENTS)) {
    const studentSheet = ss.insertSheet(SHEET_STUDENTS);
    writeRows_(studentSheet, 1, [STUDENT_HEADERS].concat([
      ['6A1', 'Nguyễn Minh An', ''],
      ['6A1', 'Trần Ngọc Bảo Châu', ''],
      ['6A1', 'Lê Hoàng Dũng', ''],
      ['6A1', 'Phạm Thu Hà', ''],
      ['6A2', 'Võ Quốc Khánh', ''],
      ['6A2', 'Đặng Phương Linh', ''],
      ['6A2', 'Hoàng Gia Minh', '']
    ]));
    studentSheet.getRange('A1:C1').setFontWeight('bold').setBackground('#dcfce7');
    studentSheet.setColumnWidth(1, 120);
    studentSheet.setColumnWidth(2, 280);
  }

  let resultSheet = ss.getSheetByName(SHEET_RESULTS);
  if (!resultSheet) {
    resultSheet = ss.insertSheet(SHEET_RESULTS);
    resultSheet.setFrozenRows(1);
  }
  if (resultSheet.getLastColumn() < RESULT_HEADERS.length) {
    const missingCols = RESULT_HEADERS.length - resultSheet.getMaxColumns();
    if (missingCols > 0) resultSheet.insertColumnsAfter(resultSheet.getMaxColumns(), missingCols);
    writeRows_(resultSheet, 1, [RESULT_HEADERS]);
    resultSheet.getRange('A1:S1').setFontWeight('bold').setBackground('#fef3c7');
  }

  const defaultSheet1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('Trang tính1');
  if (defaultSheet1 && ss.getSheets().length > 3 && defaultSheet1.getLastRow() === 0) {
    try { ss.deleteSheet(defaultSheet1); } catch (ignore) {}
  }
}

/**
 * Ghi các dòng với định dạng Văn bản cho mọi ô chữ. Nếu không, Google Sheets tự đổi
 * lớp "4/1" thành ngày tháng, "6E1" thành 60, mật khẩu "0123" thành 123.
 */
function writeRows_(sheet, startRow, rows) {
  if (rows.length === 0) return;
  const missingRows = startRow + rows.length - 1 - sheet.getMaxRows();
  if (missingRows > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missingRows);

  const formats = rows.map(function (r) {
    return r.map(function (v) {
      if (typeof v === 'string') return '@';
      return v instanceof Date ? 'dd/MM/yyyy HH:mm:ss' : 'General';
    });
  });
  const range = sheet.getRange(startRow, 1, rows.length, rows[0].length);
  range.setNumberFormats(formats);
  range.setValues(rows);
}

/** Ghi đè toàn bộ bảng: ghi dữ liệu mới trước, xóa phần thừa sau để không bao giờ có lúc bảng bị trống. */
function replaceTable_(sheet, headers, rows) {
  const oldLastRow = sheet.getLastRow();
  writeRows_(sheet, 1, [headers].concat(rows));
  const newLastRow = rows.length + 1;
  if (oldLastRow > newLastRow) {
    sheet.getRange(newLastRow + 1, 1, oldLastRow - newLastRow, headers.length).clearContent();
  }
}

/* ----------------------------- THƯ MỤC DRIVE ----------------------------- */

function getSavedFolder_(propKey) {
  const id = PropertiesService.getScriptProperties().getProperty(propKey);
  if (!id) return null;
  try {
    const folder = DriveApp.getFolderById(id);
    return folder.isTrashed() ? null : folder;
  } catch (ignore) {
    return null;
  }
}

/** Lấy thư mục đã lưu; nếu chưa có thì tạo trong khóa để 40 máy cùng nộp không tạo trùng thư mục. */
function getOrCreateSavedFolder_(propKey, findOrCreate) {
  const saved = getSavedFolder_(propKey);
  if (saved) return saved;
  return withLock_(function () {
    const again = getSavedFolder_(propKey);
    if (again) return again;
    const folder = findOrCreate();
    PropertiesService.getScriptProperties().setProperty(propKey, folder.getId());
    return folder;
  });
}

function ensureRootFolder_() {
  return getOrCreateSavedFolder_('DRIVE_FOLDER_ID', function () {
    const existing = DriveApp.getFoldersByName(DRIVE_ROOT_FOLDER_NAME);
    return existing.hasNext() ? existing.next() : DriveApp.createFolder(DRIVE_ROOT_FOLDER_NAME);
  });
}

function getClassFolder_(className) {
  const folderName = 'Lop_' + sanitizeFileName_(className);
  const root = ensureRootFolder_();
  return getOrCreateSavedFolder_('CLASS_FOLDER_' + root.getId() + '_' + folderName, function () {
    return getOrCreateSubFolder_(root, folderName);
  });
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

/** Đọc danh sách lớp theo đúng thứ tự trong Sheet: [{ className, students: [{ name, examType }] }] */
function readClasses_(studentSheet) {
  const lastRow = studentSheet.getLastRow();
  const classes = [];
  const byName = new Map();
  if (lastRow < 2) return classes;

  studentSheet.getRange(2, 1, lastRow - 1, 3).getValues().forEach(function (r) {
    const clsName = String(r[0] || '').trim();
    const name = String(r[1] || '').trim();
    if (!clsName) return;
    if (!byName.has(clsName)) {
      const created = { className: clsName, students: [] };
      byName.set(clsName, created);
      classes.push(created);
    }
    const cls = byName.get(clsName);
    if (name && !cls.students.some(function (s) { return s.name === name; })) {
      cls.students.push({ name: name, examType: parseExamType_(r[2]) });
    }
  });
  return classes;
}

/** Ô LoaiDe để trống hoặc "Chung" = đề chung; ghi bất kỳ chữ nào khác (VD: "Hòa nhập", "HN") = đề hòa nhập. */
function parseExamType_(value) {
  const v = String(value || '').trim().toLowerCase();
  return (!v || v === 'chung' || v === 'main') ? 'main' : 'alt';
}

function readResultsList_(resultSheet) {
  const lastRow = resultSheet.getLastRow();
  const results = [];
  if (lastRow >= 2) {
    const rows = resultSheet.getRange(2, 1, lastRow - 1, RESULT_HEADERS.length).getValues();
    rows.forEach(function (r, idx) {
      const cls = String(r[1] || '').trim();
      const name = String(r[2] || '').trim();
      if (!cls || !name) return;
      results.push({
        rowNumber: idx + 2,
        submittedAt: toIsoText_(r[0]),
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
        charDetailsJson: String(r[15] || '[]'),
        examType: parseExamType_(r[16]),
        penaltyPerChar: Number(r[17]) || 0
      });
    });
  }
  return results;
}

function toIsoText_(value) {
  return value instanceof Date ? value.toISOString() : String(value || '');
}

/** Tìm bài đã nộp theo mã nộp bài hoặc theo Lớp + Họ tên (chỉ đọc các cột cần thiết cho nhanh). */
function findResult_(resultSheet, className, studentName, submissionId) {
  const lastRow = resultSheet.getLastRow();
  if (lastRow < 2) return null;
  const n = lastRow - 1;
  const people = resultSheet.getRange(2, 1, n, 5).getValues();
  const links = resultSheet.getRange(2, COL_PROOF_URL, n, 2).getValues();
  const ids = resultSheet.getRange(2, COL_SUBMISSION_ID, n, 1).getValues();
  const key = makeStudentKey_(className, studentName);

  for (let i = 0; i < n; i++) {
    const rowId = String(ids[i][0] || '');
    if (makeStudentKey_(people[i][1], people[i][2]) !== key) continue;
    return {
      rowNumber: i + 2,
      submittedAt: people[i][0],
      score: Number(people[i][3]) || 0,
      maxScore: Number(people[i][4]) || 5,
      proofUrl: String(links[i][0] || ''),
      driveFileId: String(links[i][1] || ''),
      isSameSubmission: Boolean(submissionId) && rowId === submissionId
    };
  }
  return null;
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
    .replace(/[\\u0300-\\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[\\u201C\\u201D\\u201E\\u00AB\\u00BB]/g, '"')
    .replace(/[\\u2018\\u2019\\u201A]/g, "'")
    .replace(/[\\u2013\\u2014\\u2212]/g, '-')
    .replace(/\\u2026/g, '...')
    .replace(/\\s+/g, ' ')
    .trim();
}

/** 40 máy cùng mở trang: chỉ máy đầu tiên phải đọc Sheet, các máy sau lấy từ bộ nhớ đệm. */
function getPublicDataJsonCached_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(PUBLIC_CACHE_KEY);
  if (hit) return hit;
  const json = JSON.stringify(getPublicData_());
  try { cache.put(PUBLIC_CACHE_KEY, json, PUBLIC_CACHE_SECONDS); } catch (ignore) {}
  return json;
}

function clearPublicCache_() {
  try { CacheService.getScriptCache().remove(PUBLIC_CACHE_KEY); } catch (ignore) {}
}

function getPublicData_() {
  const env = ensureSheets_();
  const cfg = readConfigMap_(env.configSheet);

  const testedLookup = {};
  const lastResultRow = env.resultSheet.getLastRow();
  if (lastResultRow >= 2) {
    env.resultSheet.getRange(2, 1, lastResultRow - 1, 5).getValues().forEach(function (r) {
      testedLookup[makeStudentKey_(r[1], r[2])] = {
        score: Number(r[3]) || 0,
        maxScore: Number(r[4]) || 5,
        submittedAt: toIsoText_(r[0])
      };
    });
  }

  const classes = readClasses_(env.studentSheet).map(function (cls) {
    return {
      className: cls.className,
      students: cls.students.map(function (stu) {
        const tested = testedLookup[makeStudentKey_(cls.className, stu.name)] || null;
        return {
          name: stu.name,
          examType: stu.examType,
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
    apiVersion: API_VERSION,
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
      altExam: parseAltExam_(cfg.altExam),
      schoolName: cfg.schoolName || 'Phòng Thực hành Tin học'
    },
    classes: classes,
    serverTime: new Date().toISOString()
  };
}

/** Đề hòa nhập lưu dạng JSON trong 1 ô của sheet CauHinh. Trả null nếu Giáo viên chưa thiết lập. */
function parseAltExam_(raw) {
  if (!raw) return null;
  try { return cleanAltExam_(JSON.parse(raw)); } catch (ignore) { return null; }
}

function cleanAltExam_(alt) {
  if (!alt || typeof alt !== 'object') return null;
  return {
    enableRowHome: Boolean(alt.enableRowHome),
    enableRowTop: Boolean(alt.enableRowTop),
    enableRowBottom: Boolean(alt.enableRowBottom),
    rowHomeText: stripToUnaccentedText_(alt.rowHomeText),
    rowTopText: stripToUnaccentedText_(alt.rowTopText),
    rowBottomText: stripToUnaccentedText_(alt.rowBottomText),
    sampleText: stripToUnaccentedText_(alt.sampleText),
    timeLimitEnabled: Boolean(alt.timeLimitEnabled),
    timeLimitSeconds: Number(alt.timeLimitSeconds) || 600,
    errorPenaltyPerChar: Number(alt.errorPenaltyPerChar) || 0.1
  };
}

function getTeacherFullData_() {
  const env = ensureSheets_();
  const pub = getPublicData_();

  return {
    ok: true,
    apiVersion: API_VERSION,
    config: pub.config,
    classes: pub.classes,
    results: readResultsList_(env.resultSheet),
    spreadsheetUrl: env.ss.getUrl(),
    driveFolderUrl: ensureRootFolder_().getUrl()
  };
}

/* ============================================================================
 * NỘP BÀI & LƯU ẢNH KẾT QUẢ THỰC HÀNH CỦA HỌC SINH LÊN GOOGLE DRIVE
 * ============================================================================ */

/**
 * BƯỚC 1 - Ghi điểm. Gửi lại nhiều lần cùng một mã nộp bài (submissionId) vẫn an toàn:
 * lần sau chỉ báo "đã lưu" chứ không tạo thêm dòng.
 */
function submitStudentResult_(payload) {
  const className = String(payload.className || '').trim();
  const studentName = String(payload.studentName || '').trim();
  const submissionId = String(payload.submissionId || '').trim();
  if (!className || !studentName) {
    return { ok: false, invalid: true, error: 'Thiếu thông tin Lớp hoặc Họ tên học sinh.' };
  }

  const env = ensureSheets_();
  const submittedAt = new Date();

  let outcome;
  try {
    outcome = withLock_(function () {
      const existing = findResult_(env.resultSheet, className, studentName, submissionId);
      if (existing && existing.isSameSubmission) {
        return { ok: true, message: 'Bài này đã được lưu trước đó.', submittedAt: toIsoText_(existing.submittedAt) };
      }
      if (existing) {
        return {
          ok: false,
          alreadyTested: true,
          error: 'Học sinh "' + studentName + '" (' + className + ') đã hoàn thành bài thi trước đó (' + existing.score + '/' + existing.maxScore + ' điểm) và không được thi lại.'
        };
      }

      writeRows_(env.resultSheet, env.resultSheet.getLastRow() + 1, [[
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
        '',
        '',
        JSON.stringify(payload.charDetails || []).slice(0, 45000),
        payload.examType === 'alt' ? LABEL_ALT_EXAM : 'Chung',
        Number(payload.penaltyPerChar) || 0,
        submissionId
      ]]);
      return { ok: true, message: 'Đã lưu điểm của học sinh!', submittedAt: submittedAt.toISOString() };
    });
  } catch (err) {
    if (err.busy) return { ok: false, busy: true, error: err.message };
    throw err;
  }

  if (outcome.ok) clearPublicCache_();
  return outcome;
}

/**
 * BƯỚC 2 - Lưu ảnh minh chứng vào thư mục Lớp trên Drive rồi gắn link vào dòng điểm.
 * Việc tải ảnh chạy NGOÀI khóa nên nhiều máy tải lên song song được.
 */
function uploadProofImage_(payload) {
  const className = String(payload.className || '').trim();
  const studentName = String(payload.studentName || '').trim();
  const submissionId = String(payload.submissionId || '').trim();
  const isTeacher = Boolean(payload.password) && verifyTeacherPassword_(payload.password).ok;
  if (!payload.proofImageBase64) return { ok: false, invalid: true, error: 'Không có dữ liệu ảnh.' };

  const env = ensureSheets_();
  const locate = function () {
    const row = findResult_(env.resultSheet, className, studentName, submissionId);
    return row && (row.isSameSubmission || isTeacher) ? row : null;
  };

  const target = locate();
  if (!target) return { ok: false, notFound: true, error: 'Không tìm thấy dòng điểm tương ứng với ảnh này.' };
  if (target.driveFileId) return { ok: true, proofUrl: target.proofUrl, driveFileId: target.driveFileId };

  const when = target.submittedAt instanceof Date ? target.submittedAt : new Date();
  const timestampStr = Utilities.formatDate(when, Session.getScriptTimeZone() || 'Asia/Ho_Chi_Minh', 'yyyyMMdd_HHmmss');
  const fileName = 'KetQuaThucHanh_' + sanitizeFileName_(className) + '_' +
                   sanitizeFileName_(studentName) + '_' +
                   String(target.score).replace('.', '_') + 'd_' + timestampStr +
                   (payload.examType === 'alt' ? '_HoaNhap' : '') + '.png';

  // Lần gửi trước có thể đã tạo file nhưng mất mạng trước khi gắn link -> dùng lại, không tạo trùng
  const classFolder = getClassFolder_(className);
  const sameName = classFolder.getFilesByName(fileName);
  let file;
  if (sameName.hasNext()) {
    file = sameName.next();
  } else {
    const base64Clean = String(payload.proofImageBase64).replace(/^data:image\\/\\w+;base64,/, '');
    file = classFolder.createFile(Utilities.newBlob(Utilities.base64Decode(base64Clean), 'image/png', fileName));
  }

  try {
    return withLock_(function () {
      // Tìm lại vị trí dòng vì trong lúc tải ảnh có thể đã có dòng bị xóa
      const row = locate();
      if (!row) {
        file.setTrashed(true);
        return { ok: false, notFound: true, error: 'Giáo viên đã xóa kết quả này để cho thi lại.' };
      }
      if (row.driveFileId) {
        if (row.driveFileId !== file.getId()) file.setTrashed(true);
        return { ok: true, proofUrl: row.proofUrl, driveFileId: row.driveFileId };
      }
      env.resultSheet.getRange(row.rowNumber, COL_PROOF_URL, 1, 2).setValues([[file.getUrl(), file.getId()]]);
      return { ok: true, proofUrl: file.getUrl(), driveFileId: file.getId() };
    });
  } catch (err) {
    if (err.busy) return { ok: false, busy: true, error: err.message };
    throw err;
  }
}

/* ============================================================================
 * CÁC THAO TÁC QUẢN TRỊ CỦA GIÁO VIÊN
 * ============================================================================ */

function verifyTeacherPassword_(inputPassword) {
  const env = ensureSheets_();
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
  const env = ensureSheets_();
  const outcome = withLock_(function () { return writeExamConfig_(env, newConfig, newPassword); });
  clearPublicCache_();
  return outcome;
}

function writeExamConfig_(env, newConfig, newPassword) {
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
    if (newConfig.altExam) cfg.altExam = JSON.stringify(cleanAltExam_(newConfig.altExam));
    if (newConfig.schoolName !== undefined) cfg.schoolName = String(newConfig.schoolName).trim();
  }

  if (newPassword && String(newPassword).trim().length >= 4) {
    cfg.teacherPassword = String(newPassword).trim();
  }

  replaceTable_(env.configSheet, CONFIG_HEADERS, Object.keys(cfg).map(function (k) {
    return [k, cfg[k]];
  }));

  return { ok: true, message: 'Đã lưu cấu hình bài kiểm tra 2 phần lên Google Drive!' };
}

function saveClassRoster_(classesArray) {
  const env = ensureSheets_();
  const rows = [];

  (classesArray || []).forEach(function (clsObj) {
    const clsName = String(clsObj.className || '').trim();
    if (!clsName) return;
    const students = Array.isArray(clsObj.students) ? clsObj.students : [];
    if (students.length === 0) {
      rows.push([clsName, '', '']);
    } else {
      students.forEach(function (s) {
        const sName = typeof s === 'string' ? s.trim() : String((s && s.name) || '').trim();
        const isAlt = Boolean(s && s.examType === 'alt');
        if (sName) rows.push([clsName, sName, isAlt ? LABEL_ALT_EXAM : '']);
      });
    }
  });

  withLock_(function () { replaceTable_(env.studentSheet, STUDENT_HEADERS, rows); });
  clearPublicCache_();

  return { ok: true, message: 'Đã cập nhật danh sách lớp & học sinh lên Google Drive!' };
}

/** Đổi tên lớp ở mọi nơi: danh sách học sinh, bảng điểm, lớp được phép thi & thư mục ảnh trên Drive. */
function renameClass_(oldNameRaw, newNameRaw) {
  const oldName = String(oldNameRaw || '').trim();
  const newName = String(newNameRaw || '').trim();
  if (!oldName || !newName) return { ok: false, error: 'Thiếu tên lớp cũ hoặc tên lớp mới.' };

  const env = ensureSheets_();
  const isSame = function (a, b) { return a.toLowerCase() === b.toLowerCase(); };

  const outcome = withLock_(function () {
    const classNames = readClasses_(env.studentSheet).map(function (c) { return c.className; });
    if (classNames.indexOf(oldName) === -1) {
      return { ok: false, error: 'Không tìm thấy Lớp "' + oldName + '" trong danh sách.' };
    }
    if (classNames.some(function (c) { return c !== oldName && isSame(c, newName); })) {
      return { ok: false, error: 'Lớp "' + newName + '" đã tồn tại.' };
    }

    // Bảng điểm có thể còn điểm của một lớp đã xóa trùng tên mới -> không trộn lẫn điểm 2 lớp
    const resultRows = findRowsByClass_(env.resultSheet, COL_CLASS, oldName);
    if (!isSame(oldName, newName) && findRowsByClass_(env.resultSheet, COL_CLASS, newName).length > 0) {
      return { ok: false, error: 'Bảng điểm còn kết quả cũ mang tên Lớp "' + newName + '". Hãy chọn tên khác hoặc xóa các kết quả đó trước.' };
    }

    setTextInRows_(env.studentSheet, 1, findRowsByClass_(env.studentSheet, 1, oldName), newName);
    setTextInRows_(env.resultSheet, COL_CLASS, resultRows, newName);

    const allowed = parseAllowedClassesConfig_(readConfigMap_(env.configSheet).examAllowedClasses);
    if (allowed.some(function (c) { return isSame(c, oldName); })) {
      writeExamConfig_(env, {
        examAllowedClasses: allowed.map(function (c) { return isSame(c, oldName) ? newName : c; })
      });
    }
    return { ok: true, message: 'Đã đổi tên Lớp "' + oldName + '" thành "' + newName + '".' };
  });

  if (outcome.ok) {
    clearPublicCache_();
    try { renameClassFolder_(oldName, newName); } catch (ignore) {}
  }
  return outcome;
}

function findRowsByClass_(sheet, column, className) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const target = className.toLowerCase();
  const rows = [];
  sheet.getRange(2, column, lastRow - 1, 1).getValues().forEach(function (r, i) {
    if (String(r[0] || '').trim().toLowerCase() === target) rows.push(i + 2);
  });
  return rows;
}

function setTextInRows_(sheet, column, rowNumbers, text) {
  rowNumbers.forEach(function (row) {
    sheet.getRange(row, column, 1, 1).setNumberFormats([['@']]).setValues([[text]]);
  });
}

function renameClassFolder_(oldName, newName) {
  const oldFolderName = 'Lop_' + sanitizeFileName_(oldName);
  const newFolderName = 'Lop_' + sanitizeFileName_(newName);
  if (oldFolderName === newFolderName) return;

  const root = ensureRootFolder_();
  const found = root.getFoldersByName(oldFolderName);
  // Đã có sẵn thư mục mang tên mới thì giữ nguyên cả hai, ảnh mới sẽ vào thư mục tên mới
  if (!found.hasNext() || root.getFoldersByName(newFolderName).hasNext()) return;

  const folder = found.next();
  folder.setName(newFolderName);
  const props = PropertiesService.getScriptProperties();
  props.setProperty('CLASS_FOLDER_' + root.getId() + '_' + newFolderName, folder.getId());
  props.deleteProperty('CLASS_FOLDER_' + root.getId() + '_' + oldFolderName);
}

function resetStudentResult_(className, studentName, resetAllInClass) {
  const env = ensureSheets_();
  const targetClass = String(className || '').trim().toLowerCase();
  const targetKey = makeStudentKey_(className, studentName);
  const fileIds = [];

  const removedCount = withLock_(function () {
    const lastRow = env.resultSheet.getLastRow();
    if (lastRow < 2) return 0;
    const people = env.resultSheet.getRange(2, COL_CLASS, lastRow - 1, 2).getValues();
    const files = env.resultSheet.getRange(2, COL_FILE_ID, lastRow - 1, 1).getValues();
    let count = 0;
    for (let i = people.length - 1; i >= 0; i--) {
      const matched = resetAllInClass
        ? String(people[i][0] || '').trim().toLowerCase() === targetClass
        : makeStudentKey_(people[i][0], people[i][1]) === targetKey;
      if (!matched) continue;
      if (files[i][0]) fileIds.push(String(files[i][0]));
      env.resultSheet.deleteRow(i + 2);
      count++;
    }
    return count;
  });

  clearPublicCache_();
  fileIds.forEach(function (id) {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (ignore) {}
  });

  return {
    ok: true,
    removedCount: removedCount,
    message: 'Đã xóa kết quả cũ và mở khóa cho phép thi lại (' + removedCount + ' lượt).'
  };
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
    .replace(/[\\u0300-\\u036f]/g, '')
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
`;
