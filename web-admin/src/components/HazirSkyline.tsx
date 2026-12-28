import React from "react";
import { cn } from "./ui/cn";

/**
 * Hazir Saudi skyline backdrop — Kingdom Centre arch, Al Faisaliah
 * pyramid, domes and minarets (same design language as the email
 * header skyline). Shared by the login carousel panel and auth side.
 * Purely decorative: aria-hidden, pointer-events-none.
 */
export const HazirSkyline: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    aria-hidden="true"
    data-testid="hazir-skyline"
    viewBox="0 0 440 120"
    preserveAspectRatio="none"
    className={cn("pointer-events-none select-none", className)}
  >
    {/* Back row — distant towers */}
    <path
      d="M0 120 L0 84 L24 84 L24 58 L38 58 L38 88 L120 88 L120 66 L144 66 L144 92 L262 92 L262 70 L286 70 L286 94 L440 94 L440 120 Z"
      fill="rgba(56,189,248,0.18)"
    />
    {/* Al Faisaliah pyramid + sphere */}
    <path d="M52 120 L84 26 L116 120 Z" fill="rgba(4,12,24,0.72)" />
    <circle cx="84" cy="62" r="7" fill="rgba(125,211,252,0.5)" />
    {/* Kingdom Centre — tapered tower with arch cutout */}
    <path
      fillRule="evenodd"
      d="M176 120 L188 22 Q215 12 242 22 L254 120 Z M198 120 L204 58 Q215 44 226 58 L232 120 Z"
      fill="rgba(4,12,24,0.78)"
    />
    {/* Minaret */}
    <path
      d="M306 120 L310 120 L311 52 L306 52 L306 46 L311 46 L315 30 L319 46 L324 46 L324 52 L319 52 L320 120 L324 120 L324 120 L306 120 Z"
      fill="rgba(4,12,24,0.72)"
    />
    {/* Dome + low crenellated buildings */}
    <path
      d="M0 120 L0 100 L16 100 L16 94 L24 94 L24 100 L44 100 L44 120 Z M124 120 L124 102 L140 102 L140 96 L148 96 L148 102 L168 102 L168 120 Z M262 120 L262 104 L292 104 L292 120 Z M332 120 L332 96 Q362 66 392 96 L392 120 Z M398 120 L398 102 L414 102 L414 96 L422 96 L422 102 L440 102 L440 120 Z"
      fill="rgba(4,12,24,0.72)"
    />
    <path d="M360 74 L362 62 L364 74 Z" fill="rgba(4,12,24,0.72)" />
    {/* Lit windows */}
    <g fill="rgba(125,211,252,0.55)">
      <rect x="206" y="34" width="4" height="6" />
      <rect x="220" y="34" width="4" height="6" />
      <rect x="80" y="88" width="4" height="6" />
      <rect x="356" y="104" width="4" height="6" />
      <rect x="132" y="108" width="4" height="6" />
      <rect x="28" y="68" width="4" height="6" />
      <rect x="270" y="80" width="4" height="6" />
    </g>
  </svg>
);
