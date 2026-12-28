/**
 * ============================================================================
 * LỚP GIAO TIẾP DỮ LIỆU GOOGLE DRIVE / GOOGLE SHEETS (QUA APPS SCRIPT)
 * KÈM KHO LƯU TRỮ CỤC BỘ DỰ PHÒNG KHI CHƯA GẮN URL GOOGLE APPS SCRIPT
 * (Bài thi 2 phần - Lưu Kết quả thực hành của học sinh)
 * ============================================================================
 */

(function () {
  const LS_KEY_GAS_URL = 'typing_exam_gas_url_v1';
  const LS_KEY_LOCAL_DB = 'typing_exam_local_db_2parts_v3';
  const IDB_NAME = 'TypingExamResultImageDB';
  const IDB_STORE = 'resultImages';

  // Bản Code.gs tối thiểu mà trang web này cần (xem API_VERSION trong Code.gs)
  const REQUIRED_API_VERSION = 3;

  const GAS_URL_PATTERN = /^https:\/\/script\.google\.com\/(?:macros|a\/macros\/[^\/?#]+|a\/[^\/?#]+\/macros)\/s\/[A-Za-z0-9_-]+\/exec(\?.*)?$/i;

  const IS_TEACHER_PAGE = Boolean(
    typeof document !== 'undefined' && document.body && document.body.getAttribute('data-app-page') === 'teacher'
  );

  function isValidGasUrl(url) {
    return GAS_URL_PATTERN.test(String(url || '').trim());
  }

  function getConfigUrl() {
    return String((window.TYPING_EXAM_CONFIG || {}).GOOGLE_SCRIPT_URL || '').trim();
  }

  function getUrlFromLink() {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = (params.get('drive') || params.get('gas') || '').trim();
      return isValidGasUrl(raw) ? raw : '';
    } catch (ignore) {
      return '';
    }
  }

  /**
   * - Trang Học sinh: theo đúng link đang mở (?drive=...), không có thì dùng Drive mặc định trong config.js.
   *   Không ghi nhớ lên máy, nhờ vậy máy phòng lab không bị "dính" Drive của Giáo viên khác.
   * - Trang Giáo viên: dùng Drive riêng đã lưu trên trình duyệt này, không có thì dùng mặc định.
   */
  function getScriptUrl() {
    const saved = (localStorage.getItem(LS_KEY_GAS_URL) || '').trim();
    if (IS_TEACHER_PAGE) return saved || getConfigUrl();
    return getUrlFromLink() || getConfigUrl() || saved;
  }

  function setScriptUrl(url) {
    const trimmed = String(url || '').trim();
    if (!trimmed || trimmed === getConfigUrl()) {
      localStorage.removeItem(LS_KEY_GAS_URL);
    } else {
      localStorage.setItem(LS_KEY_GAS_URL, trimmed);
    }
    return trimmed;
  }

  function isCloudConnected() {
    return isValidGasUrl(getScriptUrl());
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function requestJson(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    try {
      const res = await fetch(url, Object.assign({
        redirect: 'follow',
        credentials: 'omit',
        signal: controller.signal
      }, options));
      if (!res.ok) throw new Error('Máy chủ Google báo lỗi HTTP ' + res.status + '.');
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch (parseErr) {
        throw new Error('Phản hồi từ Google Apps Script không hợp lệ (máy chủ đang quá tải, hoặc Web App chưa đặt quyền "Bất kỳ ai").');
      }
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('Máy chủ Google phản hồi quá lâu.');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  function requireGasUrl(url) {
    if (!isValidGasUrl(url)) throw new Error('Chưa cấu hình URL Web App Google Apps Script hợp lệ.');
    return url;
  }

  async function gasGet(action, baseUrl) {
    const urlObj = new URL(requireGasUrl(baseUrl || getScriptUrl()));
    urlObj.searchParams.set('action', action);
    urlObj.searchParams.set('_t', String(Date.now()));
    return requestJson(urlObj.toString(), { method: 'GET' }, 30000);
  }

  async function gasPost(payload, baseUrl) {
    return requestJson(requireGasUrl(baseUrl || getScriptUrl()), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    }, 60000);
  }

  /* ======================== KHO LƯU TRỮ CỤC BỘ DỰ PHÒNG ======================== */

  function openResultIdb() {
    return new Promise(function (resolve) {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function () { resolve(null); };
    });
  }

  async function saveLocalResultImage(id, dataUrl) {
    const db = await openResultIdb();
    if (!db) return;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(dataUrl, id);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      } catch (e) { resolve(); }
    });
  }

  async function getLocalResultImage(id) {
    const db = await openResultIdb();
    if (!db) return null;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }

  async function deleteLocalResultImage(id) {
    const db = await openResultIdb();
    if (!db || !id) return;
    return new Promise(function (resolve) {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(id);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      } catch (e) { resolve(); }
    });
  }

  function loadLocalDb() {
    try {
      const raw = localStorage.getItem(LS_KEY_LOCAL_DB);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.config && Array.isArray(parsed.classes)) {
          return parsed;
        }
      }
    } catch (ignore) {}

    const defaults = window.TYPING_EXAM_CONFIG || {};
    const initial = {
      teacherPassword: '123456',
      config: Object.assign({
        schoolName: 'Phòng Thực hành Tin học',
        examTitle: 'Kiểm tra thực hành Kỹ năng Gõ bàn phím 10 ngón',
        enableRowHome: true,
        enableRowTop: true,
        enableRowBottom: true,
        rowHomeText: 'asdf jkl; asdf jkl; fjdk slaj ghfj dksla',
        rowTopText: 'qwer uiop qwer uiop tyru eiwo qpty rtyu',
        rowBottomText: 'zxcv m,./ zxcv m,./ bnm, zxcv vbnm cvm,',
        sampleText: 'cong cha nhu nui thai son, nghia me nhu nuoc trong nguon chay ra. ren luyen ky nang go ban phim muoi ngon giup em hoc tap nhanh va chinh xac.',
        maxScore: 5,
        timeLimitEnabled: true,
        timeLimitSeconds: 300,
        showVirtualKeyboard: true,
        showFingerHint: true,
        allowPracticeMode: true,
        allowExamMode: false,
        examAllowedClasses: []
      }, defaults.DEFAULT_EXAM_SETTINGS || {}),
      classes: JSON.parse(JSON.stringify(defaults.DEFAULT_CLASSES || [])),
      results: []
    };
    saveLocalDb(initial);
    return initial;
  }

  function saveLocalDb(db) {
    localStorage.setItem(LS_KEY_LOCAL_DB, JSON.stringify(db));
  }

  function makeStudentKey(className, studentName) {
    return String(className || '').trim().toLowerCase() + '||' +
           String(studentName || '').trim().toLowerCase();
  }

  function buildPublicDataFromLocal(db) {
    const testedMap = {};
    (db.results || []).forEach(function (r) {
      testedMap[makeStudentKey(r.className, r.studentName)] = r;
    });

    const classes = (db.classes || []).map(function (c) {
      return {
        className: c.className,
        students: (c.students || []).map(function (s) {
          const sName = typeof s === 'string' ? s : s.name;
          const hit = testedMap[makeStudentKey(c.className, sName)] || null;
          return {
            name: sName,
            examType: s && s.examType === 'alt' ? 'alt' : 'main',
            hasTested: Boolean(hit),
            score: hit ? hit.score : null,
            maxScore: hit ? hit.maxScore : null,
            submittedAt: hit ? hit.submittedAt : null
          };
        })
      };
    });

    const normalizedCfg = Object.assign({}, db.config);
    normalizedCfg.allowExamMode = normalizedCfg.allowExamMode === true;
    normalizedCfg.examAllowedClasses = Array.isArray(normalizedCfg.examAllowedClasses)
      ? normalizedCfg.examAllowedClasses.slice()
      : [];

    return {
      ok: true,
      mode: 'local',
      config: normalizedCfg,
      classes: classes,
      serverTime: new Date().toISOString()
    };
  }

  const StorageAPI = {
    getScriptUrl: getScriptUrl,
    setScriptUrl: setScriptUrl,
    isValidGasUrl: isValidGasUrl,
    isCloudConnected: isCloudConnected,

    /** true khi Code.gs đang triển khai trên Google là bản cũ, chưa hỗ trợ cách nộp bài mới. */
    isBackendOutdated(data) {
      return Boolean(data) && data.mode === 'cloud' && (Number(data.apiVersion) || 0) < REQUIRED_API_VERSION;
    },

    /** Thử kết nối tới URL mà KHÔNG đổi Drive đang dùng. */
    async pingUrl(url) {
      return gasGet('ping', url);
    },

    async getPublicData() {
      if (isCloudConnected()) {
        // Cả lớp mở trang cùng lúc có thể khiến Google từ chối vài máy -> tự thử lại
        let lastError = null;
        for (let attempt = 0; attempt < 4; attempt++) {
          if (attempt > 0) await wait(1000 * attempt + Math.random() * 1500);
          try {
            const res = await gasGet('getPublicData');
            if (!res.ok) throw new Error(res.error || 'Không tải được dữ liệu từ Google Drive.');
            res.mode = 'cloud';
            return res;
          } catch (err) {
            lastError = err;
          }
        }
        throw lastError;
      }
      return buildPublicDataFromLocal(loadLocalDb());
    },

    /** Bước 1 khi nộp lên Google Drive: chỉ ghi điểm (nhanh). */
    async submitScoreToCloud(payload, gasUrl) {
      return gasPost(Object.assign({ action: 'submitResult' }, payload), gasUrl);
    },

    /** Bước 2: tải ảnh minh chứng lên thư mục Lớp trên Drive. */
    async uploadProofToCloud(payload, gasUrl) {
      return gasPost(Object.assign({ action: 'uploadProof' }, payload), gasUrl);
    },

    /** Lưu cả điểm và ảnh vào trình duyệt khi chưa kết nối Google Drive. */
    async submitResultLocally(payload) {
      const db = loadLocalDb();
      const key = makeStudentKey(payload.className, payload.studentName);
      const duplicate = (db.results || []).find(function (r) {
        return makeStudentKey(r.className, r.studentName) === key;
      });

      if (duplicate) {
        return {
          ok: false,
          alreadyTested: true,
          error: 'Học sinh "' + payload.studentName + '" (' + payload.className + ') đã có điểm trên hệ thống (' + duplicate.score + '/' + duplicate.maxScore + ') và không được thi lại.'
        };
      }

      const localFileId = 'local_result_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      if (payload.proofImageBase64) {
        await saveLocalResultImage(localFileId, payload.proofImageBase64);
      }

      const submittedAt = new Date().toISOString();
      db.results.push({
        submittedAt: submittedAt,
        className: payload.className,
        studentName: payload.studentName,
        score: Number(payload.score) || 0,
        maxScore: Number(payload.maxScore) || 5,
        totalChars: Number(payload.totalChars) || 0,
        correctChars: Number(payload.correctChars) || 0,
        wrongChars: Number(payload.wrongChars) || 0,
        untypedChars: Number(payload.untypedChars) || 0,
        errorPercent: Number(payload.errorPercent) || 0,
        wpm: Number(payload.wpm) || 0,
        cpm: Number(payload.cpm) || 0,
        durationSeconds: Number(payload.durationSeconds) || 0,
        proofUrl: '',
        driveFileId: localFileId,
        charDetailsJson: JSON.stringify(payload.charDetails || []),
        examType: payload.examType === 'alt' ? 'alt' : 'main',
        penaltyPerChar: Number(payload.penaltyPerChar) || 0
      });
      saveLocalDb(db);

      return {
        ok: true,
        mode: 'local',
        message: 'Đã lưu Kết quả thực hành của học sinh (Kho cục bộ - Hãy kết nối Google Apps Script ở mục Giáo viên để lưu trực tiếp lên Google Drive thật).',
        driveFileId: localFileId,
        submittedAt: submittedAt
      };
    },

    async verifyTeacher(password) {
      if (isCloudConnected()) {
        return await gasPost({ action: 'verifyTeacher', password: password });
      }
      const db = loadLocalDb();
      if (String(password || '') === String(db.teacherPassword || '123456')) {
        return { ok: true };
      }
      return { ok: false, error: 'Mật khẩu Giáo viên không chính xác (Mặc định: 123456).' };
    },

    async getTeacherData(password) {
      if (isCloudConnected()) {
        const res = await gasPost({ action: 'getTeacherData', password: password });
        if (!res.ok) throw new Error(res.error || 'Không tải được dữ liệu Giáo viên.');
        res.mode = 'cloud';
        return res;
      }
      const db = loadLocalDb();
      if (String(password || '') !== String(db.teacherPassword || '123456')) {
        throw new Error('Mật khẩu Giáo viên không chính xác.');
      }
      const pub = buildPublicDataFromLocal(db);
      return {
        ok: true,
        mode: 'local',
        config: pub.config,
        classes: pub.classes,
        results: (db.results || []).slice(),
        spreadsheetUrl: '',
        driveFolderUrl: ''
      };
    },

    async saveExamConfig(password, config, newPassword) {
      if (isCloudConnected()) {
        return await gasPost({
          action: 'saveExamConfig',
          password: password,
          config: config,
          newPassword: newPassword || ''
        });
      }
      const db = loadLocalDb();
      if (String(password || '') !== String(db.teacherPassword || '123456')) {
        return { ok: false, error: 'Mật khẩu Giáo viên không hợp lệ.' };
      }
      db.config = Object.assign({}, db.config, config);
      if (newPassword && String(newPassword).trim().length >= 4) {
        db.teacherPassword = String(newPassword).trim();
      }
      saveLocalDb(db);
      return { ok: true, message: 'Đã lưu cấu hình bài kiểm tra 2 phần!' };
    },

    async saveRoster(password, classesArray) {
      if (isCloudConnected()) {
        return await gasPost({
          action: 'saveRoster',
          password: password,
          classes: classesArray
        });
      }
      const db = loadLocalDb();
      if (String(password || '') !== String(db.teacherPassword || '123456')) {
        return { ok: false, error: 'Mật khẩu Giáo viên không hợp lệ.' };
      }
      db.classes = (classesArray || []).map(function (c) {
        return {
          className: String(c.className || '').trim(),
          students: (c.students || []).map(function (s) {
            return {
              name: (typeof s === 'string' ? s : String(s.name || '')).trim(),
              examType: s.examType === 'alt' ? 'alt' : 'main'
            };
          }).filter(function (s) { return Boolean(s.name); })
        };
      }).filter(function (c) { return Boolean(c.className); });
      saveLocalDb(db);
      return { ok: true, message: 'Đã cập nhật danh sách lớp học và học sinh!' };
    },

    async renameClass(password, oldName, newName) {
      if (isCloudConnected()) {
        const res = await gasPost({ action: 'renameClass', password: password, oldName: oldName, newName: newName });
        if (!res.ok && /Action POST không hợp lệ/.test(res.error || '')) {
          return { ok: false, error: 'Mã Code.gs trên Google chưa có chức năng đổi tên lớp. Hãy dán lại mã mới ở Tab 4 và Triển khai "Phiên bản mới".' };
        }
        return res;
      }
      const db = loadLocalDb();
      if (String(password || '') !== String(db.teacherPassword || '123456')) {
        return { ok: false, error: 'Mật khẩu Giáo viên không hợp lệ.' };
      }
      const same = function (a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); };
      if (!same(oldName, newName) && db.results.some(function (r) { return same(r.className, newName); })) {
        return { ok: false, error: 'Bảng điểm còn kết quả cũ mang tên Lớp "' + newName + '". Hãy chọn tên khác.' };
      }
      db.classes.concat(db.results).forEach(function (item) {
        if (same(item.className, oldName)) item.className = newName;
      });
      db.config.examAllowedClasses = (db.config.examAllowedClasses || []).map(function (c) { return same(c, oldName) ? newName : c; });
      saveLocalDb(db);
      return { ok: true, message: 'Đã đổi tên Lớp "' + oldName + '" thành "' + newName + '".' };
    },

    async resetStudentResult(password, className, studentName, resetAllInClass) {
      if (isCloudConnected()) {
        return await gasPost({
          action: 'resetStudentResult',
          password: password,
          className: className,
          studentName: studentName,
          resetAllInClass: Boolean(resetAllInClass)
        });
      }
      const db = loadLocalDb();
      if (String(password || '') !== String(db.teacherPassword || '123456')) {
        return { ok: false, error: 'Mật khẩu Giáo viên không hợp lệ.' };
      }
      const targetCls = String(className || '').trim().toLowerCase();
      const targetStu = String(studentName || '').trim().toLowerCase();
      const remaining = [];
      let removed = 0;

      for (let i = 0; i < (db.results || []).length; i++) {
        const r = db.results[i];
        const matchCls = String(r.className || '').trim().toLowerCase() === targetCls;
        const matchStu = String(r.studentName || '').trim().toLowerCase() === targetStu;
        if (resetAllInClass ? matchCls : (matchCls && matchStu)) {
          if (r.driveFileId && r.driveFileId.indexOf('local_result_') === 0) {
            await deleteLocalResultImage(r.driveFileId);
          }
          removed++;
        } else {
          remaining.push(r);
        }
      }
      db.results = remaining;
      saveLocalDb(db);
      return { ok: true, removedCount: removed, message: 'Đã xóa kết quả cũ và mở khóa thi lại (' + removed + ' học sinh).' };
    },

    async getProofImage(password, driveFileId) {
      if (!driveFileId) {
        return { ok: false, error: 'Không tìm thấy mã ảnh Kết quả thực hành của học sinh.' };
      }
      if (String(driveFileId).indexOf('local_result_') === 0) {
        const dataUrl = await getLocalResultImage(driveFileId);
        if (!dataUrl) return { ok: false, error: 'Không tìm thấy ảnh Kết quả thực hành trong bộ nhớ trình duyệt.' };
        return { ok: true, dataUrl: dataUrl, fileName: driveFileId + '.png', fileUrl: '' };
      }
      if (isCloudConnected()) {
        return await gasPost({
          action: 'getProofImage',
          password: password,
          driveFileId: driveFileId
        });
      }
      return { ok: false, error: 'Chưa kết nối Google Drive để tải ảnh Kết quả thực hành của học sinh.' };
    },

    /**
     * Đề & danh sách lớp Giáo viên đã tự nhập ở chế độ cục bộ trên máy này.
     * Trả null nếu kho cục bộ chỉ có 2 lớp mẫu, để không bao giờ ghi đè lớp thật bằng dữ liệu mẫu.
     */
    getLocalSetupSummary() {
      const localDb = loadLocalDb();
      const toNames = function (classes) {
        return JSON.stringify((classes || []).map(function (c) {
          return [c.className, (c.students || []).map(function (s) { return typeof s === 'string' ? s : s.name; })];
        }));
      };
      const samples = (window.TYPING_EXAM_CONFIG || {}).DEFAULT_CLASSES || [];
      if (localDb.classes.length === 0 || toNames(localDb.classes) === toNames(samples)) return null;
      return {
        classCount: localDb.classes.length,
        studentCount: localDb.classes.reduce(function (sum, c) { return sum + (c.students || []).length; }, 0)
      };
    },

    async pushLocalSetupToCloud(cloudPassword) {
      if (!isCloudConnected()) throw new Error('Chưa kết nối Google Apps Script.');
      const localDb = loadLocalDb();
      const r1 = await gasPost({
        action: 'saveExamConfig',
        password: cloudPassword,
        config: localDb.config
      });
      if (!r1.ok) throw new Error(r1.error || 'Lỗi đồng bộ cấu hình đề thi.');
      const r2 = await gasPost({
        action: 'saveRoster',
        password: cloudPassword,
        classes: localDb.classes
      });
      if (!r2.ok) throw new Error(r2.error || 'Lỗi đồng bộ danh sách lớp.');
      return { ok: true, message: 'Đã đẩy toàn bộ đề thi 2 phần và danh sách lớp lên Google Drive thành công!' };
    }
  };

  window.StorageAPI = StorageAPI;
})();
