// Detroit property tax estimate after a sale.
// Rates: Wayne County 2026 Apportionment Report (Oct 15, 2026), City of Detroit /
// Detroit school district totals. Downtown Development Authority levy not included.
// UPDATE THESE EACH FALL when the county publishes the new report.
export const TAX_YEAR = 2026;
export const NON_HOMESTEAD_MILLS = 82.1017;
export const SCHOOL_OPERATING_MILLS = 18; // removed on the part you live in (PRE)
export const ADMIN_FEE = 0.01;            // most the city may add under state law
export const DEFAULT_TRASH_FEE = 270;     // Detroit solid waste fee, 2026

const DETROIT_ZIPS = new Set([
  "48201","48202","48203","48204","48205","48206","48207","48208","48209","48210",
  "48211","48212","48213","48214","48215","48216","48217","48219","48221","48223",
  "48224","48226","48227","48228","48234","48235","48238",
]);
// These ZIPs also cover another city with its own tax rate.
const SHARED_ZIPS = { "48203": "Highland Park", "48212": "Hamtramck" };

export const isDetroitZip = (zip) => DETROIT_ZIPS.has(zip);
export const sharedZipCity = (zip) => SHARED_ZIPS[zip] || null;

// Taxable value resets to the SEV the year after a sale. Half the price is the
// planning estimate; use the assessor's SEV when it is higher.
export const taxableValueAfterSale = (price, sev) => Math.max(price / 2, sev || 0);

// ownerShare: 0 = full rental, 0.5 = you live in half, 1 = you live in all of it.
export const millsFor = (ownerShare) => NON_HOMESTEAD_MILLS - SCHOOL_OPERATING_MILLS * ownerShare;

export function yearlyTax({ price, sev, ownerShare, trashFee }) {
  return taxableValueAfterSale(price, sev) * millsFor(ownerShare) / 1000 * (1 + ADMIN_FEE) + trashFee;
}
