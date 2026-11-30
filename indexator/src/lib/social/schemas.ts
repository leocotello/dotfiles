/**
 * Input schemas and limits of the social layer, shared by client forms and the server (which
 * always validates again).
 */

import { z } from "zod";

import { LIMITS } from "../domain/validators";

export const COMMENT_MAX_LENGTH = LIMITS.commentMax;
export const COLLECTION_NAME_MAX = LIMITS.collectionNameMax;
export const COLLECTION_DESCRIPTION_MAX = LIMITS.collectionDescriptionMax;
/** Collections one user may own. */
export const MAX_COLLECTIONS_PER_USER = 100;
/** Indices one collection may hold. */
export const MAX_COLLECTION_ITEMS = 200;
/** Comments (and replies) one user may post per window. */
export const COMMENT_RATE_LIMIT = { limit: 10, windowSeconds: 60 } as const;

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

const idSchema = z.string().trim().min(1, "Missing id.").max(64, "Invalid id.");

function singleLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function multiLine(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const indexReactionSchema = z.strictObject({
  indexId: idSchema,
  /** The state wanted afterwards: `true` = follow / save / like, `false` = undo. */
  active: z.boolean(),
});
export type IndexReactionInput = z.input<typeof indexReactionSchema>;

export const userFollowSchema = z.strictObject({
  userId: idSchema,
  following: z.boolean(),
});
export type UserFollowInput = z.input<typeof userFollowSchema>;

export const commentBodySchema = z
  .string()
  .transform(multiLine)
  .pipe(
    z
      .string()
      .min(1, "Write something first.")
      .max(COMMENT_MAX_LENGTH, `Use at most ${COMMENT_MAX_LENGTH} characters.`),
  );

export const addCommentSchema = z.strictObject({
  indexId: idSchema,
  body: commentBodySchema,
  /** Reply to this top-level comment. */
  parentId: idSchema.optional(),
});
export type AddCommentInput = z.input<typeof addCommentSchema>;

export const commentIdSchema = z.strictObject({ commentId: idSchema });
export type CommentIdInput = z.input<typeof commentIdSchema>;

const collectionNameSchema = z
  .string()
  .transform(singleLine)
  .pipe(
    z
      .string()
      .min(1, "Give the collection a name.")
      .max(COLLECTION_NAME_MAX, `Use at most ${COLLECTION_NAME_MAX} characters.`),
  );

const collectionDescriptionSchema = z
  .string()
  .transform(multiLine)
  .pipe(
    z
      .string()
      .max(COLLECTION_DESCRIPTION_MAX, `Use at most ${COLLECTION_DESCRIPTION_MAX} characters.`),
  );

export const createCollectionSchema = z.strictObject({
  name: collectionNameSchema,
  description: collectionDescriptionSchema.optional(),
  isPublic: z.boolean().optional(),
  /** Add this index right away ("New collection…" in the save menu). */
  indexId: idSchema.optional(),
});
export type CreateCollectionInput = z.input<typeof createCollectionSchema>;

export const updateCollectionSchema = z
  .strictObject({
    id: idSchema,
    name: collectionNameSchema.optional(),
    description: collectionDescriptionSchema.optional(),
    isPublic: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined || value.description !== undefined || value.isPublic !== undefined,
    { message: "Nothing to change.", path: ["form"] },
  );
export type UpdateCollectionInput = z.input<typeof updateCollectionSchema>;

export const collectionIdSchema = z.strictObject({ id: idSchema });
export type CollectionIdInput = z.input<typeof collectionIdSchema>;

export const collectionItemSchema = z.strictObject({
  collectionId: idSchema,
  indexId: idSchema,
});
export type CollectionItemInput = z.input<typeof collectionItemSchema>;

export const reorderCollectionSchema = z.strictObject({
  collectionId: idSchema,
  /** Every index of the collection, in the new order. */
  indexIds: z
    .array(idSchema)
    .max(MAX_COLLECTION_ITEMS)
    .refine((ids) => new Set(ids).size === ids.length, "An index appears twice."),
});
export type ReorderCollectionInput = z.input<typeof reorderCollectionSchema>;

export const notificationIdSchema = z.strictObject({ id: idSchema });
export type NotificationIdInput = z.input<typeof notificationIdSchema>;
