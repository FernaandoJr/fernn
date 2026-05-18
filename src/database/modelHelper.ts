import mongoose, { type Document, type Schema } from "mongoose";

/**
 * Returns the existing Mongoose model for `name` if it is already registered
 * (e.g. during Bun `--watch` hot-reload), or creates and registers it.
 *
 * This avoids the `OverwriteModelError: Cannot overwrite model once compiled`
 * error that occurs when a module is re-evaluated.
 */
export function getOrCreateModel<T extends Document>(name: string, schema: Schema): mongoose.Model<T> {
  return (mongoose.models[name] as mongoose.Model<T> | undefined) ?? mongoose.model<T>(name, schema);
}
