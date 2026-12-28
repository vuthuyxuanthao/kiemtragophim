/**
 * Tạo lại js/gas-template.js từ google-apps-script/Code.gs để nút
 * "Sao chép toàn bộ mã Code.gs" trên trang Giáo viên luôn trùng với file gốc.
 *
 * Chạy sau mỗi lần sửa Code.gs:  node tools/dong-bo-gas-template.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'google-apps-script', 'Code.gs'), 'utf8').replace(/\r\n/g, '\n');

const escaped = source
  .replace(/\\/g, '\\\\')
  .replace(/`/g, '\\`')
  .replace(/\$\{/g, '\\${');

const output =
  '/**\n' +
  ' * FILE TỰ ĐỘNG TẠO từ google-apps-script/Code.gs - KHÔNG sửa trực tiếp tại đây.\n' +
  ' * Tạo lại bằng lệnh: node tools/dong-bo-gas-template.js\n' +
  ' */\n' +
  'window.GAS_CODE_TEMPLATE = `' + escaped + '`;\n';

fs.writeFileSync(path.join(root, 'js', 'gas-template.js'), output);
console.log('Đã cập nhật js/gas-template.js (' + output.length + ' ký tự).');
