const test = require('node:test');
const assert = require('node:assert');
const { loadGs } = require('./load');

const B = loadGs(['gas/Backup.js']);

test('백업 탭 이름은 백업-날짜', () => {
  assert.equal(B.backupName_('2026-12-24'), '백업-2026-12-24');
});

test('30일 지난 백업 탭만 지운다 (다른 탭은 건드리지 않음)', () => {
  const names = ['reservations', '백업-2026-11-23', '백업-2026-11-24', '백업-2026-12-24', '메모'];
  assert.deepEqual(Array.from(B.oldBackups_(names, '2026-12-24', 30)), ['백업-2026-11-23']);
});
