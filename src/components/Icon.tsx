import {
  Apple, BadgePercent, Baby, Banknote, BatteryCharging, Beef, Beer, BookOpen, Briefcase, Building2, Bus,
  Calculator, Camera, Car, CarTaxiFront, Cat, CircleDollarSign, Coffee, Coins, Construction, Cookie, CreditCard,
  CupSoda, Dog, Droplet, Dumbbell, Egg, FileText, Film, Fish, Flame, Flower2, Fuel, Gamepad2, Gem, Gift, Glasses,
  GraduationCap, Hammer, HandCoins, HandHeart, Handshake, HardHat, Headphones, Heart, HeartPulse, House,
  IceCreamCone, Key, Landmark, Laptop, Lock, Mail, MapPin, Megaphone, Milk, Motorbike, Music, Navigation,
  Package, Paintbrush, ParkingMeter, Phone, PiggyBank, Pill, Pizza, Plane, Plus, Receipt, Salad, Sandwich,
  Scissors, Shield, ShieldCheck, Shirt, ShoppingCart, Smartphone, Soup, Sparkles, SquareParking, Star, Stethoscope,
  Store, Tent, Ticket, TrainFront, TreePalm, TrendingUp, Trophy, Truck, Tv, Umbrella, User, Users, Utensils, Wallet, Watch,
  Wifi, Wine, Wrench, Zap, Cigarette, type LucideIcon, type LucideProps,
} from 'lucide-react';

/**
 * Icon keys stored in the database → lucide components. Keys are stable; never rename them.
 * There is deliberately no bicycle: HandCoins is the income/app identity, Motorbike the vehicle.
 */
export const ICONS: Record<string, LucideIcon> = {
  // ── Basic set (shown first in the picker) ──
  fuel: Fuel,
  utensils: Utensils,
  coffee: Coffee,
  wrench: Wrench,
  smartphone: Smartphone,
  home: House,
  parking: SquareParking,
  motorbike: Motorbike,
  'hand-coins': HandCoins,
  coins: Coins,
  'piggy-bank': PiggyBank,
  gift: Gift,
  'shopping-cart': ShoppingCart,
  receipt: Receipt,
  wallet: Wallet,
  plus: Plus,
  // ── More (behind the "…" button) ──
  // Food & drink
  soup: Soup, pizza: Pizza, sandwich: Sandwich, salad: Salad, beef: Beef, fish: Fish, egg: Egg, apple: Apple,
  cookie: Cookie, 'ice-cream': IceCreamCone, milk: Milk, 'cup-soda': CupSoda, beer: Beer, wine: Wine, cigarette: Cigarette,
  // Transport & work
  car: Car, taxi: CarTaxiFront, bus: Bus, train: TrainFront, plane: Plane, truck: Truck, package: Package,
  'map-pin': MapPin, navigation: Navigation, 'parking-meter': ParkingMeter, 'hard-hat': HardHat,
  construction: Construction, hammer: Hammer, briefcase: Briefcase, handshake: Handshake, megaphone: Megaphone,
  // Bills & home
  electricity: Zap, water: Droplet, flame: Flame, wifi: Wifi, phone: Phone, 'battery-charging': BatteryCharging,
  building: Building2, store: Store, key: Key, lock: Lock, paintbrush: Paintbrush, umbrella: Umbrella,
  // Money
  'credit-card': CreditCard, banknote: Banknote, landmark: Landmark, gem: Gem, 'dollar-circle': CircleDollarSign,
  percent: BadgePercent, calculator: Calculator, 'file-text': FileText, shield: Shield, 'shield-check': ShieldCheck,
  // Health & family
  health: HeartPulse, pill: Pill, stethoscope: Stethoscope, baby: Baby, family: Users, user: User, heart: Heart,
  'hand-heart': HandHeart, dog: Dog, cat: Cat,
  // Personal & fun
  shirt: Shirt, scissors: Scissors, sparkles: Sparkles, glasses: Glasses, watch: Watch, education: GraduationCap,
  book: BookOpen, laptop: Laptop, tv: Tv, game: Gamepad2, music: Music, film: Film, ticket: Ticket,
  headphones: Headphones, camera: Camera, dumbbell: Dumbbell, trophy: Trophy, star: Star, flower: Flower2,
  'tree-palm': TreePalm, tent: Tent, mail: Mail, investment: TrendingUp,
  /** Legacy key from v1 data; migrated away in DB v2. Never renders a bicycle. */
  bike: HandCoins,
};

const KEYS = Object.keys(ICONS).filter((k) => k !== 'bike');
export const BASIC_ICON_KEYS = KEYS.slice(0, 16);
export const MORE_ICON_KEYS = KEYS.slice(16);

/**
 * Besides a library key, an icon can be the phone's own emoji (`emoji:🍜`) or a photo
 * (`img:data:image/…`, a small square already resized on pick).
 */
export const EMOJI_PREFIX = 'emoji:';
export const IMAGE_PREFIX = 'img:';
export const isEmojiIcon = (name: string) => name.startsWith(EMOJI_PREFIX);
export const isImageIcon = (name: string) => name.startsWith(IMAGE_PREFIX);

export function Icon({ name, size = 24, className, ...props }: { name: string } & LucideProps) {
  if (isEmojiIcon(name)) {
    return (
      <span className={`leading-none ${className ?? ''}`} style={{ fontSize: Number(size) * 0.95 }} aria-hidden>
        {name.slice(EMOJI_PREFIX.length)}
      </span>
    );
  }
  if (isImageIcon(name)) {
    return <img src={name.slice(IMAGE_PREFIX.length)} alt="" width={size} height={size} className={`rounded-full object-cover ${className ?? ''}`} />;
  }
  const C = ICONS[name] ?? Receipt;
  return <C strokeWidth={1.75} size={size} className={className} {...props} />;
}

/**
 * The round, colour-tinted icon used for every category and account. A photo fills the circle.
 * Colours come from `.item-avatar` (index.css), which lifts the icon on the dark theme.
 */
export function ItemAvatar({ icon, color, size = 40, className = '' }: { icon: string; color?: string; size?: number; className?: string }) {
  const image = isImageIcon(icon);
  // About 60% of the circle: clear at a glance without crowding the ring.
  const glyph = Math.round(size * 0.6);
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full ${image ? '' : 'item-avatar'} ${className}`}
      style={{ width: size, height: size, '--c': color ?? '#888888' } as React.CSSProperties}
    >
      <Icon name={icon} size={image ? size : glyph} />
    </span>
  );
}
