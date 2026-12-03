/* Cấu hình bài kiểm tra gõ phím: đề + danh sách lớp.
   Tạo từ Trang giáo viên → "Xuất file cau-hinh.js". Đặt file này cùng thư mục với index.html. */
window.KTGP_CONFIG = {
  "exam": {
    "school": "",
    "title": "Kiểm tra gõ phím 10 ngón",
    "text": "asdf jkl; asdf jkl; fff jjj ddd kkk sss lll aaa ;;; ggg hhh dad sad lad",
    "minutes": 3,
    "observe": true,
    "showKb": true,
    "maxPts": 5,
    "pctPen": 0.5,
    "errWords": 2,
    "errPen": 0.5,
    "obsPts": 0.5,
    "sheet": "https://script.google.com/macros/s/AKfycbyYDW7flZQgXxX-NUf3PQS5MyXLKEOOWD_AA2IyN_FxDWWqPdR5w3fo_y-OyTQQpCTg/exec"
  },
  "classes": [
    {
      "name": "3/1",
      "students": [
        "Nguyễn A",
        "Văn B",
        "Phan C"
      ]
    }
  ]
};
