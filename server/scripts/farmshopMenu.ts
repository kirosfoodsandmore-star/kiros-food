// The KIROS Foods menu, from the owner's "Kiros Foods Selling Price List" (Dec 2026). Its section headings are the
// categories; the salad bar's sub-sections (base, fillers, cravings, proteins, dressings) are the build-your-own
// option groups, each priced per portion. Used by `npm run seed` (fresh database) and `npm run seed:farmshop`
// (adds it to an existing one). The live menu was brought in line with the same list by scripts/apply-price-list.ts.
//
// Items the price list marks "TBC" (price to be confirmed) are created hidden with a ₦0 placeholder, so nothing
// unpriced reaches customers: set the price in Admin → Menus and switch them on once confirmed.
import { MenuRepository } from "../modules/menu/repositories/menu.repository";

const K = (naira: number) => naira * 100;

export interface GroupSpec {
  name: string;
  minSelect: number;
  maxSelect: number;
  helpText: string | null;
  options: Array<[string, number]>;
}

const CRAVINGS: Array<[string, number]> = [
  ["Quinoa", K(3860)], ["Green olives", K(1600)], ["Black olives", K(1690)], ["Red grapes", K(820)], ["Pomegranate", K(1300)],
  ["Parmesan cheese", K(4620)], ["Macaroni", K(550)], ["Avocado", K(860)], ["Rocket", K(900)],
];

const DRESSINGS: Array<[string, number]> = [
  ["Lime vinaigrette", K(3800)], ["Cilantro vinaigrette", K(3500)], ["Garlic cider vinaigrette", K(4200)],
  ["Balsamic vinaigrette", K(5900)], ["House dressing", K(3400)], ["KIROS special dressing", K(3400)],
];

/** The two build-your-own salads share Base, Fillings and Dressing. The plain salad takes 2 cravings; the protein salad takes 4 cravings and one protein. */
const PROTEIN_SALAD_CRAVINGS = "Cravings (protein salad)";
const PROTEIN_GROUP = "Protein";
const EXTRA_DRESSING = "Extra Dressing";

// Build-your-own salad: Base → Fillings → Cravings → Dressing → Protein (the order the customer sees them). Every pick is charged per portion.
const SALAD_GROUPS: GroupSpec[] = [
  { name: "Base", minSelect: 1, maxSelect: 1, helpText: null, options: [["White cabbage", K(670)], ["Lettuce", K(860)], ["Kale", K(860)]] },
  {
    name: "Fillings",
    minSelect: 1,
    maxSelect: 10,
    helpText: null,
    options: [
      ["Purple cabbage", K(710)], ["Cucumber", K(350)], ["Carrot", K(500)], ["Beetroot", K(500)], ["Chickpeas", K(2750)],
      ["Pickled onions", K(680)], ["Bell peppers", K(480)], ["Tomatoes", K(350)], ["Cauliflower", K(620)], ["Apple", K(610)],
      ["Coconut shavings", K(780)], ["Kidney beans", K(1230)], ["Sesame seeds", K(260)], ["Almond nuts", K(550)], ["Hazelnuts", K(2100)],
      ["Cashew nuts", K(1300)], ["Egg", K(550)], ["Green lentils", K(2200)],
    ],
  },
  { name: "Cravings", minSelect: 2, maxSelect: 2, helpText: null, options: CRAVINGS },
  // Same cravings as above, but the protein salad takes four. A group owns its options, so this is a second copy.
  { name: PROTEIN_SALAD_CRAVINGS, minSelect: 4, maxSelect: 4, helpText: "Pick four cravings with your protein.", options: CRAVINGS },
  { name: "Dressing", minSelect: 1, maxSelect: 1, helpText: null, options: DRESSINGS },
  { name: PROTEIN_GROUP, minSelect: 1, maxSelect: 1, helpText: "Choose one protein.", options: [["Chicken", K(2500)], ["Gizzard", K(2500)], ["Shrimp", K(5500)]] },
  // A second cup of dressing, on build-your-own and signature salads alike.
  { name: EXTRA_DRESSING, minSelect: 0, maxSelect: 1, helpText: null, options: DRESSINGS },
];

const SIZE_GROUPS: GroupSpec[] = [
  { name: "Parfait size", minSelect: 1, maxSelect: 1, helpText: null, options: [["Medium (350 ml)", 0], ["Big (500 ml)", K(3000)]] },
  { name: "Chia Size", minSelect: 1, maxSelect: 1, helpText: null, options: [["Medium (350 ml)", 0], ["Big (500 ml)", K(3000)]] },
  { name: "Granola size", minSelect: 1, maxSelect: 1, helpText: null, options: [["1 kg", 0], ["2 kg", K(10000)]] },
  // Prices to be confirmed: the item carrying it is hidden until they are.
  { name: "Grilled Proteins", minSelect: 1, maxSelect: 1, helpText: null, options: [["Chicken", 0], ["Fish", 0]] },
];

export interface ItemSpec {
  name: string;
  price: number;
  description: string;
  featured?: boolean;
  /** False keeps it off the storefront until its price is confirmed. */
  active?: boolean;
  groups?: string[];
}

export interface CategorySpec {
  name: string;
  description: string | null;
  /** Categories (by name) the items here recommend under "Goes well with". Left out = the default suggestions. */
  goesWith?: string[];
  items: ItemSpec[];
}

/** Salads and wraps pair with a drink, not with each other. */
const DRINKS = ["Smoothies", "Juices"];

const TBC = { price: 0, active: false } as const;

export const CATEGORIES: CategorySpec[] = [
  {
    name: "Salad bar — build your own",
    description: "Pick a base, up to 10 fillings, 2 cravings and a dressing, each priced per portion. Want protein? Go for the protein salad: 4 cravings and your choice of protein.",
    goesWith: DRINKS,
    items: [
      {
        name: "Build Your Salad",
        price: 0,
        description: "Your salad, your way: one base, up to 10 fillings, 2 cravings and your choice of dressing. You pay for each portion you pick.",
        featured: true,
        groups: ["Base", "Fillings", "Cravings", "Dressing", EXTRA_DRESSING],
      },
      {
        name: "Build Your Protein Salad",
        price: 0,
        description: "Your salad with protein: one base, up to 10 fillings, 4 cravings, your choice of dressing and one protein (chicken, gizzard or shrimp). You pay for each portion you pick.",
        groups: ["Base", "Fillings", PROTEIN_SALAD_CRAVINGS, "Dressing", PROTEIN_GROUP, EXTRA_DRESSING],
      },
    ],
  },
  {
    name: "Grilled proteins",
    description: null,
    items: [{ name: "Grilled Protein", ...TBC, description: "Grilled chicken or fish.", groups: ["Grilled Proteins"] }],
  },
  {
    name: "Kiros signature salads",
    description: "Our favourite combinations, ready to order.",
    goesWith: DRINKS,
    items: [
      { name: "Garden salad", price: K(14500), description: "Dressed with lime vinaigrette.", featured: true, groups: [EXTRA_DRESSING] },
      { name: "Purple rain salad", price: K(11200), description: "Dressed with cilantro vinaigrette.", groups: [EXTRA_DRESSING] },
      { name: "Kale crunch", price: K(11900), description: "Dressed with garlic cider vinaigrette.", groups: [EXTRA_DRESSING] },
      { name: "Chunky greek salad", price: K(21300), description: "Dressed with balsamic vinaigrette.", groups: [EXTRA_DRESSING] },
      { name: "Chicken salad", price: K(11000), description: "With chicken, dressed with house dressing.", featured: true, groups: [EXTRA_DRESSING] },
      { name: "Avocado chicken salad", price: K(12500), description: "With chicken and avocado, dressed with KIROS special dressing.", groups: [EXTRA_DRESSING] },
    ],
  },
  {
    name: "Wraps & sandwiches",
    description: null,
    goesWith: DRINKS,
    items: [
      { name: "Beef Wrap", price: K(9800), description: "Beef protein wrap." },
      { name: "Chicken wrap", price: K(9800), description: "Chicken protein wrap.", featured: true },
      { name: "Exclusive chicken sandwich", ...TBC, description: "Chicken, salami, cheese, lettuce, tomatoes, onion and pepperoni." },
    ],
  },
  {
    name: "Smoothies",
    description: null,
    items: [
      { name: "Epic", price: K(8700), description: "Spinach, banana, honey and moringa." },
      { name: "Very Berry", price: K(9900), description: "Strawberry, banana, blueberry, grape, coconut milk and honey.", featured: true },
      { name: "Bandate", price: K(7800), description: "Smoothie." },
      { name: "Blue Ray", price: K(8600), description: "Blueberry, strawberry, banana, Greek yoghurt, sesame seed and honey." },
      { name: "Protein Boost", price: K(15400), description: "Protein smoothie." },
      { name: "Protein Shake", price: K(15200), description: "Protein smoothie." },
    ],
  },
  {
    name: "Parfait & chia pudding",
    description: null,
    items: [
      { name: "Parfait", price: K(6500), description: "Greek yoghurt, granola, almond nuts, cashew nut, coconut, raisin and fresh fruit: blueberry, kiwi, strawberry, grapes and apple.", groups: ["Parfait size"] },
      { name: "Chia pudding", price: K(7500), description: "Chia seed, yoghurt, fruit puree, honey, almond nuts, strawberry, grape, blueberry and coconut milk.", groups: ["Chia Size"] },
    ],
  },
  {
    name: "Fresh fruit slush",
    description: null,
    items: [{ name: "Fresh Fruit Slush", ...TBC, description: "Fresh fruit slush." }],
  },
  {
    name: "Juices",
    description: "Pressed fresh.",
    items: [
      { name: "Orange juice", price: K(6000), description: "Freshly pressed orange." },
      { name: "Refuel", price: K(6000), description: "Pineapple, cucumber and beetroot." },
      { name: "My Skin", price: K(6000), description: "Carrot, pineapple, ginger, turmeric and orange.", featured: true },
      { name: "Imperial", price: K(6000), description: "Sweet melon, pineapple, watermelon and beetroot." },
      { name: "Vitamin See", price: K(6000), description: "Pineapple, sweet melon, yellow bell pepper and ginger." },
      { name: "Immune Hero", price: K(6000), description: "Pineapple, orange, cucumber, lime, ginger and lemongrass." },
      { name: "Sea Breeze", price: K(6000), description: "Carrot, coconut, clove, ginger and date." },
      { name: "Mixed Juice", price: K(6500), description: "Pineapple, orange, watermelon, carrot and ginger." },
      { name: "Pineapple juice", price: K(6500), description: "Freshly pressed pineapple." },
      { name: "Watermelon juice", price: K(6000), description: "Freshly pressed watermelon." },
    ],
  },
  {
    name: "Detox",
    description: null,
    items: ["Polo", "Cleanser", "Tummy Blast"].map((name) => ({ name, price: K(6000), description: "Detox juice." })),
  },
  {
    name: "Shots",
    description: null,
    items: [
      ...["Healer", "Pincu", "Greenland"].map((name) => ({ name, price: K(2000), description: "Wellness shot." })),
      ...["Bloody Boost", "Ranger", "Baby Girl"].map((name) => ({ name, price: K(2000), description: "Glowing skin shot." })),
    ],
  },
  {
    name: "Granola",
    description: null,
    items: [{ name: "Granola", price: K(10000), description: "Kiros granola.", groups: ["Granola size"] }],
  },
];

const ALL_GROUPS: GroupSpec[] = [...SALAD_GROUPS, ...SIZE_GROUPS];

export const FARMSHOP_MENU_DESCRIPTION = "Build-your-own and signature salads, wraps, smoothies, parfait and chia pudding, juices, detox, shots and granola.";

/** What customers see. Databases seeded earlier call it "FarmShop Menu"; the seed script still recognises that name. */
export const FARMSHOP_MENU_NAME = "Kiros Menu";
export const LEGACY_FARMSHOP_MENU_NAME = "FarmShop Menu";

/** Creates the FarmShop menu (categories, option groups, items) for an organization and returns the menu id. */
export async function installFarmshopMenu(organizationId: string, sortOrder = 0): Promise<{ menuId: string; itemCount: number; hiddenItems: string[] }> {
  const menus = MenuRepository.Instance;
  const menu = await menus.createMenu({
    organizationId,
    name: FARMSHOP_MENU_NAME,
    description: FARMSHOP_MENU_DESCRIPTION,
    imageUrl: null,
    imagePublicId: null,
    sortOrder,
    isActive: true,
  });

  const groupIds: Record<string, string> = {};
  const groups = ALL_GROUPS;
  for (let gi = 0; gi < groups.length; gi++) {
    const spec = groups[gi];
    const g = await menus.createGroup({ organizationId, name: spec.name, helpText: spec.helpText, minSelect: spec.minSelect, maxSelect: spec.maxSelect, sortOrder: gi });
    for (let i = 0; i < spec.options.length; i++) {
      await menus.createOption({ organizationId, groupId: g.id, name: spec.options[i][0], priceDelta: spec.options[i][1], isActive: true, sortOrder: i });
    }
    groupIds[spec.name] = g.id;
  }

  let itemCount = 0;
  const hiddenItems: string[] = [];
  const categoryIds: Record<string, string> = {};
  const goesWith: Array<{ itemId: string; categories: string[] }> = [];
  for (let ci = 0; ci < CATEGORIES.length; ci++) {
    const c = CATEGORIES[ci];
    const category = await menus.createCategory({ organizationId, menuId: menu.id, name: c.name, description: c.description, imageUrl: null, imagePublicId: null, sortOrder: ci });
    categoryIds[c.name] = category.id;
    for (let ii = 0; ii < c.items.length; ii++) {
      const it = c.items[ii];
      const active = it.active ?? true;
      const created = await menus.createItem({
        organizationId,
        categoryId: category.id,
        name: it.name,
        description: it.description,
        basePrice: it.price,
        imageUrl: null,
        imagePublicId: null,
        photos: [],
        isFeatured: Boolean(it.featured),
        pairsWithCategoryIds: [],
        isActive: active,
        sortOrder: ii,
      });
      if (it.groups?.length) await menus.setItemGroups(created.id, it.groups.map((n) => groupIds[n]));
      if (c.goesWith?.length) goesWith.push({ itemId: created.id, categories: c.goesWith });
      itemCount++;
      if (!active) hiddenItems.push(it.name);
    }
  }
  // "Goes well with" names categories, which only all exist once the loop above has made them.
  for (const g of goesWith) await menus.updateItem(organizationId, g.itemId, { pairsWithCategoryIds: g.categories.map((n) => categoryIds[n]).filter(Boolean) });
  return { menuId: menu.id, itemCount, hiddenItems };
}
