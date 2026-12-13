/**
 * ============================================================================
 * MÔ PHỎNG BÀN PHÍM ẢO 10 NGÓN CHO CHẾ ĐỘ GÕ TỪNG KÝ TỰ KHÔNG DẤU
 * ============================================================================
 */

(function () {
  const FINGER_NAMES = {
    lp: 'Ngón út trái',
    lr: 'Ngón áp út trái',
    lm: 'Ngón giữa trái',
    li: 'Ngón trỏ trái',
    th: 'Hai ngón cái',
    ri: 'Ngón trỏ phải',
    rm: 'Ngón giữa phải',
    rr: 'Ngón áp út phải',
    rp: 'Ngón út phải'
  };

  const LEFT_HAND_FINGERS = { lp: true, lr: true, lm: true, li: true };

  const KEYBOARD_ROWS = [
    [
      { code: 'Backquote', main: '`', sub: '~', finger: 'lp' },
      { code: 'Digit1', main: '1', sub: '!', finger: 'lp' },
      { code: 'Digit2', main: '2', sub: '@', finger: 'lr' },
      { code: 'Digit3', main: '3', sub: '#', finger: 'lm' },
      { code: 'Digit4', main: '4', sub: '$', finger: 'li' },
      { code: 'Digit5', main: '5', sub: '%', finger: 'li' },
      { code: 'Digit6', main: '6', sub: '^', finger: 'ri' },
      { code: 'Digit7', main: '7', sub: '&', finger: 'ri' },
      { code: 'Digit8', main: '8', sub: '*', finger: 'rm' },
      { code: 'Digit9', main: '9', sub: '(', finger: 'rr' },
      { code: 'Digit0', main: '0', sub: ')', finger: 'rp' },
      { code: 'Minus', main: '-', sub: '_', finger: 'rp' },
      { code: 'Equal', main: '=', sub: '+', finger: 'rp' },
      { code: 'Backspace', main: '⌫ Backspace', sub: '', finger: 'rp', width: 'vk-w-20' }
    ],
    [
      { code: 'Tab', main: 'Tab', sub: '', finger: 'lp', width: 'vk-w-15' },
      { code: 'KeyQ', main: 'Q', sub: '', finger: 'lp' },
      { code: 'KeyW', main: 'W', sub: '', finger: 'lr' },
      { code: 'KeyE', main: 'E', sub: '', finger: 'lm' },
      { code: 'KeyR', main: 'R', sub: '', finger: 'li' },
      { code: 'KeyT', main: 'T', sub: '', finger: 'li' },
      { code: 'KeyY', main: 'Y', sub: '', finger: 'ri' },
      { code: 'KeyU', main: 'U', sub: '', finger: 'ri' },
      { code: 'KeyI', main: 'I', sub: '', finger: 'rm' },
      { code: 'KeyO', main: 'O', sub: '', finger: 'rr' },
      { code: 'KeyP', main: 'P', sub: '', finger: 'rp' },
      { code: 'BracketLeft', main: '[', sub: '{', finger: 'rp' },
      { code: 'BracketRight', main: ']', sub: '}', finger: 'rp' },
      { code: 'Backslash', main: '\\', sub: '|', finger: 'rp', width: 'vk-w-15' }
    ],
    [
      { code: 'CapsLock', main: 'Caps', sub: '', finger: 'lp', width: 'vk-w-175' },
      { code: 'KeyA', main: 'A', sub: '', finger: 'lp' },
      { code: 'KeyS', main: 'S', sub: '', finger: 'lr' },
      { code: 'KeyD', main: 'D', sub: '', finger: 'lm' },
      { code: 'KeyF', main: 'F', sub: '', finger: 'li', bump: true },
      { code: 'KeyG', main: 'G', sub: '', finger: 'li' },
      { code: 'KeyH', main: 'H', sub: '', finger: 'ri' },
      { code: 'KeyJ', main: 'J', sub: '', finger: 'ri', bump: true },
      { code: 'KeyK', main: 'K', sub: '', finger: 'rm' },
      { code: 'KeyL', main: 'L', sub: '', finger: 'rr' },
      { code: 'Semicolon', main: ';', sub: ':', finger: 'rp' },
      { code: 'Quote', main: "'", sub: '"', finger: 'rp' },
      { code: 'Enter', main: '↵ Enter', sub: '', finger: 'rp', width: 'vk-w-225' }
    ],
    [
      { code: 'ShiftLeft', main: '⇧ Shift', sub: '', finger: 'lp', width: 'vk-w-225' },
      { code: 'KeyZ', main: 'Z', sub: '', finger: 'lp' },
      { code: 'KeyX', main: 'X', sub: '', finger: 'lr' },
      { code: 'KeyC', main: 'C', sub: '', finger: 'lm' },
      { code: 'KeyV', main: 'V', sub: '', finger: 'li' },
      { code: 'KeyB', main: 'B', sub: '', finger: 'li' },
      { code: 'KeyN', main: 'N', sub: '', finger: 'ri' },
      { code: 'KeyM', main: 'M', sub: '', finger: 'ri' },
      { code: 'Comma', main: ',', sub: '<', finger: 'rm' },
      { code: 'Period', main: '.', sub: '>', finger: 'rr' },
      { code: 'Slash', main: '/', sub: '?', finger: 'rp' },
      { code: 'ShiftRight', main: '⇧ Shift', sub: '', finger: 'rp', width: 'vk-w-225' }
    ],
    [
      { code: 'ControlLeft', main: 'Ctrl', sub: '', finger: 'lp', width: 'vk-w-15' },
      { code: 'AltLeft', main: 'Alt', sub: '', finger: 'th', width: 'vk-w-15' },
      { code: 'Space', main: 'Phím Cách (Space)', sub: '', finger: 'th', width: 'vk-w-space' },
      { code: 'AltRight', main: 'Alt', sub: '', finger: 'th', width: 'vk-w-15' },
      { code: 'ControlRight', main: 'Ctrl', sub: '', finger: 'rp', width: 'vk-w-15' }
    ]
  ];

  const SYMBOL_KEY_MAP = {
    '`': { code: 'Backquote', shift: false }, '~': { code: 'Backquote', shift: true },
    '1': { code: 'Digit1', shift: false }, '!': { code: 'Digit1', shift: true },
    '2': { code: 'Digit2', shift: false }, '@': { code: 'Digit2', shift: true },
    '3': { code: 'Digit3', shift: false }, '#': { code: 'Digit3', shift: true },
    '4': { code: 'Digit4', shift: false }, '$': { code: 'Digit4', shift: true },
    '5': { code: 'Digit5', shift: false }, '%': { code: 'Digit5', shift: true },
    '6': { code: 'Digit6', shift: false }, '^': { code: 'Digit6', shift: true },
    '7': { code: 'Digit7', shift: false }, '&': { code: 'Digit7', shift: true },
    '8': { code: 'Digit8', shift: false }, '*': { code: 'Digit8', shift: true },
    '9': { code: 'Digit9', shift: false }, '(': { code: 'Digit9', shift: true },
    '0': { code: 'Digit0', shift: false }, ')': { code: 'Digit0', shift: true },
    '-': { code: 'Minus', shift: false }, '_': { code: 'Minus', shift: true },
    '=': { code: 'Equal', shift: false }, '+': { code: 'Equal', shift: true },
    '[': { code: 'BracketLeft', shift: false }, '{': { code: 'BracketLeft', shift: true },
    ']': { code: 'BracketRight', shift: false }, '}': { code: 'BracketRight', shift: true },
    '\\': { code: 'Backslash', shift: false }, '|': { code: 'Backslash', shift: true },
    ';': { code: 'Semicolon', shift: false }, ':': { code: 'Semicolon', shift: true },
    "'": { code: 'Quote', shift: false }, '"': { code: 'Quote', shift: true },
    ',': { code: 'Comma', shift: false }, '<': { code: 'Comma', shift: true },
    '.': { code: 'Period', shift: false }, '>': { code: 'Period', shift: true },
    '/': { code: 'Slash', shift: false }, '?': { code: 'Slash', shift: true },
    ' ': { code: 'Space', shift: false }
  };

  let containerEl = null;
  let guideTextEl = null;
  const keyElementsByCode = {};
  const keyMetaByCode = {};

  function init(keyboardContainerId, guideElementId) {
    containerEl = document.getElementById(keyboardContainerId);
    guideTextEl = document.getElementById(guideElementId);
    if (!containerEl) return;

    containerEl.innerHTML = '';
    KEYBOARD_ROWS.forEach(function (row) {
      const rowDiv = document.createElement('div');
      rowDiv.className = 'vk-row';

      row.forEach(function (k) {
        const keyDiv = document.createElement('div');
        const classes = ['vk-key'];
        if (k.width) classes.push(k.width);
        if (k.bump) classes.push('home-bump');
        keyDiv.className = classes.join(' ');
        keyDiv.setAttribute('data-code', k.code);
        keyDiv.setAttribute('data-finger', k.finger);

        if (k.sub) {
          keyDiv.innerHTML = '<span class="vk-sub">' + escapeHtml(k.sub) + '</span><span>' + escapeHtml(k.main) + '</span>';
        } else {
          keyDiv.innerHTML = '<span>' + escapeHtml(k.main) + '</span>';
        }

        rowDiv.appendChild(keyDiv);
        keyElementsByCode[k.code] = keyDiv;
        keyMetaByCode[k.code] = k;
      });

      containerEl.appendChild(rowDiv);
    });

    window.addEventListener('keydown', function (e) {
      const el = keyElementsByCode[e.code];
      if (el) el.classList.add('pressed');
    });

    window.addEventListener('keyup', function (e) {
      const el = keyElementsByCode[e.code];
      if (el) el.classList.remove('pressed');
    });

    window.addEventListener('blur', function () {
      Object.keys(keyElementsByCode).forEach(function (code) {
        keyElementsByCode[code].classList.remove('pressed');
      });
    });
  }

  function clearTargets() {
    Object.keys(keyElementsByCode).forEach(function (code) {
      keyElementsByCode[code].classList.remove('next-target');
    });
  }

  function setFingerZonesVisible(visible) {
    if (!containerEl) return;
    containerEl.classList.toggle('finger-zones-on', Boolean(visible));
  }

  function resolveCharInfo(ch) {
    if (!ch) return null;
    if (SYMBOL_KEY_MAP[ch]) {
      return {
        code: SYMBOL_KEY_MAP[ch].code,
        needsShift: SYMBOL_KEY_MAP[ch].shift
      };
    }

    const lower = ch.toLowerCase();
    const isUpper = ch !== lower && ch === ch.toUpperCase();
    if (lower >= 'a' && lower <= 'z') {
      return {
        code: 'Key' + lower.toUpperCase(),
        needsShift: isUpper
      };
    }

    return null;
  }

  function getFingerNameForChar(ch) {
    if (!ch) return '';
    if (ch === ' ') return FINGER_NAMES.th || '';
    const info = resolveCharInfo(ch);
    if (!info) return '';
    const meta = keyMetaByCode[info.code];
    return meta ? (FINGER_NAMES[meta.finger] || '') : '';
  }

  /**
   * Tô sáng đúng phím của KÝ TỰ TIẾP THEO cần gõ trên bàn phím ảo
   */
  function highlightChar(expectedChar) {
    clearTargets();
    if (!expectedChar) {
      if (guideTextEl) guideTextEl.textContent = 'Sẵn sàng làm bài kiểm tra';
      return;
    }

    if (expectedChar === ' ') {
      const spaceEl = keyElementsByCode['Space'];
      if (spaceEl) spaceEl.classList.add('next-target');
      if (guideTextEl) {
        guideTextEl.innerHTML = 'Phím cần gõ: <strong>Phím Cách (Space)</strong> • Sử dụng <em>Hai ngón cái</em>';
      }
      return;
    }

    const info = resolveCharInfo(expectedChar);
    if (!info) {
      if (guideTextEl) guideTextEl.textContent = 'Ký tự tiếp theo: "' + expectedChar + '"';
      return;
    }

    const keyEl = keyElementsByCode[info.code];
    const meta = keyMetaByCode[info.code];
    if (keyEl) keyEl.classList.add('next-target');

    let shiftNote = '';
    if (info.needsShift && meta) {
      const shiftCode = LEFT_HAND_FINGERS[meta.finger] ? 'ShiftRight' : 'ShiftLeft';
      const shiftEl = keyElementsByCode[shiftCode];
      if (shiftEl) shiftEl.classList.add('next-target');
      shiftNote = ' + giữ <strong>' + (shiftCode === 'ShiftRight' ? 'Shift phải' : 'Shift trái') + '</strong>';
    }

    if (guideTextEl) {
      const fingerLabel = getFingerNameForChar(expectedChar);
      const keyLabel = meta ? meta.main : expectedChar;
      guideTextEl.innerHTML =
        'Ký tự tiếp theo: <strong>"' + escapeHtml(expectedChar) + '"</strong> → Nhấn phím <strong>' +
        escapeHtml(keyLabel) + '</strong>' + shiftNote + ' • <em>' + fingerLabel + '</em>';
    }
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  window.VirtualKeyboard = {
    init: init,
    highlightChar: highlightChar,
    clearTargets: clearTargets,
    setFingerZonesVisible: setFingerZonesVisible,
    getFingerNameForChar: getFingerNameForChar
  };
})();
