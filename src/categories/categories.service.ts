import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.module';
import { CacheService, TTL } from '../common/cache/cache.module';
import { buskolIdsForKey, isTaxonomyKey } from '../common/taxonomy';
import { normalizeFa, tokenizeSearch } from '../common/search-fa';

export interface CategoryNode {
  id: number;
  category_name: string;
  slug: string;
  unit: string;
  min: number;
  example: string | null;
  parent_id: number | null;
  score: number;
  children: CategoryNode[];
}

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  /** POST /categories/getAllCategories — درخت کامل سه‌سطحی (کش‌شده).
   *  نوع کالا (Good) جداست و هرگز در این درخت نیست (خواسته مالک ۳۰-۱۰). */
  async getAllCategories(): Promise<CategoryNode[]> {
    return this.cache.wrap(
      'categories:tree',
      // یک ساعت — درخت پاسکال ۶۹۵تایی تقریباً هرگز عوض نمی‌شود؛ خواندن سرد
      // روی Atlas ~۷ بچ getMore می‌خورد (~۰.۹ ثانیه) و نباید به کاربر برسد.
      // بوت درخت را گرم می‌کند (main.ts) و تغییر واقعی تگ categories را می‌بزد.
      { ttlMs: 60 * TTL.MINUTE, tags: ['base', 'categories'] },
      async () => {
        const all = await this.prisma.category.findMany({
          orderBy: { score: 'desc' },
        });
        const nodes = new Map<number, CategoryNode>();
        for (const c of all) {
          nodes.set(c.id, { ...this.toDto(c), children: [] });
        }
        const roots: CategoryNode[] = [];
        for (const node of nodes.values()) {
          const parent = node.parent_id != null ? nodes.get(node.parent_id) : undefined;
          if (parent) parent.children.push(node);
          else roots.push(node);
        }
        // findMany با orderBy score انجام شد → فرزندان هم به‌ترتیب score هستند
        return roots;
      },
    );
  }

  /** POST /categories/getCategoriesByParent — فرزندان مستقیم یک نود (کش‌شده) */
  async getCategoriesByParent(parentId: number | null): Promise<CategoryNode[]> {
    return this.cache.wrap(
      `categories:children:${parentId}`,
      { ttlMs: 60 * TTL.MINUTE, tags: ['base', 'categories'] },
      async () => {
        const list = await this.prisma.category.findMany({
          where: { parentId: parentId ?? null },
          orderBy: { score: 'desc' },
        });
        return list.map((c) => ({ ...this.toDto(c), children: [] }));
      },
    );
  }

  /** یافتن یک دسته در کش — برای denorm هنگام ثبت محصول */
  async getCategoryById(id: number): Promise<CategoryNode | null> {
    const all = await this.getAllCategories(); // کش‌شده
    const find = (nodes: CategoryNode[]): CategoryNode | null => {
      for (const n of nodes) {
        if (n.id === id) return n;
        const hit = find(n.children);
        if (hit) return hit;
      }
      return null;
    };
    return find(all);
  }

  /** id یک دسته + همه فرزندانش (سه سطح) — برای فیلتر لیست با in */
  async getSubtreeIds(idOrSlug: number | string): Promise<number[]> {
    const all = await this.getAllCategories(); // کش‌شده
    let target: CategoryNode | undefined;
    const find = (nodes: CategoryNode[]): CategoryNode | undefined => {
      for (const n of nodes) {
        if (n.id === idOrSlug || n.slug === idOrSlug || n.category_name === idOrSlug) {
          target = n;
          return n;
        }
        const hit = find(n.children);
        if (hit) return hit;
      }
      return undefined;
    };
    find(all);
    if (!target) return [];
    const ids: number[] = [target.id];
    const collect = (n: CategoryNode): void => {
      for (const c of n.children) {
        ids.push(c.id);
        collect(c);
      }
    };
    collect(target);
    return ids;
  }

  /** همهٔ دسته‌های «برگ» (بدون فرزند) باسکول — از درخت کش‌شده؛ برای
   *  نماینده‌یابی کلید v2 → دستهٔ ذخیره‌شدنی باسکول (۲۶-۱۱) */
  async getLeafIdSet(): Promise<Set<number>> {
    const all = await this.getAllCategories(); // کش‌شده
    const leaves = new Set<number>();
    const walk = (nodes: CategoryNode[]): void => {
      for (const n of nodes) {
        if (!n.children.length) leaves.add(n.id);
        else walk(n.children);
      }
    };
    walk(all);
    return leaves;
  }

  /**
   * نمایندهٔ باسکولِ یک کلید v2 (۲۶-۱۱ — دستهٔ عمومی آیمچ صحنه / باسکول
   * پشت صحنه): فرانت انتخاب‌گرش درخت v2 را نشان می‌دهد و کلید v2 می‌فرستد؛
   * اینجا به یک id باسکولِ «برگ» ترجمه می‌شود تا رکوردها مثل قبل ذخیره
   * شوند (اولین برگِ نگاشت‌شده؛ نبود برگ → اولین id). null = نامعتبر.
   */
  async representativeBuskolId(v2Key: string): Promise<number | null> {
    if (!isTaxonomyKey(v2Key)) return null;
    const ids = buskolIdsForKey(v2Key) ?? [];
    if (ids.length === 0) return null;
    const leaves = await this.getLeafIdSet();
    return ids.find((id) => leaves.has(id)) ?? ids[0];
  }

  /**
   * نقشه نام دسته‌ها — برای join هنگام خواندن آگهی/درخواست
   * (denorm حذف شده؛ نام همیشه از همین کش تازه می‌آید).
   */
  async getNameMap(): Promise<Map<number, CategoryNode>> {
    const all = await this.getAllCategories(); // کش‌شده
    const map = new Map<number, CategoryNode>();
    const walk = (nodes: CategoryNode[]): void => {
      for (const n of nodes) {
        map.set(n.id, n);
        walk(n.children);
      }
    };
    walk(all);
    return map;
  }

  /**
   * id دسته‌هایی که نامشان عبارت جستجو را دارد — جایگزین جستجوی ستون denorm؛
   * از درخت کش‌شده، بدون کوئری اضافه.
   * (۳۱-۱۲) توکنی شد: عبارت با نرمال‌سازی فارسی به توکن‌های معنادار شکسته
   * می‌شود و دسته‌ای می‌خورد که نامش «هر» توکن را دارد — «قیمت کابل» حالا
   * دستهٔ «کابل» را می‌گیرد (قبلاً عبارت-کامل هیچ‌وقت نمی‌خورد).
   */
  searchCategoryIds(q: string): Promise<number[]> {
    return this.searchCategoryIdsByTokens(tokenizeSearch(q), q);
  }

  /**
   * (۳۱-۱۲) جستجوی دسته با توکن‌های از پیش ساخته — خروجی بر اساس تعداد
   * توکن‌های خورده مرتب می‌شود (دسته‌ای که ۲ واژه از پرس‌وجو را دارد بالاتر
   * از دسته‌ای که ۱ واژه دارد) و سقف ۸۰ id می‌گیرد تا OR مونگو سبز بماند.
   * tokens خالی → فالبک عبارت خام.
   */
  async searchCategoryIdsByTokens(tokens: string[], raw?: string): Promise<number[]> {
    const map = await this.getNameMap();
    const hits: Array<{ id: number; score: number }> = [];
    for (const node of map.values()) {
      const name = normalizeFa(node.category_name);
      if (!name) continue;
      let score = 0;
      for (const t of tokens) {
        if (name.includes(t)) score++;
      }
      if (score > 0) hits.push({ id: node.id, score });
    }
    if (hits.length === 0 && raw) {
      // توکنی نخورد — عبارت خام را مثل قبل امتحان کن (تطابق دقیق قدیمی)
      const needle = raw.trim();
      if (needle) {
        for (const node of map.values()) {
          if (node.category_name.includes(needle)) hits.push({ id: node.id, score: 1 });
        }
      }
    }
    return hits
      .sort((a, b) => b.score - a.score)
      .slice(0, 80)
      .map((h) => h.id);
  }

  private toDto(c: {
    id: number;
    categoryName: string;
    slug: string;
    unit: string;
    min: number;
    example: string | null;
    parentId: number | null;
    score: number;
  }): Omit<CategoryNode, 'children'> {
    return {
      id: c.id,
      category_name: c.categoryName,
      slug: c.slug,
      unit: c.unit,
      min: c.min,
      example: c.example ?? null,
      parent_id: c.parentId ?? null,
      score: c.score,
    };
  }
}
