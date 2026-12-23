/**
 * The words that promise or price upside (gate G5): what no United Planet or
 * ReGen Civics surface may say. One list, read by the gate that scans the code
 * (check-fund-claims.mjs) and by the server when an editor saves words that
 * live in the database, where that gate can't see them
 * (server/lib/moneyClaims.ts).
 *
 * On its own, and doing nothing when imported, because the server bundles it:
 * the gate itself runs its scan, and exits, when it is the program started.
 */
// Each rule: a label for the report and a global regex. Most are
// case-insensitive; the acronyms (IRR, ROI, LP, NAV) are case-sensitive so
// ordinary words and identifiers never trip them.
const L = "(?<![A-Za-z0-9_])"; // left word edge that also treats _ as a word char
const R = "(?![A-Za-z0-9_])";

export const G5_RULES = [
  { label: "IRR", re: new RegExp(`${L}IRR${R}`, "g") },
  { label: "ROI", re: new RegExp(`${L}ROI${R}`, "g") },
  {
    label: "returns (financial)",
    re: /\b(target(?:ed)?|expected|projected|annual(?:i[sz]ed|ly)?|net|blended|financial|investor|healthy|durable|base[- ]case|cash|total|preferred|equity|portfolio|fund)\s+returns?\b/gi,
  },
  { label: "return on investment", re: /\breturns?\s+(?:of|on)\s+(?:investment|capital)\b/gi },
  { label: "returns flow", re: /\breturns?\s+(?:come|comes|flow|flows|accrue|accrues|are\s+designed|generated)\b/gi },
  {
    label: "percent near a return word",
    // A number has at most 21 characters here: with no end to it, a long run of
    // digits was read again from each one.
    // "returns" is plural only: the singular is the JavaScript keyword far more
    // often than a financial return (return { text: "0%" }).
    re: /\d[\d.,]{0,20}\s*(?:%|percent)[^.\n]{0,40}?\b(?:returns|IRR|yields?|appreciation|annually|per\s+annum|distributions?|dividends?)\b|\b(?:returns|IRR|yields?|appreciation|distributions?|dividends?)\b[^.\n]{0,40}?\d[\d.,]{0,20}\s*(?:%|percent)/gi,
  },
  {
    label: "yield",
    re: /\b(?:cash|staking|annual|target(?:ed)?|current|dividend|investor|financial|ongoing|additional)\s+yields?\b|\byield\s+farming\b|\bstake\s+for\s+yield\b/gi,
  },
  {
    label: "appreciation",
    re: /\b(?:token|land|asset|equity|price|value|capital)\s+(?:value\s+)?appreciation\b|\bappreciating\s+(?:assets?|land|regenerative\s+land)\b/gi,
  },
  {
    label: "exchange listing",
    re: /\b(?:exchange|token|secondary[- ]market)\s+listings?\b|\blisted\s+on\s+(?:crypto\s+)?exchanges?\b|\blist(?:ed|ing)?\s+on\s+(?:coinbase|kraken|binance)\b|\blistings?\s+on\s+(?:coinbase|kraken|binance)\b/gi,
  },
  { label: "secondary market", re: /\bsecondary\s+markets?\b/gi },
  { label: "index fund", re: /\bindex\s+(?:fund|token)s?\b/gi },
  { label: "direct investment", re: /\bdirect(?:ly)?\s+invest(?:ment|ments|ing|s)?\b|\binvest(?:ing)?\s+directly\b/gi },
  {
    label: "invest in land projects",
    re: /\binvest(?:s|ing|ment|ments)?\s+(?:in|into|through)\s+(?:regenerative\s+)?(?:land\b|land\s+projects?|the\s+(?:regenerative\s+)?(?:fund|movement|transition|renaissance)|the\s+reGen\s+civics|reGen\s+civics|us\b)/gi,
  },
  {
    label: "investment offer",
    re: /\b(?:investment\s+(?:opportunit(?:y|ies)|vehicles?|thesis|minimums?|process|memo)|investable\s+(?:asset|vehicle|projects?)|minimum\s+(?:investment|commitment)s?)\b/gi,
  },
  { label: "accredited investor", re: /\baccredited\s+investors?\b/gi },
  {
    label: "fund terms",
    re: /\b(?:carried\s+interest|preferred\s+return|management\s+fees?|limited\s+partners?|general\s+partners?|subscription\s+agreements?|private\s+placement|capital\s+calls?|net\s+asset\s+value|tender\s+offers?|redemption\s+windows?)\b/gi,
  },
  { label: "LP", re: new RegExp(`${L}LPs?${R}`, "g") },
  { label: "Fund I / II / III", re: /\bFund\s+(?:I{1,3}|IV)\b/g },
  {
    label: "land-backed security",
    re: /\bland[- ]backed\s+(?:securit(?:y|ies)|investments?|collateral|financial|stablecoins?)\b/gi,
  },
  {
    label: "distributions to holders",
    re: /\b(?:quarterly|profit|cash|portfolio|fund)\s+distributions?\b|\bdistributions?\s+(?:to|for)\s+(?:investors|token\s+holders|holders|LPs)\b|\bshare\s+in\s+(?:the\s+)?profits\b|\bclaim\s+on\s+(?:fund\s+)?(?:returns|distributions|profits)\b/gi,
  },
  { label: "tokens for money", re: /\bexchange[d]?\s+(?:them\s+)?for\s+USD\b|\b(?:sell|trade)\s+(?:your\s+)?tokens\b/gi },
  { label: "venture fund", re: /\bventure(?:\s+capital)?\s+fund\b/gi },
  { label: "investment fund", re: /\binvestment\s+funds?\b/gi },
  {
    label: "portfolio",
    re: /\b(?:diversified|land|project|investment|fund)\s+portfolio\b|\bportfolio\s+(?:of\s+land|returns|distributions|value|construction|strategy|companies)\b|\b(?:in|into|across)\s+(?:our|the)\s+portfolio\b/gi,
  },
  { label: "asset class", re: /\basset\s+class\b/gi },
  {
    label: "liquidity promise",
    re: /\b(?:investor|token|progressive|exit)\s+liquidity\b|\bliquidity\s+(?:pools?|events?|windows?|pathways?)\b/gi,
  },
  { label: "token price", re: /\btoken\s+price\b|\bcurrently\s+valued\s+at\s+\$/gi },
];
