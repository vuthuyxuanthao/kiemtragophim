/**
 * ============================================================================
 * BỘ ĐIỀU KHIỂN CHÍNH - PHẦN MỀM KIỂM TRA KỸ NĂNG GÕ BÀN PHÍM
 * - Cấu trúc đề gồm 2 Phần:
 *   + Phần 1: Gõ chính xác các ký tự Hàng phím cơ sở, Hàng phím trên, Hàng phím dưới
 *   + Phần 2: Hoàn thành bài gõ văn bản ngắn không dấu
 * - Cơ chế khóa lỗi chuẩn: Mỗi phím gõ sai bị khóa màu đỏ ngay, bắt buộc phải
 *   gõ lại đúng phím đó mới qua ký tự kế tiếp và vẫn tính 1 lỗi sai.
 * - Tính điểm: Không miễn phạt lỗi; mỗi ký tự sai/bỏ trống trừ 0.1đ; làm tròn
 *   xuống theo bậc 0.5; gõ >= 30% đề giữ điểm sàn tối thiểu 1.5đ; WPM tham khảo.
 * - Lưu bảng điểm & ảnh "Kết quả thực hành của học sinh" về Google Drive Giáo viên.
 * ============================================================================
 */

(function () {
  /* ======================== TRẠNG THÁI ỨNG DỤNG ======================== */

  const state = {
    activeView: 'student',
    studentMode: 'exam',
    publicData: {
      mode: 'local',
      config: Object.assign({}, (window.TYPING_EXAM_CONFIG || {}).DEFAULT_EXAM_SETTINGS),
      classes: []
    },
    exam: {
      active: false,
      mode: 'exam',
      className: '',
      studentName: '',
      sections: [],
      records: [],
      wrongCharHits: {},
      practiceSnapshot: null,
      currentIndex: 0,
      startedAtMs: 0,
      timerId: null,
      timeLimitEnabled: true,
      timeLimitSeconds: 300,
      elapsedSeconds: 0,
      submissionId: '',
      examType: 'main',
      cfg: null,
      lastSubmission: null
    },
    teacher: {
      loggedIn: false,
      password: '',
      config: null,
      classes: [],
      results: [],
      selectedClassName: '',
      rosterDirty: false,
      savedClassNames: [],
      spreadsheetUrl: '',
      driveFolderUrl: ''
    }
  };

  /* ======================== CHUẨN HÓA VĂN BẢN KHÔNG DẤU ======================== */

  function normalizeUnicodeText(str) {
    return String(str || '')
      .normalize('NFC')
      .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
      .replace(/[\u2018\u2019\u201A]/g, "'")
      .replace(/[\u2013\u2014\u2212]/g, '-')
      .replace(/\u2026/g, '...')
      .replace(/\u00A0/g, ' ');
  }

  function toUnaccentedPassage(str) {
    return normalizeUnicodeText(str)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function buildExamSections(opts) {
    const defaults = (window.TYPING_EXAM_CONFIG || {}).DEFAULT_ROW_DRILLS || {};
    const home = toUnaccentedPassage(opts.homeText !== undefined ? opts.homeText : defaults.home || 'asdf jkl;');
    const top = toUnaccentedPassage(opts.topText !== undefined ? opts.topText : defaults.top || 'qwer uiop');
    const bottom = toUnaccentedPassage(opts.bottomText !== undefined ? opts.bottomText : defaults.bottom || 'zxcv m,./');
    const passage = toUnaccentedPassage(opts.passageText || '');

    const enabledPart1 = [];
    if (opts.useHome && home.length > 0) {
      enabledPart1.push({ id: 'p1_home', shortName: 'Hàng phím cơ sở', text: home });
    }
    if (opts.useTop && top.length > 0) {
      enabledPart1.push({ id: 'p1_top', shortName: 'Hàng phím trên', text: top });
    }
    if (opts.useBottom && bottom.length > 0) {
      enabledPart1.push({ id: 'p1_bottom', shortName: 'Hàng phím dưới', text: bottom });
    }

    const sections = [];
    enabledPart1.forEach(function (item, idx) {
      const code = enabledPart1.length === 1 ? 'Phần 1' : ('1.' + (idx + 1));
      const upperName = item.shortName.toUpperCase();
      sections.push({
        id: item.id,
        partGroup: 1,
        shortNum: code,
        shortName: item.shortName,
        badge: (enabledPart1.length === 1 ? 'PHẦN 1: ' : ('PHẦN ' + code + ': ')) + upperName,
        title: 'Phần ' + code.replace('Phần ', '') + ' — ' + item.shortName,
        text: item.text
      });
    });

    if (passage.length > 0) {
      sections.push({
        id: 'p2_passage',
        partGroup: 2,
        shortNum: 'Phần 2',
        shortName: 'Bài gõ văn bản ngắn',
        badge: 'PHẦN 2: BÀI GÕ VĂN BẢN NGẮN',
        title: 'Phần 2 — Bài gõ văn bản ngắn',
        text: passage
      });
    }

    return sections;
  }

  function buildExamSectionsFromConfig(cfg) {
    return buildExamSections({
      useHome: cfg.enableRowHome !== false,
      useTop: cfg.enableRowTop !== false,
      useBottom: cfg.enableRowBottom !== false,
      homeText: cfg.rowHomeText,
      topText: cfg.rowTopText,
      bottomText: cfg.rowBottomText,
      passageText: cfg.sampleText || ''
    });
  }

  /* ======================== ĐỀ CHUNG & ĐỀ HÒA NHẬP ======================== */

  function getAltExamSettings(cfg) {
    return Object.assign({}, (window.TYPING_EXAM_CONFIG || {}).DEFAULT_ALT_EXAM_SETTINGS, (cfg || {}).altExam || {});
  }

  /** Trả về cấu hình đề thực tế của 1 học sinh: em học hòa nhập dùng nội dung, thời gian & mức trừ lỗi riêng. */
  function resolveExamConfig(cfg, examType) {
    return examType === 'alt' ? Object.assign({}, cfg, getAltExamSettings(cfg)) : cfg;
  }

  function findStudentInPublicData(className, studentName) {
    const cls = (state.publicData.classes || []).find(function (c) { return c.className === className; });
    return (cls && (cls.students || []).find(function (s) { return s.name === studentName; })) || null;
  }

  function getSelectedStudentExamConfig() {
    const stu = findStudentInPublicData(
      document.getElementById('student-class-select').value,
      document.getElementById('student-name-select').value
    );
    return resolveExamConfig(state.publicData.config || {}, stu ? stu.examType : 'main');
  }

  function getSelectedPracticePassageText(cfg) {
    const sel = document.getElementById('practice-passage-select');
    const val = sel ? sel.value : '__TEACHER__';
    if (val === '__NONE__') return '';
    if (val === '__TEACHER__') return cfg.sampleText || '';
    const presets = (window.TYPING_EXAM_CONFIG || {}).SAMPLE_PASSAGES || [];
    const hit = presets.find(function (p) { return p.id === val; });
    return hit ? hit.text : (cfg.sampleText || '');
  }

  function buildPracticeSectionsFromUI(cfg) {
    const defaults = (window.TYPING_EXAM_CONFIG || {}).DEFAULT_ROW_DRILLS || {};
    const chkHome = document.getElementById('chk-pr-row-home');
    const chkTop = document.getElementById('chk-pr-row-top');
    const chkBottom = document.getElementById('chk-pr-row-bottom');

    return buildExamSections({
      useHome: chkHome ? chkHome.checked : true,
      useTop: chkTop ? chkTop.checked : true,
      useBottom: chkBottom ? chkBottom.checked : true,
      homeText: cfg.rowHomeText || defaults.home,
      topText: cfg.rowTopText || defaults.top,
      bottomText: cfg.rowBottomText || defaults.bottom,
      passageText: getSelectedPracticePassageText(cfg)
    });
  }

  function normalizeExamAllowedClasses(val) {
    if (Array.isArray(val)) {
      return val.map(function (c) { return String(c || '').trim(); }).filter(Boolean);
    }
    const str = String(val || '').trim();
    if (!str) return [];
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parsed.map(function (c) { return String(c || '').trim(); }).filter(Boolean);
      }
    } catch (ignore) {}
    return str.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function isClassAllowedForExam(className, cfg) {
    if (!cfg || cfg.allowExamMode !== true) return false;
    const allowedList = normalizeExamAllowedClasses(cfg.examAllowedClasses);
    const target = String(className || '').trim().toLowerCase();
    if (!target) return false;
    return allowedList.some(function (c) { return c.toLowerCase() === target; });
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function getErrorPenaltyPerChar(cfg) {
    return Number((cfg || {}).errorPenaltyPerChar) || Number((window.TYPING_EXAM_CONFIG || {}).ERROR_PENALTY_PER_CHAR) || 0.1;
  }

  function floorToHalf(n) {
    const val = Math.max(0, round2(Number(n) || 0));
    return Math.floor((val * 2) + 1e-9) / 2;
  }

  function formatScore(n) {
    const val = round2(Number(n) || 0);
    return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
  }

  function formatMMSS(totalSec) {
    const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function formatDateTimeVN(isoOrDate) {
    if (!isoOrDate) return '--';
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (isNaN(d.getTime())) return String(isoOrDate);
    return d.toLocaleString('vi-VN', {
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatCharLabel(ch) {
    if (ch === ' ') return 'Space (Phím Cách)';
    return ch;
  }

  /* ======================== THÔNG BÁO TOAST & MODAL XÁC NHẬN ======================== */

  function showToast(message, type) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast toast-' + (type || 'info');
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(function () {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 260);
    }, 3600);
  }

  let dismissOpenConfirm = null;

  function askConfirm(title, message, labels) {
    if (dismissOpenConfirm) dismissOpenConfirm();
    return new Promise(function (resolve) {
      const modal = document.getElementById('confirm-modal');
      document.getElementById('confirm-modal-title').textContent = title || 'Xác nhận';
      document.getElementById('confirm-modal-message').textContent = message || '';

      const btnOk = document.getElementById('btn-confirm-ok');
      const btnCancel = document.getElementById('btn-confirm-cancel');
      btnOk.textContent = (labels && labels.ok) || 'Đồng ý';
      btnCancel.textContent = (labels && labels.cancel) || 'Hủy bỏ';
      modal.classList.remove('hidden');

      function cleanup(ans) {
        modal.classList.add('hidden');
        btnOk.removeEventListener('click', onOk);
        btnCancel.removeEventListener('click', onCancel);
        dismissOpenConfirm = null;
        resolve(ans);
      }
      function onOk() { cleanup(true); }
      function onCancel() { cleanup(false); }

      btnOk.addEventListener('click', onOk);
      btnCancel.addEventListener('click', onCancel);
      dismissOpenConfirm = onCancel;
    });
  }

  function formatPassageTitle(p) {
    return p.title + ' (' + toUnaccentedPassage(p.text).length + ' ký tự)';
  }

  /* ======================== NHẬN DIỆN TRANG & TRẠNG THÁI GOOGLE DRIVE ======================== */

  function getAppPageRole() {
    const attr = document.body ? document.body.getAttribute('data-app-page') : '';
    if (attr === 'teacher' || attr === 'student') return attr;
    if (document.getElementById('teacher-view') && !document.getElementById('student-view')) {
      return 'teacher';
    }
    return 'student';
  }

  function updateDriveBadge() {
    const badge = document.getElementById('drive-connection-badge');
    const text = document.getElementById('drive-badge-text');
    const teacherAlert = document.getElementById('teacher-cloud-alert');
    const cloud = window.StorageAPI.isCloudConnected();

    if (cloud) {
      if (badge && text) {
        badge.className = 'drive-badge drive-badge-cloud';
        text.textContent = 'Google Drive';
      }
      if (teacherAlert) teacherAlert.classList.add('hidden');
    } else {
      if (badge && text) {
        badge.className = 'drive-badge drive-badge-local';
        text.textContent = 'Cục bộ';
      }
      if (teacherAlert && state.teacher.loggedIn) teacherAlert.classList.remove('hidden');
    }
  }

  function showStudentStage(stageId) {
    ['student-login-stage', 'student-exam-stage', 'student-result-stage'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('active', id === stageId);
    });
  }

  /* ============================================================================
   * PHẦN 1: GIAO DIỆN HỌC SINH - ĐĂNG NHẬP CHỌN LỚP & HỌ TÊN
   * ============================================================================ */

  function initPracticeControls() {
    const sel = document.getElementById('practice-passage-select');
    if (!sel) return;
    sel.innerHTML = '<option value="__TEACHER__">✨ Bài ngắn theo Đề Giáo viên đang cài</option>';
    const presets = (window.TYPING_EXAM_CONFIG || {}).SAMPLE_PASSAGES || [];
    presets.forEach(function (p) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = formatPassageTitle(p);
      sel.appendChild(opt);
    });
    const noneOpt = document.createElement('option');
    noneOpt.value = '__NONE__';
    noneOpt.textContent = '🚫 Không gõ Phần 2 (Chỉ luyện hàng phím)';
    sel.appendChild(noneOpt);
  }

  function syncAccessModesUI() {
    const cfg = state.publicData.config || {};
    const allowExam = cfg.allowExamMode === true;
    const allowPractice = cfg.allowPracticeMode !== false;

    const btnExam = document.getElementById('btn-mode-exam');
    const btnPractice = document.getElementById('btn-mode-practice');
    const examLockedNotice = document.getElementById('exam-locked-notice');
    const practiceLockedNotice = document.getElementById('practice-locked-notice');

    if (btnExam) btnExam.disabled = !allowExam;
    if (btnPractice) btnPractice.disabled = !allowPractice;
    if (examLockedNotice) examLockedNotice.classList.toggle('hidden', allowExam);
    if (practiceLockedNotice) practiceLockedNotice.classList.toggle('hidden', allowPractice);

    if (!allowExam && !allowPractice) {
      setStudentMode('locked');
    } else if (state.studentMode === 'locked') {
      setStudentMode(allowExam ? 'exam' : 'practice');
    } else if (!allowExam && state.studentMode === 'exam' && allowPractice) {
      setStudentMode('practice');
    } else if (!allowPractice && state.studentMode === 'practice' && allowExam) {
      setStudentMode('exam');
    } else {
      setStudentMode(state.studentMode);
    }
  }

  function syncPracticePresetChips() {
    const hEl = document.getElementById('chk-pr-row-home');
    const tEl = document.getElementById('chk-pr-row-top');
    const bEl = document.getElementById('chk-pr-row-bottom');
    if (!hEl || !tEl || !bEl) return;

    const h = hEl.checked;
    const t = tEl.checked;
    const b = bEl.checked;
    let matched = '';
    if (h && !t && !b) matched = 'home-only';
    else if (!h && t && !b) matched = 'top-only';
    else if (!h && !t && b) matched = 'bottom-only';
    else if (h && t && b) matched = 'all';
    else if (!h && !t && !b) matched = 'none';

    document.querySelectorAll('.preset-chip-btn[data-practice-preset]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-practice-preset') === matched);
    });
  }

  function applyPracticeRowPreset(presetKey) {
    const map = {
      'home-only':   { home: true,  top: false, bottom: false },
      'top-only':    { home: false, top: true,  bottom: false },
      'bottom-only': { home: false, top: false, bottom: true  },
      'all':         { home: true,  top: true,  bottom: true  },
      'none':        { home: false, top: false, bottom: false }
    };
    const preset = map[presetKey];
    if (!preset) return;
    document.getElementById('chk-pr-row-home').checked = preset.home;
    document.getElementById('chk-pr-row-top').checked = preset.top;
    document.getElementById('chk-pr-row-bottom').checked = preset.bottom;
    syncPracticeUIState();
  }

  function syncPracticeUIState() {
    syncPracticePresetChips();
    const cfg = state.publicData.config || {};
    const sections = buildPracticeSectionsFromUI(cfg);
    const hasContent = sections.length > 0;

    const warnEl = document.getElementById('practice-empty-warning');
    const btnStart = document.getElementById('btn-start-practice');
    if (warnEl) warnEl.classList.toggle('hidden', hasContent);
    if (btnStart) btnStart.disabled = !hasContent;

    renderExamBriefing();
  }

  function setStudentMode(targetMode) {
    const cfg = state.publicData.config || {};
    const allowExam = cfg.allowExamMode === true;
    const allowPractice = cfg.allowPracticeMode !== false;

    if (targetMode === 'exam' && !allowExam) {
      if (allowPractice) {
        targetMode = 'practice';
      } else {
        targetMode = 'locked';
      }
    } else if (targetMode === 'practice' && !allowPractice) {
      if (allowExam) {
        targetMode = 'exam';
      } else {
        targetMode = 'locked';
      }
    }

    if (targetMode !== 'practice' && targetMode !== 'locked') {
      targetMode = allowExam ? 'exam' : (allowPractice ? 'practice' : 'locked');
    }

    state.studentMode = targetMode;
    const isExam = targetMode === 'exam';
    const isPractice = targetMode === 'practice';
    const isAllLocked = targetMode === 'locked';

    const btnExam = document.getElementById('btn-mode-exam');
    const btnPractice = document.getElementById('btn-mode-practice');
    if (btnExam) {
      btnExam.classList.toggle('active', isExam);
      btnExam.setAttribute('aria-selected', String(isExam));
    }
    if (btnPractice) {
      btnPractice.classList.toggle('active', isPractice);
      btnPractice.setAttribute('aria-selected', String(isPractice));
    }

    document.getElementById('student-all-locked-box').classList.toggle('hidden', !isAllLocked);
    document.getElementById('exam-login-fields').classList.toggle('hidden', !isExam);
    document.getElementById('practice-setup-fields').classList.toggle('hidden', !isPractice);

    const pillEl = document.getElementById('login-card-pill');
    const titleEl = document.getElementById('login-card-title');
    const descEl = document.getElementById('login-card-desc');
    if (isAllLocked) {
      pillEl.textContent = '🔒 TẠM KHÓA';
      titleEl.textContent = 'Chưa mở phòng thi';
      descEl.textContent = '';
    } else if (isPractice) {
      pillEl.textContent = '🎯 ÔN TẬP';
      titleEl.textContent = 'Chọn bài luyện';
      descEl.textContent = '';
      syncPracticeUIState();
    } else {
      pillEl.textContent = '📝 KIỂM TRA';
      titleEl.textContent = 'Chọn Lớp & Tên';
      descEl.textContent = '';
      renderExamBriefing();
    }
  }

  async function loadPublicDataForStudent(showFeedback) {
    const classSelect = document.getElementById('student-class-select');
    const prevClass = classSelect.value;

    try {
      const data = await window.StorageAPI.getPublicData();
      state.publicData = data;
      updateDriveBadge();
      syncAccessModesUI();
      renderStudentClassDropdown(prevClass);
      renderExamBriefing();
      if (showFeedback) {
        showToast('Đã cập nhật trạng thái phòng thi và danh sách lớp mới nhất!', 'success');
      }
    } catch (err) {
      showToast('Lỗi tải dữ liệu: ' + (err.message || err), 'error');
    }
  }

  function renderExamBriefing() {
    const isPractice = state.studentMode === 'practice';
    const cfg = isPractice ? (state.publicData.config || {}) : getSelectedStudentExamConfig();
    const sections = isPractice ? buildPracticeSectionsFromUI(cfg) : buildExamSectionsFromConfig(cfg);
    let p1Chars = 0;
    let p2Chars = 0;
    sections.forEach(function (s) {
      if (s.partGroup === 1) p1Chars += s.text.length;
      else p2Chars += s.text.length;
    });
    const totalChars = p1Chars + p2Chars;

    document.getElementById('brief-penalty-chip').textContent =
      'Sai -' + formatScore(getErrorPenaltyPerChar(isPractice ? null : cfg)) + 'đ';
    document.getElementById('header-school-subtitle').textContent = cfg.schoolName || 'Phòng Thực hành Tin học';
    document.getElementById('brief-step-pill').textContent = isPractice
      ? '🎯 ÔN TẬP • KHÔNG LƯU DRIVE'
      : '📝 2 PHẦN • KHÔNG DẤU';
    document.getElementById('brief-exam-title').textContent = isPractice
      ? 'Tự luyện 10 ngón'
      : (cfg.examTitle || 'Thực hành Gõ 10 ngón');
    document.getElementById('brief-char-count').textContent = totalChars + ' ký tự (P1: ' + p1Chars + ' • P2: ' + p2Chars + ')';
    document.getElementById('brief-max-score').textContent = formatScore(cfg.maxScore || 5) + ' điểm';

    if (isPractice) {
      const prNoTimer = document.getElementById('practice-no-timer');
      const noTimer = prNoTimer ? prNoTimer.checked : true;
      document.getElementById('brief-time-limit').textContent = (noTimer || !cfg.timeLimitEnabled)
        ? 'Không giới hạn'
        : formatMMSS(cfg.timeLimitSeconds || 300);
      document.getElementById('brief-storage-mode').textContent = 'Tự luyện';
    } else {
      document.getElementById('brief-time-limit').textContent = cfg.timeLimitEnabled
        ? formatMMSS(cfg.timeLimitSeconds || 300)
        : 'Không giới hạn';
      document.getElementById('brief-storage-mode').textContent = window.StorageAPI.isCloudConnected()
        ? 'Google Drive'
        : 'Cục bộ';
    }

    const p1Sections = sections.filter(function (s) { return s.partGroup === 1; });
    const p1Desc = p1Sections.length > 0
      ? p1Sections.map(function (s) {
          return escapeHtml(s.shortName) + ' (<code>' + escapeHtml(s.text.slice(0, 14)) + (s.text.length > 14 ? '...' : '') + '</code>)';
        }).join(' → ')
      : '<em>Không chọn</em>';

    const p2Sec = sections.find(function (s) { return s.partGroup === 2; });
    const p2Text = p2Sec ? p2Sec.text : '';
    const snippetP2 = p2Text ? (p2Text.slice(0, 95) + (p2Text.length > 95 ? ' ...' : '')) : '';
    document.getElementById('brief-sample-preview').innerHTML =
      '<div><strong>• Phần 1 (' + p1Sections.length + ' hàng phím):</strong> ' + p1Desc + '</div>' +
      '<div><strong>• Phần 2 (Bài gõ ngắn):</strong> ' + (snippetP2 ? escapeHtml(snippetP2) : '<em>Không chọn</em>') + '</div>';
  }

  function renderStudentClassDropdown(preferredClass) {
    const classSelect = document.getElementById('student-class-select');
    const accessBanner = document.getElementById('exam-allowed-classes-banner');
    const cfg = state.publicData.config || {};
    const classes = state.publicData.classes || [];
    const allowExam = cfg.allowExamMode === true;
    const activeAllowedClasses = classes.filter(function (c) {
      return isClassAllowedForExam(c.className, cfg);
    });

    if (accessBanner) {
      accessBanner.classList.remove('hidden', 'access-open', 'access-warn', 'access-closed');
      if (!allowExam) {
        accessBanner.classList.add('access-closed');
        accessBanner.textContent = '🔒 Phòng thi đang đóng';
      } else if (activeAllowedClasses.length === 0) {
        accessBanner.classList.add('access-warn');
        accessBanner.textContent = '⚠️ Chưa chọn lớp được thi';
      } else {
        accessBanner.classList.add('access-open');
        accessBanner.textContent = '✅ Đang mở: ' + activeAllowedClasses.map(function (c) {
          return 'Lớp ' + c.className;
        }).join(', ');
      }
    }

    classSelect.innerHTML = '<option value="">-- Chọn Lớp --</option>';
    classes.forEach(function (c) {
      const opt = document.createElement('option');
      opt.value = c.className;
      const total = (c.students || []).length;
      const testedCount = (c.students || []).filter(function (s) { return s.hasTested; }).length;
      const classOpen = isClassAllowedForExam(c.className, cfg);
      if (classOpen) {
        opt.textContent = '✅ Lớp ' + c.className + ' (' + (total - testedCount) + '/' + total + ')';
      } else {
        opt.disabled = true;
        opt.textContent = '🔒 Lớp ' + c.className + (allowExam ? ' (Chưa mở)' : ' (Đang khóa)');
      }
      classSelect.appendChild(opt);
    });

    if (preferredClass && isClassAllowedForExam(preferredClass, cfg) && classes.some(function (c) { return c.className === preferredClass; })) {
      classSelect.value = preferredClass;
    }

    onStudentClassChange();
  }

  function onStudentClassChange() {
    const classSelect = document.getElementById('student-class-select');
    const nameSelect = document.getElementById('student-name-select');
    const previewBox = document.getElementById('class-status-preview');
    const chipsList = document.getElementById('student-chips-list');
    const selectedClassName = classSelect.value;

    nameSelect.innerHTML = '';
    chipsList.innerHTML = '';

    if (!selectedClassName) {
      nameSelect.disabled = true;
      nameSelect.innerHTML = '<option value="">-- Vui lòng chọn Lớp trước --</option>';
      previewBox.classList.add('hidden');
      updateStartExamButtonState();
      return;
    }

    if (!isClassAllowedForExam(selectedClassName, state.publicData.config || {})) {
      nameSelect.disabled = true;
      nameSelect.innerHTML = '<option value="">-- Lớp này chưa được Giáo viên mở Kiểm tra --</option>';
      previewBox.classList.add('hidden');
      updateStartExamButtonState();
      return;
    }

    const clsObj = (state.publicData.classes || []).find(function (c) {
      return c.className === selectedClassName;
    });

    const students = (clsObj && clsObj.students) ? clsObj.students : [];
    if (students.length === 0) {
      nameSelect.disabled = true;
      nameSelect.innerHTML = '<option value="">-- Lớp này chưa có danh sách học sinh --</option>';
      previewBox.classList.add('hidden');
      updateStartExamButtonState();
      return;
    }

    nameSelect.disabled = false;
    nameSelect.innerHTML = '<option value="">-- Chọn Họ và tên của em --</option>';

    let availableCount = 0;
    let testedCount = 0;

    students.forEach(function (stu) {
      const opt = document.createElement('option');
      opt.value = stu.name;

      const chip = document.createElement('button');
      chip.type = 'button';

      if (stu.hasTested) {
        testedCount++;
        const scoreTag = formatScore(stu.score) + '/' + formatScore(stu.maxScore || state.publicData.config.maxScore || 5) + 'đ';
        opt.disabled = true;
        opt.textContent = '🔒 ' + stu.name + ' (Đã thi: ' + scoreTag + ' - Không được chọn)';

        chip.className = 'student-chip locked';
        chip.innerHTML = '<span>🔒 ' + escapeHtml(stu.name) + '</span><span class="chip-score-tag">' + escapeHtml(scoreTag) + '</span>';
        chip.title = 'Học sinh đã có điểm lưu trong Google Drive của Giáo viên, không được thi lại.';
        chip.addEventListener('click', function () {
          showToast('Học sinh "' + stu.name + '" đã thi rồi (' + scoreTag + ') và không được thi lại!', 'error');
        });
      } else {
        availableCount++;
        opt.textContent = stu.name;

        chip.className = 'student-chip';
        chip.setAttribute('data-student-name', stu.name);
        chip.textContent = stu.name;
        chip.addEventListener('click', function () {
          nameSelect.value = stu.name;
          syncSelectedStudentChip();
          updateStartExamButtonState();
          renderExamBriefing();
        });
      }

      nameSelect.appendChild(opt);
      chipsList.appendChild(chip);
    });

    document.getElementById('class-status-title').textContent = 'Trạng thái Lớp ' + selectedClassName + ' (' + students.length + ' học sinh)';
    document.getElementById('count-available').textContent = 'Chưa thi: ' + availableCount;
    document.getElementById('count-tested').textContent = 'Đã thi (Đã khóa): ' + testedCount;
    previewBox.classList.remove('hidden');

    updateStartExamButtonState();
  }

  function syncSelectedStudentChip() {
    const selectedName = document.getElementById('student-name-select').value;
    const chips = document.querySelectorAll('#student-chips-list .student-chip:not(.locked)');
    chips.forEach(function (chip) {
      chip.classList.toggle('selected', chip.getAttribute('data-student-name') === selectedName);
    });
  }

  function updateStartExamButtonState() {
    const cfg = state.publicData.config || {};
    const cls = document.getElementById('student-class-select').value;
    const stuName = document.getElementById('student-name-select').value;
    const sections = buildExamSectionsFromConfig(getSelectedStudentExamConfig());

    let eligible = Boolean(cls && stuName && sections.length > 0 && isClassAllowedForExam(cls, cfg));
    if (eligible) {
      const clsObj = (state.publicData.classes || []).find(function (c) { return c.className === cls; });
      const stuObj = clsObj && (clsObj.students || []).find(function (s) { return s.name === stuName; });
      if (!stuObj || stuObj.hasTested) eligible = false;
    }

    document.getElementById('btn-start-exam').disabled = !eligible;
  }

  /* ============================================================================
   * PHẦN 2: BỘ GÕ 2 PHẦN - KHÓA ĐỎ KÝ TỰ SAI & PHẢI GÕ ĐÚNG MỚI QUA KÝ TỰ SAU
   * ============================================================================ */

  async function handleStartExam() {
    const className = document.getElementById('student-class-select').value;
    const studentName = document.getElementById('student-name-select').value;
    if (!className || !studentName) return;

    const btnStart = document.getElementById('btn-start-exam');
    btnStart.disabled = true;
    const originalBtnLabel = btnStart.innerHTML;
    btnStart.innerHTML = '⏳ Đang kiểm tra trạng thái dự thi trên Drive...';

    try {
      const freshData = await window.StorageAPI.getPublicData();
      state.publicData = freshData;
      const cfg = freshData.config || {};

      if (window.StorageAPI.isBackendOutdated(freshData)) {
        showToast('Chưa thể thi: Thầy/Cô cần triển khai lại mã Code.gs phiên bản mới trên Google Apps Script.', 'error');
        return;
      }

      if (cfg.allowExamMode !== true) {
        syncAccessModesUI();
        renderStudentClassDropdown('');
        renderExamBriefing();
        showToast('Giáo viên hiện đang TẮT chế độ Kiểm tra!', 'error');
        return;
      }

      if (!isClassAllowedForExam(className, cfg)) {
        syncAccessModesUI();
        renderStudentClassDropdown('');
        renderExamBriefing();
        showToast('Lớp "' + className + '" hiện chưa được Giáo viên mở quyền vào Kiểm tra!', 'error');
        return;
      }

      const clsObj = (freshData.classes || []).find(function (c) { return c.className === className; });
      const stuObj = clsObj && (clsObj.students || []).find(function (s) { return s.name === studentName; });

      if (!stuObj) {
        showToast('Không tìm thấy tên học sinh trong danh sách lớp hiện tại.', 'error');
        renderStudentClassDropdown(className);
        return;
      }

      if (stuObj.hasTested) {
        showToast('Học sinh "' + studentName + '" đã hoàn thành bài kiểm tra và có điểm trên Drive. Không được phép thi lại!', 'error');
        renderStudentClassDropdown(className);
        return;
      }

      const waiting = window.SubmitQueue.findByStudent(className, studentName);
      if (waiting) {
        window.SubmitQueue.run(waiting.id);
        showToast('Bài thi của em ' + studentName + ' đã làm xong và đang được gửi lên Drive, không cần thi lại.', 'info');
        return;
      }

      const examType = stuObj.examType === 'alt' ? 'alt' : 'main';
      const examCfg = resolveExamConfig(cfg, examType);
      const sections = buildExamSectionsFromConfig(examCfg);
      if (sections.length === 0) {
        showToast('Giáo viên chưa thiết lập nội dung bài kiểm tra.', 'error');
        return;
      }

      launchTypingSession({
        mode: 'exam',
        className: className,
        studentName: studentName,
        examType: examType,
        sections: sections,
        cfg: examCfg,
        timeLimitEnabled: examCfg.timeLimitEnabled !== false,
        timeLimitSeconds: Math.max(15, Number(examCfg.timeLimitSeconds) || 300),
        showVirtualKeyboard: cfg.showVirtualKeyboard !== false,
        showFingerHint: cfg.showFingerHint !== false
      });
    } catch (err) {
      showToast('Không thể khởi tạo bài thi: ' + (err.message || err), 'error');
    } finally {
      btnStart.innerHTML = originalBtnLabel;
      updateStartExamButtonState();
    }
  }

  async function handleStartPractice() {
    const btnPr = document.getElementById('btn-start-practice');
    btnPr.disabled = true;
    const oldLabel = btnPr.innerHTML;
    btnPr.innerHTML = '⏳ Đang kiểm tra cấu hình...';

    try {
      try {
        const freshData = await window.StorageAPI.getPublicData();
        state.publicData = freshData;
      } catch (ignore) {}

      const cfg = state.publicData.config || {};
      if (cfg.allowPracticeMode === false) {
        syncAccessModesUI();
        showToast('Giáo viên đã tắt chế độ Ôn tập để chuẩn bị Kiểm tra!', 'error');
        return;
      }

      const sections = buildPracticeSectionsFromUI(cfg);
      if (sections.length === 0) {
        showToast('Vui lòng chọn ít nhất 1 hàng phím hoặc 1 bài gõ ngắn để Ôn tập.', 'error');
        return;
      }

      const customName = (document.getElementById('practice-student-name').value || '').trim();
      const showVk = document.getElementById('practice-show-vk').checked;
      const noTimer = document.getElementById('practice-no-timer').checked;

      const practiceOpts = {
        mode: 'practice',
        className: 'Tự do Ôn tập',
        studentName: customName || 'Học sinh Ôn tập',
        sections: sections,
        cfg: cfg,
        timeLimitEnabled: noTimer ? false : (cfg.timeLimitEnabled !== false),
        timeLimitSeconds: Math.max(15, Number(cfg.timeLimitSeconds) || 300),
        showVirtualKeyboard: showVk,
        showFingerHint: showVk
      };
      launchTypingSession(practiceOpts);
    } finally {
      btnPr.innerHTML = oldLabel;
      syncPracticeUIState();
    }
  }

  function relaunchPracticeSession() {
    const snap = state.exam.practiceSnapshot;
    if (!snap || !snap.sections || snap.sections.length === 0) return;
    launchTypingSession(snap);
    showToast('🔄 Đã làm mới lượt Ôn tập! Bắt đầu gõ ngay.', 'info');
  }

  /* ---------- Lưu tạm bài đang thi để F5 / mất điện vẫn làm tiếp được ---------- */

  const LS_KEY_EXAM_DRAFT = 'typing_exam_draft_v1';
  const DRAFT_MAX_AGE_MS = 3 * 60 * 60 * 1000;

  function clearExamDraft() {
    try { localStorage.removeItem(LS_KEY_EXAM_DRAFT); } catch (ignore) {}
  }

  function saveExamDraft() {
    const ex = state.exam;
    if (!ex.active || ex.mode !== 'exam') return;
    const errorIndexes = [];
    ex.records.forEach(function (r, i) { if (r.hadError) errorIndexes.push(i); });
    ex.draftSavedAtMs = Date.now();
    try {
      localStorage.setItem(LS_KEY_EXAM_DRAFT, JSON.stringify({
        gasUrl: window.StorageAPI.getScriptUrl(),
        savedAtMs: ex.draftSavedAtMs,
        elapsedMs: Date.now() - ex.startedAtMs,
        submissionId: ex.submissionId,
        currentIndex: ex.currentIndex,
        errorIndexes: errorIndexes,
        wrongCharHits: ex.wrongCharHits,
        launchOptions: ex.launchOptions
      }));
    } catch (ignore) {}
  }

  function loadExamDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(LS_KEY_EXAM_DRAFT) || 'null');
      if (d && d.launchOptions && d.gasUrl === window.StorageAPI.getScriptUrl() &&
          Date.now() - d.savedAtMs < DRAFT_MAX_AGE_MS) {
        return d;
      }
    } catch (ignore) {}
    return null;
  }

  async function offerResumeExamDraft() {
    const draft = loadExamDraft();
    if (!draft) {
      clearExamDraft();
      return;
    }
    const opts = draft.launchOptions;
    const stu = findStudentInPublicData(opts.className, opts.studentName);
    if ((stu && stu.hasTested) || window.SubmitQueue.findByStudent(opts.className, opts.studentName)) {
      clearExamDraft();
      return;
    }
    const total = opts.sections.reduce(function (sum, sec) { return sum + sec.text.length; }, 0);
    const ok = await askConfirm(
      'Máy này có bài thi đang làm dở',
      'Bài của em ' + opts.studentName + ' (Lớp ' + opts.className + '), đã gõ ' + draft.currentIndex + '/' + total +
        ' ký tự. Đồng hồ sẽ chạy tiếp từ lúc bị gián đoạn.',
      { ok: '▶️ Làm tiếp', cancel: 'Bỏ bài này' }
    );
    if (ok) launchTypingSession(Object.assign({}, opts, { resume: draft }));
    else clearExamDraft();
  }

  function launchTypingSession(opts) {
    stopExamTimer();

    const mode = opts.mode === 'practice' ? 'practice' : 'exam';
    const isPractice = mode === 'practice';
    const cfg = opts.cfg || state.publicData.config || {};
    const sections = opts.sections || [];

    const records = [];
    sections.forEach(function (sec) {
      const chars = Array.from(sec.text);
      chars.forEach(function (ch) {
        records.push({
          sectionId: sec.id,
          sectionTitle: sec.title,
          sectionBadge: sec.badge,
          partGroup: sec.partGroup,
          target: ch,
          firstWrong: '',
          hadError: false,
          completed: false,
          status: 'untyped' // 'untyped' | 'correct' | 'wrong'
        });
      });
    });

    const resume = opts.resume || null;
    if (resume) {
      records.forEach(function (rec, i) { rec.completed = i < resume.currentIndex; });
      resume.errorIndexes.forEach(function (i) { if (records[i]) records[i].hadError = true; });
      records.forEach(function (rec) {
        rec.status = rec.hadError ? 'wrong' : (rec.completed ? 'correct' : 'untyped');
      });
    }

    state.exam = {
      active: true,
      mode: mode,
      className: opts.className || (isPractice ? 'Tự do Ôn tập' : ''),
      studentName: opts.studentName || 'Học sinh',
      sections: sections,
      records: records,
      wrongCharHits: resume ? (resume.wrongCharHits || {}) : {},
      practiceSnapshot: isPractice ? opts : null,
      launchOptions: Object.assign({}, opts, { resume: undefined }),
      currentIndex: resume ? resume.currentIndex : 0,
      startedAtMs: Date.now() - (resume ? resume.elapsedMs : 0),
      timerId: null,
      timeLimitEnabled: Boolean(opts.timeLimitEnabled),
      timeLimitSeconds: Math.max(15, Number(opts.timeLimitSeconds) || 300),
      elapsedSeconds: 0,
      submissionId: resume
        ? resume.submissionId
        : ('TH' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).toUpperCase(),
      examType: opts.examType === 'alt' ? 'alt' : 'main',
      cfg: cfg,
      lastSubmission: null
    };
    saveExamDraft();

    document.getElementById('exam-hud-student').textContent = state.exam.studentName;
    document.getElementById('exam-hud-class').textContent = isPractice ? 'Tự do Ôn tập' : ('Lớp ' + state.exam.className);
    document.getElementById('arena-exam-title').textContent = isPractice
      ? 'Ôn tập kỹ năng gõ 10 ngón không dấu'
      : (cfg.examTitle || 'Kiểm tra thực hành gõ không dấu');

    const modeBadge = document.getElementById('hud-mode-badge');
    if (modeBadge) {
      modeBadge.textContent = isPractice ? '🎯 ÔN TẬP' : '📝 KIỂM TRA';
      modeBadge.className = 'hud-mode-badge ' + (isPractice ? 'mode-practice' : 'mode-exam');
    }

    const btnRestart = document.getElementById('btn-restart-practice');
    if (btnRestart) btnRestart.classList.toggle('hidden', !isPractice);
    document.getElementById('btn-submit-early').textContent = isPractice ? '🏁 Kết thúc ôn' : '📤 Nộp bài';

    document.getElementById('unikey-warning-banner').classList.add('hidden');
    document.getElementById('arena-legend-wrong').textContent =
      'Sai (-' + formatScore(getErrorPenaltyPerChar(isPractice ? null : cfg)) + 'đ)';

    // Ẩn/Hiện bàn phím ảo theo thiết lập
    const vkCard = document.getElementById('virtual-keyboard-container');
    const showVk = Boolean(opts.showVirtualKeyboard);
    vkCard.classList.toggle('hidden', !showVk);

    const chkFinger = document.getElementById('chk-student-finger-color');
    const showFinger = Boolean(opts.showFingerHint);
    chkFinger.checked = showFinger;
    window.VirtualKeyboard.setFingerZonesVisible(showFinger);
    document.getElementById('finger-legend-bar').classList.toggle('hidden', !showFinger);

    renderTwoPartExamDom(sections, records);

    const firstSectionLabel = sections[0] ? sections[0].shortName : 'bài gõ';
    const feedbackEl = document.getElementById('live-keystroke-feedback');
    feedbackEl.className = 'match-pill';
    feedbackEl.textContent = 'Gõ ' + firstSectionLabel;

    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    showStudentStage('student-exam-stage');
    const arenaImmediate = document.getElementById('typing-arena-card');
    if (arenaImmediate) arenaImmediate.focus();
    updateCurrentTargetAndStepper();
    refreshLiveHud();
    onExamTimerTick();

    setTimeout(function () {
      const arena = document.getElementById('typing-arena-card');
      if (arena) arena.focus();
    }, 50);

    state.exam.timerId = setInterval(onExamTimerTick, 250);
  }

  function renderTwoPartExamDom(sections, records) {
    // Dựng thanh tiến trình động theo các phần & hàng phím Giáo viên đã thiết lập
    const stepperEl = document.getElementById('exam-stages-stepper');
    if (stepperEl) {
      stepperEl.innerHTML = '';
      sections.forEach(function (sec, idx) {
        if (idx > 0) {
          const arrow = document.createElement('div');
          arrow.className = 'stepper-arrow';
          arrow.textContent = '→';
          stepperEl.appendChild(arrow);
        }
        const stepDiv = document.createElement('div');
        stepDiv.className = 'stepper-step' + (idx === 0 ? ' active' : '');
        stepDiv.setAttribute('data-section', sec.id);
        stepDiv.innerHTML =
          '<span class="st-num">' + escapeHtml(sec.shortNum) + '</span>' +
          '<span>' + escapeHtml(sec.partGroup === 1 ? ('Phần 1: ' + sec.shortName) : sec.shortName) + '</span>';
        stepperEl.appendChild(stepDiv);
      });
    }

    const passageEl = document.getElementById('passage-display');
    passageEl.innerHTML = '';

    let globalIdx = 0;

    sections.forEach(function (sec, secIdx) {
      const block = document.createElement('div');
      block.id = 'section-block-' + sec.id;
      block.className = 'exam-section-block' + (secIdx === 0 ? ' section-active' : '');

      const labelDiv = document.createElement('div');
      labelDiv.className = 'exam-section-label';
      labelDiv.innerHTML =
        '<span>' + escapeHtml(sec.title) + '</span>' +
        '<span id="section-status-' + sec.id + '">' + sec.text.length + ' ký tự</span>';
      block.appendChild(labelDiv);

      const contentDiv = document.createElement('div');
      let wordGroup = document.createElement('span');
      wordGroup.className = 'char-word-group';

      const chars = Array.from(sec.text);
      chars.forEach(function (ch) {
        const idx = globalIdx++;
        const sp = document.createElement('span');
        const isSpace = ch === ' ';
        sp.id = 'exam-char-' + idx;
        const rec = records[idx];
        sp.className = 'exam-char' + (isSpace ? ' char-space' : '') +
          (rec.hadError ? ' char-wrong' : (rec.completed ? ' char-correct' : '')) +
          (idx === state.exam.currentIndex ? ' char-current' : '');
        // Ký hiệu khoảng cách để trống hoàn toàn, không để dấu chấm hay ký tự đặc biệt
        sp.textContent = isSpace ? '\u00A0' : ch;
        wordGroup.appendChild(sp);

        if (isSpace) {
          contentDiv.appendChild(wordGroup);
          contentDiv.appendChild(document.createElement('wbr'));
          wordGroup = document.createElement('span');
          wordGroup.className = 'char-word-group';
        }
      });

      if (wordGroup.childNodes.length > 0) {
        contentDiv.appendChild(wordGroup);
      }

      block.appendChild(contentDiv);
      passageEl.appendChild(block);
    });

    passageEl.scrollTop = 0;
  }

  function updateCapsLockWarning(e) {
    if (typeof e.getModifierState !== 'function') return;
    document.getElementById('capslock-warning-banner').classList.toggle('hidden', !e.getModifierState('CapsLock'));
  }

  function updateCurrentTargetAndStepper() {
    if (!state.exam.active) return;
    const idx = state.exam.currentIndex;
    const rec = state.exam.records[idx];
    if (!rec) return;

    const expectedChar = rec.target;
    document.getElementById('target-char-preview').textContent =
      expectedChar === ' ' ? 'Space' : expectedChar;
    document.getElementById('arena-current-part-label').textContent = rec.sectionBadge;

    window.VirtualKeyboard.highlightChar(expectedChar);

    // Cập nhật thanh tiến trình 4 chặng (Phần 1.1 -> 1.2 -> 1.3 -> Phần 2)
    const activeSecId = rec.sectionId;
    const completedSections = {};
    state.exam.sections.forEach(function (sec) {
      const secRecs = state.exam.records.filter(function (r) { return r.sectionId === sec.id; });
      const allDone = secRecs.length > 0 && secRecs.every(function (r) { return r.completed; });
      completedSections[sec.id] = allDone;

      const blockEl = document.getElementById('section-block-' + sec.id);
      const statusEl = document.getElementById('section-status-' + sec.id);
      if (blockEl) {
        blockEl.classList.toggle('section-active', sec.id === activeSecId && !allDone);
        blockEl.classList.toggle('section-done', allDone);
      }
      if (statusEl) {
        const errs = secRecs.filter(function (r) { return r.hadError; }).length;
        statusEl.textContent = allDone
          ? ('✓ Đã xong (' + errs + ' lỗi)')
          : (sec.text.length + ' ký tự');
      }
    });

    document.querySelectorAll('#exam-stages-stepper .stepper-step').forEach(function (stepEl) {
      const secId = stepEl.getAttribute('data-section');
      const isDone = Boolean(completedSections[secId]);
      const isCurrent = secId === activeSecId && !isDone;
      stepEl.classList.toggle('done', isDone);
      stepEl.classList.toggle('active', isCurrent);
    });
  }

  /**
   * XỬ LÝ PHÍM GÕ CỦA HỌC SINH:
   * - Gõ sai: Khóa màu đỏ ngay tại ký tự đó, tính 1 lỗi sai, KHÔNG chuyển qua ký tự tiếp theo!
   * - Bắt buộc học sinh phải gõ lại ĐÚNG phím đang yêu cầu mới chuyển qua ký tự kế tiếp,
   *   và ký tự đã gõ sai đó vẫn giữ màu đỏ & vẫn tính 1 lỗi sai.
   */
  function handleExamKeystroke(typedChar) {
    if (!state.exam.active) return;
    const idx = state.exam.currentIndex;
    if (idx >= state.exam.records.length) return;

    if (typedChar.charCodeAt(0) > 127) {
      document.getElementById('unikey-warning-banner').classList.remove('hidden');
    }

    const rec = state.exam.records[idx];
    const targetChar = rec.target;
    const charEl = document.getElementById('exam-char-' + idx);
    const feedbackEl = document.getElementById('live-keystroke-feedback');

    if (typedChar !== targetChar) {
      // GÕ SAI -> KHÓA MÀU ĐỎ NGAY, GHI NHẬN 1 LỖI SAI, GIỮ NGUYÊN VỊ TRÍ BẮT GÕ LẠI ĐÚNG!
      rec.hadError = true;
      rec.status = 'wrong';
      rec.completed = false;
      if (!rec.firstWrong) rec.firstWrong = typedChar;

      if (!state.exam.wrongCharHits[targetChar]) {
        state.exam.wrongCharHits[targetChar] = { wrongPresses: 0, confusedWith: {} };
      }
      state.exam.wrongCharHits[targetChar].wrongPresses++;
      state.exam.wrongCharHits[targetChar].confusedWith[typedChar] =
        (state.exam.wrongCharHits[targetChar].confusedWith[typedChar] || 0) + 1;

      if (charEl) {
        charEl.classList.add('char-wrong', 'char-current');
        if (targetChar === ' ') {
          charEl.textContent = '\u00A0';
        }
        charEl.title = 'Đã gõ sai ("' + formatCharLabel(rec.firstWrong) + '") - Tính 1 lỗi sai';

        // Hiệu ứng rung báo hiệu chặn lỗi
        charEl.classList.remove('char-shake');
        void charEl.offsetWidth;
        charEl.classList.add('char-shake');
      }

      feedbackEl.className = 'match-pill match-err';
      feedbackEl.textContent = '✕ Sai "' + formatCharLabel(typedChar) + '" → gõ lại "' + formatCharLabel(targetChar) + '"';

      saveExamDraft();
      refreshLiveHud();
      return;
    }

    // GÕ ĐÚNG PHÍM ĐANG YÊU CẦU -> CHO PHÉP QUA KÝ TỰ KẾ TIẾP!
    const prevSectionId = rec.sectionId;
    rec.completed = true;

    if (rec.hadError) {
      // Trước đó đã gõ sai -> Giữ nguyên khóa màu đỏ và vẫn tính 1 lỗi sai!
      rec.status = 'wrong';
      if (charEl) {
        charEl.classList.remove('char-current', 'char-shake');
        charEl.classList.add('char-wrong');
        if (targetChar === ' ') charEl.textContent = '\u00A0';
      }
      feedbackEl.className = 'match-pill match-ok';
      feedbackEl.textContent = '✓ Đúng "' + formatCharLabel(targetChar) + '" (vẫn tính 1 lỗi)';
    } else {
      // Đúng ngay từ lần đầu tiên!
      rec.status = 'correct';
      if (charEl) {
        charEl.classList.remove('char-current', 'char-shake');
        charEl.classList.add('char-correct');
        if (targetChar === ' ') charEl.textContent = '\u00A0';
      }
      feedbackEl.className = 'match-pill match-ok';
      feedbackEl.textContent = '✓ "' + formatCharLabel(targetChar) + '"';
    }

    state.exam.currentIndex++;

    // Đã hoàn thành ký tự cuối cùng của Phần 2 -> Kết thúc bài kiểm tra!
    if (state.exam.currentIndex >= state.exam.records.length) {
      refreshLiveHud();
      finishExamSession('completed');
      return;
    }

    const nextRec = state.exam.records[state.exam.currentIndex];
    if (nextRec && nextRec.sectionId !== prevSectionId) {
      showToast('Chuyển sang ' + nextRec.sectionTitle + '!', 'info');
    }

    const nextEl = document.getElementById('exam-char-' + state.exam.currentIndex);
    if (nextEl) {
      nextEl.classList.add('char-current');
      autoScrollPassageToChar(nextEl);
    }

    saveExamDraft();
    updateCurrentTargetAndStepper();
    refreshLiveHud();
  }

  function autoScrollPassageToChar(charEl) {
    const container = document.getElementById('passage-display');
    if (!container || !charEl) return;
    const rect = charEl.getBoundingClientRect();
    const cRect = container.getBoundingClientRect();
    const relTop = rect.top - cRect.top + container.scrollTop;
    const targetScroll = relTop - container.clientHeight / 2 + rect.height / 2;
    if (Math.abs(container.scrollTop - targetScroll) > 36) {
      container.scrollTo({ top: Math.max(0, targetScroll), behavior: 'smooth' });
    }
  }

  function onExamTimerTick() {
    if (!state.exam.active) return;
    const elapsed = Math.floor((Date.now() - state.exam.startedAtMs) / 1000);
    state.exam.elapsedSeconds = elapsed;

    const timerEl = document.getElementById('hud-timer');
    if (state.exam.timeLimitEnabled) {
      const remaining = state.exam.timeLimitSeconds - elapsed;
      timerEl.textContent = formatMMSS(Math.max(0, remaining));
      timerEl.classList.toggle('timer-warning', remaining <= 20);

      if (remaining <= 0) {
        finishExamSession('timeout');
        return;
      }
    } else {
      timerEl.textContent = formatMMSS(elapsed);
      timerEl.classList.remove('timer-warning');
    }

    if (Date.now() - (state.exam.draftSavedAtMs || 0) > 2000) saveExamDraft();
    updateLiveSpeedDisplay();
  }

  function stopExamTimer() {
    if (state.exam.timerId) {
      clearInterval(state.exam.timerId);
      state.exam.timerId = null;
    }
  }

  /**
   * TÍNH ĐIỂM BÀI KIỂM TRA 2 PHẦN:
   * - Không miễn phạt lỗi: Mọi ký tự sai lúc nộp bài hoặc bỏ trống chưa gõ hết bài đều bị trừ điểm.
   * - Mỗi ký tự sai hoặc bỏ trống chưa gõ bị trừ 0.1 điểm.
   * - Chỉ đạt tối đa (5.0 điểm) khi 0 lỗi sai và hoàn thành 100% đề bài.
   * - Điểm sau khi trừ lỗi được làm tròn XUỐNG theo bậc 0.5 (ví dụ 4.9 -> 4.5).
   * - Điểm sàn 1.5: Nếu học sinh gõ được ít nhất 30% đề bài nhưng sai nhiều, giữ mức tối thiểu 1.5 điểm.
   * - Tốc độ gõ (WPM): Chỉ hiển thị để tham khảo, không dùng để trừ điểm.
   */
  function computeExamMetrics() {
    const cfg = state.exam.cfg || {};
    const maxScore = Number(cfg.maxScore) || 5;
    const totalChars = state.exam.records.length;

    let correctChars = 0;
    let wrongChars = 0;
    let untypedChars = 0;
    let completedCount = 0;

    let p1Total = 0, p1Correct = 0, p1Wrong = 0;
    let p2Total = 0, p2Correct = 0, p2Wrong = 0;
    const errorPosByChar = {};

    state.exam.records.forEach(function (rec) {
      if (rec.completed) completedCount++;

      if (rec.partGroup === 1) p1Total++;
      else p2Total++;

      if (rec.hadError) {
        wrongChars++;
        errorPosByChar[rec.target] = (errorPosByChar[rec.target] || 0) + 1;
        if (rec.partGroup === 1) p1Wrong++;
        else p2Wrong++;
      } else if (rec.completed) {
        correctChars++;
        if (rec.partGroup === 1) p1Correct++;
        else p2Correct++;
      } else {
        untypedChars++;
      }
    });

    const hitLookup = state.exam.wrongCharHits || {};
    const topMistypedKeys = Object.keys(errorPosByChar).map(function (ch) {
      const hitInfo = hitLookup[ch] || { wrongPresses: errorPosByChar[ch], confusedWith: {} };
      let topConfusedChar = '';
      let topConfusedCount = 0;
      Object.keys(hitInfo.confusedWith || {}).forEach(function (typed) {
        if (hitInfo.confusedWith[typed] > topConfusedCount) {
          topConfusedCount = hitInfo.confusedWith[typed];
          topConfusedChar = typed;
        }
      });
      return {
        target: ch,
        errorPositions: errorPosByChar[ch],
        wrongPresses: Math.max(errorPosByChar[ch], hitInfo.wrongPresses || 0),
        topConfusedChar: topConfusedChar
      };
    }).sort(function (a, b) {
      if (b.errorPositions !== a.errorPositions) return b.errorPositions - a.errorPositions;
      return b.wrongPresses - a.wrongPresses;
    }).slice(0, 6);

    const attemptedCount = correctChars + wrongChars;
    const hasTypedAny = (completedCount > 0 || wrongChars > 0);
    const failedChars = wrongChars + untypedChars;

    // Không miễn lỗi: mỗi ký tự sai hoặc bỏ trống bị trừ 0.1 điểm
    const PENALTY_PER_CHAR = getErrorPenaltyPerChar(state.exam.mode === 'practice' ? null : cfg);
    const rawDeduction = round2(failedChars * PENALTY_PER_CHAR);
    const rawScore = round2(Math.max(0, maxScore - rawDeduction));
    const flooredScore = floorToHalf(rawScore);

    // Gõ được ít nhất 30% đề bài mới được hưởng mức điểm sàn tối thiểu 1.5 điểm
    const completionPercent = totalChars > 0 ? round2((completedCount / totalChars) * 100) : 0;
    const meetsFloorThreshold = totalChars > 0 && (completedCount * 100 >= totalChars * 30);
    const floorScore = Math.min(maxScore, 1.5);
    const floorApplied = meetsFloorThreshold && flooredScore < floorScore && failedChars > 0;

    let score = floorApplied ? floorScore : flooredScore;
    if (failedChars === 0 && totalChars > 0 && completedCount === totalChars) {
      score = maxScore;
    } else if (failedChars > 0 && score >= maxScore) {
      score = Math.max(0, floorToHalf(maxScore - 0.5));
    }

    const liveAccuracy = attemptedCount > 0 ? round2((correctChars / attemptedCount) * 100) : 100;
    const errorRatio = totalChars > 0 ? (failedChars / totalChars) : 0;
    const errorPercent = round2(errorRatio * 100);
    const deductedScore = round2(Math.max(0, maxScore - score));

    const elapsedSec = Math.max(1, Math.floor((Date.now() - state.exam.startedAtMs) / 1000));
    const effectiveMinutes = Math.max(elapsedSec, 2) / 60;
    const cpm = completedCount > 0 ? Math.round(completedCount / effectiveMinutes) : 0;
    const wpm = Math.round(cpm / 5);

    return {
      maxScore: maxScore,
      totalChars: totalChars,
      correctChars: correctChars,
      wrongChars: wrongChars,
      untypedChars: untypedChars,
      completedCount: completedCount,
      completionPercent: completionPercent,
      meetsFloorThreshold: meetsFloorThreshold,
      hasTypedAny: hasTypedAny,
      failedChars: failedChars,
      penaltyPerChar: PENALTY_PER_CHAR,
      rawDeduction: rawDeduction,
      liveAccuracy: liveAccuracy,
      errorPercent: errorPercent,
      rawScore: rawScore,
      flooredScore: flooredScore,
      floorScore: floorScore,
      floorApplied: floorApplied,
      deductedScore: deductedScore,
      score: score,
      cpm: cpm,
      wpm: wpm,
      durationSeconds: elapsedSec,
      p1Total: p1Total,
      p1Correct: p1Correct,
      p1Wrong: p1Wrong,
      p2Total: p2Total,
      p2Correct: p2Correct,
      p2Wrong: p2Wrong,
      topMistypedKeys: topMistypedKeys
    };
  }

  function renderMistypedKeysCard(topMistypedKeys) {
    const listEl = document.getElementById('mistyped-keys-list');
    const badgeEl = document.getElementById('mistyped-summary-badge');
    if (!listEl || !badgeEl) return;

    listEl.innerHTML = '';
    if (!topMistypedKeys || topMistypedKeys.length === 0) {
      badgeEl.className = 'badge badge-success';
      badgeEl.textContent = '0 phím gõ sai';
      listEl.innerHTML = '<div class="mistyped-zero-msg">🎉 Tuyệt vời! Không có phím nào gõ sai ở lượt này.</div>';
      return;
    }

    badgeEl.className = 'badge badge-danger';
    badgeEl.textContent = 'Top ' + topMistypedKeys.length + ' phím sai nhiều nhất';

    topMistypedKeys.forEach(function (item) {
      const chip = document.createElement('div');
      chip.className = 'mistyped-key-chip';

      const keyCapLabel = item.target === ' ' ? 'Space' : item.target;
      const confusedLabel = item.topConfusedChar
        ? ('Hay nhầm sang: "' + (item.topConfusedChar === ' ' ? 'Space' : item.topConfusedChar) + '"')
        : '';
      const fingerName = (window.VirtualKeyboard && window.VirtualKeyboard.getFingerNameForChar)
        ? window.VirtualKeyboard.getFingerNameForChar(item.target)
        : '';

      chip.innerHTML =
        '<div class="mk-keycap">' + escapeHtml(keyCapLabel) + '</div>' +
        '<div class="mk-info">' +
          '<strong>' + item.errorPositions + ' lỗi (' + item.wrongPresses + ' lần bấm sai)</strong>' +
          (confusedLabel ? ('<span>' + escapeHtml(confusedLabel) + '</span>') : '') +
          (fingerName ? ('<span>Ngón: ' + escapeHtml(fingerName) + '</span>') : '') +
        '</div>';
      listEl.appendChild(chip);
    });
  }

  function refreshLiveHud() {
    const m = computeExamMetrics();
    const pct = m.totalChars > 0 ? Math.min(100, (m.completedCount / m.totalChars) * 100) : 0;

    document.getElementById('hud-progress').textContent = m.completedCount + ' / ' + m.totalChars;
    document.getElementById('hud-correct').textContent = String(m.correctChars);
    document.getElementById('hud-wrong').textContent = String(m.wrongChars);
    document.getElementById('hud-accuracy').textContent = m.liveAccuracy + '%';
    document.getElementById('hud-live-score').textContent = formatScore(m.score) + '/' + formatScore(m.maxScore);
    document.getElementById('exam-progress-fill').style.width = pct.toFixed(1) + '%';
    updateLiveSpeedDisplay();
  }

  function updateLiveSpeedDisplay() {
    const m = computeExamMetrics();
    document.getElementById('hud-wpm').textContent = m.wpm + ' WPM';
  }

  /* ============================================================================
   * PHẦN 3: LƯU ĐIỂM & ẢNH "KẾT QUẢ THỰC HÀNH CỦA HỌC SINH" VỀ GOOGLE DRIVE
   * ============================================================================ */

  async function finishExamSession(reason) {
    if (!state.exam.active) return;

    state.exam.active = false;
    stopExamTimer();
    window.VirtualKeyboard.clearTargets();
    if (dismissOpenConfirm) dismissOpenConfirm();

    if (reason === 'timeout') {
      showToast('⏰ Đã hết thời gian làm bài! Hệ thống tự động lưu Kết quả thực hành của học sinh.', 'info');
    }

    const metrics = computeExamMetrics();
    const cfg = state.exam.cfg || {};
    const now = new Date();
    const receiptCode = 'TH-' + now.getTime().toString(36).toUpperCase();

    const penaltyStr = formatScore(metrics.penaltyPerChar);
    let formulaText = '';
    if (metrics.failedChars === 0 && metrics.completedCount === metrics.totalChars) {
      formulaText =
        'Hoàn thành 100% đề bài (' + metrics.totalChars + '/' + metrics.totalChars + ' ký tự) với 0 lỗi sai ⇒ Đạt tối đa: ' +
        formatScore(metrics.score) + ' / ' + formatScore(metrics.maxScore) + ' điểm. (WPM chỉ tham khảo)';
    } else if (metrics.floorApplied) {
      formulaText =
        'Gõ ' + metrics.completedCount + '/' + metrics.totalChars + ' (' + metrics.completionPercent + '% ≥ 30% đề) | Sai/trống: ' +
        metrics.failedChars + '×' + penaltyStr + ' = -' + formatScore(metrics.rawDeduction) + 'đ ⇒ Điểm sàn: ' +
        formatScore(metrics.score) + ' / ' + formatScore(metrics.maxScore) + 'đ (WPM tham khảo)';
    } else if (!metrics.meetsFloorThreshold && metrics.flooredScore < metrics.floorScore) {
      formulaText =
        'Gõ ' + metrics.completedCount + '/' + metrics.totalChars + ' (' + metrics.completionPercent + '% < 30% đề, chưa đạt sàn 1.5đ) | Sai: ' +
        metrics.wrongChars + ', trống: ' + metrics.untypedChars + ' (-' + formatScore(metrics.rawDeduction) + 'đ) ⇒ Điểm: ' +
        formatScore(metrics.score) + ' / ' + formatScore(metrics.maxScore) + 'đ';
    } else {
      formulaText =
        'Đúng: ' + metrics.correctChars + '/' + metrics.totalChars + ' | Sai: ' + metrics.wrongChars + ', trống: ' + metrics.untypedChars +
        ' (' + metrics.failedChars + '×' + penaltyStr + ' = -' + formatScore(metrics.rawDeduction) + 'đ → ' + formatScore(metrics.rawScore) +
        'đ) ⇒ Làm tròn xuống 0.5: ' + formatScore(metrics.score) + ' / ' + formatScore(metrics.maxScore) + 'đ';
    }

    const isPractice = state.exam.mode === 'practice';

    // Đổ dữ liệu vào Phiếu Kết quả
    document.getElementById('proof-school-name').textContent = (cfg.schoolName || 'PHÒNG THỰC HÀNH TIN HỌC').toUpperCase();
    document.getElementById('proof-main-title').textContent = isPractice
      ? 'KẾT QUẢ ÔN TẬP GÕ BÀN PHÍM'
      : 'KẾT QUẢ THỰC HÀNH CỦA HỌC SINH';
    document.getElementById('proof-exam-title').textContent = isPractice
      ? 'Chế độ Tự luyện Ôn tập 10 ngón (Không lưu bảng điểm thi)'
      : (cfg.examTitle || 'Kiểm tra thực hành Kỹ năng Gõ bàn phím 10 ngón');
    document.getElementById('proof-final-score').textContent = formatScore(metrics.score);
    document.getElementById('proof-max-score').textContent = '/ ' + formatScore(metrics.maxScore);

    document.getElementById('proof-student-name').textContent = state.exam.studentName;
    document.getElementById('proof-class-name').textContent = isPractice ? 'Tự do Ôn tập' : state.exam.className;
    document.getElementById('proof-timestamp').textContent = formatDateTimeVN(now);
    document.getElementById('proof-duration').textContent = formatMMSS(metrics.durationSeconds) + ' (' + metrics.durationSeconds + ' giây)';

    document.getElementById('proof-total-chars').textContent = metrics.totalChars + ' ký tự';
    document.getElementById('proof-correct-chars').textContent = metrics.correctChars + ' ký tự';
    document.getElementById('proof-wrong-chars').textContent =
      metrics.failedChars === 0
        ? '0 lỗi'
        : (metrics.wrongChars > 0 && metrics.untypedChars > 0
            ? (metrics.wrongChars + ' sai + ' + metrics.untypedChars + ' trống')
            : (metrics.wrongChars > 0 ? (metrics.wrongChars + ' lỗi') : (metrics.untypedChars + ' trống')));
    document.getElementById('proof-penalty-detail').textContent =
      metrics.floorApplied
        ? ('Sàn tối thiểu ' + formatScore(metrics.score) + 'đ')
        : (metrics.failedChars === 0
            ? '-0đ (100%)'
            : ('-' + formatScore(metrics.rawDeduction) + 'đ (' + metrics.failedChars + '×' + penaltyStr + ')'));
    document.getElementById('proof-wpm').textContent = metrics.wpm + ' WPM (' + metrics.cpm + ' CPM)';
    document.getElementById('proof-formula-explain').textContent = formulaText;
    document.getElementById('proof-receipt-code').textContent = 'Mã bài thực hành: #' + receiptCode;

    // Thống kê tóm tắt từng Phần
    const p1NamesList = state.exam.sections
      .filter(function (s) { return s.partGroup === 1; })
      .map(function (s) { return s.shortName; });
    const p1LabelSummary = p1NamesList.length > 0 ? p1NamesList.join(', ') : 'Không chọn';

    document.getElementById('proof-parts-summary').innerHTML =
      '<div class="proof-part-pill">' +
        '<strong>Phần 1 (' + escapeHtml(p1LabelSummary) + '):</strong>' +
        '<span>Đúng <strong class="txt-correct">' + metrics.p1Correct + '</strong>/' + metrics.p1Total + ' • Lỗi đỏ: <strong class="txt-wrong">' + metrics.p1Wrong + '</strong></span>' +
      '</div>' +
      '<div class="proof-part-pill">' +
        '<strong>Phần 2 (' + (metrics.p2Total > 0 ? 'Bài gõ văn bản ngắn' : 'Không chọn') + '):</strong>' +
        '<span>Đúng <strong class="txt-correct">' + metrics.p2Correct + '</strong>/' + metrics.p2Total + ' • Lỗi đỏ: <strong class="txt-wrong">' + metrics.p2Wrong + '</strong></span>' +
      '</div>';

    renderMistypedKeysCard(metrics.topMistypedKeys);

    // Dựng chi tiết từng ký tự theo từng phần trên Phiếu Kết quả thực hành của học sinh
    const detailBox = document.getElementById('proof-chars-detail');
    detailBox.innerHTML = '';

    state.exam.sections.forEach(function (sec) {
      const secWrap = document.createElement('div');
      secWrap.className = 'ev-section-block';

      const secTitle = document.createElement('div');
      secTitle.className = 'ev-section-title';
      secTitle.textContent = sec.title;
      secWrap.appendChild(secTitle);

      const charsLine = document.createElement('div');
      let wordGroup = document.createElement('span');
      wordGroup.className = 'ev-word-group';

      const secRecords = state.exam.records.filter(function (r) { return r.sectionId === sec.id; });
      secRecords.forEach(function (rec) {
        const sp = document.createElement('span');
        const isSpace = rec.target === ' ';
        if (rec.hadError) {
          sp.className = 'ev-char ev-char-wrong';
          sp.textContent = isSpace ? '\u00A0' : rec.target;
        } else if (rec.completed) {
          sp.className = 'ev-char ev-char-correct';
          sp.textContent = isSpace ? '\u00A0' : rec.target;
        } else {
          sp.className = 'ev-char ev-char-untyped';
          sp.textContent = isSpace ? '\u00A0' : rec.target;
        }
        wordGroup.appendChild(sp);

        if (isSpace) {
          charsLine.appendChild(wordGroup);
          charsLine.appendChild(document.createElement('wbr'));
          wordGroup = document.createElement('span');
          wordGroup.className = 'ev-word-group';
        }
      });

      if (wordGroup.childNodes.length > 0) {
        charsLine.appendChild(wordGroup);
      }
      secWrap.appendChild(charsLine);
      detailBox.appendChild(secWrap);
    });

    showStudentStage('student-result-stage');
    const previewCard = document.getElementById('student-captured-preview-card');
    if (previewCard) previewCard.classList.toggle('hidden', isPractice);

    if (isPractice) {
      document.getElementById('btn-back-to-login').textContent = '📚 Chọn bài ôn khác / Về màn hình chính';
      setUploadBannerState(
        'practice',
        '🎯 Hoàn thành lượt Ôn tập! Điểm đạt: ' + formatScore(metrics.score) + ' / ' + formatScore(metrics.maxScore) + ' điểm (Không lưu lên Drive)',
        'Kết quả Ôn tập không ghi vào bảng điểm thi. Em có thể bấm "Ôn lại bài này ngay" hoặc chọn bài khác để tiếp tục rèn luyện!'
      );
      return;
    }

    document.getElementById('btn-back-to-login').textContent = '✅ Hoàn tất & Về màn hình chọn Học sinh';

    const charDetails = window.ProofCapture.encodeCharDetails(state.exam.records);
    const summaryForCanvas = {
      schoolName: cfg.schoolName || 'PHÒNG THỰC HÀNH TIN HỌC',
      examTitle: cfg.examTitle || 'Kiểm tra thực hành Kỹ năng Gõ bàn phím 10 ngón',
      studentName: state.exam.studentName,
      className: state.exam.className,
      timestampFormatted: formatDateTimeVN(now),
      durationFormatted: formatMMSS(metrics.durationSeconds) + ' (' + metrics.durationSeconds + 's)',
      score: metrics.score,
      maxScore: metrics.maxScore,
      totalChars: metrics.totalChars,
      correctChars: metrics.correctChars,
      wrongChars: metrics.wrongChars,
      untypedChars: metrics.untypedChars,
      rawDeduction: metrics.rawDeduction,
      penaltyPerChar: metrics.penaltyPerChar,
      floorApplied: metrics.floorApplied,
      cpm: metrics.cpm,
      wpm: metrics.wpm,
      formulaExplain: formulaText,
      receiptCode: receiptCode,
      charDetails: charDetails
    };

    const submission = {
      id: state.exam.submissionId,
      gasUrl: window.StorageAPI.getScriptUrl(),
      scoreSaved: false,
      summary: summaryForCanvas,
      payload: {
        submissionId: state.exam.submissionId,
        className: state.exam.className,
        studentName: state.exam.studentName,
        examType: state.exam.examType,
        penaltyPerChar: metrics.penaltyPerChar,
        score: metrics.score,
        maxScore: metrics.maxScore,
        totalChars: metrics.totalChars,
        correctChars: metrics.correctChars,
        wrongChars: metrics.wrongChars,
        untypedChars: metrics.untypedChars,
        errorPercent: metrics.errorPercent,
        wpm: metrics.wpm,
        cpm: metrics.cpm,
        durationSeconds: metrics.durationSeconds,
        charDetails: charDetails
      }
    };
    state.exam.lastSubmission = submission;

    // Cất bài vào hàng đợi TRƯỚC, rồi mới xóa bản làm dở: không có thời điểm nào bị mất bài
    const isCloud = window.StorageAPI.isCloudConnected();
    if (isCloud) {
      window.SubmitQueue.add(submission);
      clearExamDraft();
    }

    const proofDataUrl = window.ProofCapture.renderNativeCanvasProof(summaryForCanvas);
    document.getElementById('student-captured-img').src = proofDataUrl;
    const dlLink = document.getElementById('btn-download-student-proof');
    dlLink.href = proofDataUrl;
    dlLink.download = 'KetQuaThucHanh_' + state.exam.className + '_' + state.exam.studentName + '_' + formatScore(metrics.score) + 'd.png';

    if (!isCloud) {
      await saveSubmissionLocally(submission, proofDataUrl);
      return;
    }

    setUploadBannerState('saving', 'Đang nộp bài lên Google Drive của Giáo viên...', 'Em chờ trong giây lát, chưa tắt máy nhé.');
    if (reason === 'timeout') {
      // Hết giờ thì cả lớp nộp đúng cùng một giây -> giãn ngẫu nhiên vài giây cho đỡ nghẽn
      await new Promise(function (r) { setTimeout(r, Math.random() * 4000); });
    }
    await uploadSubmissionToDrive(submission);
  }

  function isShowingSubmission(submission) {
    return state.exam.submissionId === submission.id;
  }

  async function uploadSubmissionToDrive(submission) {
    const p = submission.payload;
    const scoreText = formatScore(p.score) + '/' + formatScore(p.maxScore);

    const result = await window.SubmitQueue.run(submission.id, function (info) {
      if (info.scoreSaved) markStudentTestedInMemory(p.className, p.studentName, p.score, p.maxScore);
      if (!isShowingSubmission(submission)) return;
      setUploadBannerState(
        'saving',
        info.scoreSaved
          ? '✅ Đã lưu điểm (' + scoreText + '). Đang lưu ảnh minh chứng lên Google Drive...'
          : 'Đang nộp bài lên Google Drive của Giáo viên...',
        info.attempt > 0
          ? 'Nhiều máy đang nộp cùng lúc, hệ thống tự gửi lại (lần ' + (info.attempt + 1) + '). Em không cần bấm gì, chưa tắt máy nhé.'
          : 'Em chờ trong giây lát, chưa tắt máy nhé.'
      );
      // Điểm đã an toàn: cho bạn kế tiếp dùng máy, ảnh vẫn tiếp tục được gửi ngầm
      if (info.scoreSaved) document.getElementById('btn-back-to-login').disabled = false;
    });

    if (result.status === 'done') {
      markStudentTestedInMemory(p.className, p.studentName, p.score, p.maxScore);
      showToast('Đã nộp bài của ' + p.studentName + ' thành công!', 'success');
    }
    if (!isShowingSubmission(submission)) return;

    if (result.status === 'done') {
      setUploadBannerState(
        'success',
        '✅ Đã lưu điểm (' + scoreText + ') và ảnh Kết quả thực hành về Google Drive của Giáo viên!',
        'Tên của em (' + p.studentName + ' - Lớp ' + p.className + ') đã được khóa trong danh sách, không thể dự thi lại.'
      );
    } else if (result.status === 'rejected') {
      setUploadBannerState('error', 'Bài này không được lưu.', result.error);
      document.getElementById('btn-retry-upload').classList.add('hidden');
    } else {
      setUploadBannerState(
        'error',
        result.scoreSaved
          ? '⚠️ Đã lưu điểm nhưng chưa gửi được ảnh: ' + result.error
          : '⚠️ Chưa gửi được bài: ' + result.error,
        'Bài đã được cất an toàn trên máy này và sẽ tự gửi lại mỗi phút. Hãy báo Thầy/Cô và giữ nguyên trang web, chưa tắt máy.'
      );
      // Tự theo dõi tiếp để thông báo chuyển sang "đã lưu" ngay khi gửi được
      setTimeout(function () {
        if (isShowingSubmission(submission)) uploadSubmissionToDrive(submission);
      }, 30000);
    }
  }

  async function saveSubmissionLocally(submission, proofDataUrl) {
    const p = submission.payload;
    try {
      const res = await window.StorageAPI.submitResultLocally(Object.assign({ proofImageBase64: proofDataUrl }, p));
      if (!res.ok) {
        setUploadBannerState('error', 'Bài này không được lưu.', res.error || '');
        document.getElementById('btn-retry-upload').classList.add('hidden');
        return;
      }
      clearExamDraft();
      markStudentTestedInMemory(p.className, p.studentName, p.score, p.maxScore);
      setUploadBannerState(
        'success',
        '✅ Đã lưu Kết quả thực hành của học sinh! (Chế độ lưu tạm trên trình duyệt)',
        'Tên của em (' + p.studentName + ' - Lớp ' + p.className + ') đã được khóa trong danh sách, không thể dự thi lại.'
      );
    } catch (err) {
      setUploadBannerState('error', '⚠️ Chưa lưu được bài: ' + (err.message || err), 'Hãy tải ảnh Kết quả thực hành bên dưới để nộp cho Giáo viên.');
    }
  }

  function handleRetryUpload() {
    const submission = state.exam.lastSubmission;
    if (!submission) return;
    if (window.StorageAPI.isCloudConnected()) uploadSubmissionToDrive(submission);
    else saveSubmissionLocally(submission, document.getElementById('student-captured-img').src);
  }

  function setUploadBannerState(status, titleText, descText) {
    const banner = document.getElementById('upload-status-banner');
    const icon = document.getElementById('upload-status-icon');
    const title = document.getElementById('upload-status-title');
    const desc = document.getElementById('upload-status-desc');
    const btnPracticeRetry = document.getElementById('btn-practice-retry-same');
    const btnRetry = document.getElementById('btn-retry-upload');
    const btnBack = document.getElementById('btn-back-to-login');

    title.textContent = titleText;
    desc.textContent = descText;

    if (status === 'practice') {
      banner.className = 'upload-banner upload-practice';
      icon.textContent = '🎯';
      if (btnPracticeRetry) btnPracticeRetry.classList.remove('hidden');
      btnRetry.classList.add('hidden');
      btnBack.disabled = false;
    } else if (status === 'saving') {
      banner.className = 'upload-banner upload-saving';
      icon.textContent = '⏳';
      if (btnPracticeRetry) btnPracticeRetry.classList.add('hidden');
      btnRetry.classList.add('hidden');
      btnBack.disabled = true;
    } else if (status === 'success') {
      banner.className = 'upload-banner upload-success';
      icon.textContent = '☁️';
      if (btnPracticeRetry) btnPracticeRetry.classList.add('hidden');
      btnRetry.classList.add('hidden');
      btnBack.disabled = false;
    } else {
      banner.className = 'upload-banner upload-error';
      icon.textContent = '⚠️';
      if (btnPracticeRetry) btnPracticeRetry.classList.add('hidden');
      btnRetry.classList.remove('hidden');
      btnBack.disabled = false;
    }
  }

  function markStudentTestedInMemory(className, studentName, score, maxScore) {
    const cls = (state.publicData.classes || []).find(function (c) { return c.className === className; });
    if (!cls) return;
    const stu = (cls.students || []).find(function (s) { return s.name === studentName; });
    if (stu) {
      stu.hasTested = true;
      stu.score = score;
      stu.maxScore = maxScore;
      stu.submittedAt = new Date().toISOString();
    }
  }

  /* ============================================================================
   * PHẦN 4: GIAO DIỆN GIÁO VIÊN - ĐĂNG NHẬP & QUẢN TRỊ
   * ============================================================================ */

  async function handleTeacherLogin(e) {
    e.preventDefault();
    const pwdInput = document.getElementById('teacher-password-input');
    const pwd = pwdInput.value;
    const btn = document.getElementById('btn-teacher-login');

    btn.disabled = true;
    const oldText = btn.textContent;
    btn.textContent = '⏳ Đang xác thực...';

    try {
      const check = await window.StorageAPI.verifyTeacher(pwd);
      if (!check.ok) {
        showToast(check.error || 'Mật khẩu không đúng!', 'error');
        return;
      }

      state.teacher.loggedIn = true;
      state.teacher.password = pwd;
      pwdInput.value = '';

      document.getElementById('teacher-login-panel').classList.add('hidden');
      document.getElementById('teacher-dashboard-panel').classList.remove('hidden');

      await loadTeacherDashboardData(false);
      showToast('Đăng nhập Quản trị Giáo viên thành công!', 'success');
    } catch (err) {
      showToast('Lỗi đăng nhập: ' + (err.message || err), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  function handleTeacherLogout() {
    state.teacher.loggedIn = false;
    state.teacher.password = '';
    state.teacher.rosterDirty = false;
    document.getElementById('teacher-dashboard-panel').classList.add('hidden');
    document.getElementById('teacher-login-panel').classList.remove('hidden');
  }

  /** Trả về true nếu không có gì chưa lưu, hoặc Giáo viên đồng ý bỏ các thay đổi đó. */
  async function confirmDiscardRosterChanges() {
    if (!state.teacher.rosterDirty) return true;
    return askConfirm(
      'Danh sách lớp chưa được lưu',
      'Các thay đổi ở Tab 2 (Lớp & Học sinh) chưa được lưu và sẽ bị mất nếu tiếp tục.',
      { ok: 'Bỏ thay đổi & tiếp tục', cancel: 'Quay lại để lưu' }
    );
  }

  /** Sau khi đổi sang Drive khác: mỗi Drive có mật khẩu riêng, không khớp thì phải đăng nhập lại. */
  async function reloadAfterDriveSwitch() {
    let samePassword = false;
    try {
      samePassword = (await window.StorageAPI.verifyTeacher(state.teacher.password)).ok;
    } catch (ignore) {}
    if (samePassword) {
      await loadTeacherDashboardData(false);
      return;
    }
    handleTeacherLogout();
    showToast('Đã chuyển Drive. Hãy đăng nhập lại bằng mật khẩu của Drive này.', 'info');
  }

  async function loadTeacherDashboardData(showFeedback, keepConfigForm) {
    if (!state.teacher.loggedIn) return;
    try {
      const data = await window.StorageAPI.getTeacherData(state.teacher.password);
      state.teacher.config = data.config || {};
      state.teacher.classes = JSON.parse(JSON.stringify(data.classes || []));
      state.teacher.results = data.results || [];
      state.teacher.savedClassNames = state.teacher.classes.map(function (c) { return c.className; });
      state.teacher.spreadsheetUrl = data.spreadsheetUrl || '';
      state.teacher.driveFolderUrl = data.driveFolderUrl || '';
      state.teacher.rosterDirty = false;

      if (
        !state.teacher.selectedClassName ||
        !state.teacher.classes.some(function (c) { return c.className === state.teacher.selectedClassName; })
      ) {
        state.teacher.selectedClassName = state.teacher.classes[0] ? state.teacher.classes[0].className : '';
      }

      updateDriveBadge();
      document.getElementById('teacher-outdated-alert').classList.toggle('hidden', !window.StorageAPI.isBackendOutdated(data));
      if (!keepConfigForm) populateTeacherConfigForm();
      renderTeacherRosterTab();
      renderTeacherResultsTab();
      updateDriveDirectLinks();
      updateRosterSaveButtonState();

      if (showFeedback) {
        showToast('Đã đồng bộ dữ liệu Giáo viên mới nhất!', 'success');
      }
    } catch (err) {
      showToast('Lỗi tải dữ liệu Giáo viên: ' + (err.message || err), 'error');
    }
  }

  /* ------------------------ TAB 1: THIẾT LẬP ĐỀ 2 PHẦN & ĐIỂM SỐ ------------------------ */

  function initSamplePassagesDropdown() {
    const sel = document.getElementById('cfg-preset-select');
    const presets = (window.TYPING_EXAM_CONFIG || {}).SAMPLE_PASSAGES || [];
    presets.forEach(function (p) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = formatPassageTitle(p);
      sel.appendChild(opt);
    });

    sel.addEventListener('change', function () {
      const hit = presets.find(function (p) { return p.id === sel.value; });
      if (hit) {
        document.getElementById('cfg-sample-text').value = toUnaccentedPassage(hit.text);
        updateConfigTextStats();
      }
    });
  }

  function populateTeacherConfigForm() {
    const cfg = state.teacher.config || {};
    const defaults = (window.TYPING_EXAM_CONFIG || {}).DEFAULT_ROW_DRILLS || {};

    document.getElementById('cfg-school-name').value = cfg.schoolName || '';
    const subtitleEl = document.getElementById('header-school-subtitle');
    if (subtitleEl) subtitleEl.textContent = cfg.schoolName || 'Phòng Thực hành Tin học';
    document.getElementById('cfg-exam-title').value = cfg.examTitle || '';
    document.getElementById('cfg-enable-row-home').checked = cfg.enableRowHome !== false;
    document.getElementById('cfg-enable-row-top').checked = cfg.enableRowTop !== false;
    document.getElementById('cfg-enable-row-bottom').checked = cfg.enableRowBottom !== false;
    document.getElementById('cfg-row-home').value = toUnaccentedPassage(cfg.rowHomeText || defaults.home || '');
    document.getElementById('cfg-row-top').value = toUnaccentedPassage(cfg.rowTopText || defaults.top || '');
    document.getElementById('cfg-row-bottom').value = toUnaccentedPassage(cfg.rowBottomText || defaults.bottom || '');
    document.getElementById('cfg-sample-text').value = toUnaccentedPassage(cfg.sampleText || '');

    document.getElementById('cfg-max-score').value = cfg.maxScore || 5;
    document.getElementById('cfg-time-enabled').checked = cfg.timeLimitEnabled !== false;
    document.getElementById('cfg-time-seconds').value = cfg.timeLimitSeconds || 300;
    document.getElementById('cfg-show-vk').checked = cfg.showVirtualKeyboard !== false;
    document.getElementById('cfg-show-finger').checked = cfg.showFingerHint !== false;
    document.getElementById('cfg-allow-practice').checked = cfg.allowPracticeMode !== false;
    document.getElementById('cfg-allow-exam').checked = cfg.allowExamMode === true;
    document.getElementById('cfg-preset-select').value = '';
    populateAltExamForm(getAltExamSettings(cfg));

    renderTeacherExamClassesChecklist(normalizeExamAllowedClasses(cfg.examAllowedClasses));
    syncTeacherExamGateUI();
    syncPart1RowToggleUI();
    updateScoringSimulatorPreview();
    updateTimeConfigVisibility();
  }

  /* ------------------------ ĐỀ HÒA NHẬP (TAB 1) ------------------------ */

  function populateAltExamForm(alt) {
    document.getElementById('cfg-alt-enable-home').checked = Boolean(alt.enableRowHome);
    document.getElementById('cfg-alt-enable-top').checked = Boolean(alt.enableRowTop);
    document.getElementById('cfg-alt-enable-bottom').checked = Boolean(alt.enableRowBottom);
    document.getElementById('cfg-alt-row-home').value = alt.rowHomeText || '';
    document.getElementById('cfg-alt-row-top').value = alt.rowTopText || '';
    document.getElementById('cfg-alt-row-bottom').value = alt.rowBottomText || '';
    document.getElementById('cfg-alt-sample-text').value = alt.sampleText || '';
    document.getElementById('cfg-alt-time-enabled').checked = Boolean(alt.timeLimitEnabled);
    document.getElementById('cfg-alt-time-seconds').value = alt.timeLimitSeconds || 600;
    document.getElementById('cfg-alt-penalty').value = alt.errorPenaltyPerChar || 0.1;
    syncAltExamUI();
  }

  function readAltExamForm() {
    const textOf = function (id) { return toUnaccentedPassage(document.getElementById(id).value); };
    return {
      enableRowHome: document.getElementById('cfg-alt-enable-home').checked,
      enableRowTop: document.getElementById('cfg-alt-enable-top').checked,
      enableRowBottom: document.getElementById('cfg-alt-enable-bottom').checked,
      rowHomeText: textOf('cfg-alt-row-home'),
      rowTopText: textOf('cfg-alt-row-top'),
      rowBottomText: textOf('cfg-alt-row-bottom'),
      sampleText: textOf('cfg-alt-sample-text'),
      timeLimitEnabled: document.getElementById('cfg-alt-time-enabled').checked,
      timeLimitSeconds: Math.max(15, Number(document.getElementById('cfg-alt-time-seconds').value) || 600),
      errorPenaltyPerChar: Math.max(0.01, round2(document.getElementById('cfg-alt-penalty').value) || 0.1)
    };
  }

  function syncAltExamUI() {
    ['home', 'top', 'bottom'].forEach(function (key) {
      document.getElementById('cfg-alt-row-' + key).disabled = !document.getElementById('cfg-alt-enable-' + key).checked;
    });
    document.getElementById('cfg-alt-time-seconds').disabled = !document.getElementById('cfg-alt-time-enabled').checked;

    const alt = readAltExamForm();
    const total = buildExamSectionsFromConfig(alt).reduce(function (sum, sec) { return sum + sec.text.length; }, 0);
    document.getElementById('cfg-alt-stats').textContent = 'Tổng đề: ' + total + ' ký tự';

    // Đề càng ngắn thì bỏ trống càng ít bị trừ -> báo trước để Giáo viên chọn mức trừ phù hợp
    const maxScore = Number(document.getElementById('cfg-max-score').value) || 5;
    const blankScore = floorToHalf(maxScore - total * alt.errorPenaltyPerChar);
    const hintEl = document.getElementById('cfg-alt-blank-score');
    hintEl.classList.toggle('txt-wrong', blankScore > 0);
    hintEl.textContent = blankScore > 0
      ? '⚠️ Đề ngắn: em không gõ ký tự nào vẫn được ' + formatScore(blankScore) + '/' + formatScore(maxScore) +
        ' điểm. Muốn bài bỏ trống được 0 điểm thì tăng mức trừ lên ' + formatScore(Math.ceil(maxScore / total * 100) / 100) + ' hoặc cho đề dài hơn.'
      : 'Em không gõ ký tự nào sẽ được 0 điểm.';
    updateAltStudentCount();
  }

  function updateAltStudentCount() {
    const names = [];
    (state.teacher.classes || []).forEach(function (c) {
      (c.students || []).forEach(function (stu) {
        if (stu.examType === 'alt') names.push(stu.name + ' (' + c.className + ')');
      });
    });
    document.getElementById('cfg-alt-student-list').textContent = names.length > 0
      ? 'Đang áp dụng cho ' + names.length + ' em: ' + names.join(', ')
      : 'Chưa có em nào dùng đề này. Vào Tab 2, chọn "Đề hòa nhập" ở dòng của học sinh rồi bấm Lưu danh sách.';
  }

  function getSelectedExamAllowedClassesFromUI() {
    const out = [];
    document.querySelectorAll('#cfg-exam-classes-list input[type="checkbox"]').forEach(function (chk) {
      if (chk.checked) {
        const cls = chk.getAttribute('data-exam-class-name');
        if (cls) out.push(cls);
      }
    });
    return out;
  }

  function renderTeacherExamClassesChecklist(selectedList) {
    const box = document.getElementById('cfg-exam-classes-list');
    if (!box) return;
    box.innerHTML = '';

    const selectedSet = {};
    (selectedList || []).forEach(function (cls) {
      selectedSet[String(cls || '').trim().toLowerCase()] = true;
    });

    const classes = state.teacher.classes || [];
    if (classes.length === 0) {
      box.innerHTML = '<span class="text-muted">Chưa có lớp học nào. Hãy thêm lớp ở Tab 2.</span>';
      syncTeacherExamGateUI();
      return;
    }

    classes.forEach(function (cls) {
      const label = document.createElement('label');
      label.className = 'exam-class-check-chip';

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.setAttribute('data-exam-class-name', cls.className);
      chk.checked = Boolean(selectedSet[cls.className.toLowerCase()]);
      chk.addEventListener('change', syncTeacherExamGateUI);

      const textSpan = document.createElement('span');
      textSpan.textContent = 'Lớp ' + cls.className;

      label.appendChild(chk);
      label.appendChild(textSpan);
      box.appendChild(label);
    });

    syncTeacherExamGateUI();
  }

  function syncTeacherExamGateUI() {
    const allowExamEl = document.getElementById('cfg-allow-exam');
    const panelEl = document.getElementById('cfg-exam-classes-panel');
    const statusEl = document.getElementById('cfg-exam-gate-status');
    const warnEl = document.getElementById('cfg-exam-classes-warning');
    if (!allowExamEl) return;

    const allowExam = allowExamEl.checked;
    const selected = getSelectedExamAllowedClassesFromUI();

    if (panelEl) panelEl.classList.toggle('row-disabled', !allowExam);
    if (warnEl) warnEl.classList.toggle('hidden', !allowExam || selected.length > 0);
    if (statusEl) {
      if (!allowExam) {
        statusEl.textContent = 'Đang khóa thi';
        statusEl.className = 'badge badge-locked';
      } else if (selected.length === 0) {
        statusEl.textContent = 'Chưa chọn lớp';
        statusEl.className = 'badge badge-danger';
      } else {
        statusEl.textContent = 'Mở thi (' + selected.length + ' lớp)';
        statusEl.className = 'badge badge-success';
      }
    }
  }

  function syncPart1RowToggleUI() {
    const rows = [
      { key: 'home', chk: 'cfg-enable-row-home', input: 'cfg-row-home', box: 'row-config-home', status: 'status-row-home' },
      { key: 'top', chk: 'cfg-enable-row-top', input: 'cfg-row-top', box: 'row-config-top', status: 'status-row-top' },
      { key: 'bottom', chk: 'cfg-enable-row-bottom', input: 'cfg-row-bottom', box: 'row-config-bottom', status: 'status-row-bottom' }
    ];

    let activeCount = 0;
    const states = {};
    rows.forEach(function (r) {
      const on = document.getElementById(r.chk).checked;
      states[r.key] = on;
      if (on) activeCount++;

      const boxEl = document.getElementById(r.box);
      const inputEl = document.getElementById(r.input);
      const statusEl = document.getElementById(r.status);
      if (boxEl) boxEl.classList.toggle('row-disabled', !on);
      if (inputEl) inputEl.disabled = !on;
      if (statusEl) {
        statusEl.textContent = on ? 'Đang bật' : 'Đang tắt';
        statusEl.className = on ? 'badge badge-success' : 'badge badge-locked';
      }
    });

    const activeBadge = document.getElementById('cfg-part1-active-badge');
    if (activeBadge) {
      activeBadge.textContent = 'Đang chọn: ' + activeCount + '/3 hàng';
      activeBadge.className = activeCount > 0 ? 'badge badge-info' : 'badge badge-danger';
    }

    // Đồng bộ trạng thái nút chọn nhanh
    let matchedPreset = '';
    if (states.home && !states.top && !states.bottom) matchedPreset = 'home-only';
    else if (!states.home && states.top && !states.bottom) matchedPreset = 'top-only';
    else if (!states.home && !states.top && states.bottom) matchedPreset = 'bottom-only';
    else if (states.home && states.top && !states.bottom) matchedPreset = 'home-top';
    else if (states.home && !states.top && states.bottom) matchedPreset = 'home-bottom';
    else if (states.home && states.top && states.bottom) matchedPreset = 'all';

    document.querySelectorAll('.preset-chip-btn[data-row-preset]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-row-preset') === matchedPreset);
    });

    updateConfigTextStats();
  }

  function applyPart1RowPreset(presetKey) {
    const map = {
      'home-only':   { home: true,  top: false, bottom: false },
      'top-only':    { home: false, top: true,  bottom: false },
      'bottom-only': { home: false, top: false, bottom: true  },
      'home-top':    { home: true,  top: true,  bottom: false },
      'home-bottom': { home: true,  top: false, bottom: true  },
      'all':         { home: true,  top: true,  bottom: true  }
    };
    const cfg = map[presetKey];
    if (!cfg) return;
    document.getElementById('cfg-enable-row-home').checked = cfg.home;
    document.getElementById('cfg-enable-row-top').checked = cfg.top;
    document.getElementById('cfg-enable-row-bottom').checked = cfg.bottom;
    syncPart1RowToggleUI();
  }

  function updateConfigTextStats() {
    const useHome = document.getElementById('cfg-enable-row-home').checked;
    const useTop = document.getElementById('cfg-enable-row-top').checked;
    const useBottom = document.getElementById('cfg-enable-row-bottom').checked;

    const h = useHome ? toUnaccentedPassage(document.getElementById('cfg-row-home').value) : '';
    const t = useTop ? toUnaccentedPassage(document.getElementById('cfg-row-top').value) : '';
    const b = useBottom ? toUnaccentedPassage(document.getElementById('cfg-row-bottom').value) : '';
    const p2 = toUnaccentedPassage(document.getElementById('cfg-sample-text').value);
    const p1Len = h.length + t.length + b.length;
    document.getElementById('cfg-text-stats').textContent =
      'Tổng đề: ' + (p1Len + p2.length) + ' ký tự (P1: ' + p1Len + ' | P2: ' + p2.length + ')';
  }

  function updateScoringSimulatorPreview() {
    const maxScore = Math.max(1, Number(document.getElementById('cfg-max-score').value) || 5);
    const floorVal = Math.min(maxScore, 1.5);
    const penaltyPerChar = getErrorPenaltyPerChar();
    const ex1Deduct = round2(penaltyPerChar);
    const ex6Deduct = round2(6 * penaltyPerChar);
    const ex1Err = Math.max(0, floorToHalf(maxScore - ex1Deduct));
    const ex6Err = Math.max(0, floorToHalf(maxScore - ex6Deduct));
    const list = document.getElementById('cfg-scoring-examples');
    list.innerHTML =
      '<li><strong>Không miễn phạt lỗi:</strong> Chỉ đạt tối đa <strong>' + formatScore(maxScore) + ' / ' + formatScore(maxScore) + ' điểm</strong> khi <strong>0 lỗi sai</strong> và hoàn thành <strong>100% đề bài</strong>.</li>' +
      '<li><strong>Mỗi ký tự sai hoặc bỏ trống trừ ' + formatScore(penaltyPerChar) + 'đ:</strong> Điểm sau trừ làm tròn <strong>xuống theo bậc 0.5</strong> (VD: 1 lỗi → trừ ' + formatScore(ex1Deduct) + 'đ → <strong>' + formatScore(ex1Err) + 'đ</strong>; 6 lỗi → trừ ' + formatScore(ex6Deduct) + 'đ → <strong>' + formatScore(ex6Err) + 'đ</strong>).</li>' +
      '<li><strong>Điểm sàn tối thiểu ' + formatScore(floorVal) + 'đ:</strong> Nếu gõ được ít nhất <strong>30% đề</strong> nhưng sai nhiều vẫn giữ tối thiểu <strong>' + formatScore(floorVal) + ' điểm</strong> (gõ &lt; 30% đề không hưởng điểm sàn).</li>' +
      '<li><strong>Tốc độ gõ (WPM):</strong> Chỉ hiển thị tham khảo, không trừ điểm.</li>';
  }

  function updateTimeConfigVisibility() {
    const enabled = document.getElementById('cfg-time-enabled').checked;
    const box = document.getElementById('cfg-time-inputs');
    box.classList.toggle('hidden', !enabled);

    const sec = Math.max(10, Number(document.getElementById('cfg-time-seconds').value) || 300);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    document.getElementById('cfg-time-human').textContent = '= ' + m + ' phút ' + String(s).padStart(2, '0') + ' giây';
  }

  async function handleSaveExamConfig() {
    const enableHome = document.getElementById('cfg-enable-row-home').checked;
    const enableTop = document.getElementById('cfg-enable-row-top').checked;
    const enableBottom = document.getElementById('cfg-enable-row-bottom').checked;

    const homeEl = document.getElementById('cfg-row-home');
    const topEl = document.getElementById('cfg-row-top');
    const botEl = document.getElementById('cfg-row-bottom');
    const p2El = document.getElementById('cfg-sample-text');

    const cleanHome = toUnaccentedPassage(homeEl.value);
    const cleanTop = toUnaccentedPassage(topEl.value);
    const cleanBottom = toUnaccentedPassage(botEl.value);
    const cleanP2 = toUnaccentedPassage(p2El.value);

    homeEl.value = cleanHome;
    topEl.value = cleanTop;
    botEl.value = cleanBottom;
    p2El.value = cleanP2;
    updateConfigTextStats();

    if (!enableHome && !enableTop && !enableBottom) {
      showToast('Vui lòng chọn ít nhất 1 hàng phím ở Phần 1 (Cơ sở, Trên hoặc Dưới).', 'error');
      return;
    }
    if ((enableHome && !cleanHome) || (enableTop && !cleanTop) || (enableBottom && !cleanBottom)) {
      showToast('Vui lòng nhập nội dung ký tự cho các hàng phím đang được bật ở Phần 1.', 'error');
      return;
    }
    if (cleanP2.length < 4) {
      showToast('Vui lòng nhập nội dung bài gõ ngắn cho Phần 2 (ít nhất 4 ký tự).', 'error');
      return;
    }

    const maxScore = Number(document.getElementById('cfg-max-score').value);
    if (!maxScore || maxScore <= 0) {
      showToast('Điểm tối đa phải lớn hơn 0.', 'error');
      return;
    }

    const allowExamMode = document.getElementById('cfg-allow-exam').checked;
    const examAllowedClasses = getSelectedExamAllowedClassesFromUI();
    if (allowExamMode && examAllowedClasses.length === 0) {
      showToast('Vui lòng chọn ít nhất 1 Lớp được phép vào Kiểm tra khi đang bật chế độ Kiểm tra!', 'error');
      return;
    }

    const altExam = readAltExamForm();
    if (buildExamSectionsFromConfig(altExam).length === 0) {
      showToast('Đề hòa nhập đang trống. Hãy bật ít nhất 1 hàng phím hoặc nhập bài gõ ngắn cho đề này.', 'error');
      return;
    }

    const newCfg = {
      schoolName: document.getElementById('cfg-school-name').value.trim() || 'Phòng Thực hành Tin học',
      examTitle: document.getElementById('cfg-exam-title').value.trim() || 'Kiểm tra thực hành Kỹ năng Gõ bàn phím 10 ngón',
      enableRowHome: enableHome,
      enableRowTop: enableTop,
      enableRowBottom: enableBottom,
      rowHomeText: cleanHome,
      rowTopText: cleanTop,
      rowBottomText: cleanBottom,
      sampleText: cleanP2,
      maxScore: maxScore,
      timeLimitEnabled: document.getElementById('cfg-time-enabled').checked,
      timeLimitSeconds: Math.max(15, Number(document.getElementById('cfg-time-seconds').value) || 300),
      showVirtualKeyboard: document.getElementById('cfg-show-vk').checked,
      showFingerHint: document.getElementById('cfg-show-finger').checked,
      allowPracticeMode: document.getElementById('cfg-allow-practice').checked,
      allowExamMode: allowExamMode,
      examAllowedClasses: examAllowedClasses,
      altExam: altExam
    };

    const btn = document.getElementById('btn-save-exam-config');
    btn.disabled = true;
    const oldText = btn.textContent;
    btn.textContent = '⏳ Đang lưu thiết lập...';

    try {
      const res = await window.StorageAPI.saveExamConfig(state.teacher.password, newCfg);
      if (!res.ok) throw new Error(res.error || 'Lỗi lưu cấu hình.');
      state.teacher.config = newCfg;
      populateAltExamForm(altExam);
      const subtitleEl = document.getElementById('header-school-subtitle');
      if (subtitleEl) subtitleEl.textContent = newCfg.schoolName || 'Phòng Thực hành Tin học';
      showToast(res.message || 'Đã lưu thiết lập đề kiểm tra 2 phần!', 'success');
    } catch (err) {
      showToast('Lỗi: ' + (err.message || err), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  /* ------------------------ TAB 2: QUẢN LÝ LỚP HỌC & HỌC SINH ------------------------ */

  function updateRosterSaveButtonState() {
    const btn = document.getElementById('btn-save-roster');
    if (!btn) return;
    if (state.teacher.rosterDirty) {
      btn.textContent = '💾 LƯU DANH SÁCH (chưa lưu)';
      btn.className = 'btn btn-warning btn-lg btn-block';
    } else {
      btn.textContent = '☁️ Lưu danh sách Lớp & HS';
      btn.className = 'btn btn-success btn-lg btn-block';
    }
  }

  function renderTeacherRosterTab() {
    const classListEl = document.getElementById('teacher-class-list');
    classListEl.innerHTML = '';

    const classes = state.teacher.classes || [];
    if (classes.length === 0) {
      classListEl.innerHTML = '<p class="text-muted">Chưa có lớp học nào. Hãy thêm lớp mới ở trên.</p>';
    } else {
      classes.forEach(function (cls) {
        const item = document.createElement('div');
        const isActive = cls.className === state.teacher.selectedClassName;
        item.className = 'class-list-item' + (isActive ? ' active' : '');
        const total = (cls.students || []).length;
        const tested = (cls.students || []).filter(function (s) { return s.hasTested; }).length;
        item.innerHTML =
          '<span>Lớp ' + escapeHtml(cls.className) + '</span>' +
          '<span class="badge badge-info">' + tested + '/' + total + ' đã thi</span>';
        item.addEventListener('click', function () {
          state.teacher.selectedClassName = cls.className;
          toggleRenameClassBox(false);
          renderTeacherRosterTab();
        });
        classListEl.appendChild(item);
      });
    }

    renderSelectedClassStudents();
    updateAltStudentCount();
  }

  function renderSelectedClassStudents() {
    const heading = document.getElementById('selected-class-heading');
    const sub = document.getElementById('selected-class-sub');
    const tbody = document.getElementById('roster-students-tbody');
    const btnDeleteClass = document.getElementById('btn-delete-class');
    const btnUnlockClass = document.getElementById('btn-unlock-whole-class');
    document.getElementById('btn-rename-class').disabled = !state.teacher.selectedClassName;

    const clsObj = (state.teacher.classes || []).find(function (c) {
      return c.className === state.teacher.selectedClassName;
    });

    if (!clsObj) {
      heading.textContent = 'Chưa chọn lớp';
      sub.textContent = 'Hãy thêm hoặc chọn một lớp học ở cột bên trái.';
      btnDeleteClass.disabled = true;
      btnUnlockClass.disabled = true;
      tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">Chưa có lớp học nào được chọn.</td></tr>';
      return;
    }

    btnDeleteClass.disabled = false;
    const students = clsObj.students || [];
    const testedCount = students.filter(function (s) { return s.hasTested; }).length;
    btnUnlockClass.disabled = testedCount === 0;

    heading.textContent = 'Danh sách Học sinh Lớp ' + clsObj.className;
    sub.textContent = 'Sĩ số: ' + students.length + ' học sinh | Đã thi (đã khóa): ' + testedCount + ' | Chưa thi: ' + (students.length - testedCount);

    if (students.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-cell">Lớp này chưa có học sinh. Hãy thêm tên học sinh hoặc dán danh sách từ Excel ở trên.</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    students.forEach(function (stu, idx) {
      const tr = document.createElement('tr');
      const statusHtml = stu.hasTested
        ? '<span class="badge badge-locked">🔒 Đã thi (' + formatScore(stu.score) + '/' + formatScore(stu.maxScore || 5) + 'đ)</span>'
        : '<span class="badge badge-success">Sẵn sàng dự thi</span>';

      tr.innerHTML =
        '<td>' + (idx + 1) + '</td>' +
        '<td><strong>' + escapeHtml(stu.name) + '</strong></td>' +
        '<td class="exam-type-cell"></td>' +
        '<td>' + statusHtml + '</td>' +
        '<td class="row-actions"></td>';

      const typeSelect = document.createElement('select');
      typeSelect.className = 'form-control exam-type-select' + (stu.examType === 'alt' ? ' is-alt' : '');
      typeSelect.setAttribute('aria-label', 'Loại đề của ' + stu.name);
      typeSelect.innerHTML = '<option value="main">Đề chung</option><option value="alt">Đề hòa nhập</option>';
      typeSelect.value = stu.examType === 'alt' ? 'alt' : 'main';
      typeSelect.addEventListener('change', function () {
        stu.examType = typeSelect.value;
        typeSelect.classList.toggle('is-alt', stu.examType === 'alt');
        state.teacher.rosterDirty = true;
        updateRosterSaveButtonState();
        updateAltStudentCount();
      });
      tr.querySelector('.exam-type-cell').appendChild(typeSelect);

      const actionsCell = tr.querySelector('.row-actions');
      if (stu.hasTested) {
        const btnReset = document.createElement('button');
        btnReset.type = 'button';
        btnReset.className = 'btn btn-outline btn-sm';
        btnReset.textContent = '🔓 Cho thi lại';
        btnReset.style.marginRight = '6px';
        btnReset.addEventListener('click', function () {
          handleResetStudentAttempt(clsObj.className, stu.name, false);
        });
        actionsCell.appendChild(btnReset);
      }

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn btn-danger-outline btn-sm';
      btnDel.textContent = 'Xóa';
      btnDel.addEventListener('click', function () {
        clsObj.students.splice(idx, 1);
        state.teacher.rosterDirty = true;
        updateRosterSaveButtonState();
        renderTeacherRosterTab();
      });
      actionsCell.appendChild(btnDel);

      tbody.appendChild(tr);
    });
  }

  function handleAddClass() {
    const input = document.getElementById('new-class-input');
    const name = normalizeUnicodeText(input.value).trim();
    if (!name) {
      showToast('Vui lòng nhập tên lớp học (VD: 6A1).', 'error');
      return;
    }
    const exists = state.teacher.classes.some(function (c) {
      return c.className.toLowerCase() === name.toLowerCase();
    });
    if (exists) {
      showToast('Lớp "' + name + '" đã tồn tại!', 'error');
      return;
    }
    state.teacher.classes.push({ className: name, students: [] });
    state.teacher.selectedClassName = name;
    state.teacher.rosterDirty = true;
    input.value = '';
    updateRosterSaveButtonState();
    renderTeacherRosterTab();
    renderTeacherExamClassesChecklist(getSelectedExamAllowedClassesFromUI());
    showToast('Đã thêm Lớp ' + name + '. Nhớ bấm "Lưu danh sách" để đồng bộ!', 'info');
  }

  function toggleRenameClassBox(show) {
    document.getElementById('rename-class-box').classList.toggle('hidden', !show);
    if (!show) return;
    const input = document.getElementById('rename-class-input');
    input.value = state.teacher.selectedClassName;
    input.focus();
    input.select();
  }

  async function handleRenameClass() {
    const oldName = state.teacher.selectedClassName;
    const newName = normalizeUnicodeText(document.getElementById('rename-class-input').value).replace(/\s+/g, ' ').trim();
    if (!newName) {
      showToast('Vui lòng nhập tên lớp mới.', 'error');
      return;
    }
    if (newName === oldName) {
      toggleRenameClassBox(false);
      return;
    }
    if (state.teacher.classes.some(function (c) { return c.className !== oldName && c.className.toLowerCase() === newName.toLowerCase(); })) {
      showToast('Lớp "' + newName + '" đã tồn tại!', 'error');
      return;
    }

    const allowedAfter = getSelectedExamAllowedClassesFromUI().map(function (c) { return c === oldName ? newName : c; });

    // Lớp vừa thêm, chưa lưu lên Drive: chỉ cần sửa trên màn hình
    if (state.teacher.savedClassNames.indexOf(oldName) === -1) {
      state.teacher.classes.find(function (c) { return c.className === oldName; }).className = newName;
      state.teacher.selectedClassName = newName;
      toggleRenameClassBox(false);
      renderTeacherRosterTab();
      renderTeacherExamClassesChecklist(allowedAfter);
      return;
    }

    if (state.teacher.rosterDirty) {
      showToast('Danh sách lớp đang có thay đổi chưa lưu. Hãy bấm Lưu danh sách trước rồi đổi tên.', 'error');
      return;
    }
    if (isClassAllowedForExam(oldName, state.teacher.config)) {
      const ok = await askConfirm(
        'Lớp ' + oldName + ' đang mở thi',
        'Nếu có em đang làm bài hoặc chưa gửi xong bài, bài đó sẽ được ghi theo tên lớp cũ. Chỉ nên đổi tên khi không có em nào đang thi.',
        { ok: 'Vẫn đổi tên', cancel: 'Để sau' }
      );
      if (!ok) return;
    }

    const btn = document.getElementById('btn-rename-class-save');
    btn.disabled = true;
    btn.textContent = '⏳ Đang đổi tên...';
    try {
      const res = await window.StorageAPI.renameClass(state.teacher.password, oldName, newName);
      if (!res.ok) throw new Error(res.error || 'Không đổi được tên lớp.');
      state.teacher.selectedClassName = newName;
      toggleRenameClassBox(false);
      await loadTeacherDashboardData(false, true);
      renderTeacherExamClassesChecklist(allowedAfter);
      showToast(res.message, 'success');
    } catch (err) {
      showToast('Lỗi: ' + (err.message || err), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Lưu tên mới';
    }
  }

  async function handleDeleteSelectedClass() {
    const clsName = state.teacher.selectedClassName;
    if (!clsName) return;
    const ok = await askConfirm(
      'Xóa Lớp ' + clsName + '?',
      'Bạn có chắc chắn muốn xóa Lớp ' + clsName + ' khỏi danh sách lớp học? Hãy bấm "Lưu danh sách" sau khi xóa để cập nhật lên Google Drive.'
    );
    if (!ok) return;

    state.teacher.classes = state.teacher.classes.filter(function (c) {
      return c.className !== clsName;
    });
    state.teacher.selectedClassName = state.teacher.classes[0] ? state.teacher.classes[0].className : '';
    state.teacher.rosterDirty = true;
    updateRosterSaveButtonState();
    renderTeacherRosterTab();
    renderTeacherExamClassesChecklist(getSelectedExamAllowedClassesFromUI());
  }

  function cleanStudentNameLine(rawLine) {
    // Dán nhiều cột từ Excel: bỏ các ô có chữ số (STT, ngày sinh, mã học sinh), giữ lại ô họ tên
    const cells = String(rawLine || '').split('\t');
    const nameText = cells.length > 1
      ? cells.filter(function (c) { return !/\d/.test(c); }).join(' ')
      : cells[0];
    return normalizeUnicodeText(nameText)
      .replace(/^\s*\d+[\.\)\-\s]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Hai em trùng họ tên trong một lớp: em thứ hai thành "Nguyễn Gia Bảo (2)" để cả hai đều thi được. */
  function makeUniqueName(name, takenNames) {
    const isTaken = function (n) {
      return takenNames.some(function (x) { return x.toLowerCase() === n.toLowerCase(); });
    };
    if (!isTaken(name)) return name;
    let n = 2;
    while (isTaken(name + ' (' + n + ')')) n++;
    return name + ' (' + n + ')';
  }

  async function handleAddSingleStudent() {
    const clsObj = state.teacher.classes.find(function (c) {
      return c.className === state.teacher.selectedClassName;
    });
    if (!clsObj) {
      showToast('Vui lòng chọn hoặc tạo một Lớp học trước.', 'error');
      return;
    }
    const input = document.getElementById('single-student-input');
    const cleanName = cleanStudentNameLine(input.value);
    if (!cleanName) return;

    const finalName = makeUniqueName(cleanName, clsObj.students.map(function (s) { return s.name; }));
    if (finalName !== cleanName) {
      const ok = await askConfirm(
        'Đã có học sinh trùng họ tên',
        'Lớp ' + clsObj.className + ' đã có em "' + cleanName + '". Nếu đây là một em khác trùng tên, hệ thống sẽ thêm thành "' + finalName + '".',
        { ok: 'Thêm "' + finalName + '"', cancel: 'Không thêm' }
      );
      if (!ok) return;
    }

    clsObj.students.push({ name: finalName, examType: 'main', hasTested: false, score: null, maxScore: null });
    input.value = '';
    state.teacher.rosterDirty = true;
    updateRosterSaveButtonState();
    renderTeacherRosterTab();
  }

  function handleBulkStudentsApply(replaceExisting) {
    const clsObj = state.teacher.classes.find(function (c) {
      return c.className === state.teacher.selectedClassName;
    });
    if (!clsObj) {
      showToast('Vui lòng chọn một Lớp học trước.', 'error');
      return;
    }

    const textarea = document.getElementById('bulk-students-textarea');
    const lines = textarea.value.split(/\r?\n/);
    const parsedNames = [];
    lines.forEach(function (line) {
      const name = cleanStudentNameLine(line);
      if (name) parsedNames.push(makeUniqueName(name, parsedNames));
    });

    if (parsedNames.length === 0) {
      showToast('Không tìm thấy tên học sinh hợp lệ trong ô dán.', 'error');
      return;
    }

    const oldStatusLookup = {};
    clsObj.students.forEach(function (s) {
      oldStatusLookup[s.name.toLowerCase()] = s;
    });

    if (replaceExisting) {
      clsObj.students = parsedNames.map(function (name) {
        return oldStatusLookup[name.toLowerCase()] || { name: name, examType: 'main', hasTested: false, score: null, maxScore: null };
      });
    } else {
      parsedNames.forEach(function (name) {
        if (!clsObj.students.some(function (s) { return s.name.toLowerCase() === name.toLowerCase(); })) {
          clsObj.students.push({ name: name, examType: 'main', hasTested: false, score: null, maxScore: null });
        }
      });
    }

    textarea.value = '';
    document.getElementById('bulk-paste-area').classList.add('hidden');
    state.teacher.rosterDirty = true;
    updateRosterSaveButtonState();
    renderTeacherRosterTab();
    showToast('Đã cập nhật ' + parsedNames.length + ' học sinh vào lớp ' + clsObj.className + '. Hãy bấm Lưu để đồng bộ!', 'success');
  }

  async function handleSaveRosterToDrive() {
    const btn = document.getElementById('btn-save-roster');
    btn.disabled = true;
    btn.textContent = '⏳ Đang lưu danh sách lên Google Drive...';

    try {
      const res = await window.StorageAPI.saveRoster(state.teacher.password, state.teacher.classes);
      if (!res.ok) throw new Error(res.error || 'Lỗi lưu danh sách lớp.');
      state.teacher.rosterDirty = false;
      state.teacher.savedClassNames = state.teacher.classes.map(function (c) { return c.className; });
      updateRosterSaveButtonState();
      showToast(res.message || 'Đã lưu danh sách Lớp & Học sinh!', 'success');
    } catch (err) {
      showToast('Lỗi: ' + (err.message || err), 'error');
      updateRosterSaveButtonState();
    } finally {
      btn.disabled = false;
    }
  }

  async function handleResetStudentAttempt(className, studentName, resetWholeClass) {
    if (state.teacher.rosterDirty) {
      showToast('Danh sách lớp đang có thay đổi chưa lưu. Hãy bấm Lưu danh sách ở Tab 2 trước.', 'error');
      return;
    }
    const msg = resetWholeClass
      ? 'Mở khóa cho TẤT CẢ học sinh Lớp ' + className + ' được phép thi lại? (Kết quả thực hành cũ của lớp này sẽ bị xóa).'
      : 'Xóa điểm cũ và mở khóa cho học sinh "' + studentName + '" (Lớp ' + className + ') được phép chọn tên thi lại?';

    const ok = await askConfirm('Mở khóa cho phép thi lại', msg);
    if (!ok) return;

    try {
      const res = await window.StorageAPI.resetStudentResult(
        state.teacher.password,
        className,
        studentName || '',
        Boolean(resetWholeClass)
      );
      if (!res.ok) throw new Error(res.error || 'Không mở khóa được.');
      showToast(res.message || 'Đã mở khóa cho phép thi lại!', 'success');
      await loadTeacherDashboardData(false, true);
    } catch (err) {
      showToast('Lỗi: ' + (err.message || err), 'error');
    }
  }

  /* ------------------------ TAB 3: KẾT QUẢ THỰC HÀNH CỦA HỌC SINH ------------------------ */

  function updateDriveDirectLinks() {
    const folderLink = document.getElementById('link-open-drive-folder');
    const sheetLink = document.getElementById('link-open-google-sheet');

    if (state.teacher.driveFolderUrl) {
      folderLink.href = state.teacher.driveFolderUrl;
      folderLink.classList.remove('hidden');
    } else {
      folderLink.classList.add('hidden');
    }

    if (state.teacher.spreadsheetUrl) {
      sheetLink.href = state.teacher.spreadsheetUrl;
      sheetLink.classList.remove('hidden');
    } else {
      sheetLink.classList.add('hidden');
    }
  }

  function renderTeacherResultsTab() {
    const results = state.teacher.results || [];
    const filterSelect = document.getElementById('filter-result-class');
    const prevFilter = filterSelect.value || 'ALL';

    const classSet = {};
    (state.teacher.classes || []).forEach(function (c) { classSet[c.className] = true; });
    results.forEach(function (r) { if (r.className) classSet[r.className] = true; });

    filterSelect.innerHTML = '<option value="ALL">Tất cả các lớp</option>';
    Object.keys(classSet).forEach(function (cls) {
      const opt = document.createElement('option');
      opt.value = cls;
      opt.textContent = 'Lớp ' + cls;
      filterSelect.appendChild(opt);
    });
    if (prevFilter !== 'ALL' && classSet[prevFilter]) {
      filterSelect.value = prevFilter;
    }

    applyResultsFilterAndRender();
  }

  function getFilteredResults() {
    const clsFilter = document.getElementById('filter-result-class').value || 'ALL';
    const q = normalizeUnicodeText(document.getElementById('filter-result-search').value).trim().toLowerCase();

    return (state.teacher.results || []).filter(function (r) {
      if (clsFilter !== 'ALL' && r.className !== clsFilter) return false;
      if (q && r.studentName.toLowerCase().indexOf(q) === -1 && r.className.toLowerCase().indexOf(q) === -1) return false;
      return true;
    }).slice().reverse();
  }

  function getResultsMissingProof() {
    if (!window.StorageAPI.isCloudConnected()) return [];
    return (state.teacher.results || []).filter(function (r) { return !r.driveFileId; });
  }

  /** Vẽ lại ảnh minh chứng từ dữ liệu điểm đã lưu và tải lên Drive cho các bài còn thiếu ảnh. */
  async function handleFillMissingProofs() {
    const btn = document.getElementById('btn-fill-missing-proofs');
    const missing = getResultsMissingProof();
    btn.disabled = true;
    let done = 0;
    let lastError = '';
    for (let i = 0; i < missing.length; i++) {
      const r = missing[i];
      btn.textContent = '⏳ Đang tạo ảnh ' + (i + 1) + '/' + missing.length + '...';
      try {
        const res = await window.StorageAPI.uploadProofToCloud({
          password: state.teacher.password,
          className: r.className,
          studentName: r.studentName,
          examType: r.examType,
          proofImageBase64: window.ProofCapture.renderNativeCanvasProof(buildSummaryFromRecord(r))
        });
        if (!res.ok) throw new Error(res.error || 'Lỗi lưu ảnh.');
        r.driveFileId = res.driveFileId;
        r.proofUrl = res.proofUrl;
        done++;
      } catch (err) {
        lastError = err.message || String(err);
      }
    }
    btn.disabled = false;
    applyResultsFilterAndRender();
    if (done === missing.length) showToast('Đã bổ sung đủ ' + done + ' ảnh minh chứng lên Drive!', 'success');
    else showToast('Đã bổ sung ' + done + '/' + missing.length + ' ảnh. Lỗi: ' + lastError, 'error');
  }

  function applyResultsFilterAndRender() {
    const filtered = getFilteredResults();

    const missingCount = getResultsMissingProof().length;
    const btnFill = document.getElementById('btn-fill-missing-proofs');
    btnFill.classList.toggle('hidden', missingCount === 0);
    btnFill.textContent = '🖼️ Bổ sung ' + missingCount + ' ảnh còn thiếu lên Drive';

    document.getElementById('kpi-total-submitted').textContent = String(filtered.length);
    if (filtered.length === 0) {
      document.getElementById('kpi-avg-score').textContent = '0.00';
      document.getElementById('kpi-avg-cpm').textContent = '0 WPM';
      document.getElementById('kpi-avg-acc').textContent = '0%';
    } else {
      let sumScore = 0;
      let sumWpm = 0;
      let sumAcc = 0;
      filtered.forEach(function (r) {
        sumScore += Number(r.score) || 0;
        const cpmR = Number(r.cpm) || ((Number(r.wpm) || 0) * 5);
        sumWpm += Number(r.wpm) || Math.round(cpmR / 5);
        sumAcc += Math.max(0, 100 - (Number(r.errorPercent) || 0));
      });
      document.getElementById('kpi-avg-score').textContent = formatScore(sumScore / filtered.length);
      document.getElementById('kpi-avg-cpm').textContent = Math.round(sumWpm / filtered.length) + ' WPM';
      document.getElementById('kpi-avg-acc').textContent = round2(sumAcc / filtered.length) + '%';
    }

    const tbody = document.getElementById('results-tbody');
    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">Chưa có kết quả thực hành nào khớp với bộ lọc hiện tại.</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    filtered.forEach(function (r, idx) {
      const tr = document.createElement('tr');
      const totalC = Number(r.totalChars) || 0;
      const correctC = Number(r.correctChars) || 0;
      const failedCount = (Number(r.wrongChars) || 0) + (Number(r.untypedChars) || 0);
      const cpmVal = Number(r.cpm) || (Number(r.wpm) || 0) * 5;
      const wpmVal = Number(r.wpm) || Math.round(cpmVal / 5);
      const rawPenalty = round2(failedCount * (Number(r.penaltyPerChar) || getErrorPenaltyPerChar()));
      const errBadgeHtml = failedCount === 0
        ? '<span class="badge badge-success">0 lỗi (0%)</span>'
        : '<span class="badge badge-danger">' + failedCount + ' lỗi (-' + formatScore(rawPenalty) + 'đ | ' + r.errorPercent + '%)</span>';

      tr.innerHTML =
        '<td>' + (idx + 1) + '</td>' +
        '<td>' + escapeHtml(formatDateTimeVN(r.submittedAt)) + '</td>' +
        '<td><span class="badge badge-info">' + escapeHtml(r.className) + '</span></td>' +
        '<td><strong>' + escapeHtml(r.studentName) + '</strong>' +
          (r.examType === 'alt' ? ' <span class="badge badge-alt">Đề hòa nhập</span>' : '') + '</td>' +
        '<td><strong style="color:#dc2626;font-size:1.05rem;">' + formatScore(r.score) + '</strong> / ' + formatScore(r.maxScore) + '</td>' +
        '<td>' + correctC + ' / ' + totalC + ' ký tự</td>' +
        '<td>' + errBadgeHtml + '</td>' +
        '<td>' + wpmVal + ' WPM <span class="text-muted">(' + cpmVal + ' CPM)</span></td>' +
        '<td class="proof-cell"></td>' +
        '<td class="action-cell"></td>';

      const proofCell = tr.querySelector('.proof-cell');
      const btnView = document.createElement('button');
      btnView.type = 'button';
      btnView.className = 'btn btn-primary btn-sm';
      btnView.textContent = '🖼️ Xem kết quả thực hành';
      btnView.addEventListener('click', function () {
        openResultViewerModal(r);
      });
      proofCell.appendChild(btnView);

      if (r.proofUrl) {
        const aDrive = document.createElement('a');
        aDrive.href = r.proofUrl;
        aDrive.target = '_blank';
        aDrive.rel = 'noopener';
        aDrive.className = 'btn btn-outline btn-sm';
        aDrive.style.marginLeft = '5px';
        aDrive.textContent = '↗️ Drive';
        proofCell.appendChild(aDrive);
      }

      const actionCell = tr.querySelector('.action-cell');
      const btnRetake = document.createElement('button');
      btnRetake.type = 'button';
      btnRetake.className = 'btn btn-outline btn-sm';
      btnRetake.textContent = '🔓 Cho thi lại';
      btnRetake.addEventListener('click', function () {
        handleResetStudentAttempt(r.className, r.studentName, false);
      });
      actionCell.appendChild(btnRetake);

      tbody.appendChild(tr);
    });
  }

  function buildSummaryFromRecord(record) {
    let charDetails = [];
    try { charDetails = JSON.parse(record.charDetailsJson); } catch (ignore) {}

    const maxScore = Number(record.maxScore) || 5;
    const score = Number(record.score) || 0;
    const failed = (Number(record.wrongChars) || 0) + (Number(record.untypedChars) || 0);
    const penaltyPerChar = Number(record.penaltyPerChar) || getErrorPenaltyPerChar();
    const rawDeduction = round2(failed * penaltyPerChar);
    const floorScore = Math.min(maxScore, 1.5);

    return {
      schoolName: (state.teacher.config || {}).schoolName || 'PHÒNG THỰC HÀNH TIN HỌC',
      examTitle: (state.teacher.config || {}).examTitle || 'Kiểm tra thực hành Kỹ năng Gõ bàn phím 10 ngón',
      studentName: record.studentName,
      className: record.className,
      timestampFormatted: formatDateTimeVN(record.submittedAt),
      durationFormatted: formatMMSS(record.durationSeconds),
      score: score,
      maxScore: maxScore,
      totalChars: record.totalChars || 0,
      correctChars: record.correctChars || 0,
      wrongChars: record.wrongChars || 0,
      untypedChars: record.untypedChars || 0,
      penaltyPerChar: penaltyPerChar,
      rawDeduction: rawDeduction,
      floorApplied: failed > 0 && floorToHalf(maxScore - rawDeduction) < floorScore && Math.abs(score - floorScore) < 0.01,
      cpm: record.cpm || 0,
      wpm: record.wpm || 0,
      charDetails: charDetails
    };
  }

  async function openResultViewerModal(record) {
    const modal = document.getElementById('proof-modal');
    const loadingEl = document.getElementById('modal-proof-loading');
    const imgEl = document.getElementById('modal-proof-img');
    const fallbackEl = document.getElementById('modal-proof-fallback');
    const driveBtn = document.getElementById('modal-open-drive-link');
    const dlBtn = document.getElementById('modal-download-proof');

    document.getElementById('modal-proof-title').textContent =
      'Kết quả thực hành của học sinh: ' + record.studentName + ' (Lớp ' + record.className + ')';
    document.getElementById('modal-proof-subtitle').textContent =
      'Điểm: ' + formatScore(record.score) + '/' + formatScore(record.maxScore) +
      ' | Ký tự đúng: ' + (record.correctChars || 0) + '/' + (record.totalChars || 0) +
      ' | Tốc độ (Tham khảo): ' + (record.wpm || 0) + ' WPM (' + (record.cpm || 0) + ' CPM) | Nộp lúc: ' + formatDateTimeVN(record.submittedAt);

    loadingEl.classList.remove('hidden');
    imgEl.classList.add('hidden');
    fallbackEl.classList.add('hidden');
    dlBtn.classList.add('hidden');

    if (record.proofUrl) {
      driveBtn.href = record.proofUrl;
      driveBtn.classList.remove('hidden');
    } else {
      driveBtn.classList.add('hidden');
    }

    modal.classList.remove('hidden');

    try {
      let dataUrl = '';
      if (record.driveFileId) {
        const res = await window.StorageAPI.getProofImage(state.teacher.password, record.driveFileId);
        if (res.ok && res.dataUrl) {
          dataUrl = res.dataUrl;
        }
      }

      if (!dataUrl && record.charDetailsJson) {
        dataUrl = window.ProofCapture.renderNativeCanvasProof(buildSummaryFromRecord(record));
      }

      loadingEl.classList.add('hidden');
      if (dataUrl) {
        imgEl.src = dataUrl;
        imgEl.classList.remove('hidden');
        dlBtn.href = dataUrl;
        dlBtn.download = 'KetQuaThucHanh_' + record.className + '_' + record.studentName + '.png';
        dlBtn.classList.remove('hidden');
      } else {
        fallbackEl.classList.remove('hidden');
        fallbackEl.innerHTML = '<p>Không tải được bản xem trước trực tiếp. Bấm <strong>"Mở file gốc trên Google Drive"</strong> ở góc trên để xem ảnh Kết quả thực hành của học sinh.</p>';
      }
    } catch (err) {
      loadingEl.classList.add('hidden');
      fallbackEl.classList.remove('hidden');
      fallbackEl.textContent = 'Không tải được ảnh: ' + (err.message || err);
    }
  }

  function handleExportCsv() {
    const rows = getFilteredResults();
    if (rows.length === 0) {
      showToast('Không có dữ liệu điểm để xuất file.', 'error');
      return;
    }

    const headers = [
      'STT', 'Thời gian nộp', 'Lớp', 'Họ và tên', 'Loại đề',
      'Điểm đạt được', 'Điểm tối đa', 'Tổng số ký tự',
      'Ký tự đúng ngay', 'Số lỗi sai khóa đỏ', 'Ký tự chưa gõ',
      'Tỉ lệ sai (%)', 'Tốc độ (CPM)', 'Tốc độ (WPM)', 'Thời gian làm (giây)', 'Link ảnh Kết quả thực hành của học sinh (Google Drive)'
    ];

    const csvLines = [headers.join(',')];
    rows.forEach(function (r, i) {
      const cells = [
        i + 1,
        formatDateTimeVN(r.submittedAt),
        r.className,
        r.studentName,
        r.examType === 'alt' ? 'Hòa nhập' : 'Chung',
        r.score,
        r.maxScore,
        r.totalChars || 0,
        r.correctChars || 0,
        r.wrongChars || 0,
        r.untypedChars || 0,
        r.errorPercent,
        r.cpm || 0,
        r.wpm || 0,
        r.durationSeconds,
        r.proofUrl || ''
      ].map(function (val) {
        const s = String(val === undefined || val === null ? '' : val).replace(/"/g, '""');
        return '"' + s + '"';
      });
      csvLines.push(cells.join(','));
    });

    const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'KetQuaThucHanh_GoBanPhim_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Đã xuất file bảng điểm Excel (.CSV) thành công!', 'success');
  }

  /* ------------------------ TAB 4: KẾT NỐI GOOGLE DRIVE & CHIA SẺ ------------------------ */

  function getStudentPageBaseUrl() {
    const raw = window.location.href.split('?')[0].split('#')[0];
    if (/\/giaovien(?:\.html|\/)?$/i.test(raw)) {
      if (window.location.protocol === 'file:') {
        return raw.replace(/giaovien(?:\.html|\/)?$/i, 'index.html');
      }
      return raw.replace(/giaovien(?:\.html|\/)?$/i, '');
    }
    if (window.location.protocol !== 'file:' && /\/index\.html$/i.test(raw)) {
      return raw.replace(/index\.html$/i, '');
    }
    return raw;
  }

  function syncLoginDriveSwitcherUI() {
    const activeUrl = window.StorageAPI.getScriptUrl();
    const defaultCfgUrl = ((window.TYPING_EXAM_CONFIG || {}).GOOGLE_SCRIPT_URL || '').trim();
    const loginInput = document.getElementById('login-gas-url-input');
    const noteEl = document.getElementById('login-drive-current-note');
    if (loginInput) loginInput.value = activeUrl;
    if (noteEl) {
      if (window.StorageAPI.isValidGasUrl(activeUrl)) {
        const isCustom = Boolean(defaultCfgUrl && activeUrl !== defaultCfgUrl);
        noteEl.textContent = isCustom
          ? '✅ Đang kết nối Drive riêng của Thầy/Cô trên trình duyệt này.'
          : '✅ Đang sử dụng Google Drive mặc định của trang.';
      } else {
        noteEl.textContent = 'ℹ️ Hiện chưa gắn URL Apps Script (đang dùng chế độ cục bộ trên trình duyệt).';
      }
    }
  }

  function initDriveSetupTab() {
    const gasInput = document.getElementById('gas-url-input');
    const codeDisplay = document.getElementById('gas-code-display');
    if (gasInput) gasInput.value = window.StorageAPI.getScriptUrl();
    if (codeDisplay) codeDisplay.value = window.GAS_CODE_TEMPLATE || '';
    syncLoginDriveSwitcherUI();
    updateShareableStudentLink();
  }

  function updateShareableStudentLink() {
    const url = window.StorageAPI.getScriptUrl();
    const shareInput = document.getElementById('shareable-student-link');
    const previewLink = document.getElementById('link-preview-student-page');
    const studentBase = getStudentPageBaseUrl();
    const defaultCfgUrl = ((window.TYPING_EXAM_CONFIG || {}).GOOGLE_SCRIPT_URL || '').trim();

    if (window.StorageAPI.isValidGasUrl(url)) {
      const studentLink = studentBase + '?drive=' + encodeURIComponent(url);
      if (shareInput) shareInput.value = studentLink;
      if (previewLink) {
        previewLink.href = (url !== defaultCfgUrl) ? studentLink : studentBase;
      }
    } else {
      if (shareInput) shareInput.value = '';
      if (previewLink) previewLink.href = studentBase;
    }
  }

  async function handleSwitchDriveAtLogin(candidateUrl) {
    const candidate = String(candidateUrl || '').trim();
    if (!window.StorageAPI.isValidGasUrl(candidate)) {
      showToast('URL không hợp lệ. URL chuẩn phải bắt đầu bằng https://script.google.com/macros/s/... và kết thúc bằng /exec', 'error');
      return;
    }
    const btn = document.getElementById('btn-login-use-custom-gas');
    const oldText = btn ? btn.textContent : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Đang kiểm tra...';
    }
    try {
      const ping = await window.StorageAPI.pingUrl(candidate);
      if (!ping.ok) throw new Error(ping.error || 'Kết nối thất bại.');
      window.StorageAPI.setScriptUrl(candidate);
      initDriveSetupTab();
      updateDriveBadge();
      showToast('Đã chuyển sang Google Drive riêng! Hãy nhập mật khẩu của Sheet này để đăng nhập.', 'success');
    } catch (err) {
      showToast('Không kết nối được Drive này: ' + (err.message || err), 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = oldText;
      }
    }
  }

  function handleResetDriveAtLogin() {
    window.StorageAPI.setScriptUrl('');
    initDriveSetupTab();
    updateDriveBadge();
    showToast(
      window.StorageAPI.isCloudConnected()
        ? 'Đã quay về Google Drive mặc định của trang.'
        : 'Đã xóa URL Drive tùy chỉnh.',
      'info'
    );
  }

  async function handleConnectGasUrl() {
    const urlInput = document.getElementById('gas-url-input');
    const resultBox = document.getElementById('gas-test-result');
    const candidate = urlInput.value.trim();

    if (!window.StorageAPI.isValidGasUrl(candidate)) {
      resultBox.className = 'connection-result-box connection-err';
      resultBox.textContent = '❌ URL không đúng định dạng. URL chuẩn phải bắt đầu bằng https://script.google.com/macros/s/... và kết thúc bằng /exec';
      resultBox.classList.remove('hidden');
      return;
    }

    if (!(await confirmDiscardRosterChanges())) return;

    const btn = document.getElementById('btn-connect-gas');
    btn.disabled = true;
    const oldText = btn.textContent;
    btn.textContent = '⏳ Đang kiểm tra kết nối Google Drive...';

    try {
      const ping = await window.StorageAPI.pingUrl(candidate);
      if (!ping.ok) throw new Error(ping.error || 'Kết nối thất bại.');

      window.StorageAPI.setScriptUrl(candidate);
      updateDriveBadge();
      syncLoginDriveSwitcherUI();
      updateShareableStudentLink();

      resultBox.className = 'connection-result-box connection-ok';
      resultBox.innerHTML =
        '<strong>✅ ' + escapeHtml(ping.message || 'Đã kết nối Google Drive & Google Sheets thành công!') + '</strong><br/>' +
        (ping.driveFolderUrl ? '📁 <a href="' + escapeHtml(ping.driveFolderUrl) + '" target="_blank" rel="noopener">Mở Thư mục Kết quả thực hành trên Google Drive</a> &nbsp;|&nbsp; ' : '') +
        (ping.spreadsheetUrl ? '📗 <a href="' + escapeHtml(ping.spreadsheetUrl) + '" target="_blank" rel="noopener">Mở File Google Sheets Quản lý Điểm</a>' : '');
      resultBox.classList.remove('hidden');

      showToast('Kết nối Google Drive của Giáo viên thành công!', 'success');
      await reloadAfterDriveSwitch();
    } catch (err) {
      resultBox.className = 'connection-result-box connection-err';
      resultBox.textContent = '❌ Không kết nối được: ' + (err.message || err);
      resultBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  async function handlePushLocalToCloud() {
    if (!window.StorageAPI.isCloudConnected()) {
      showToast('Hãy kết nối URL Google Apps Script trước khi đẩy dữ liệu lên Drive.', 'error');
      return;
    }
    const local = window.StorageAPI.getLocalSetupSummary();
    if (!local) {
      showToast('Máy này không có danh sách lớp nào nhập ở chế độ cục bộ nên không có gì để đẩy. Danh sách trên Drive được giữ nguyên.', 'info');
      return;
    }
    const cloudStudents = (state.teacher.classes || []).reduce(function (sum, c) { return sum + (c.students || []).length; }, 0);
    const ok = await askConfirm(
      'Ghi đè danh sách lớp trên Google Drive?',
      'Trên Drive đang có ' + state.teacher.classes.length + ' lớp / ' + cloudStudents + ' học sinh. Tất cả sẽ bị THAY THẾ bằng ' +
        local.classCount + ' lớp / ' + local.studentCount + ' học sinh (kèm đề thi) đã nhập ở chế độ cục bộ trên máy này.',
      { ok: 'Thay thế dữ liệu trên Drive', cancel: 'Hủy bỏ' }
    );
    if (!ok) return;

    try {
      const res = await window.StorageAPI.pushLocalSetupToCloud(state.teacher.password);
      showToast(res.message || 'Đã đồng bộ lên Google Drive!', 'success');
      await loadTeacherDashboardData(false);
    } catch (err) {
      showToast('Lỗi đồng bộ: ' + (err.message || err), 'error');
    }
  }

  async function handleDisconnectGas() {
    const defaultCfgUrl = ((window.TYPING_EXAM_CONFIG || {}).GOOGLE_SCRIPT_URL || '').trim();
    const hasDefaultCfg = window.StorageAPI.isValidGasUrl(defaultCfgUrl);
    const ok = await askConfirm(
      hasDefaultCfg ? 'Quay về Google Drive mặc định?' : 'Ngắt kết nối Google Drive trên trình duyệt này?',
      hasDefaultCfg
        ? 'Ứng dụng sẽ xóa cấu hình Drive tùy chỉnh trên trình duyệt này và quay về Google Drive mặc định trong hệ thống.'
        : 'Ứng dụng sẽ tạm chuyển về chế độ lưu trữ cục bộ (dữ liệu thật trên Google Drive của bạn vẫn an toàn nguyên vẹn).'
    );
    if (!ok || !(await confirmDiscardRosterChanges())) return;
    window.StorageAPI.setScriptUrl('');
    document.getElementById('gas-url-input').value = window.StorageAPI.getScriptUrl();
    document.getElementById('gas-test-result').classList.add('hidden');
    syncLoginDriveSwitcherUI();
    updateDriveBadge();
    updateShareableStudentLink();
    showToast(
      window.StorageAPI.isCloudConnected()
        ? 'Đã quay về Google Drive mặc định.'
        : 'Đã chuyển sang chế độ cục bộ.',
      'info'
    );
    await reloadAfterDriveSwitch();
  }

  async function handleChangeTeacherPassword() {
    const input = document.getElementById('new-teacher-password');
    const newPwd = input.value.trim();
    if (newPwd.length < 4) {
      showToast('Mật khẩu mới phải có ít nhất 4 ký tự.', 'error');
      return;
    }

    try {
      const res = await window.StorageAPI.saveExamConfig(state.teacher.password, state.teacher.config, newPwd);
      if (!res.ok) throw new Error(res.error || 'Không đổi được mật khẩu.');
      state.teacher.password = newPwd;
      input.value = '';
      showToast('Đã cập nhật mật khẩu Giáo viên thành công!', 'success');
    } catch (err) {
      showToast('Lỗi: ' + (err.message || err), 'error');
    }
  }

  /* ======================== GẮN SỰ KIỆN BÀN PHÍM & GIAO DIỆN ======================== */

  function bindStudentEvents() {
    document.getElementById('btn-mode-exam').addEventListener('click', function () {
      setStudentMode('exam');
    });
    document.getElementById('btn-mode-practice').addEventListener('click', function () {
      setStudentMode('practice');
    });

    document.querySelectorAll('.preset-chip-btn[data-practice-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyPracticeRowPreset(btn.getAttribute('data-practice-preset'));
      });
    });

    ['chk-pr-row-home', 'chk-pr-row-top', 'chk-pr-row-bottom', 'practice-passage-select', 'practice-no-timer'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', syncPracticeUIState);
    });

    document.getElementById('btn-start-practice').addEventListener('click', handleStartPractice);
    document.getElementById('btn-restart-practice').addEventListener('click', relaunchPracticeSession);
    document.getElementById('btn-practice-retry-same').addEventListener('click', relaunchPracticeSession);

    document.getElementById('student-class-select').addEventListener('change', onStudentClassChange);
    document.getElementById('student-name-select').addEventListener('change', function () {
      syncSelectedStudentChip();
      updateStartExamButtonState();
      renderExamBriefing();
    });
    document.getElementById('btn-refresh-public').addEventListener('click', function () {
      loadPublicDataForStudent(true);
    });
    document.getElementById('btn-refresh-locked').addEventListener('click', function () {
      loadPublicDataForStudent(true);
    });
    document.getElementById('btn-start-exam').addEventListener('click', handleStartExam);

    // BẮT PHÍM TRỰC TIẾP: GÕ SAI KHÓA ĐỎ NGAY & PHẢI GÕ ĐÚNG MỚI ĐI TIẾP
    window.addEventListener('keydown', function (e) {
      if (!state.exam.active) return;
      updateCapsLockWarning(e);
      const confirmModal = document.getElementById('confirm-modal');
      if (confirmModal && !confirmModal.classList.contains('hidden')) return;

      if ((e.ctrlKey || e.metaKey) && e.key && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        showToast('🚫 Không được phép Dán (Paste) trong bài kiểm tra gõ phím!', 'error');
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        const curRec = state.exam.records[state.exam.currentIndex];
        if (curRec) {
          const fb = document.getElementById('live-keystroke-feedback');
          fb.className = 'match-pill match-err';
          fb.textContent = '🔒 Không dùng Backspace — Hãy gõ đúng phím "' + formatCharLabel(curRec.target) + '" để qua ký tự kế tiếp';
        }
        return;
      }

      if (e.key && e.key.length === 1) {
        e.preventDefault();
        // Giữ phím hơi lâu thì máy tự lặp phím: không tính là gõ
        if (!e.repeat) handleExamKeystroke(e.key);
      }
    });
    window.addEventListener('keyup', function (e) {
      if (state.exam.active) updateCapsLockWarning(e);
    });
    ['btn-start-exam', 'btn-start-practice'].forEach(function (id) {
      document.getElementById(id).addEventListener('click', updateCapsLockWarning);
    });
    window.addEventListener('beforeunload', function (e) {
      const isTakingExam = state.exam.active && state.exam.mode === 'exam';
      if (isTakingExam || window.SubmitQueue.count() > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    const passageBox = document.getElementById('passage-display');
    const hiddenInput = document.getElementById('typing-hidden-input');
    passageBox.addEventListener('click', function () {
      if (!state.exam.active) return;
      if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
        hiddenInput.focus();
      } else {
        document.getElementById('typing-arena-card').focus();
      }
    });

    hiddenInput.addEventListener('input', function () {
      if (!state.exam.active) {
        hiddenInput.value = '';
        return;
      }
      const val = hiddenInput.value;
      hiddenInput.value = '';
      Array.from(val).forEach(function (ch) {
        if (state.exam.active) handleExamKeystroke(ch);
      });
    });

    ['copy', 'cut', 'paste', 'contextmenu'].forEach(function (evName) {
      passageBox.addEventListener(evName, function (e) {
        e.preventDefault();
      });
    });

    document.getElementById('btn-dismiss-unikey-warn').addEventListener('click', function () {
      document.getElementById('unikey-warning-banner').classList.add('hidden');
    });

    document.getElementById('chk-student-finger-color').addEventListener('change', function (e) {
      const on = e.target.checked;
      window.VirtualKeyboard.setFingerZonesVisible(on);
      document.getElementById('finger-legend-bar').classList.toggle('hidden', !on);
    });

    document.getElementById('btn-submit-early').addEventListener('click', async function () {
      if (!state.exam.active) return;
      const isPractice = state.exam.mode === 'practice';
      const remainingChars = state.exam.records.length - state.exam.currentIndex;
      const ok = await askConfirm(
        isPractice ? 'Kết thúc lượt Ôn tập?' : 'Xác nhận nộp bài kiểm tra?',
        remainingChars > 0
          ? 'Em vẫn còn ' + remainingChars + ' ký tự chưa hoàn thành (mỗi ký tự chưa gõ bị trừ ' + formatScore(getErrorPenaltyPerChar(isPractice ? null : state.exam.cfg)) + ' điểm). ' +
            (isPractice ? 'Kết thúc để xem thống kê kết quả ôn tập ngay?' : 'Em có chắc chắn muốn nộp bài ngay bây giờ không?')
          : (isPractice
              ? 'Xem thống kê kết quả lượt ôn tập?'
              : 'Nộp bài và gửi Kết quả thực hành của học sinh về Google Drive của Giáo viên?')
      );
      if (ok) finishExamSession('manual');
    });

    document.getElementById('btn-retry-upload').addEventListener('click', handleRetryUpload);
    document.getElementById('btn-back-to-login').addEventListener('click', async function () {
      showStudentStage('student-login-stage');
      await loadPublicDataForStudent(false);
    });
  }

  function bindTeacherEvents() {
    // Giáo viên: Đăng nhập, đổi Drive trước khi đăng nhập & điều hướng Tab
    document.getElementById('teacher-login-form').addEventListener('submit', handleTeacherLogin);

    const btnLoginUseCustomGas = document.getElementById('btn-login-use-custom-gas');
    if (btnLoginUseCustomGas) {
      btnLoginUseCustomGas.addEventListener('click', function () {
        const input = document.getElementById('login-gas-url-input');
        handleSwitchDriveAtLogin(input ? input.value : '');
      });
    }
    const btnLoginResetGas = document.getElementById('btn-login-reset-default-gas');
    if (btnLoginResetGas) {
      btnLoginResetGas.addEventListener('click', handleResetDriveAtLogin);
    }

    document.getElementById('btn-teacher-logout').addEventListener('click', async function () {
      if (await confirmDiscardRosterChanges()) handleTeacherLogout();
    });
    document.getElementById('btn-teacher-reload').addEventListener('click', async function () {
      if (await confirmDiscardRosterChanges()) loadTeacherDashboardData(true);
    });
    window.addEventListener('beforeunload', function (e) {
      if (state.teacher.rosterDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    document.querySelectorAll('.t-tab').forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        const targetId = tabBtn.getAttribute('data-tab');
        document.querySelectorAll('.t-tab').forEach(function (b) {
          b.classList.toggle('active', b === tabBtn);
        });
        document.querySelectorAll('.t-tab-panel').forEach(function (p) {
          p.classList.toggle('active', p.id === targetId);
        });
      });
    });

    document.getElementById('btn-jump-drive-tab').addEventListener('click', function () {
      const driveTabBtn = document.querySelector('.t-tab[data-tab="tab-drive-setup"]');
      if (driveTabBtn) driveTabBtn.click();
    });

    // Giáo viên Tab 1: Đề thi 2 phần & Điểm
    ['cfg-row-home', 'cfg-row-top', 'cfg-row-bottom', 'cfg-sample-text'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', updateConfigTextStats);
    });

    ['cfg-enable-row-home', 'cfg-enable-row-top', 'cfg-enable-row-bottom'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', syncPart1RowToggleUI);
    });

    document.getElementById('cfg-alt-exam-box').addEventListener('input', syncAltExamUI);

    document.querySelectorAll('.preset-chip-btn[data-row-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyPart1RowPreset(btn.getAttribute('data-row-preset'));
      });
    });

    document.getElementById('btn-reset-default-rows').addEventListener('click', function () {
      const defaults = (window.TYPING_EXAM_CONFIG || {}).DEFAULT_ROW_DRILLS || {};
      document.getElementById('cfg-row-home').value = defaults.home || 'asdf jkl; asdf jkl; fjdk slaj ghfj dksla';
      document.getElementById('cfg-row-top').value = defaults.top || 'qwer uiop qwer uiop tyru eiwo qpty rtyu';
      document.getElementById('cfg-row-bottom').value = defaults.bottom || 'zxcv m,./ zxcv m,./ bnm, zxcv vbnm cvm,';
      updateConfigTextStats();
      showToast('Đã khôi phục mẫu 3 hàng phím chuẩn cho Phần 1!', 'success');
    });

    document.getElementById('btn-strip-accents-now').addEventListener('click', function () {
      ['cfg-row-home', 'cfg-row-top', 'cfg-row-bottom', 'cfg-sample-text'].forEach(function (id) {
        const el = document.getElementById(id);
        el.value = toUnaccentedPassage(el.value);
      });
      updateConfigTextStats();
      showToast('Đã chuyển toàn bộ văn bản sang chữ không dấu!', 'success');
    });

    document.getElementById('cfg-max-score').addEventListener('input', function () {
      updateScoringSimulatorPreview();
      syncAltExamUI();
    });
    document.getElementById('cfg-time-enabled').addEventListener('change', updateTimeConfigVisibility);
    document.getElementById('cfg-time-seconds').addEventListener('input', updateTimeConfigVisibility);
    document.getElementById('cfg-allow-exam').addEventListener('change', syncTeacherExamGateUI);
    document.getElementById('btn-cfg-exam-all-classes').addEventListener('click', function () {
      document.querySelectorAll('#cfg-exam-classes-list input[type="checkbox"]').forEach(function (chk) {
        chk.checked = true;
      });
      syncTeacherExamGateUI();
    });
    document.getElementById('btn-cfg-exam-clear-classes').addEventListener('click', function () {
      document.querySelectorAll('#cfg-exam-classes-list input[type="checkbox"]').forEach(function (chk) {
        chk.checked = false;
      });
      syncTeacherExamGateUI();
    });
    document.getElementById('btn-save-exam-config').addEventListener('click', handleSaveExamConfig);

    // Giáo viên Tab 2: Lớp & Học sinh
    document.getElementById('btn-add-class').addEventListener('click', handleAddClass);
    document.getElementById('new-class-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); handleAddClass(); }
    });
    document.getElementById('btn-delete-class').addEventListener('click', handleDeleteSelectedClass);
    document.getElementById('btn-rename-class').addEventListener('click', function () {
      toggleRenameClassBox(document.getElementById('rename-class-box').classList.contains('hidden'));
    });
    document.getElementById('btn-rename-class-save').addEventListener('click', handleRenameClass);
    document.getElementById('btn-rename-class-cancel').addEventListener('click', function () { toggleRenameClassBox(false); });
    document.getElementById('rename-class-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); handleRenameClass(); }
      if (e.key === 'Escape') toggleRenameClassBox(false);
    });
    document.getElementById('btn-unlock-whole-class').addEventListener('click', function () {
      if (state.teacher.selectedClassName) {
        handleResetStudentAttempt(state.teacher.selectedClassName, '', true);
      }
    });

    document.getElementById('btn-add-single-student').addEventListener('click', handleAddSingleStudent);
    document.getElementById('single-student-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); handleAddSingleStudent(); }
    });
    document.getElementById('btn-toggle-bulk-paste').addEventListener('click', function () {
      document.getElementById('bulk-paste-area').classList.toggle('hidden');
    });
    document.getElementById('btn-apply-bulk-append').addEventListener('click', function () {
      handleBulkStudentsApply(false);
    });
    document.getElementById('btn-apply-bulk-replace').addEventListener('click', function () {
      handleBulkStudentsApply(true);
    });
    document.getElementById('btn-save-roster').addEventListener('click', handleSaveRosterToDrive);

    // Giáo viên Tab 3: Kết quả thực hành
    document.getElementById('filter-result-class').addEventListener('change', applyResultsFilterAndRender);
    document.getElementById('filter-result-search').addEventListener('input', applyResultsFilterAndRender);
    document.getElementById('btn-export-csv').addEventListener('click', handleExportCsv);
    document.getElementById('btn-fill-missing-proofs').addEventListener('click', handleFillMissingProofs);

    document.getElementById('btn-close-proof-modal').addEventListener('click', function () {
      document.getElementById('proof-modal').classList.add('hidden');
    });
    document.getElementById('proof-modal').addEventListener('click', function (e) {
      if (e.target.id === 'proof-modal') {
        document.getElementById('proof-modal').classList.add('hidden');
      }
    });

    // Giáo viên Tab 4: Kết nối Google Drive & Cài đặt
    document.getElementById('btn-connect-gas').addEventListener('click', handleConnectGasUrl);
    document.getElementById('btn-push-local-to-cloud').addEventListener('click', handlePushLocalToCloud);
    document.getElementById('btn-disconnect-gas').addEventListener('click', handleDisconnectGas);
    document.getElementById('btn-change-password').addEventListener('click', handleChangeTeacherPassword);

    document.getElementById('btn-copy-gas-code').addEventListener('click', function () {
      copyToClipboard(window.GAS_CODE_TEMPLATE || '', 'Đã sao chép toàn bộ mã Google Apps Script (Code.gs)!');
    });

    document.getElementById('btn-copy-student-link').addEventListener('click', function () {
      const linkVal = document.getElementById('shareable-student-link').value;
      if (!linkVal) {
        showToast('Hãy kết nối URL Google Apps Script trước để tạo link chia sẻ!', 'error');
        return;
      }
      copyToClipboard(linkVal, 'Đã sao chép đường link trang Học sinh!');
    });
  }

  function copyToClipboard(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg, 'success');
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(successMsg, 'success');
  }

  /* ======================== KHỞI CHẠY ỨNG DỤNG ======================== */

  document.addEventListener('DOMContentLoaded', async function () {
    const pageRole = getAppPageRole();
    state.activeView = pageRole;

    if (pageRole === 'teacher') {
      initSamplePassagesDropdown();
      initDriveSetupTab();
      updateDriveBadge();
      bindTeacherEvents();
      try {
        const pub = await window.StorageAPI.getPublicData();
        const subtitleEl = document.getElementById('header-school-subtitle');
        if (subtitleEl && pub && pub.config && pub.config.schoolName) {
          subtitleEl.textContent = pub.config.schoolName;
        }
      } catch (ignore) {}
    } else {
      if (window.VirtualKeyboard) {
        window.VirtualKeyboard.init('virtual-keyboard', 'vk-char-guide');
      }
      initPracticeControls();
      bindStudentEvents();
      window.SubmitQueue.startBackgroundRetry();
      await loadPublicDataForStudent(false);
      await offerResumeExamDraft();
    }
  });
})();
