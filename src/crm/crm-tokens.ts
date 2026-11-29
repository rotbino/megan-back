/**
 * ثابت‌های مشترک CRM دعوت — مراحل قیف، انواع تسک/یاداشت، برچسب‌های فارسی.
 * فقط داده و بدون وابستگی تا هم سرویس هم کنترلر (و فرانت از طریق پاسخ‌ها)
 * از یک منبع حقیقت استفاده کنند.
 */

/** مراحل قیف — ترتیب آرایه = ترتیب پیشرفت؛ OPTED_OUT رتبهٔ ۰ دارد (هر رویداد واقعی برش می‌گرداند) */
export const CRM_STAGES = [
  'NEW',
  'CALLED',
  'AGREED',
  'LINK_SENT',
  'LOGGED_IN',
  'IMPORTED',
  'ACTIVE',
] as const;

export type CrmStage = (typeof CRM_STAGES)[number] | 'OPTED_OUT';

export const STAGE_RANK: Record<string, number> = {
  OPTED_OUT: 0,
  NEW: 1,
  CALLED: 2,
  AGREED: 3,
  LINK_SENT: 4,
  LOGGED_IN: 5,
  IMPORTED: 6,
  ACTIVE: 7,
};

export const STAGE_LABEL: Record<string, string> = {
  NEW: 'شروع دعوت',
  CALLED: 'تماس اول',
  AGREED: 'موافق',
  LINK_SENT: 'لینک ارسال‌شده',
  LOGGED_IN: 'وارد شده',
  IMPORTED: 'کالاها را ایمپورت کرد',
  ACTIVE: 'فعال (قیمت آپدیت‌شده)',
  OPTED_OUT: 'انصراف / غیرفعال',
};

/** نتیجهٔ تماس — چه جوابی داد */
export const CALL_OUTCOMES = ['AGREED', 'REFUSED', 'NO_ANSWER', 'CALL_LATER', 'OPT_OUT'] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const CALL_OUTCOME_LABEL: Record<string, string> = {
  AGREED: 'موافقت کرد',
  REFUSED: 'مخالفت کرد',
  NO_ANSWER: 'پاسخ نداد',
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

/** آستانهٔ سینک خودکار — هر پشتیبان حداکثر یک‌بار در این پنجره سینک می‌شود */
export const SYNC_THROTTLE_MS = 30_000;
