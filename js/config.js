/**
 * ============================================================================
 * CẤU HÌNH HỆ THỐNG KIỂM TRA KỸ NĂNG GÕ BÀN PHÍM (BÀI THI 2 PHẦN - KHÔNG DẤU)
 * - Phần 1: Gõ chính xác các ký tự Hàng phím cơ sở, Hàng phím trên, Hàng phím dưới
 * - Phần 2: Hoàn thành bài gõ văn bản ngắn không dấu
 * ============================================================================
 */

window.TYPING_EXAM_CONFIG = {
  // Dán URL Web App Google Apps Script của Giáo viên vào giữa cặp dấu nháy dưới đây:
  // Ví dụ: "https://script.google.com/macros/s/AKfycbx.../exec"
    GOOGLE_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbwj_zsNu0O3FfnkSOl2S2QFysiWzFpXlSqhYspNK8aNFPYM4OeWriuBleMnSX9yahvOoQ/exec",
  ERROR_PENALTY_PER_CHAR: 0.1,

  // Cấu hình mặc định cho bài kiểm tra 2 phần
  DEFAULT_EXAM_SETTINGS: {
    schoolName: "Phòng Thực hành Tin học",
    examTitle: "Kiểm tra thực hành Kỹ năng Gõ bàn phím 10 ngón",
    // Phần 1: Tùy chọn bật/tắt từng hàng phím (Cơ sở, Trên, Dưới)
    enableRowHome: true,
    enableRowTop: true,
    enableRowBottom: true,
    rowHomeText: "asdf jkl; asdf jkl; fjdk slaj ghfj dksla",
    rowTopText: "qwer uiop qwer uiop tyru eiwo qpty rtyu",
    rowBottomText: "zxcv m,./ zxcv m,./ bnm, zxcv vbnm cvm,",
    // Phần 2: Bài gõ ngắn không dấu
    sampleText: "cong cha nhu nui thai son, nghia me nhu nuoc trong nguon chay ra. ren luyen ky nang go ban phim muoi ngon giup em hoc tap nhanh va chinh xac.",
    maxScore: 5,
    timeLimitEnabled: true,
    timeLimitSeconds: 300,
    showVirtualKeyboard: true,
    showFingerHint: true,
    allowPracticeMode: true,
    allowExamMode: false,
    examAllowedClasses: []
  },

  // Đề riêng mặc định cho học sinh hòa nhập (Giáo viên chỉnh lại ở Tab 1 trang Giáo viên)
  DEFAULT_ALT_EXAM_SETTINGS: {
    enableRowHome: true,
    enableRowTop: false,
    enableRowBottom: false,
    rowHomeText: "asdf jkl; asdf jkl;",
    rowTopText: "qwer uiop qwer uiop",
    rowBottomText: "zxcv m,./ zxcv m,./",
    sampleText: "em yeu truong em",
    timeLimitEnabled: true,
    timeLimitSeconds: 600,
    errorPenaltyPerChar: 0.1
  },

  // Danh sách lớp & học sinh mẫu ban đầu (dùng khi chưa kết nối Google Drive)
  DEFAULT_CLASSES: [
    {
      className: "6A1",
      students: [
        "Nguyễn Minh An",
        "Trần Ngọc Bảo Châu",
        "Lê Hoàng Dũng",
        "Phạm Thu Hà",
        "Đỗ Quang Huy"
      ]
    },
    {
      className: "6A2",
      students: [
        "Võ Quốc Khánh",
        "Đặng Phương Linh",
        "Hoàng Gia Minh",
        "Bùi Thanh Ngân"
      ]
    }
  ],

  // Thư viện mẫu cho Phần 1 (3 hàng phím) để Giáo viên khôi phục nhanh nếu cần
  DEFAULT_ROW_DRILLS: {
    home: "asdf jkl; asdf jkl; fjdk slaj ghfj dksla",
    top: "qwer uiop qwer uiop tyru eiwo qpty rtyu",
    bottom: "zxcv m,./ zxcv m,./ bnm, zxcv vbnm cvm,"
  },

  // Thư viện bài gõ ngắn KHÔNG DẤU cho Phần 2
  SAMPLE_PASSAGES: [
    {
      id: "ca-dao-ngan",
      title: "Bài ngắn 1: Ca dao & Rèn luyện gõ phím",
      text: "cong cha nhu nui thai son, nghia me nhu nuoc trong nguon chay ra. ren luyen ky nang go ban phim muoi ngon giup em hoc tap nhanh va chinh xac."
    },
    {
      id: "truong-em-ngan",
      title: "Bài ngắn 2: Ngôi trường của em",
      text: "moi buoi sang den truong, tieng trong vang len ron ra duoi hang cay xanh mat. chung em cham chi hoc tap mon tin hoc de ren luyen ky nang may tinh."
    },
    {
      id: "quy-tac-10-ngon-ngan",
      title: "Bài ngắn 3: Tư thế ngồi gõ bàn phím",
      text: "khi ngoi lam viec voi may tinh, em giu lung thang va dat hai ban tay nhe nhang len hang phim co so. mat nhin vao man hinh va go tung phim that chinh xac."
    },
    {
      id: "que-huong-ngan",
      title: "Bài ngắn 4: Quê hương tươi đẹp",
      text: "viet nam dat nuoc ta oi, menh mong bien lua dau troi dep hon. canh co bay la rap ron, may mo che dinh truong son som chieu that thanh binh."
    },
    {
      id: "english-short",
      title: "Bài ngắn 5: Tiếng Anh - Short Typing Passage",
      text: "Keep your fingers on the home row keys and look at the screen instead of your hands. Accuracy is the secret to becoming a great typist."
    }
  ]
};
