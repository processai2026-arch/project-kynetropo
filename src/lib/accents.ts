/**
 * The one place a decorative colour is chosen.
 *
 * Ported from the VB Solar / Real Estate CRM kit. Colour was being picked per
 * page, so the same subject came out a different colour depending on which
 * screen you were on — which is exactly what stops a palette from becoming a
 * system.
 *
 * Semantic colour — a status, an overdue balance, a destructive action — is
 * deliberately NOT in this file. That lives on the semantic tokens, so the two
 * systems can never start contradicting each other about what red means.
 */

export type Accent = "sky" | "violet" | "amber" | "emerald" | "rose" | "teal" | "indigo" | "orange" | "slate";

export interface AccentClasses {
  /** Tinted surface, for an icon chip or a tile background. */
  tile: string;
  /** Icon / text on that tint. */
  icon: string;
  /** Border to pair with `tile`. */
  border: string;
}

export const ACCENTS: Record<Accent, AccentClasses> = {
  sky: {
    tile: "bg-brand-surface phone-skin:bg-sky-50 dark:phone-skin:bg-sky-500/10",
    icon: "text-brand-foreground phone-skin:text-sky-600 dark:phone-skin:text-sky-400",
    border: "border-brand-border phone-skin:border-sky-200 dark:phone-skin:border-sky-500/20",
  },
  violet: {
    tile: "bg-accent-violet-surface phone-skin:bg-violet-50 dark:phone-skin:bg-violet-500/10",
    icon: "text-accent-violet-foreground phone-skin:text-violet-600 dark:phone-skin:text-violet-400",
    border: "border-accent-violet-border phone-skin:border-violet-200 dark:phone-skin:border-violet-500/20",
  },
  amber: {
    tile: "bg-warning-surface phone-skin:bg-amber-50 dark:phone-skin:bg-amber-500/10",
    icon: "text-warning-foreground phone-skin:text-amber-600 dark:phone-skin:text-amber-400",
    border: "border-warning-border phone-skin:border-amber-200 dark:phone-skin:border-amber-500/20",
  },
  emerald: {
    tile: "bg-success-surface phone-skin:bg-emerald-50 dark:phone-skin:bg-emerald-500/10",
    icon: "text-success-foreground phone-skin:text-emerald-600 dark:phone-skin:text-emerald-400",
    border: "border-success-border phone-skin:border-emerald-200 dark:phone-skin:border-emerald-500/20",
  },
  rose: {
    tile: "bg-danger-surface phone-skin:bg-rose-50 dark:phone-skin:bg-rose-500/10",
    icon: "text-danger-foreground phone-skin:text-rose-600 dark:phone-skin:text-rose-400",
    border: "border-danger-border phone-skin:border-rose-200 dark:phone-skin:border-rose-500/20",
  },
  teal: {
    tile: "bg-accent-teal-surface phone-skin:bg-teal-50 dark:phone-skin:bg-teal-500/10",
    icon: "text-accent-teal-foreground phone-skin:text-teal-600 dark:phone-skin:text-teal-400",
    border: "border-accent-teal-border phone-skin:border-teal-200 dark:phone-skin:border-teal-500/20",
  },
  indigo: {
    tile: "bg-accent-indigo-surface phone-skin:bg-indigo-50 dark:phone-skin:bg-indigo-500/10",
    icon: "text-accent-indigo-foreground phone-skin:text-indigo-600 dark:phone-skin:text-indigo-400",
    border: "border-accent-indigo-border phone-skin:border-indigo-200 dark:phone-skin:border-indigo-500/20",
  },
  orange: {
    tile: "bg-accent-orange-surface phone-skin:bg-orange-50 dark:phone-skin:bg-orange-500/10",
    icon: "text-accent-orange-foreground phone-skin:text-orange-600 dark:phone-skin:text-orange-400",
    border: "border-accent-orange-border phone-skin:border-orange-200 dark:phone-skin:border-orange-500/20",
  },
  slate: {
    tile: "bg-neutral-surface phone-skin:bg-slate-100 dark:phone-skin:bg-slate-500/10",
    icon: "text-neutral-foreground phone-skin:text-slate-600 dark:phone-skin:text-slate-400",
    border: "border-neutral-border phone-skin:border-slate-200 dark:phone-skin:border-slate-500/20",
  },
};

/**
 * Sidebar section → accent, so a module keeps its colour from the launcher in
 * the header through to the figures on its own pages.
 */
export const MODULE: Record<string, Accent> = {
  Overview: "sky",
  CRM: "violet",
  Sales: "sky",
  Delivery: "rose",
  Finance: "amber",
  Growth: "teal",
  Team: "emerald",
  System: "slate",
};

export const accentOf = (a: Accent): AccentClasses => ACCENTS[a];
