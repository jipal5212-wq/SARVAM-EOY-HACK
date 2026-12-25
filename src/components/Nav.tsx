"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Shield,
  Sparkles,
  Sun,
  Terminal,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type { UserRecord } from "@/lib/types";
import { useTheme } from "@/components/ThemeContext";

interface NavProps {
  user: UserRecord | null;
  onUserUpdate?: (user: UserRecord) => void;
  compact?: boolean;
}

export function FcpIcon({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <img
      src="/fcp-icon.png"
      alt="F*cp"
      className={`${className} shrink-0 object-contain`}
    />
  );
}

export function FcpLogo({ className = "h-8 w-auto" }: { className?: string }) {
  const { isLight } = useTheme();
  return (
    <img
      src={isLight ? "/fcp-logo-light.png" : "/fcp-logo-dark.png"}
      alt="F*cp — cp with friends"
      className={`${className} shrink-0 object-contain`}
    />
  );
}

const navLinks = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/spaces", label: "Spaces", icon: UserPlus },
  { href: "/quest", label: "Quest", icon: Terminal },
  { href: "/friends", label: "Friends", icon: Users },
];

export function Nav({ user, onUserUpdate, compact = false }: NavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { isLight, toggleTheme } = useTheme();
  const [toggling, setToggling] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const handleToggleSerious = async () => {
    if (!user || toggling) return;
    const nextValue = !user.serious_mode;
    setToggling(true);
    try {
      const res = await fetch("/api/user/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seriousMode: nextValue }),
      });
      if (res.ok) {
        const data = (await res.json()) as { user?: UserRecord };
        if (data.user && onUserUpdate) {
          onUserUpdate(data.user);
        }
      }
    } finally {
      setToggling(false);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const labelHandle = user?.cf_handle || user?.display_name || "coder";
  const avatarInitial = labelHandle.slice(0, 1).toUpperCase();

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]">
      <div
        className={`mx-auto flex w-full items-center justify-between gap-3 px-4 sm:px-6 ${
          compact ? "h-14 max-w-full" : "h-16 max-w-7xl"
        }`}
      >
        <div className="flex items-center gap-6">
          <Link href={user?.cf_verified ? "/dashboard" : "/"} className="flex items-center gap-2">
            <FcpLogo className="h-8 w-auto" />
          </Link>

          {user && (
            <nav className="hidden items-center gap-1 md:flex">
              {navLinks.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      active
                        ? "bg-[var(--surface-subtle)] text-[var(--text)] border border-[var(--border)]"
                        : "border border-transparent text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? "text-[var(--accent)]" : ""}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
            title={isLight ? "Dark mode" : "Light mode"}
            className="ed-card inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
          >
            {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>

          {user && (
            <>
              <button
                type="button"
                onClick={handleToggleSerious}
                disabled={toggling}
                title="Hide meme cards and captions"
                className={`hidden items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition sm:inline-flex ${
                  user.serious_mode
                    ? "border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                } ${toggling ? "opacity-60" : ""}`}
              >
                {user.serious_mode ? <Shield className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                <span>{user.serious_mode ? "Serious: ON" : "Meme Mode"}</span>
              </button>

              <Link
                href={user.cf_verified ? "/dashboard" : "/onboarding"}
                className="ed-card flex items-center gap-2 rounded-full py-1 pl-1 pr-3 transition hover:border-[var(--border-strong)]"
              >
                {user.avatar_url ? (
                  <img src={user.avatar_url} alt={labelHandle} className="h-6 w-6 rounded-full object-cover" />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-xs font-semibold text-[var(--accent)]">
                    {avatarInitial}
                  </span>
                )}
                <span className="max-w-[110px] truncate font-mono text-xs font-medium text-[var(--text)]">
                  {labelHandle}
                </span>
                {user.cf_verified && (
                  <span className="hidden items-center gap-0.5 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)] sm:inline-flex">
                    <Flame className="h-2.5 w-2.5" />
                    {user.streak_current}
                  </span>
                )}
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="ed-card hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:border-[var(--danger)] hover:text-[var(--danger)] md:inline-flex"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </button>

              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="ed-card inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] md:hidden"
                aria-label="Toggle navigation menu"
              >
                {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </>
          )}
        </div>
      </div>

      {user && menuOpen && (
        <div className="border-t border-[var(--border)] bg-[var(--bg)] px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                    active
                      ? "bg-[var(--surface-subtle)] text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? "text-[var(--accent)]" : ""}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="mt-3 flex items-center gap-2 border-t border-[var(--border)] pt-3">
            <button
              type="button"
              onClick={handleToggleSerious}
              disabled={toggling}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                user.serious_mode
                  ? "border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]"
              }`}
            >
              {user.serious_mode ? <Shield className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>{user.serious_mode ? "Serious: ON" : "Meme Mode"}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="ed-card flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[var(--danger)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
