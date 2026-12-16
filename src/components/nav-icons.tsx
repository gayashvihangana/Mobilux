import {
  BarChart3,
  CreditCard,
  Gift,
  History,
  Images,
  GalleryHorizontalEnd,
  House,
  LayoutDashboard,
  NotebookPen,
  Package,
  ReceiptText,
  Settings,
  ShoppingBag,
  Star,
  TriangleAlert,
  UserCog,
  Users,
  Wrench,
  Store,
  TrendingUp,
} from "lucide-react";

// Nav links are declared in server layouts, and a server component can't hand a
// function to a client one — so links carry an icon *name* and the client nav
// looks it up here.
export const NAV_ICONS = {
  today: House,
  overview: LayoutDashboard,
  repairs: Wrench,
  customers: Users,
  payments: CreditCard,
  products: Package,
  orders: ShoppingBag,
  quotes: ReceiptText,
  suppliers: Store,
  market: TrendingUp,
  pictures: Images,
  website: GalleryHorizontalEnd,
  loyalty: Gift,
  reviews: Star,
  reports: BarChart3,
  errors: TriangleAlert,
  notes: NotebookPen,
  activity: History,
  staff: UserCog,
  settings: Settings,
} as const;

export type NavIconName = keyof typeof NAV_ICONS;

export function NavIcon({
  name,
  className,
}: {
  name: NavIconName;
  className?: string;
}) {
  const Icon = NAV_ICONS[name];
  return <Icon className={className} aria-hidden />;
}
