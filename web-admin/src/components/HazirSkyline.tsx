import React from "react";
import { cn } from "./ui/cn";

/**
 * Hazir Gulf skyline / castle backdrop — shared by the auth card header
 * and the carousel panel so both sides of the login carry the same
 * buildings illustration language (navy silhouettes, sky accents).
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
    {/* Back row — distant towers, domes and minaret */}
    <path
      d="M0 120 L0 78 L26 78 L26 52 L40 52 L40 82 L64 82 L64 34 L78 20 L92 34 L92 84 L120 84 L120 58 L146 58 L146 88 L174 88 L174 40 L188 40 L196 18 L204 40 L218 40 L218 86 L248 86 L248 62 L274 62 L274 90 L302 90 L302 46 L318 46 L326 30 L334 46 L350 46 L350 84 L378 84 L378 66 L406 66 L406 92 L440 92 L440 120 Z"
      fill="rgba(56,189,248,0.22)"
    />
    {/* Castle crenellations + main silhouette */}
    <path
      d="M0 120 L0 92 L18 92 L18 84 L26 84 L26 92 L44 92 L44 70 L58 70 L58 62 L66 62 L66 70 L82 70 L82 96 L108 96 L108 76 L124 60 L140 76 L140 98 L166 98 L166 80 L182 80 L182 72 L190 72 L190 80 L206 80 L206 100 L234 100 L234 84 L258 84 L258 102 L284 102 L284 78 L300 78 L308 64 L316 78 L332 78 L332 98 L358 98 L358 86 L374 86 L374 78 L382 78 L382 86 L398 86 L398 104 L440 104 L440 120 Z"
      fill="rgba(4,12,24,0.72)"
    />
    {/* Lit windows */}
    <g fill="rgba(125,211,252,0.55)">
      <rect x="70" y="44" width="4" height="6" />
      <rect x="82" y="56" width="4" height="6" />
      <rect x="192" y="52" width="4" height="6" />
      <rect x="322" y="58" width="4" height="6" />
      <rect x="126" y="84" width="4" height="6" />
      <rect x="290" y="88" width="4" height="6" />
      <rect x="364" y="92" width="4" height="6" />
      <rect x="48" y="80" width="4" height="6" />
    </g>
  </svg>
);
