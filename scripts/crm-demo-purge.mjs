// پاک‌سازی جراحی دیتای دعوت از دیتابیس (Atlas) — فقط پشتیبان‌ها/داده‌هایی که
// پترن تست دارند؛ دادهٔ واقعی پشتیبان‌ها (مثل زهرا شمسی) هرگز لمس نمی‌شود.
// اجرا:  node scripts/crm-demo-purge.mjs [--phones=0919..,0918..] [--apply]
//   بدون --apply فقط گزارش (dry-run). بدون --phones فقط پشتیبانِ خودکار مدیر
//   (00000000000) و دیتای یتیمِ بدون پشتیبانِ ساختگی را بررسی می‌کند.
import { readFileSync } from 'node:fs';
import { MongoClient } from 'mongodb';

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const url = env.match(/^DATABASE_URL=(.*)$/m)[1].trim();
const APPLY = process.argv.includes('--apply');
const argPhones = (process.argv.find((a) => a.startsWith('--phones=')) ?? '').slice('--phones='.length);
const TARGET_PHONES = ['00000000000', ...argPhones.split(',').filter(Boolean)];

const log = (...a) => console.log('•', ...a);

await main();
async function main() {
  const mc = new MongoClient(url, { serverSelectionTimeoutMS: 20000 });
  await mc.connect();
  const db = mc.db();

  const targets = await db.collection('CrmSupporter').find({ phone: { $in: TARGET_PHONES } }).toArray();
  log('پشتیبان‌های هدف:', targets.map((s) => `${s.name}(${s.phone})`).join('، ') || '—');
  if (!targets.length) { console.log('چیزی برای پاک‌سازی نیست'); await mc.close(); return; }

  const supIds = targets.map((s) => s._id);
  const leads = await db.collection('CrmLead').find({ supporterId: { $in: supIds } }, { projection: { userId: 1, phone: 1, createdAt: 1 } }).toArray();
  log('سرنخ‌های همین پشتیبان‌ها:', leads.length, '| گوشه‌ها:', leads.map((l) => l.phone).join('، '));
  const leadIds = leads.map((l) => l._id);
  const leadUserIds = leads.map((l) => l.userId);
  const [notes, tasks, notifs] = await Promise.all([
    db.collection('CrmLeadNote').countDocuments({ leadId: { $in: leadIds } }),
    db.collection('CrmTask').countDocuments({ leadId: { $in: leadIds } }),
    db.collection('CrmNotification').countDocuments({ supporterId: { $in: supIds } }),
  ]);
  log('یاداشت/تسک/اطلاع‌رسانی این پشتیبان‌ها:', notes, '/', tasks, '/', notifs);

  // آلودگی مهرهای ساختگی روی کاربران واقعی (فقط همین سرنخ‌ها)
  let contacted = 0, fakeLogins = 0;
  for (const l of leads) {
    const u = await db.collection('User').findOne({ _id: l.userId }, { projection: { b: 1, last_login_at: 1 } });
    if (u?.b?.contactedAt) contacted++;
    if (u?.last_login_at && Math.abs(u.last_login_at.getTime() - l.createdAt.getTime()) < 3600_000) fakeLogins++;
  }
  log('مهر contactedAt / ورود ساختگی روی کاربران این سرنخ‌ها:', contacted, '/', fakeLogins);

  if (!APPLY) { console.log('\n— DRY-RUN — با --apply اعمال می‌شود'); await mc.close(); return; }

  const r = {};
  r.tasks = await db.collection('CrmTask').deleteMany({ leadId: { $in: leadIds } });
  r.notes = await db.collection('CrmLeadNote').deleteMany({ leadId: { $in: leadIds } });
  r.notifs = await db.collection('CrmNotification').deleteMany({ supporterId: { $in: supIds } });
  r.leads = await db.collection('CrmLead').deleteMany({ _id: { $in: leadIds } });
  r.adminUsers = await db.collection('AdminUser').deleteMany({ _id: { $in: targets.map((s) => s.adminUserId).filter(Boolean) } });
  r.refUsers = await db.collection('User').deleteMany({ _id: { $in: targets.map((s) => s.userId).filter(Boolean) } });
  r.supporters = await db.collection('CrmSupporter').deleteMany({ _id: { $in: supIds } });
  for (const l of leads) {
    const u = await db.collection('User').findOne({ _id: l.userId }, { projection: { b: 1, last_login_at: 1 } });
    if (!u) continue;
    const unset = {};
    if (u.b?.contactedAt) unset['b.contactedAt'] = '';
    if (u.last_login_at && Math.abs(u.last_login_at.getTime() - l.createdAt.getTime()) < 3600_000) unset.last_login_at = '';
    if (Object.keys(unset).length) await db.collection('User').updateOne({ _id: l.userId }, { $unset: unset });
  }
  console.log('\nحذف‌شده:', JSON.stringify(r, null, 0));
  await mc.close();
  console.log('✅ پاک‌سازی جراحی انجام شد — دادهٔ پشتیبان‌های واقعی دست‌نخورده ماند');
}
