// Tray icons: small flat drawings of each Garage part in the spec palette.
import type { ReactElement } from "react";

export const ICONS: Record<string, ReactElement> = {
  source: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M4 5 H30 L20 22 H14 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <rect x="13" y="21" width="8" height="8" fill="#B87333" stroke="#2B2622" strokeWidth="2" />
      <circle cx="17" cy="11" r="3.5" fill="#C9CCD1" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  ramp: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M2 9 L32 22 L32 27 L2 14 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="9" cy="6" r="3.5" fill="#C9CCD1" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  bin: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M4 6 H8 V26 H26 V6 H30 V30 H4 Z" fill="#B87333" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="17" cy="20" r="4.5" fill="#F2C14E" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  funnel: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M2 6 L6 6 L16 20 L16 30 L13 30 L13 21 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <path d="M32 6 L28 6 L18 20 L18 30 L21 30 L21 21 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  ),
  bumper: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <circle cx="17" cy="17" r="11" fill="#B87333" stroke="#2B2622" strokeWidth="2" />
      <circle cx="17" cy="17" r="5" fill="#F2C14E" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  splitter: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <rect x="5" y="24" width="24" height="4" fill="#B08D57" stroke="#2B2622" strokeWidth="2" />
      <path d="M17 6 V18 M17 18 L8 14 M17 18 L26 14" stroke="#4F8A7B" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  ),
  domino: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <rect x="2" y="27" width="30" height="4" fill="#B08D57" stroke="#2B2622" strokeWidth="1.5" />
      <path d="M5 27 L11 13 L13 14 L7 27 Z" fill="#E8DCC2" stroke="#2B2622" strokeWidth="1.5" />
      <rect x="16" y="11" width="3" height="16" fill="#E8DCC2" stroke="#2B2622" strokeWidth="1.5" />
      <rect x="25" y="11" width="3" height="16" fill="#E8DCC2" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  seesaw: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M17 19 L23 30 L11 30 Z" fill="#B87333" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <path d="M2 23 L32 13 L32 16 L2 26 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="28" cy="9" r="3.5" fill="#C9CCD1" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
};
