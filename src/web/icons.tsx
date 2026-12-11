// Logo de cockpit et icônes des services. Tout est dessiné en currentColor :
// les icônes suivent le thème clair ou sombre sans version à part.
import {
  Brain, Briefcase, ChartLine, Clapperboard, Download, FileText, Film, FlaskConical, Gauge, Globe, Headphones,
  KeyRound, Music, Network, Radar, Server, ShieldCheck, Snowflake, Telescope, Ticket, Tv, Zap, type LucideIcon,
} from "lucide-react";

// Clés utilisables dans le champ "icon" de config/services.json.
const ICONS: Record<string, LucideIcon> = {
  film: Clapperboard, ticket: Ticket, headphones: Headphones, music: Music,
  download: Download, tv: Tv, reel: Film, radar: Radar, telescope: Telescope,
  snowflake: Snowflake, bolt: Zap, file: FileText, key: KeyRound,
  server: Server, chart: ChartLine, shield: ShieldCheck, network: Network, gauge: Gauge,
  globe: Globe, flask: FlaskConical, briefcase: Briefcase, brain: Brain,
};

// Chaque catégorie de services a sa teinte (.hue-0 à .hue-4 dans styles.css), dans l'ordre de
// config/services.json ; au-delà de cinq catégories, les teintes reviennent au début.
export const HUES = 5;
export function hueClass(services: { group: string }[], group: string): string {
  const groups = [...new Set(services.map((s) => s.group))];
  return `hue-${Math.max(0, groups.indexOf(group)) % HUES}`;
}

// Icône inconnue : la première lettre du nom.
export function ServiceIcon({ icon, name, size = 20 }: { icon?: string; name: string; size?: number }) {
  const Icon = icon ? ICONS[icon] : undefined;
  if (Icon) return <Icon size={size} strokeWidth={1.9} aria-hidden />;
  return <span className="icon-letter" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>;
}

// Trois tuiles de services et un voyant à la place de la quatrième.
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect x="6" y="6" width="23" height="23" rx="6" fill="currentColor" />
      <rect x="35" y="6" width="23" height="23" rx="6" fill="currentColor" />
      <rect x="6" y="35" width="23" height="23" rx="6" fill="currentColor" />
      <circle cx="46.5" cy="46.5" r="9" fill="var(--accent)" />
    </svg>
  );
}
