import type { Category } from '../db/types';

export function categoryLabel(
  category: Category | undefined,
  categories: ReadonlyMap<string, Category>,
  display: (name: string | undefined) => string,
): string {
  if (!category) return display(undefined);
  const parent = category.parentId ? categories.get(category.parentId) : undefined;
  return parent ? `${display(parent.name)} · ${display(category.name)}` : display(category.name);
}

/** A selected parent includes its own entries and its one-level children. */
export function categoryFamilyIds(parentId: string, categories: ReadonlyMap<string, Category>): string[] {
  return [parentId, ...[...categories.values()].filter((category) => category.parentId === parentId).map((child) => child.id)];
}

export function orderCategories(categories: readonly Category[]): Category[] {
  const ordered = [...categories].sort((a, b) => a.order - b.order);
  const ids = new Set(ordered.map((category) => category.id));
  const roots = ordered.filter((category) => !category.parentId || !ids.has(category.parentId));
  return roots.flatMap((parent) => [
    parent,
    ...ordered.filter((category) => category.parentId === parent.id),
  ]);
}
