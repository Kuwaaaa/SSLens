import { knownFields, record, RoadmapError, text, validateFeatureId } from "./model.ts";

export type RoadmapCategory = { id: string; name: string };

// Array order is the project-defined visual order; IDs survive renames.
export function validateCategories(value: unknown): asserts value is RoadmapCategory[] {
  if (!Array.isArray(value) || value.length > 100) throw new RoadmapError("categories must be an array of at most 100 items");
  const ids = new Set<string>(), names = new Set<string>();
  for (const item of value) {
    const category = record(item, "category"); knownFields(category, ["id", "name"]);
    validateFeatureId(category.id);
    const name = text(category.name, "category.name", true, 80);
    if (name !== name.trim()) throw new RoadmapError("category.name must not have surrounding whitespace");
    if (ids.has(category.id) || names.has(name.toLowerCase())) throw new RoadmapError("Duplicate category id or name");
    ids.add(category.id); names.add(name.toLowerCase());
  }
}

export function assertCategory(categoryId: string | null | undefined, categories: RoadmapCategory[]) {
  if (categoryId != null && !categories.some(item => item.id === categoryId)) throw new RoadmapError(`Unknown category: ${categoryId}`, 422, "unknown_category");
}
