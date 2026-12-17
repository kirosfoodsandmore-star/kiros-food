// npx tsx scripts/apply-price-list.ts          → DRY RUN: prints every change, writes nothing.
// npx tsx scripts/apply-price-list.ts --apply  → makes the changes in one transaction (all or nothing).
//
// One-off: brings the live menu in line with "Kiros Foods Selling Price List" (Dec 2026). Its section headings
// are the categories; the salad bar's sub-sections (base, fillers, cravings, proteins, dressings) are the
// build-your-own option groups, now priced per portion.
//
// Matches the owner's live names (they rename things in admin), so it is safe to run twice: a second run
// finds nothing to change. Nothing is deleted except categories this leaves empty. Items and options
// that are not on the price list are hidden, not removed, so the owner can switch them back on in admin.
// "TBC" items keep their current price and visibility.
//
//   SEED_SLUG=<slug>   restaurant to update (default: kiros)
import "reflect-metadata";
import { AppDataSource } from "../infrastructure/database/dataSource";
import { inTransaction, updateReturning, type Tx } from "../infrastructure/database/transaction";
import { MenuRepository } from "../modules/menu/repositories/menu.repository";
import { OrganizationRepository } from "../modules/organization/repositories/organization.repository";

const APPLY = process.argv.includes("--apply");
const K = (naira: number) => naira * 100;
const norm = (s: string) => s.trim().toLowerCase();
class DryRunRollback extends Error {}

/** A name, or [live names it may have now..., name it should have]. */
type Names = string | string[];
const names = (n: Names) => (Array.isArray(n) ? n : [n]);
const target = (n: Names) => names(n)[names(n).length - 1];

interface ItemSpec {
  name: Names;
  /** Undefined = price to be confirmed: leave the current price. */
  price?: number;
  /** True switches it on; undefined leaves visibility alone. */
  show?: boolean;
  description?: string;
  /** Option groups to attach (added to the ones it has). */
  addGroups?: string[];
}
interface CategorySpec {
  name: Names;
  items: ItemSpec[];
}

// In the price list's order. A category's live names come first, the price list's heading last.
const CATEGORIES: CategorySpec[] = [
  {
    name: ["Build your own salad", "Salad bar — build your own"],
    items: [
      // Every base, filler, craving, protein and dressing now has its own price per portion, so the salad itself costs nothing on top.
      { name: "Build Your Salad", price: 0 },
      { name: "Build Your Protein Salad", price: 0 },
    ],
  },
  { name: ["Grilled", "Grilled proteins"], items: [{ name: "Grilled Protein" }] },
  {
    name: ["Signature salads", "Kiros signature salads"],
    items: [
      { name: "Garden salad", price: K(14500), addGroups: ["Extra Dressing"] },
      { name: "Purple rain salad", price: K(11200), addGroups: ["Extra Dressing"] },
      { name: "Kale crunch", price: K(11900), addGroups: ["Extra Dressing"] },
      { name: "Chunky greek salad", price: K(21300), addGroups: ["Extra Dressing"] },
      { name: "Chicken salad", price: K(11000), addGroups: ["Extra Dressing"] },
      { name: "Avocado chicken salad", price: K(12500), addGroups: ["Extra Dressing"] },
    ],
  },
  {
    name: ["Shawarma, wraps & sandwiches", "Wraps & sandwiches"],
    items: [
      { name: "Beef Wrap", price: K(9800), show: true },
      { name: "Chicken wrap", price: K(9800), show: true },
      { name: ["Exclusive sandwich", "Exclusive chicken sandwich"] },
    ],
  },
  {
    name: "Smoothies",
    items: [
      { name: "Epic", price: K(8700) },
      { name: "Very Berry", price: K(9900) },
      { name: "Bandate", price: K(7800) },
      { name: "Blue Ray", price: K(8600) },
      { name: "Protein Boost", price: K(15400), show: true, description: "Protein smoothie." },
      { name: "Protein Shake", price: K(15200), show: true, description: "Protein smoothie." },
    ],
  },
  {
    name: ["Parfait", "Parfait & chia pudding"],
    items: [
      { name: "Parfait", price: K(6500) },
      { name: "Chia pudding", price: K(7500) },
    ],
  },
  { name: ["Fruit salads & splash", "Fresh fruit slush"], items: [{ name: "Fresh Fruit Slush" }] },
  {
    name: ["Juice blends", "Juices"],
    items: [
      { name: "Orange juice", price: K(6000) },
      { name: "Refuel", price: K(6000), show: true },
      { name: "My Skin", price: K(6000) },
      { name: "Imperial", price: K(6000) },
      { name: "Vitamin See", price: K(6000) },
      { name: "Immune Hero", price: K(6000), show: true },
      { name: ["Seabreeze", "Sea Breeze"], price: K(6000) },
      { name: "Mixed Juice", price: K(6500) },
      { name: "Pineapple juice", price: K(6500) },
      { name: "Watermelon juice", price: K(6000) },
    ],
  },
  {
    name: ["Detox juices", "Detox"],
    items: [
      { name: "Polo", price: K(6000) },
      { name: "Cleanser", price: K(6000) },
      { name: "Tummy Blast", price: K(6000) },
    ],
  },
  {
    name: ["Wellness shots", "Shots"],
    items: ["Healer", "Pincu", "Greenland", "Bloody Boost", "Ranger", "Baby Girl"].map((name) => ({ name, price: K(2000) })),
  },
  { name: "Granola", items: [{ name: "Granola", price: K(10000), show: true, description: "Kiros granola.", addGroups: ["Granola size"] }] },
];

/** Categories folded into another: their items move there and the emptied category is removed. */
const MERGE: Array<[from: string, into: string]> = [
  ["Fresh juices", "Juices"],
  ["Glowing skin shots", "Shots"],
  ["Overnight oats & chia pudding", "Parfait & chia pudding"],
];

interface GroupSpec {
  name: string;
  min?: number;
  max?: number;
  /** In display order. Options the group has that are not listed here are hidden. */
  options: Array<[Names, number]>;
}

const CRAVINGS: Array<[Names, number]> = [
  ["Quinoa", K(3860)], ["Green olives", K(1600)], ["Black olives", K(1690)], ["Red grapes", K(820)], ["Pomegranate", K(1300)],
  ["Parmesan cheese", K(4620)], ["Macaroni", K(550)], ["Avocado", K(860)], ["Rocket", K(900)],
];
const DRESSINGS: Array<[Names, number]> = [
  ["Lime vinaigrette", K(3800)], ["Cilantro vinaigrette", K(3500)], ["Garlic cider vinaigrette", K(4200)],
  ["Balsamic vinaigrette", K(5900)], ["House dressing", K(3400)], ["KIROS special dressing", K(3400)],
];

const GROUPS: GroupSpec[] = [
  { name: "Base", options: [["White cabbage", K(670)], ["Lettuce", K(860)], ["Kale", K(860)]] },
  {
    name: "Fillings",
    options: [
      ["Purple cabbage", K(710)], ["Cucumber", K(350)], ["Carrot", K(500)], ["Beetroot", K(500)], [["Chic peas", "Chickpeas"], K(2750)],
      ["Pickled onions", K(680)], ["Bell peppers", K(480)], ["Tomatoes", K(350)], ["Cauliflower", K(620)], ["Apple", K(610)],
      ["Coconut shavings", K(780)], ["Kidney beans", K(1230)], ["Sesame seeds", K(260)], ["Almond nuts", K(550)], [["Hazel nuts", "Hazelnuts"], K(2100)],
      ["Cashew nuts", K(1300)], ["Egg", K(550)], [["Green lentis", "Green lentils"], K(2200)],
    ],
  },
  { name: "Cravings", options: CRAVINGS },
  { name: "Cravings (protein salad)", options: CRAVINGS },
  { name: "Protein", options: [["Chicken", K(2500)], ["Gizzard", K(2500)], ["Shrimp", K(5500)]] },
  { name: "Dressing", options: DRESSINGS },
  { name: "Extra Dressing", options: DRESSINGS },
  { name: "Parfait size", min: 1, max: 1, options: [[["Medium (1 Litre)", "Medium (350 ml)"], 0], [["Big (500ml)", "Big (500 ml)"], K(3000)]] },
  { name: "Chia Size", min: 1, max: 1, options: [[["1 Litre", "Medium (350 ml)"], 0], [["500ml", "Big (500 ml)"], K(3000)]] },
  { name: "Granola size", min: 1, max: 1, options: [["1 kg", 0], ["2 kg", K(10000)]] },
];

/** Live items that are not on the price list, by category; hidden. Anything else unlisted is reported, not touched. */
const HIDE_ITEMS = [
  "Build Your Kiros Salad Variant",
  "Beef shawarma", "Chicken shawarma", "Mixed grill shawarma", "Fish Wrap",
  "Basic fruit salad", "Exotic fruit salad", "Fruit splash",
  "Overnight oat",
];

const money = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;

async function sync(tx: Tx, organizationId: string, menuId: string): Promise<number> {
  const menus = MenuRepository.Instance;
  let changes = 0;
  const did = (msg: string): void => {
    changes++;
    console.log(`  ${APPLY ? "✔" : "○"} ${msg}`);
  };

  // ── Option groups ─────────────────────────────────────────────────────────
  console.log("\nOption groups");
  const groupIds: Record<string, string> = {};
  for (let gi = 0; gi < GROUPS.length; gi++) {
    const spec = GROUPS[gi];
    let [group]: Array<{ id: string; min_select: number; max_select: number }> = await tx.query(
      `SELECT id, min_select, max_select FROM option_groups WHERE organization_id = $1 AND deleted_at IS NULL AND lower(name) = lower($2)`,
      [organizationId, spec.name]
    );
    if (!group) {
      const [{ last }] = await tx.query(`SELECT COALESCE(MAX(sort_order), -1)::int AS last FROM option_groups WHERE organization_id = $1 AND deleted_at IS NULL`, [organizationId]);
      const made = await menus.createGroup({ organizationId, name: spec.name, helpText: null, minSelect: spec.min ?? 0, maxSelect: spec.max ?? 1, sortOrder: last + 1 }, tx);
      group = { id: made.id, min_select: made.minSelect, max_select: made.maxSelect };
      did(`Created group "${spec.name}" (${made.minSelect}–${made.maxSelect})`);
    } else if ((spec.min !== undefined && spec.min !== group.min_select) || (spec.max !== undefined && spec.max !== group.max_select)) {
      await tx.query(`UPDATE option_groups SET min_select = $1, max_select = $2, updated_at = now() WHERE id = $3`, [spec.min ?? group.min_select, spec.max ?? group.max_select, group.id]);
      did(`"${spec.name}": pick ${group.min_select}–${group.max_select} → ${spec.min ?? group.min_select}–${spec.max ?? group.max_select}`);
    }
    groupIds[spec.name] = group.id;

    const options: Array<{ id: string; name: string; price_delta: string; is_active: boolean; sort_order: number }> = await tx.query(
      `SELECT id, name, price_delta, is_active, sort_order FROM options WHERE group_id = $1 AND deleted_at IS NULL ORDER BY sort_order, name`,
      [group.id]
    );
    const used = new Set<string>();
    for (let oi = 0; oi < spec.options.length; oi++) {
      const [n, price] = spec.options[oi];
      const want = target(n);
      const opt = options.find((o) => !used.has(o.id) && names(n).some((x) => norm(x) === norm(o.name)));
      if (!opt) {
        await menus.createOption({ organizationId, groupId: group.id, name: want, priceDelta: price, isActive: true, sortOrder: oi }, tx);
        did(`"${spec.name}": added "${want}" at ${money(price)}`);
        continue;
      }
      used.add(opt.id);
      const diffs: string[] = [];
      if (opt.name !== want) diffs.push(`renamed from "${opt.name}"`);
      if (Number(opt.price_delta) !== price) diffs.push(`${money(Number(opt.price_delta))} → ${money(price)}`);
      if (!opt.is_active) diffs.push("shown");
      if (diffs.length || opt.sort_order !== oi) {
        await tx.query(`UPDATE options SET name = $1, price_delta = $2, is_active = true, sort_order = $3, updated_at = now() WHERE id = $4`, [want, price, oi, opt.id]);
        if (diffs.length) did(`"${spec.name}" › "${want}": ${diffs.join(", ")}`);
      }
    }
    let next = spec.options.length;
    for (const o of options.filter((o) => !used.has(o.id))) {
      if (o.is_active || o.sort_order !== next) {
        await tx.query(`UPDATE options SET is_active = false, sort_order = $1, updated_at = now() WHERE id = $2`, [next, o.id]);
        if (o.is_active) did(`"${spec.name}" › "${o.name}": hidden (not on the price list)`);
      }
      next++;
    }
  }

  // ── Categories ────────────────────────────────────────────────────────────
  console.log("\nCategories");
  const liveCats: Array<{ id: string; name: string }> = await tx.query(`SELECT id, name FROM categories WHERE menu_id = $1 AND deleted_at IS NULL ORDER BY sort_order, name`, [menuId]);
  const findCat = (n: Names) => liveCats.find((c) => names(n).some((x) => norm(x) === norm(c.name)));
  const catIds: Record<string, string> = {};
  for (const spec of CATEGORIES) {
    const want = target(spec.name);
    let cat = findCat(spec.name);
    if (!cat) {
      const made = await menus.createCategory({ organizationId, menuId, name: want, description: null, imageUrl: null, imagePublicId: null, sortOrder: liveCats.length }, tx);
      cat = { id: made.id, name: want };
      liveCats.push(cat);
      did(`Created category "${want}"`);
    } else if (cat.name !== want) {
      await tx.query(`UPDATE categories SET name = $1, updated_at = now() WHERE id = $2`, [want, cat.id]);
      did(`Renamed category "${cat.name}" → "${want}"`);
      cat.name = want;
    }
    catIds[want] = cat.id;
  }

  for (const [from, into] of MERGE) {
    const src = liveCats.find((c) => norm(c.name) === norm(from));
    if (!src) continue;
    const moved = await updateReturning<{ name: string }>(
      tx,
      `UPDATE items SET category_id = $1, sort_order = sort_order + 1000, updated_at = now() WHERE category_id = $2 AND deleted_at IS NULL RETURNING name`,
      [catIds[into], src.id]
    );
    // "Goes well with" lists that pointed at the merged category now point at the one it joined.
    await tx.query(
      `UPDATE items SET pairs_with_category_ids = (SELECT COALESCE(array_agg(DISTINCT x), '{}') FROM unnest(array_replace(pairs_with_category_ids, $1::uuid, $2::uuid)) x), updated_at = now()
       WHERE organization_id = $3 AND $1::uuid = ANY(pairs_with_category_ids)`,
      [src.id, catIds[into], organizationId]
    );
    // Deleted items stay with their old category (soft-deleted along with it).
    await tx.query(`UPDATE categories SET deleted_at = now() WHERE id = $1`, [src.id]);
    did(`Moved ${moved.map((m) => `"${m.name}"`).join(", ") || "nothing"} from "${from}" into "${into}", then removed the empty "${from}"`);
  }

  const order = [...CATEGORIES.map((c) => catIds[target(c.name)]), ...liveCats.filter((c) => !Object.values(catIds).includes(c.id) && !MERGE.some(([f]) => norm(f) === norm(c.name))).map((c) => c.id)];
  const currentOrder: Array<{ id: string }> = await tx.query(`SELECT id FROM categories WHERE menu_id = $1 AND deleted_at IS NULL ORDER BY sort_order, name`, [menuId]);
  if (currentOrder.map((c) => c.id).join() !== order.join()) {
    await menus.reorder("categories", organizationId, order, tx);
    did(`Ordered categories as on the price list`);
  }

  // ── Items ─────────────────────────────────────────────────────────────────
  console.log("\nItems");
  const liveItems: Array<{ id: string; name: string; base_price: string; is_active: boolean; category_id: string; description: string | null }> = await tx.query(
    `SELECT i.id, i.name, i.base_price, i.is_active, i.category_id, i.description FROM items i JOIN categories c ON c.id = i.category_id
     WHERE c.menu_id = $1 AND i.deleted_at IS NULL AND c.deleted_at IS NULL`,
    [menuId]
  );
  const listed = new Set<string>();
  for (const spec of CATEGORIES) {
    const catName = target(spec.name);
    const categoryId = catIds[catName];
    for (let ii = 0; ii < spec.items.length; ii++) {
      const it = spec.items[ii];
      const want = target(it.name);
      let item = liveItems.find((i) => names(it.name).some((x) => norm(x) === norm(i.name)));
      if (!item) {
        const made = await menus.createItem(
          { organizationId, categoryId, name: want, description: it.description ?? null, basePrice: it.price ?? 0, imageUrl: null, imagePublicId: null, photos: [], isFeatured: false, pairsWithCategoryIds: [], isActive: true, sortOrder: ii },
          tx
        );
        item = { id: made.id, name: want, base_price: String(made.basePrice), is_active: true, category_id: categoryId, description: made.description };
        did(`Created "${want}" in "${catName}" at ${money(it.price ?? 0)}`);
      } else {
        const diffs: string[] = [];
        if (item.name !== want) diffs.push(`renamed from "${item.name}"`);
        if (it.price !== undefined && Number(item.base_price) !== it.price) diffs.push(`${money(Number(item.base_price))} → ${money(it.price)}`);
        if (it.show && !item.is_active) diffs.push("shown (was hidden)");
        if (item.category_id !== categoryId) diffs.push(`moved to "${catName}"`);
        await tx.query(`UPDATE items SET name = $1, base_price = $2, is_active = $3, category_id = $4, sort_order = $5, updated_at = now() WHERE id = $6`, [
          want,
          it.price ?? Number(item.base_price),
          it.show ? true : item.is_active,
          categoryId,
          ii,
          item.id,
        ]);
        if (diffs.length) did(`"${want}": ${diffs.join(", ")}`);
      }
      listed.add(item.id);
      for (const g of it.addGroups ?? []) {
        const gid = groupIds[g];
        const has = await tx.query(`SELECT 1 FROM item_option_groups WHERE item_id = $1 AND group_id = $2`, [item.id, gid]);
        if (has.length) continue;
        const [{ last }] = await tx.query(`SELECT COALESCE(MAX(sort_order), -1)::int AS last FROM item_option_groups WHERE item_id = $1`, [item.id]);
        await tx.query(`INSERT INTO item_option_groups (item_id, group_id, sort_order) VALUES ($1, $2, $3)`, [item.id, gid, last + 1]);
        did(`"${want}": added option group "${g}"`);
      }
    }
  }

  for (const item of liveItems.filter((i) => !listed.has(i.id))) {
    const hide = HIDE_ITEMS.some((n) => norm(n) === norm(item.name));
    if (hide && item.is_active) {
      await tx.query(`UPDATE items SET is_active = false, updated_at = now() WHERE id = $1`, [item.id]);
      did(`"${item.name}": hidden (not on the price list)`);
    } else if (!hide) {
      console.log(`  · "${item.name}" is not on the price list and was ${item.is_active ? "VISIBLE" : "already hidden"}: left alone`);
    }
  }

  if (changes > 0) console.log(`\n  · menu version → ${await menus.bumpVersion(menuId, tx)}`);
  return changes;
}

async function main(): Promise<void> {
  await AppDataSource.initialize();
  const slug = process.env.SEED_SLUG ?? "kiros";
  const org = await OrganizationRepository.Instance.findBySlug(slug);
  if (!org) throw new Error(`No restaurant with slug "${slug}".`);
  const all = await MenuRepository.Instance.listMenus(org.id);
  if (all.length !== 1) throw new Error(`Expected one menu for "${slug}", found ${all.length}.`);
  const menu = all[0];

  console.log(`${APPLY ? "APPLYING" : "DRY RUN (nothing is written)"} — price list → "${menu.name}" for "${slug}"`);
  let changes = 0;
  try {
    await inTransaction(async (tx) => {
      changes = await sync(tx, org.id, menu.id);
      if (!APPLY) throw new DryRunRollback();
    });
  } catch (err) {
    if (!(err instanceof DryRunRollback)) throw err;
  }
  console.log(changes === 0 ? "\nNothing to do: the menu already matches the price list." : `\n${changes} change(s) ${APPLY ? "applied." : "would be made. Re-run with --apply to make them."}`);
  await AppDataSource.destroy();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
