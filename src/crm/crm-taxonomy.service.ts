import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';

/**
 * تاکسونومی CRM — درخت Category (id عددی باسکول) + زوج‌های (دسته، کاربر)
 * از روی Product. الگوی همین ابزارها در reports.service ایمپورتر است؛ اینجا
 * کپی مستقل با کش خود (CRM نمی‌خواهد به ماژول ایمپورتر وابسته شود) —
 * دامنهٔ دید پشتیبان و گزارش‌های دسته‌ای CRM از همین می‌آید.
 */

const TTL_MS = 2 * 60_000;

export interface CatNode {
  id: number;
  parentId: number | null;
  name: string;
}

export interface CatTree {
  byId: Map<number, CatNode>;
  childrenOf: Map<number, number[]>;
  rootIds: number[];
}

interface PairRow {
  c?: number | null;
  u?: unknown;
}

export interface CatRaw {
  /** (دسته، کاربر‌هگز) یکتا — کل رابطهٔ کاربر↔دسته از روی آگهی‌ها */
  pairs: { c: number; u: string }[];
  adsByCat: Map<number, number>;
}

/** ObjectId در EJSON به شکل {$oid} می‌آید — رشتهٔ یکتای قابل‌لینک */
const toId = (v: unknown): string | null => {
  if (v == null) return null;
  if (typeof v === 'string') return /^[0-9a-f]{24}$/i.test(v) ? v : null;
  if (typeof v === 'object') {
    const oid = (v as { $oid?: unknown }).$oid;
    if (typeof oid === 'string') return oid;
  }
  const hex = String(v);
  return /^[0-9a-f]{24}$/i.test(hex) ? hex : null;
};

@Injectable()
export class CrmTaxonomyService {
  constructor(private readonly prisma: PrismaService) {}

  private treeCache: { at: number; tree: CatTree } | null = null;
  private rawCache: { at: number; raw: CatRaw } | null = null;

  private async run<T>(collection: string, pipeline: Record<string, unknown>[]): Promise<T[]> {
    const res = (await this.prisma.$runCommandRaw({
      aggregate: collection,
      pipeline: pipeline as unknown as Prisma.InputJsonObject[],
      cursor: { batchSize: 200_000 },
    })) as unknown as { cursor?: { firstBatch?: T[] } };
    return res?.cursor?.firstBatch ?? [];
  }

  async tree(): Promise<CatTree> {
    if (this.treeCache && Date.now() - this.treeCache.at < 10 * 60_000) return this.treeCache.tree;
    const rows = await this.run<{ _id?: number; parent_id?: number | null; category_name?: string }>('Category', [
      { $project: { parent_id: 1, category_name: 1 } },
    ]);
    const byId = new Map<number, CatNode>();
    for (const r of rows)
      byId.set(Number(r._id), {
        id: Number(r._id),
        parentId: r.parent_id ?? null,
        name: String(r.category_name ?? '؟'),
      });
    const childrenOf = new Map<number, number[]>();
    const rootIds: number[] = [];
    for (const node of byId.values()) {
      if (node.parentId == null || !byId.has(node.parentId)) rootIds.push(node.id);
      else {
        const arr = childrenOf.get(node.parentId) ?? [];
        arr.push(node.id);
        childrenOf.set(node.parentId, arr);
      }
    }
    this.treeCache = { at: Date.now(), tree: { byId, childrenOf, rootIds } };
    return this.treeCache.tree;
  }

  async raw(): Promise<CatRaw> {
    if (this.rawCache && Date.now() - this.rawCache.at < TTL_MS) return this.rawCache.raw;
    const [adsAgg, pairsAgg] = await Promise.all([
      this.run<{ _id?: number | null; n?: number }>('Product', [
        { $group: { _id: '$sub_category_id', n: { $sum: 1 } } },
      ]),
      this.run<PairRow>('Product', [
        { $match: { sub_category_id: { $ne: null } } },
        { $group: { _id: { c: '$sub_category_id', u: '$user_id' } } },
        { $project: { c: '$_id.c', u: '$_id.u' } },
      ]),
    ]);
    const tree = await this.tree();
    const adsByCat = new Map<number, number>();
    for (const r of adsAgg) {
      const n = Number(r.n ?? 0);
      if (r._id == null || !tree.byId.has(Number(r._id))) continue;
      adsByCat.set(Number(r._id), n);
    }
    /* نرمال‌سازی user_id به هگز — رشته/ObjectId مخلوط ذخیره شده‌اند */
    const seen = new Set<string>();
    const pairs: { c: number; u: string }[] = [];
    for (const r of pairsAgg) {
      const c = Number(r.c);
      const u = toId(r.u);
      if (!tree.byId.has(c) || !u) continue;
      const key = `${c}|${u}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({ c, u });
    }
    this.rawCache = { at: Date.now(), raw: { pairs, adsByCat } };
    return this.rawCache.raw;
  }

  /** زیردرخت کامل یک گره (خودش + نوادگان) */
  subtreeIds(rootId: number): Promise<number[]> {
    return this.tree().then((tree) => {
      const out: number[] = [];
      const stack = [rootId];
      while (stack.length) {
        const id = stack.pop() as number;
        out.push(id);
        for (const c of tree.childrenOf.get(id) ?? []) stack.push(c);
      }
      return out;
    });
  }

  /** idهای کاربرانی که آگهی در زیردرخت مجموع scope دارند — دامنهٔ دید پشتیبان */
  async userIdsForScope(categoryIds: number[]): Promise<{ userIds: Set<string>; subtree: Set<number> }> {
    const subtree = new Set<number>();
    for (const c of categoryIds) for (const id of await this.subtreeIds(c)) subtree.add(id);
    const { pairs } = await this.raw();
    const userIds = new Set<string>();
    for (const p of pairs) if (subtree.has(p.c)) userIds.add(p.u);
    return { userIds, subtree };
  }

  /**
   * درخت انتخاب‌گر دسته — فقط از Category (سریع؛ بی‌نیاز از تجمیع سنگین آگهی‌ها).
   * دو سطح اول + راهی برای دریل عمیق‌تر: children همهٔ گره‌ها در tree موجود است؛
   * اینجا برای payload سبک، سطح دو کافی است (انتخاب «زیرگروه» مالک).
   */
  async pickerTree(): Promise<{ id: number; name: string; children: { id: number; name: string; children?: { id: number; name: string }[] }[] }[]> {
    const tree = await this.tree();
    const build = (id: number) => {
      const childIds = tree.childrenOf.get(id) ?? [];
      return {
        id,
        name: tree.byId.get(id)?.name ?? '؟',
        children: childIds.map((c) => ({
          id: c,
          name: tree.byId.get(c)?.name ?? '؟',
          children: (tree.childrenOf.get(c) ?? []).slice(0, 60).map((g) => ({ id: g, name: tree.byId.get(g)?.name ?? '؟' })),
        })),
      };
    };
    return tree.rootIds.map(build);
  }

  /** نام مسیر دسته برای نمایش (ریشه → … → گره) */
  async pathOf(categoryId: number): Promise<string[]> {
    const tree = await this.tree();
    const out: string[] = [];
    let cur = tree.byId.get(categoryId);
    while (cur) {
      out.unshift(cur.name);
      cur = cur.parentId == null ? undefined : tree.byId.get(cur.parentId);
    }
    return out;
  }
}
