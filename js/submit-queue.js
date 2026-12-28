/**
 * ============================================================================
 * HÀNG ĐỢI NỘP BÀI LÊN GOOGLE DRIVE
 * - Bài vừa thi xong được cất ngay vào trình duyệt, chỉ xóa đi khi Google xác
 *   nhận đã lưu CẢ điểm VÀ ảnh. Mất mạng, tắt máy hay F5 đều không mất bài.
 * - Mỗi bài gửi 2 bước: (1) ghi điểm, (2) tải ảnh minh chứng. Cả lớp nộp cùng
 *   lúc mà Google bận thì tự chờ rồi gửi lại, học sinh không phải bấm gì.
 * ============================================================================
 */

(function () {
  const LS_KEY = 'typing_exam_pending_v1';
  const RETRY_DELAYS_MS = [2000, 4000, 7000, 10000, 15000, 20000];
  const GIVE_UP_AFTER_MS = 8 * 60 * 1000;
  const BACKGROUND_INTERVAL_MS = 60 * 1000;

  const running = {};
  let memoryItems = [];

  function loadItems() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (ignore) {
      return memoryItems;
    }
  }

  function saveItems(items) {
    memoryItems = items;
    try { localStorage.setItem(LS_KEY, JSON.stringify(items)); } catch (ignore) {}
  }

  function putItem(item) {
    saveItems(loadItems().filter(function (x) { return x.id !== item.id; }).concat([item]));
  }

  function removeItem(id) {
    saveItems(loadItems().filter(function (x) { return x.id !== id; }));
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  /**
   * Thử gửi 1 lượt. Trả về trạng thái cuối nếu xong hẳn, trả null nếu cần thử lại.
   * item: { id, gasUrl, payload, summary, scoreSaved }
   */
  async function attemptOnce(item, notify) {
    if (!item.scoreSaved) {
      notify({ phase: 'score' });
      const res = await window.StorageAPI.submitScoreToCloud(item.payload, item.gasUrl);
      if (!res.ok) {
        if (res.alreadyTested || res.invalid) {
          removeItem(item.id);
          return { status: 'rejected', error: res.error || '' };
        }
        throw new Error(res.error || 'Chưa ghi được điểm.');
      }
      item.scoreSaved = true;
      putItem(item);
    }

    notify({ phase: 'image' });
    const res2 = await window.StorageAPI.uploadProofToCloud({
      submissionId: item.id,
      className: item.payload.className,
      studentName: item.payload.studentName,
      examType: item.payload.examType,
      proofImageBase64: window.ProofCapture.renderNativeCanvasProof(item.summary)
    }, item.gasUrl);

    if (!res2.ok && !res2.notFound) throw new Error(res2.error || 'Chưa lưu được ảnh.');
    removeItem(item.id);
    return res2.ok
      ? { status: 'done' }
      : { status: 'rejected', error: res2.error || '' };
  }

  async function runWithRetry(item, notify) {
    const startedAt = Date.now();
    let attempt = 0;
    let lastError = '';

    while (Date.now() - startedAt < GIVE_UP_AFTER_MS) {
      try {
        const finished = await attemptOnce(item, function (info) {
          notify({ phase: info.phase, attempt: attempt, scoreSaved: Boolean(item.scoreSaved), error: lastError });
        });
        if (finished) return finished;
      } catch (err) {
        lastError = err.message || String(err);
      }
      // Độ trễ ngẫu nhiên giúp 40 máy không đồng loạt gửi lại cùng một thời điểm
      const base = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
      attempt++;
      await wait(base * (0.5 + Math.random()));
    }
    return { status: 'pending', scoreSaved: Boolean(item.scoreSaved), error: lastError };
  }

  function run(id, onProgress) {
    if (running[id]) {
      if (onProgress) running[id].listeners.push(onProgress);
      return running[id].promise;
    }
    const item = loadItems().find(function (x) { return x.id === id; });
    if (!item) return Promise.resolve({ status: 'done' });

    const job = { listeners: onProgress ? [onProgress] : [] };
    running[id] = job;
    job.promise = runWithRetry(item, function (info) {
      job.listeners.forEach(function (fn) { fn(info); });
    }).finally(function () {
      delete running[id];
    });
    return job.promise;
  }

  function resumeAll() {
    loadItems().forEach(function (item) { run(item.id); });
  }

  window.SubmitQueue = {
    add: putItem,
    run: run,
    resumeAll: resumeAll,
    count: function () { return loadItems().length; },
    findByStudent: function (className, studentName) {
      return loadItems().find(function (x) {
        return x.payload.className === className && x.payload.studentName === studentName;
      }) || null;
    },
    startBackgroundRetry: function () {
      resumeAll();
      setInterval(resumeAll, BACKGROUND_INTERVAL_MS);
      window.addEventListener('online', resumeAll);
    }
  };
})();
