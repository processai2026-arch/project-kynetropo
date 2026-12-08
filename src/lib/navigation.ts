import {
  LayoutDashboard,
  Users,
  FolderKanban,
  Bug,
  CalendarDays,
  CalendarClock,
  ClipboardList,
  IndianRupee,
  Scale,
  RefreshCcw,
  Megaphone,
  Target,
  Trophy,
  History,
  ShieldCheck,
  UserCog,
  Settings,
  FileText,
  Phone,
  MoreHorizontal,
  BarChart3,
  Sparkles,
  UserPlus,
  Receipt,
} from "lucide-react";
import { EnquiriesNavIcon } from "@/components/sales/EnquiriesNavIcon";

export type MenuItem = { title: string; url: string; icon: typeof LayoutDashboard };
export type MenuSection = { label: string; items: MenuItem[] };

export const sections: MenuSection[] = [
  {
    label: "Overview",
    items: [{ title: "Dashboard", url: "/", icon: LayoutDashboard }],
  },
  {
    // Leads sit with Clients: a lead is a client not yet won, and converting one
    // makes the client. The page keeps its /sales/leads address (the phone app's).
    label: "CRM",
    items: [
      { title: "Leads",    url: "/sales/leads", icon: UserPlus },
      { title: "Clients",  url: "/clients",  icon: Users },
      { title: "Projects", url: "/projects", icon: FolderKanban },
    ],
  },
  {
    // Desktop keeps the existing sidebar pattern; the mobile bottom tabs are a
    // separate, sales-only navigation (see components/sales/SalesLayout.tsx).
    label: "Sales",
    items: [
      { title: "Sales Dashboard", url: "/sales",                icon: Target },
      { title: "Enquiries",       url: "/sales/enquiries",      icon: EnquiriesNavIcon },
      { title: "Follow-Ups",      url: "/sales/followups",      icon: CalendarClock },
      { title: "Sales Meetings",  url: "/sales/meetings",       icon: CalendarDays },
      { title: "Call History",    url: "/sales/calls",          icon: Phone },
      { title: "Tasks",           url: "/sales/tasks",          icon: ClipboardList },
      { title: "Challenges",      url: "/sales/challenges",     icon: Trophy },
      { title: "Team Activity",   url: "/sales/activity",       icon: History },
      { title: "AI Assistant",    url: "/sales/assistant",      icon: Sparkles },
      { title: "Access Control",  url: "/sales/access-control", icon: ShieldCheck },
    ],
  },
  {
    label: "Delivery",
    items: [
      { title: "Bug Tracker", url: "/bugs",     icon: Bug },
      { title: "Meetings",    url: "/meetings", icon: CalendarDays },
    ],
  },
  {
    label: "Finance",
    items: [
      { title: "Income",   url: "/finance",          icon: IndianRupee },
      { title: "Expenses", url: "/finance/expenses", icon: Receipt },
      { title: "Profit & Loss", url: "/finance/profit-loss", icon: Scale },
      { title: "AMC",      url: "/amc",              icon: RefreshCcw },
    ],
  },
  {
    // Reports read across every module above, so they sit on their own rather
    // than buried inside whichever one you happened to open first.
    label: "Reports",
    items: [
      { title: "Reports", url: "/reports", icon: BarChart3 },
    ],
  },
  {
    label: "Growth",
    items: [
      { title: "Pitches & Marketing", url: "/pitches",   icon: Megaphone },
    ],
  },
  {
    label: "Team",
    items: [
      { title: "Hiring",    url: "/hiring",    icon: UserCog },
      { title: "Employees", url: "/employees", icon: Users },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Settings", url: "/settings", icon: Settings },
    ],
  },
];

/**
 * The menu of a "sales" user (Access control → Role: sales): the Sales app's
 * pages and the company money it shows, nothing from the ERP. Every address is
 * under /sales, so the whole menu is the one "Sales" module.
 */
export const salesOnlySections: MenuSection[] = [
  {
    label: "Sales",
    items: [
      { title: "Sales Dashboard", url: "/sales",              icon: Target },
      { title: "Leads",           url: "/sales/leads",        icon: UserPlus },
      { title: "Clients",         url: "/sales/clients",      icon: Users },
      { title: "Enquiries",       url: "/sales/enquiries",    icon: EnquiriesNavIcon },
      { title: "Follow-Ups",      url: "/sales/followups",    icon: CalendarClock },
      { title: "Sales Meetings",  url: "/sales/meetings",     icon: CalendarDays },
      { title: "Call History",    url: "/sales/calls",        icon: Phone },
      { title: "Tasks",           url: "/sales/tasks",        icon: ClipboardList },
      { title: "Challenges",      url: "/sales/challenges",   icon: Trophy },
      { title: "Team Activity",   url: "/sales/activity",     icon: History },
      { title: "AI Assistant",    url: "/sales/assistant",    icon: Sparkles },
      { title: "Expenses",        url: "/sales/expenses",     icon: Receipt },
      { title: "Profit & Loss",   url: "/sales/profit-loss",  icon: Scale },
    ],
  },
];

/**
 * Routes with no sidebar entry of their own — detail pages, and the two
 * settings-shaped pages reachable only from the header. The tab strip has to be
 * able to name and draw every page, not only the ones on a menu.
 */
const EXTRA_ROUTE_TITLES: Record<string, string> = {
  "/user-management": "User Management",
  "/sales/more": "More",
  "/sales/assistant": "AI Assistant",
};

const EXTRA_ROUTE_ICONS: Record<string, MenuItem["icon"]> = {
  "/user-management": UserCog,
  "/sales/more": MoreHorizontal,
  "/sales/assistant": Sparkles,
};

/** Strip one trailing slash, so "/clients/" and "/clients" answer the same. */
function normalise(pathname: string): string {
  return pathname !== "/" && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

/** Turn a URL slug into something readable, as a last resort. */
function titleCaseSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * What to call a route in the workspace tab strip.
 *
 * The sidebar is the authority wherever it has an entry, so a tab and its menu
 * item can never disagree about a page's name. Record pages are named by their
 * id, so two open at once are told apart — "Lead 4" and "Lead 7" rather than
 * "Leads" twice.
 */
export function routeTitle(pathname: string): string {
  const path = normalise(pathname);

  for (const section of sections) {
    for (const item of section.items) {
      if (item.url === path) return item.title;
    }
  }
  if (EXTRA_ROUTE_TITLES[path]) return EXTRA_ROUTE_TITLES[path];

  if (path === "/sales/leads/new") return "New lead";
  const leadPage = path.match(/^\/sales\/leads\/([^/]+)\/(edit|convert)$/);
  if (leadPage) return `${leadPage[2] === "edit" ? "Edit" : "Convert"} lead ${decodeURIComponent(leadPage[1])}`;
  const lead = path.match(/^\/sales\/leads\/(.+)$/);
  if (lead) return `Lead ${decodeURIComponent(lead[1])}`;
  const challenge = path.match(/^\/sales\/challenges\/(.+)$/);
  if (challenge) return `Challenge ${decodeURIComponent(challenge[1])}`;
  const client = path.match(/^\/clients\/(.+)$/);
  if (client) return `Client ${decodeURIComponent(client[1])}`;
  const project = path.match(/^\/projects\/(.+)$/);
  if (project) return `Project ${decodeURIComponent(project[1])}`;
  const bug = path.match(/^\/bugs\/(.+)$/);
  if (bug) return `Bug ${decodeURIComponent(bug[1])}`;
  const pitch = path.match(/^\/pitches\/(.+)$/);
  if (pitch) return `Pitch ${decodeURIComponent(pitch[1])}`;
  if (path === "/finance/expenses/new") return "New expense";
  if (path === "/sales/expenses") return "Expenses";
  if (path === "/sales/profit-loss") return "Profit & Loss";
  if (path === "/sales/expenses/new") return "New expense";
  if (path === "/amc/new") return "New AMC";
  const amcEdit = path.match(/^\/amc\/([^/]+)\/edit$/);
  if (amcEdit) return `Edit AMC ${decodeURIComponent(amcEdit[1])}`;
  const expenseEdit = path.match(/^\/finance\/expenses\/([^/]+)\/edit$/);
  if (expenseEdit) return `Edit expense ${decodeURIComponent(expenseEdit[1])}`;
  const expense = path.match(/^\/finance\/expenses\/(.+)$/);
  if (expense) return `Expense ${decodeURIComponent(expense[1])}`;
  const payment = path.match(/^\/finance\/payments\/(.+)$/);
  if (payment) return `Payment ${decodeURIComponent(payment[1])}`;
  const money = path.match(/^\/finance\/projects\/(.+)$/);
  if (money) return `Project money ${decodeURIComponent(money[1])}`;
  const amc = path.match(/^\/amc\/(.+)$/);
  if (amc) return `AMC ${decodeURIComponent(amc[1])}`;

  const last = path.split("/").filter(Boolean).pop();
  return last ? titleCaseSlug(last) : "Dashboard";
}

/**
 * The glyph for a route, so a tab is recognised by shape before its label is
 * read — which is what makes a long strip scannable rather than a wall of
 * similar-length words.
 */
export function routeIcon(pathname: string): MenuItem["icon"] {
  const path = normalise(pathname);

  for (const section of sections) {
    for (const item of section.items) {
      if (item.url === path) return item.icon;
    }
  }
  if (EXTRA_ROUTE_ICONS[path]) return EXTRA_ROUTE_ICONS[path];

  if (/^\/sales\/leads\//.test(path)) return UserPlus;
  if (/^\/sales\/challenges\//.test(path)) return Trophy;
  if (/^\/clients\//.test(path)) return Users;
  if (/^\/projects\//.test(path)) return FolderKanban;
  if (/^\/bugs\//.test(path)) return Bug;
  if (/^\/pitches\//.test(path)) return Megaphone;
  if (/^\/finance\//.test(path)) return IndianRupee;
  if (/^\/amc\//.test(path)) return RefreshCcw;
  return FileText;
}

export function findSectionByPath(pathname: string): MenuSection | null {
  for (const section of sections) {
    for (const item of section.items) {
      if (item.url === pathname) return section;
    }
  }
  return null;
}

/**
 * The module a route belongs to.
 *
 * `findSectionByPath` matches a URL exactly, which leaves every record route —
 * `/clients/4`, `/sales/leads/7` — belonging to no module at all. That was
 * invisible while the answer only chose which list the sidebar showed. It stops
 * being invisible now the header states the module by name: opening a lead
 * would otherwise announce whichever module you happened to be in before.
 *
 * Longest prefix wins, so `/sales/leads/7` is answered by the Leads entry
 * rather than the Sales dashboard above it.
 */
export function routeSection(pathname: string): MenuSection | null {
  const path = normalise(pathname);

  const exact = findSectionByPath(path);
  if (exact) return exact;

  let best: MenuSection | null = null;
  let bestLen = 0;
  for (const section of sections) {
    for (const item of section.items) {
      // "/" is a prefix of every path, so it can never be a prefix match — it
      // would make the Dashboard's module the answer for the whole app.
      if (item.url === "/") continue;
      if (path.startsWith(item.url + "/") && item.url.length > bestLen) {
        best = section;
        bestLen = item.url.length;
      }
    }
  }
  return best;
}

/**
 * Which of a module's pages the current address belongs to: the exact page, or
 * the page whose address is the longest start of it (`/clients/4` → Clients).
 * Judged across the module at once, so `/sales/leads/7` lights Leads and not
 * the Sales dashboard at `/sales` as well.
 */
export function activeItemUrl(pathname: string, items: readonly MenuItem[]): string | null {
  const path = normalise(pathname);
  let best: string | null = null;
  let len = -1;
  for (const item of items) {
    const hit = item.url === path || (item.url !== "/" && path.startsWith(item.url + "/"));
    if (hit && item.url.length > len) {
      best = item.url;
      len = item.url.length;
    }
  }
  return best;
}

/**
 * A representative glyph per module — sections carry no icon of their own.
 *
 * Lives here rather than in the launcher because the header shows the module
 * you are in with the same glyph the launcher lists it under. Two copies of
 * this map would let those two drift apart.
 */
export const sectionIcons: Record<string, MenuItem["icon"]> = {
  Overview: LayoutDashboard,
  CRM: Users,
  Sales: Target,
  Delivery: Bug,
  Finance: IndianRupee,
  Reports: BarChart3,
  Growth: Megaphone,
  Team: UserCog,
  System: Settings,
};

export function getDefaultSection(): MenuSection {
  return sections[1];
}

export const ACTIVE_MODULE_STORAGE_KEY = "erp_active_module_section";

const LEGACY_SECTION_LABELS: Record<string, string> = {};

export function resolveStoredSection(stored: string): MenuSection | undefined {
  const label = LEGACY_SECTION_LABELS[stored] ?? stored;
  return sections.find((s) => s.label === label);
}
