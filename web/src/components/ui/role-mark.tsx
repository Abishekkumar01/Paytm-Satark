"use client";
// One professional mark per desk: a fine-line icon in a rounded square tile, Paytm navy on white (selected: navy tile,
// white icon). Used in the desk list, the profile card and the desk-switch screen, so every place reads the same.
import * as React from "react";
import {
  BadgeCheck, Bike, Building2, ChefHat, Flame, Gem, GraduationCap, Headset, Home, Landmark, MapPinned, Scissors,
  ShieldAlert, Smartphone, Store, Target, type LucideIcon,
} from "lucide-react";

export const ROLE_ICON: Record<string, LucideIcon> = {
  merchant: Store, // the shop
  l1: Headset, // Customer Care Executive
  l2: BadgeCheck, // Grievance Redressal Officer
  nodal: Landmark, // Principal Nodal Officer (regulator-facing)
  risk: ShieldAlert, // Risk Analyst
  field: MapPinned, // Team Leader, Field Sales
  ops: Building2, // State Head
};

export function RoleMark({ role, size = 32, active = false, className = "" }: { role: string; size?: number; active?: boolean; className?: string }) {
  const Icon = ROLE_ICON[role] ?? Building2;
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-[10px] transition-colors ${className}`}
      style={{
        width: size, height: size,
        background: active ? "linear-gradient(145deg,#002E6E,#0A5BB0)" : "#FFFFFF",
        border: active ? "1px solid #002E6E" : "1px solid rgba(0,46,110,.14)",
        boxShadow: active ? "0 6px 16px -8px rgba(0,46,110,.6)" : "0 1px 2px rgba(0,46,110,.06)",
      }}
      aria-hidden
    >
      <Icon strokeWidth={1.75} style={{ width: size * 0.5, height: size * 0.5, color: active ? "#FFFFFF" : "#002E6E" }} />
    </span>
  );
}

// Savings goals were stored with a picture character; show a clean line icon for each instead.
export const GOAL_ICONS: { key: string; Icon: LucideIcon; label: string }[] = [
  { key: "🍳", Icon: ChefHat, label: "Kitchen" },
  { key: "🛵", Icon: Bike, label: "Vehicle" },
  { key: "📱", Icon: Smartphone, label: "Phone" },
  { key: "🏠", Icon: Home, label: "Home" },
  { key: "🎓", Icon: GraduationCap, label: "Education" },
  { key: "🧵", Icon: Scissors, label: "Tailoring" },
  { key: "🪔", Icon: Flame, label: "Festival" },
  { key: "💍", Icon: Gem, label: "Wedding" },
];

export function GoalIcon({ emoji, className = "h-5 w-5" }: { emoji?: string | null; className?: string }) {
  const Icon = GOAL_ICONS.find((g) => g.key === emoji)?.Icon ?? Target;
  return <Icon className={className} strokeWidth={1.75} aria-hidden />;
}
