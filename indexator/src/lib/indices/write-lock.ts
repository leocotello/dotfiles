/**
 * Serialised database writes. The queue lives with the database (`@/lib/db/write-lock`) because
 * every module that writes has to share it; this file keeps the import path the index and social
 * services use.
 */

import "server-only";

export {
  isForeignKeyViolation,
  isUniqueViolation,
  withWriteLock,
  writeBatch,
  writeTransaction,
  type BatchStatement,
} from "@/lib/db/write-lock";
