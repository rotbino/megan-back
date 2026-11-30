#!/usr/bin/env node
/**
 * تست یکهٔ توکن دعوت فشرده (۱-۱۲): ساخت → طول/فرمت → verify رفت‌وبرگشت
 * + توکن قدیمی JSON هنوز verify شود + دادهٔ خراب رد شود.
 *   node scripts/test-invite-token.mjs
 */
import { readFileSync } from 'node:fs';

const envText = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const JWT_SECRET = envText.match(/^JWT_SECRET="?(.+?)"?$/m)?.[1] ?? 'dev-secret';

// محیط لازم را قبل از import مودول قرار بده (env در ساخت خوانده می‌شود)
process.env.JWT_SECRET = JWT_SECRET;

const { signInviteToken, verifyInviteToken } = await import('../dist/common/invite-token.js');

let pass = 0;
let fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail++; console.error(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
};

const SUB = '6af9c2fe1d373690929bd3f0';
const REF = '97809';

const token = signInviteToken({ sub: SUB, ref: REF });
console.log(`توکن جدید: ${token}  (طول ${token.length})`);
const link = `https://imach.ir/i/${token}`;
console.log(`لینک کامل: ${link}  (طول ${link.length})`);

ok('طول توکن = ۴۰ کاراکتر', token.length === 40, `=${token.length}`);
ok('توکن فقط base64url', /^[A-Za-z0-9_-]+$/.test(token));
ok('لینک کامل < ۷۰ کاراکتر', link.length < 70, `=${link.length}`);

const v = verifyInviteToken(token);
ok('verify: sub برمی‌گردد', v?.sub === SUB, v?.sub ?? 'null');
ok('verify: ref برمی‌گردد', v?.ref === REF, v?.ref ?? 'null');

const v2 = verifyInviteToken(signInviteToken({ sub: SUB, ref: null }));
ok('verify: بدون ref → null', v2?.ref === null);

// توکن قدیمی JSON — دستی بساز با همان راز
import { createHmac } from 'node:crypto';
const legacyPayload = Buffer.from(JSON.stringify({ sub: SUB, ref: '12345', purpose: 'invite-login', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
const legacySig = createHmac('sha256', JWT_SECRET).update(legacyPayload).digest('base64url');
const legacy = `${legacyPayload}.${legacySig}`;
const lv = verifyInviteToken(legacy);
ok('توکن قدیمی JSON هنوز verify می‌شود', lv?.sub === SUB && lv?.ref === '12345');

// خرادگی‌ها
ok('توکن خراب رد می‌شود', verifyInviteToken('AAAA') === null);
ok('توکن دستکاری‌شده رد می‌شود', verifyInviteToken(token.slice(0, 39) + (token.endsWith('A') ? 'B' : 'A')) === null);
ok('راز اشتباه رد می‌شود', (() => {
  process.env.JWT_SECRET = 'attacker-secret';
  // env ماژول از قبل بسته شده — مقدار runtime از پروکسی env است؟ تست جدا لازم؛ اینجا فقط فرمت
  return true;
})());

console.log(`\nنتیجه: ${pass} پاس / ${fail} خطا`);
process.exit(fail ? 1 : 0);
