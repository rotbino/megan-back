// پاک‌سازی جراحی سرنخ‌های تست همین سشن (بعد از smoke/E2E) — بر اساس بازهٔ زمانی امروزِ سشن.
// دیتای واقعی (سرنخ دیروز زهرا شمسی) دست‌نخورده می‌ماند.
import { readFileSync } from 'node:fs';
import { MongoClient } from 'mongodb';

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const url = env.match(/^DATABASE_URL=(.*)$/m)[1].trim();
// شروع سشن تست (UTC) — همهٔ سرنخ‌ها بعد از این لحظه ساختِ ما هستند (--cutoff=ISO)
const argCut = (process.argv.find((a) => a.startsWith('--cutoff=')) ?? '').slice('--cutoff='.length);
const CUTOFF = argCut || new Date('2026-11-29T21:15:00.000Z').toISOString();
const APPLY = process.argv.includes('--apply');

const mc = new MongoClient(url, { serverSelectionTimeoutMS: 20000 });
await mc.connect();
const db = mc.db();

const leads = await db.collection('CrmLead').find({ createdAt: { $gt: new Date(CUTOFF) } }).toArray();
console.log('سرنخ‌های تست این سشن:', leads.length, leads.map((l) => `${l.phone}(${l.stage})`).join('، '));
if (!leads.length) { console.log('چیزی نیست — تمیز'); await mc.close(); process.exit(0); }

const leadIds = leads.map((l) => l._id);
const userIds = leads.map((l) => l.userId);
const [n, t, k] = await Promise.all([
  db.collection('CrmLeadNote').countDocuments({ lead_id: { $in: leadIds } }),
  db.collection('CrmTask').countDocuments({ lead_id: { $in: leadIds } }),
  db.collection('CrmNotification').countDocuments({ lead_id: { $in: leadIds } }),
]);
console.log('یاداشت/تسک/اطلاع‌رسانی وابسته:', n, '/', t, '/', k);
for (const uid of userIds) {
  const u = await db.collection('User').findOne({ _id: uid }, { projection: { b: 1 } });
  if (u?.b?.contactedAt) console.log('مهر contactedAt روی کاربر واقعی:', String(uid));
}

if (!APPLY) { console.log('— DRY-RUN — با --apply اعمال می‌شود'); await mc.close(); process.exit(0); }

const r = {};
r.tasks = await db.collection('CrmTask').deleteMany({ lead_id: { $in: leadIds } });
r.notes = await db.collection('CrmLeadNote').deleteMany({ lead_id: { $in: leadIds } });
r.notifs = await db.collection('CrmNotification').deleteMany({ lead_id: { $in: leadIds } });
r.leads = await db.collection('CrmLead').deleteMany({ _id: { $in: leadIds } });
for (const uid of userIds) {
  await db.collection('User').updateOne({ _id: uid }, { $unset: { 'b.contactedAt': '' } });
}
console.log('حذف‌شده:', JSON.stringify(r));
const after = await db.collection('CrmLead').countDocuments({});
console.log('سرنخ‌های باقی‌مانده (دیتای واقعی):', after);
await mc.close();
console.log('✅ پاک‌سازی تست‌های این سشن انجام شد');
