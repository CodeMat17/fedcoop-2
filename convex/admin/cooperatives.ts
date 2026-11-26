import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "../_generated/server";
import { requireAdmin, revalidate, slugify } from "../access";

const fields = {
  name: v.string(),
  acronym: v.optional(v.string()),
  aliases: v.array(v.string()),
  address: v.optional(v.string()),
  about: v.optional(v.string()),
  logoUrl: v.optional(v.string()),
  membershipStatus: v.optional(v.union(v.literal("active"), v.literal("provisional"))),
  committee: v.optional(v.array(v.object({ name: v.string(), office: v.string() }))),
  contactEmail: v.optional(v.string()),
  contactPhone: v.optional(v.string()),
  website: v.optional(v.string()),
  isVerified: v.boolean(),
  isRegistered: v.optional(v.boolean()),
  isPublished: v.boolean(),
};

/** First free slug among base, base-2, base-3… */
async function uniqueSlug(ctx: MutationCtx, base: string) {
  const root = base || "cooperative";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? root : `${root}-${n}`;
    const clash = await ctx.db
      .query("cooperatives")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (!clash) return slug;
  }
}

const flag =v.union(v.literal("isPublished"), v.literal("isVerified"), v.literal("isRegistered"));

/** Lightweight rows for the table; the editor loads the full document. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("cooperatives").collect();
    return rows
      .map((c) => ({
        _id: c._id,
        name: c.name ?? "(unnamed)",
        slug: c.slug ?? "",
        acronym: c.acronym,
        mda: c.mda ?? "",
        stateCode: c.stateCode ?? "",
        isPublished: c.isPublished ?? false,
        isVerified: c.isVerified ?? false,
        isRegistered: c.isRegistered ?? false,
        isTestData: c.isTestData ?? false,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const get = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const coopId = ctx.db.normalizeId("cooperatives", id);
    return coopId ? ctx.db.get(coopId) : null;
  },
});

export const save = mutation({
  args: { id: v.optional(v.id("cooperatives")), ...fields },
  handler: async (ctx, { id, ...input }) => {
    await requireAdmin(ctx);
    const name = input.name.trim();
    if (!name) throw new ConvexError("Name is required.");
    // The slug is internal: kept as-is on edit so public links don't break,
    // generated from the name (and made unique) for new societies.
    const existing = id ? await ctx.db.get(id) : null;
    if (id && !existing) throw new ConvexError("Cooperative not found.");
    const slug = existing?.slug || (await uniqueSlug(ctx, slugify(name)));
    const doc = { ...input, name, slug };
    if (id) await ctx.db.patch(id, doc);
    else id = await ctx.db.insert("cooperatives", doc);
    await revalidate(ctx, "cooperatives");
    return id;
  },
});

export const setFlag = mutation({
  args: { id: v.id("cooperatives"), flag, value: v.boolean() },
  handler: async (ctx, { id, flag, value }) => {
    await requireAdmin(ctx);
    await ctx.db.patch(id, { [flag]: value });
    await revalidate(ctx, "cooperatives");
  },
});

export const remove = mutation({
  args: { id: v.id("cooperatives") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    await ctx.db.delete(id);
    await revalidate(ctx, "cooperatives");
  },
});
