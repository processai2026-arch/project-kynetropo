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

/** Ten colours that read on white and in dark mode: the circle's class and the chart's hex. */
const COLOURS = [
  { bg: "bg-amber-400", hex: "#fbbf24" },
  { bg: "bg-sky-500", hex: "#0ea5e9" },
  { bg: "bg-rose-500", hex: "#f43f5e" },
  { bg: "bg-emerald-500", hex: "#10b981" },
  { bg: "bg-violet-500", hex: "#8b5cf6" },
  { bg: "bg-orange-500", hex: "#f97316" },
  { bg: "bg-teal-500", hex: "#14b8a6" },
  { bg: "bg-pink-500", hex: "#ec4899" },
  { bg: "bg-indigo-500", hex: "#6366f1" },
  { bg: "bg-lime-500", hex: "#84cc16" },
] as const;

/** The same category always gets the same colour. */
export function categoryColour(category: string | null | undefined) {
  const key = (category ?? "").trim().toLowerCase();
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLOURS[h % COLOURS.length];
}
