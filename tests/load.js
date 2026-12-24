// Apps Script(.gs) 파일들을 하나의 전역 컨텍스트에 로드한다 (Apps Script와 같은 방식).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadGs(files, globals = {}) {
  const ctx = vm.createContext({ console, ...globals });
  for (const f of files) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    vm.runInContext(src, ctx, { filename: f });
  }
  return ctx;
}

module.exports = { loadGs };
