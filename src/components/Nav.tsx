"use client";

export function FcpIcon({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <img
      src="/fcp-icon.png"
      alt="F*cp"
      width={32}
      height={32}
      className={`${className} shrink-0 object-contain`}
    />
  );
}

export function FcpLogo({ className = "h-8 w-auto" }: { className?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center">
      <img
        src="/fcp-logo-light.png"
        alt="F*cp"
        width={112}
        height={32}
        className={`${className} shrink-0 object-contain dark:hidden`}
      />
      <img
        src="/fcp-logo-dark.png"
        alt="F*cp"
        width={112}
        height={32}
        className={`${className} hidden shrink-0 object-contain dark:block`}
      />
    </span>
  );
}
