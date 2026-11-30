/**
 * ثابت‌های مشترک پنل بازاریابی — مراحل قیف، انواع تسک/یاداشت، برچسب‌های فارسی.
 * فقط داده و بدون وابستگی تا هم سرویس هم کنترلر (و فرانت از طریق پاسخ‌ها)
 * از یک منبع حقیقت استفاده کنند.
 */

/** مراحل قیف — ترتیب آرایه = ترتیب پیشرفت؛ OPTED_OUT رتبهٔ ۰ دارد (هر رویداد واقعی برش می‌گرداند).
 * NO_ANSWER حالت «جواب نداد — نیاز به تماس دوباره» است: نه تسکی دارد نه موعد؛
 * سرنخ در «کاربران منتظر دعوت» می‌ماند تا بالاخره جواب بدهد (خواستهٔ مالک ۳۰-۱۱). */
export const MARKETING_STAGES = [
  'NEW',
  'NO_ANSWER',
  'CALLED',
  'AGREED',
  'LINK_SENT',
  'LOGGED_IN',
  'IMPORTED',
  'ACTIVE',
] as const;

export type MarketingStage = (typeof MARKETING_STAGES)[number] | 'OPTED_OUT';

export const STAGE_RANK: Record<string, number> = {
  OPTED_OUT: 0,
  NEW: 1,
  NO_ANSWER: 2,
  CALLED: 3,
  AGREED: 4,
  LINK_SENT: 5,
  LOGGED_IN: 6,
  IMPORTED: 7,
  ACTIVE: 8,
};

export const STAGE_LABEL: Record<string, string> = {
  NEW: 'شروع دعوت',
  NO_ANSWER: 'جواب نداد',
  CALLED: 'تماس اول',
  AGREED: 'موافق',
  LINK_SENT: 'لینک ارسال‌شده',
  LOGGED_IN: 'وارد شده',
  IMPORTED: 'کالاها را ایمپورت کرد',
  ACTIVE: 'فعال (قیمت آپدیت‌شده)',
  OPTED_OUT: 'انصراف / غیرفعال',
};

/** نتیجهٔ تماس — جریان ساده‌شدهٔ ۳۰-۱۱ (خواستهٔ مالک):
 * جواب نداد | جواب داد (+ زمان تماس بعدی) | موافقت کرد (لینک دعوت می‌رود).
 * مقادیر قدیمی seed برای سازگاری باقی‌مانده‌اند و رخدادشان در recordCall نرمال می‌شود. */
export const CALL_OUTCOMES = ['NO_ANSWER', 'ANSWERED', 'AGREED', 'REFUSED', 'CALL_LATER', 'OPT_OUT'] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const CALL_OUTCOME_LABEL: Record<string, string> = {
  NO_ANSWER: 'جواب نداد',
  ANSWERED: 'جواب داد',
  AGREED: 'موافقت کرد',
  REFUSED: 'مخالفت کرد',
  CALL_LATER: 'بعداً تماس بگیرم',
  OPT_OUT: 'خواست اکانتش غیرفعال شود',
};

export const TASK_TYPES = ['FIRST_CALL', 'FOLLOWUP', 'TRAINING', 'PRICE', 'OTHER'] as const;
export type CrmTaskType = (typeof TASK_TYPES)[number];

export const TASK_TYPE_LABEL: Record<string, string> = {
  FIRST_CALL: 'تماس اول',
  FOLLOWUP: 'پیگیری',
  TRAINING: 'آموزش ایمپورت',
  PRICE: 'پیگیری قیمت',
  OTHER: 'سایر',
};

export const NOTE_KINDS = ['START', 'CALL', 'SMS', 'NOTE', 'STAGE', 'ACCOUNT', 'EVENT'] as const;

export const NOTIF_KINDS = ['LOGIN', 'IMPORT', 'PRICE', 'STAGE', 'TASK_OVERDUE', 'LEAD_NEW'] as const;

/** روزهای تازگی برای امتیاز — هرچه آپدیت باسکول تازه‌تر، سرنخ داغ‌تر */
export const DAY_MS = 86_400_000;

/** آستانهٔ سینک خودکار — هر کارشناس فروش حداکثر یک‌بار در این پنجره سینک می‌شود */
export const SYNC_THROTTLE_MS = 30_000;

/** کش امتیازها — محاسبهٔ سنگین استخر برای هر بار انجام نمی‌شود؛ دست‌کم ۱ ساعت می‌ماند (خواستهٔ مالک ۳۰-۱۱) */
export const SCORE_CACHE_MS = 3_600_000;

/** طول لیست «کاربران منتظر دعوت» — هر بار حداکثر همین تعداد نشان داده می‌شود (خواستهٔ مالک) */
export const WAITING_PAGE_SIZE = 10;
