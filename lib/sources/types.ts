/**
 * Real data sources for the agents (milestone 13). Each is a snapshot file in data/sources/ (git-ignored, so
 * company data stays on this machine). When a file is missing, agents fall back to labelled sample data.
 */
import type { Category } from "@/lib/types";

/** data/sources/zaki-snapshot.json: pulled from Zaki (certified metrics and warehouse queries). */
export interface ZakiSnapshot {
  source: string;
  pulledAt: string;
  /** The window product rates are measured over. */
  period: { start: string; end: string };
  storeCount: number;
  exclusions: string;
  categories: {
    category: Category;
    zakiCategoryNames: string[];
    months: { month: string; netSalesEgp: number; units: number }[];
    trend3mPct: number;
    metric: string;
  }[];
  products: {
    name: string;
    category: Category;
    unitsPerStorePerDay: number;
    storesSelling: number;
    avgPriceEgp: number;
    netSales90dEgp: number;
    firstSoldDate: string | null;
    metric: string;
  }[];
  complaints: { category: Category | null; productName: string | null; count90d: number; topThemes: string[] }[];
  notes: string[];
}

export interface Persona {
  id: string;
  name: string;
  sharePct: number | null;
  summary: string;
  needs: string[];
  occasions: string[];
  favouriteCategories: Category[];
  priceSensitivity: "low" | "medium" | "high" | null;
  channels: string[];
  keywords: string[];
}

/** data/sources/personas.json: from the Cilantro Customer Personas 2026 artifact (and supporting artifacts). */
export interface PersonaFile {
  source: string;
  url: string;
  supporting: { title: string; url: string }[];
  pulledAt: string;
  asOf: string;
  personas: Persona[];
  notes: string[];
}

/** data/sources/skus.json: ingredients we already stock, with cost, and the recipes of products we sell (milestone 14). */
export interface SkuFile {
  source: string;
  pulledAt: string;
  priceAsOf: string | null;
  skus: {
    code: string | null;
    name: string;
    recipeUnit: string;
    costEgpPerRecipeUnit: number | null;
    priceDate: string | null;
    supplier: string | null;
    usedInProducts: number;
    categories: Category[];
  }[];
  recipes: { product: string; category: Category | null; lines: { sku: string; qty: number; unit: string }[] }[];
  notes: string[];
}

/** What the agents get: the snapshots that exist on this machine. */
export interface Sources {
  sales?: ZakiSnapshot;
  personas?: PersonaFile;
  skus?: SkuFile;
}
