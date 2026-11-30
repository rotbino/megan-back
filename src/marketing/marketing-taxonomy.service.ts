import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.module';

/**
 * تاکسونومی پنل بازاریابی — درخت Category (id عددی باسکول) + زوج‌های (دسته، کاربر)
 * از روی Product. الگوی همین ابزارها در reports.service ایمپورتر است؛ اینجا
 * کپی مستقل با کش خود (پنل بازاریابی نمی‌خواهد به ماژول ایمپورتر وابسته شود) —
 * دامنهٔ دید کارشناس فروش و گزارش‌های دسته‌ای پنل بازاریابی از همین می‌آید.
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
  /** کاربران فعالِ غیرخطاخورده (هم‌ارز فیلتر استخر سرنخ) — شمارش‌ها روی این */
  active: Set<string>;
  /** شمار کاربر یکتای زیردرخت هر گره (فعال) — کلیدی برای انتخاب‌گر دسته */
  usersByNode: Map<number, number>;
  /** شمار آگهی زیردرخت هر گره */
  adsSubByNode: Map<number, number>;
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
export class MarketingTaxonomyService {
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
    const [adsAgg, pairsAgg, activeAgg] = await Promise.all([
      this.run<{ _id?: number | null; n?: number }>('Product', [
        { $group: { _id: '$sub_category_id', n: { $sum: 1 } } },
      ]),
      this.run<PairRow>('Product', [
        { $match: { sub_category_id: { $ne: null } } },
        { $group: { _id: { c: '$sub_category_id', u: '$user_id' } } },
        { $project: { c: '$_id.c', u: '$_id.u' } },
      ]),
      this.run<{ _id?: unknown }>('User', [
        { $match: { is_active: true, failed_import: { $ne: true } } },
        // فقط _id — پاسخ سبک می‌ماند (اولین باتچ سقف ۱۶مگابایت دارد؛ رها‌کردن فیلدها پهن‌وار آن را می‌شکند)
        { $project: { _id: 1 } },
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

    /* کاربران فعال — شمارش‌ها باید هم‌ارز استخر سرنخ باشند (is_active + !failed_import) */
    const active = new Set<string>();
    for (const r of activeAgg) {
      const h = toId(r._id);
      if (h) active.add(h);
    }

    /* شمار کاربر یکتای زیردرخت هر گره:
       هر کاربر با آگهی در دسته‌ای، همه‌ٔ اجدادِ همان دسته را یک‌بار می‌شمارد
       (بدون دو-بار شمردن کاربرانی که در چند شاخهٔ انتخابی‌اند). */
    const usersByNode = new Map<number, number>();
    const userCats = new Map<string, number[]>();
    for (const p of pairs) {
      if (!active.has(p.u)) continue;
      const arr = userCats.get(p.u);
      if (arr) arr.push(p.c);
      else userCats.set(p.u, [p.c]);
    }
    for (const cats of userCats.values()) {
      const marked = new Set<number>();
      for (const c of cats) {
        let cur: number | null | undefined = c;
        while (cur != null && !marked.has(cur)) {
          marked.add(cur);
          cur = tree.byId.get(cur)?.parentId ?? null;
        }
      }
      for (const n of marked) usersByNode.set(n, (usersByNode.get(n) ?? 0) + 1);
    }

    /* شمار آگهی زیردرخت هر گره — از برگ به ریشه جمع */
    const adsSubByNode = new Map<number, number>();
    const accumulate = (id: number): number => {
      let sum = adsByCat.get(id) ?? 0;
      for (const k of tree.childrenOf.get(id) ?? []) sum += accumulate(k);
      adsSubByNode.set(id, sum);
      return sum;
    };
    for (const r of tree.rootIds) accumulate(r);

    this.rawCache = { at: Date.now(), raw: { pairs, adsByCat, active, usersByNode, adsSubByNode } };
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

  /** idهای کاربرانی که آگهی در زیردرخت مجموع scope دارند — دامنهٔ دید کارشناس فروش */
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
   * شمارش کاربران جدا در counts() می‌آید تا لود درخت سبک بماند.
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

  /** شمارش‌های انتخاب‌گر: کاربر و آگهی هر گره (زیردرخت) — سنگین، کش ۲ دقیقه */
  async counts(): Promise<{ nodes: { id: number; users: number; ads: number }[]; total: { users: number; ads: number } }> {
    const tree = await this.tree();
    const { usersByNode, adsSubByNode, pairs, active } = await this.raw();
    const nodes: { id: number; users: number; ads: number }[] = [];
    for (const id of tree.byId.keys()) {
      nodes.push({ id, users: usersByNode.get(id) ?? 0, ads: adsSubByNode.get(id) ?? 0 });
    }
    // مجموع کل = اجتماع کاربران فعالِ دارای آگهی (هم‌ارز استخر سرنخ مدیر)
    const pairUsers = new Set<string>();
    for (const p of pairs) pairUsers.add(p.u);
    let totalUsers = 0;
    for (const u of pairUsers) if (active.has(u)) totalUsers++;
    let totalAds = 0;
    for (const r of tree.rootIds) totalAds += adsSubByNode.get(r) ?? 0;
    return { nodes, total: { users: totalUsers, ads: totalAds } };
  }

  /** مجموع دقیق کاربران/آگهی‌های دامنهٔ انتخابی (اجتماع زیردرخت‌ها — بدون دو-شمارش) */
  async scopeSize(categoryIds: number[]): Promise<{ users: number; ads: number; nodes: number }> {
    const subtree = new Set<number>();
    for (const c of categoryIds) for (const id of await this.subtreeIds(c)) subtree.add(id);
    const { pairs, adsByCat, active } = await this.raw();
    const users = new Set<string>();
    for (const p of pairs) if (subtree.has(p.c) && active.has(p.u)) users.add(p.u);
    let ads = 0;
    for (const c of subtree) ads += adsByCat.get(c) ?? 0;
    return { users: users.size, ads, nodes: subtree.size };
  }

  /** شمار دامنهٔ هر کارشناس فروش (اجتماع زیردرخت دسته‌هایش) — برای کارت‌های مدیریت */
  async scopeSizes(list: { id: string; categoryIds: number[] }[]): Promise<Map<string, { users: number; ads: number }>> {
    const out = new Map<string, { users: number; ads: number }>();
    if (!list.length) return out;
    const subtrees = new Map<string, Set<number>>();
    for (const s of list) {
      const st = new Set<number>();
      for (const c of s.categoryIds) for (const id of await this.subtreeIds(c)) st.add(id);
      subtrees.set(s.id, st);
    }
    const { pairs, adsByCat, active } = await this.raw();
    const usersBy = new Map<string, Set<string>>();
    for (const sid of subtrees.keys()) usersBy.set(sid, new Set<string>());
    for (const p of pairs) {
      if (!active.has(p.u)) continue;
      for (const [sid, st] of subtrees) if (st.has(p.c)) usersBy.get(sid)!.add(p.u);
    }
    for (const [sid, st] of subtrees) {
      let ads = 0;
      for (const c of st) ads += adsByCat.get(c) ?? 0;
      out.set(sid, { users: usersBy.get(sid)!.size, ads });
    }
    return out;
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
