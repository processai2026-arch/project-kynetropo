/* eslint-disable react-refresh/only-export-components */
import {
  Bot, Briefcase, BedDouble, Bus, Car, CircleEllipsis, Gift, Globe, GraduationCap, HandCoins, Mail, Megaphone, Monitor,
  Presentation, RefreshCcw, Rocket, Server, ShoppingCart, Smartphone, TrainFront, UtensilsCrossed, Wallet, Wrench,
  type LucideIcon,
} from "lucide-react";

/*
 * How a category looks in the Money Tracker: an icon guessed from its name
 * (food, train, server, claude code …) and a colour of its own, the same on
 * every screen, in the chart and in the list.
 */

const ICONS: [RegExp, LucideIcon][] = [
  [/food|lunch|dinner|breakfast|tea|snack|meal|restaurant|vilas/i, UtensilsCrossed],
  [/train|rail/i, TrainFront],
  [/bus|transport|travel|cab|auto|taxi|uber|ola/i, Bus],
  [/car|petrol|fuel|bike/i, Car],
  [/room|stay|hotel|lodge/i, BedDouble],
  [/server|hosting|vps|aws|cloud/i, Server],
  [/domain|website/i, Globe],
  [/mail|email/i, Mail],
  [/claude|gemini|gpt|ai\b|tool|software|subscription|figma/i, Bot],
  [/market|ads?\b|promotion/i, Megaphone],
  [/pitch|expo|meet|event|business/i, Presentation],
  [/startup|scheme|grant/i, Rocket],
  [/salary|outstanding|pay|wage/i, HandCoins],
  [/shop/i, ShoppingCart],
  [/phone|mobile|recharge|playstore|play store/i, Smartphone],
  [/education|course|study/i, GraduationCap],
  [/electronic|laptop|computer/i, Monitor],
  [/repair|service/i, Wrench],
];

export function categoryIcon(category: string | null | undefined): LucideIcon {
  const c = category ?? "";
  return ICONS.find(([re]) => re.test(c))?.[1] ?? CircleEllipsis;
}

/** Income kinds: a project's payment, an AMC, or other income. */
export const INCOME_ICON: Record<"project" | "amc" | "other", LucideIcon> = { project: Briefcase, amc: RefreshCcw, other: Gift };
export const WalletIcon = Wallet;

/** Shared by the tracker charts, legend and category icons. */
const COLOURS = [
  "var(--chart-category-amber)", "var(--chart-category-sky)", "var(--chart-category-rose)",
  "var(--chart-category-emerald)", "var(--chart-category-violet)", "var(--chart-category-orange)",
  "var(--chart-category-teal)", "var(--chart-category-pink)", "var(--chart-category-indigo)",
  "var(--chart-category-lime)",
] as const;

/** The same category always gets the same colour. */
export function categoryColour(category: string | null | undefined) {
  const key = (category ?? "").trim().toLowerCase();
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLOURS[h % COLOURS.length];
}
