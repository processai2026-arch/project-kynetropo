/*
 * The phone app's screens, fetched ahead while the phone is idle so the first
 * tap on each opens at once. The same imports the routes use, so the browser
 * keeps one copy. Failures are ignored: the screen still loads when opened.
 */
const SCREENS = [
  () => import("@/pages/sales/SalesLeads"),
  () => import("@/pages/sales/SalesFollowUps"),
  () => import("@/pages/sales/SalesTasks"),
  () => import("@/pages/sales/SalesMore"),
  () => import("@/pages/sales/SalesLeadDetail"),
  () => import("@/pages/sales/SalesLeadForm"),
  () => import("@/pages/sales/SalesClients"),
  () => import("@/pages/sales/SalesMeetings"),
  () => import("@/pages/finance/MoneyTracker"),
  () => import("@/pages/finance/MoneyAdd"),
  () => import("@/pages/finance/Expenses"),
  () => import("@/pages/finance/ExpenseDetail"),
];

let started = false;

export function prefetchPhoneScreens(): void {
  if (started) return;
  started = true;
  // One after another, so the screen in use never waits behind them.
  void SCREENS.reduce((p, load) => p.then(() => load().then(() => undefined, () => undefined)), Promise.resolve());
}
