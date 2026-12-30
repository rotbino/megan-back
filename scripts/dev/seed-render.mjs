/**
 * سید مینیمال برای تست بصری (سندباکس) — فروشندهٔ کاتالوگ + یک آگهی + استان/شهر.
 * فقط مونگوی درون‌حافظه‌ای سندباکس؛ هیچ‌وقت روی پروداکشن اجرا نشود.
 * مصرف: node scripts/dev/seed-render.mjs <mongoUri>
 */
import { MongoClient, ObjectId } from 'mongodb';

const uri = process.argv[2];
if (!uri) {
  console.error('mongo uri لازم است');
  process.exit(1);
}
const client = new MongoClient(uri);
await client.connect();
const db = client.db('megan_build');

const uid = new ObjectId();
const now = new Date();
await db.collection('User').deleteMany({});
await db.collection('Product').deleteMany({});
await db.collection('Location').deleteMany({});

await db.collection('User').insertOne({
  _id: uid,
  phone: '09990000001',
  user_name: 'testseller',
  first_name: 'مجید',
  last_name: 'جوکار',
  is_active: true,
  is_seller: true,
  is_buyer: false,
  is_verified: true,
  mobile_verified: true,
  active_pakage_type: 1,
  wallet_balance: 0,
  created_at: new Date('2023-05-01'),
  updated_at: now,
  last_login_at: now,
});

await db.collection('Product').insertOne({
  _id: 1001,
  product_name: 'پسته اکبری',
  slug: 'فروش-عمده-پسته-اکبری-1001',
  description: 'پسته اکبری درجه یک بسته‌بندی نشده — مستقیم از باغ؛ نمونه رایگان برای تازه‌ها.',
  category_id: 45,
  sub_category_id: 44,
  unit: 'کیلوگرم',
  province_id: null,
  city_id: null,
  stock: 500,
  min_sale_amount: 10,
  min_sale_price: 900000,
  price_validity_days: 15,
  price_updated_at: now,
  features: [],
  status: 'confirmed',
  is_ladder: false,
  is_elevated: true,
  has_video: false,
  is_old: false,
  view_count: 12,
  payment_types: [],
  has_analysis: false,
  shipping: false,
  commission_sale: false,
  owner_hidden: false,
  owner_paused: false,
  user_id: uid, // ObjectId واقعی — فیلتر @db.ObjectId پرایسما رشته را به ObjectId تبدیل می‌کند
  created_at: now,
  updated_at: now,
  // (۳۰-۱۲) اقتصاد مصرف‌کننده + پله‌ها با قیمت دقیق — برای راستی‌آزمایی نمایش
  consumer_unit_amount: 1,
  consumer_unit: 'کیلوگرم',
  consumer_price: 1150000,
  profit_percent: 27,
  tiered_discounts: [
    { min: 10, percent: 5, price: 855000 },
    { min: 50, percent: 8 },
  ],
});

await db.collection('Location').insertMany([
  {
    _id: 'province:4',
    buskool_id: 4,
    type: 'province',
    parent_id: null,
    name: 'تهران',
    en_name: 'Tehran',
    is_active: true,
  },
  {
    _id: 'city:401',
    buskool_id: 401,
    type: 'city',
    parent_id: 'province:4',
    name: 'تهران',
    en_name: 'Tehran',
    is_active: true,
  },
]);

console.log('✓ سید: فروشنده testseller + آگهی ۱۰۰۱ + استان/شهر تهران');
await client.close();
