import { describe, expect, it } from 'vitest';
import type { Category } from '../db/types';
import { categoryFamilyIds, categoryLabel, orderCategories } from './categories';

const parent: Category = {
  id: 'food', name: 'อาหาร', icon: 'utensils', color: '#ff984a', kind: 'expense', order: 0, archived: false,
};
const child: Category = {
  id: 'snacks', name: 'ของว่าง', icon: 'cookie', color: '#ffd53f', kind: 'expense', parentId: 'food', order: 1, archived: false,
};

describe('category hierarchy', () => {
  const categories = new Map([[parent.id, parent], [child.id, child]]);

  it('labels a subcategory with its parent', () => {
    expect(categoryLabel(child, categories, (name) => name ?? '')).toBe('อาหาร · ของว่าง');
  });

  it('includes the parent and direct children in a parent drill-down', () => {
    expect(categoryFamilyIds(parent.id, categories)).toEqual(['food', 'snacks']);
    expect(categoryFamilyIds(child.id, categories)).toEqual(['snacks']);
  });

  it('keeps each subcategory directly under its parent in category lists', () => {
    expect(orderCategories([child, parent]).map((category) => category.id)).toEqual(['food', 'snacks']);
  });
});
