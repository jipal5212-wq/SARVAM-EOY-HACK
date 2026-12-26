"use client";

import { useTheme } from "@/components/ThemeContext";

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
