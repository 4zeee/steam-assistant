// Steam storefront regions. `cc` is the country code sent to the store API;
// `currency` drives client-side money formatting for computed totals.
export const REGIONS = [
  { cc: "us", currency: "USD", label: "United States", flag: "🇺🇸" },
  { cc: "ca", currency: "CAD", label: "Canada", flag: "🇨🇦" },
  { cc: "gb", currency: "GBP", label: "United Kingdom", flag: "🇬🇧" },
  { cc: "de", currency: "EUR", label: "Eurozone (DE)", flag: "🇪🇺" },
  { cc: "in", currency: "INR", label: "India", flag: "🇮🇳" },
  { cc: "au", currency: "AUD", label: "Australia", flag: "🇦🇺" },
  { cc: "br", currency: "BRL", label: "Brazil", flag: "🇧🇷" },
  { cc: "jp", currency: "JPY", label: "Japan", flag: "🇯🇵" },
  { cc: "kr", currency: "KRW", label: "South Korea", flag: "🇰🇷" },
  { cc: "cn", currency: "CNY", label: "China", flag: "🇨🇳" },
  { cc: "mx", currency: "MXN", label: "Mexico", flag: "🇲🇽" },
  { cc: "za", currency: "ZAR", label: "South Africa", flag: "🇿🇦" },
];

export const DEFAULT_REGION = REGIONS[0];

export function regionByCc(cc) {
  return REGIONS.find((r) => r.cc === cc) || DEFAULT_REGION;
}
