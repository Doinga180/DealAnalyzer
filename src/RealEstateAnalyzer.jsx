import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_TRASH_FEE, TAX_YEAR, isDetroitZip, millsFor, sharedZipCity,
  taxableValueAfterSale, yearlyTax,
} from "./detroitTaxes";

const STORAGE_KEY = "real-estate-analyzer-v5";

const C = {
  pageBg:        "#f1f5f9",
  cardBg:        "#ffffff",
  surfaceBg:     "#f8fafc",
  border:        "#e2e8f0",
  borderStrong:  "#cbd5e1",
  textPrimary:   "#0f172a",
  textSecondary: "#475569",
  textTertiary:  "#94a3b8",
  green:         "#15803d",
  greenBg:       "#dcfce7",
  greenBorder:   "#86efac",
  red:           "#b91c1c",
  redBg:         "#fee2e2",
  redBorder:     "#fca5a5",
};

const DEFAULTS = {
  address: "",
  zip: "48215",
  purchasePrice: 130000,
  downPaymentPercent: 0.03,
  interestRate: 0.065,
  annualPmiRate: 0.008,
  closingPercent: 0.03,
  capex: 0,
  units: 2,
  targetPerDoor: 175,
  rentUnit1: 1000,
  currentYourUnitRent: 1000,
  improvedYourUnitRent: 1350,
  taxes: 400,
  homesteadYearlyTaxes: 0,
  nonHomesteadYearlyTaxes: 0,
  sev: 0,
  ownerSharePct: 0,
  trashFee: DEFAULT_TRASH_FEE,
  sellerYearlyTaxes: 0,
  insurance: 175,
  utilities: 160,
  floodInsuranceRequired: false,
  floodInsurance: 0,
};

const ZIP_GUIDANCE = {
  "48215": { marketNote: "Detroit east side / Jefferson-Chalmers. Watch flood exposure.", marketRentToday: "2-bed: $800–950 | 3-bed: $950–1,200", marketRentImproved: "2-bed: $900–1,050 | 3-bed: $1,100–1,300", section8: "2-bed: ~$1,200–1,400 | 3-bed: ~$1,450–1,700" },
  "48224": { marketNote: "Detroit east side. Block-by-block matters.", marketRentToday: "2-bed: $850–1,000 | 3-bed: $1,000–1,250", marketRentImproved: "2-bed: $950–1,100 | 3-bed: $1,150–1,400", section8: "2-bed: ~$1,200–1,400 | 3-bed: ~$1,450–1,700" },
  "48221": { marketNote: "Stronger Detroit area. Better long-term hold profile.", marketRentToday: "2-bed: $1,000–1,300 | 3-bed: $1,300–1,700", marketRentImproved: "2-bed: $1,150–1,450 | 3-bed: $1,450–1,850", section8: "2-bed: ~$1,300–1,500 | 3-bed: ~$1,550–1,850" },
  "48234": { marketNote: "Detroit value area. Stay conservative.", marketRentToday: "2-bed: $800–950 | 3-bed: $950–1,150", marketRentImproved: "2-bed: $875–1,025 | 3-bed: $1,050–1,250", section8: "2-bed: ~$1,200–1,400 | 3-bed: ~$1,450–1,700" },
  "48205": { marketNote: "Higher-risk Detroit area. Buy very right.", marketRentToday: "2-bed: $750–900 | 3-bed: $900–1,100", marketRentImproved: "2-bed: $825–975 | 3-bed: $1,000–1,200", section8: "2-bed: ~$1,200–1,400 | 3-bed: ~$1,450–1,700" },
  "48203": { marketNote: "Mixed Detroit area. Verify block and condition.", marketRentToday: "2-bed: $800–950 | 3-bed: $950–1,150", marketRentImproved: "2-bed: $900–1,050 | 3-bed: $1,050–1,250", section8: "2-bed: ~$1,200–1,400 | 3-bed: ~$1,450–1,700" },
  "48204": { marketNote: "Detroit west-side value area. Condition matters.", marketRentToday: "2-bed: $800–950 | 3-bed: $950–1,200", marketRentImproved: "2-bed: $900–1,050 | 3-bed: $1,050–1,300", section8: "2-bed: ~$1,200–1,400 | 3-bed: ~$1,450–1,700" },
  "43609": { marketNote: "Toledo south-end. Cash-flow focused.", marketRentToday: "2-bed: $700–850 | 3-bed: $850–1,050", marketRentImproved: "2-bed: $775–900 | 3-bed: $925–1,150", section8: "2-bed: ~$950–1,150 | 3-bed: ~$1,150–1,400" },
  "43605": { marketNote: "Toledo east-side value area. Stay realistic.", marketRentToday: "2-bed: $650–800 | 3-bed: $800–1,000", marketRentImproved: "2-bed: $725–875 | 3-bed: $900–1,100", section8: "2-bed: ~$950–1,150 | 3-bed: ~$1,150–1,400" },
  "43610": { marketNote: "Toledo value area. Price discipline matters.", marketRentToday: "2-bed: $675–825 | 3-bed: $825–1,000", marketRentImproved: "2-bed: $750–900 | 3-bed: $900–1,100", section8: "2-bed: ~$950–1,150 | 3-bed: ~$1,150–1,400" },
};

const TAX_REFERENCE_SEVS = [50000, 60000, 70000, 80000, 90000, 100000];

// Dollar amounts: accepts $, commas and cents.
function parseMoney(raw) {
  const n = Number(String(raw ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
// Percent boxes: "7.2", "7.2%" and "0.072" all mean 7.2%. Stored as 0.072.
// percentFrom: numbers this big or bigger are read as a percent, smaller ones as a decimal.
// PMI runs under 1%, so its box uses 0.1: "0.8" and "0.008" both mean 0.8%.
function parsePercent(raw, percentFrom = 1) {
  const text = String(raw ?? "");
  const n = Number(text.replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n)) return 0;
  return text.includes("%") || n >= percentFrom ? n / 100 : n;
}
const fmt    = (n) => Number.isFinite(n) ? new Intl.NumberFormat("en-US", { style:"currency", currency:"USD", maximumFractionDigits:0 }).format(n) : "$0";
const fmtDec = (n) => Number.isFinite(n) ? new Intl.NumberFormat("en-US", { style:"currency", currency:"USD", maximumFractionDigits:2 }).format(n) : "$0.00";
const fmtPct = (n) => Number.isFinite(n) ? `${n.toFixed(1)}%` : "0.0%";
const fmtRate = (n) => `${Number((Number(n || 0) * 100).toFixed(4))}%`;
const fmtW   = (v) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n.toLocaleString("en-US") : "0"; };

function calcMortgage(price, dpPct, rate) {
  const loan = price * (1 - dpPct), mr = rate / 12, n = 360;
  if (mr === 0) return loan / n;
  return loan * ((mr * Math.pow(1 + mr, n)) / (Math.pow(1 + mr, n) - 1));
}
function calcPmi(price, dpPct, pmiRate) { return (price * (1 - dpPct) * pmiRate) / 12; }
// Your unit's share of the building. Blank or 0 = split evenly between units.
function ownerShare(inputs) {
  const units = inputs.units > 0 ? inputs.units : 1;
  return inputs.ownerSharePct > 0 ? Math.min(inputs.ownerSharePct, 100) / 100 : 1 / units;
}
// Monthly taxes at a given price. A typed yearly amount always wins; then the
// Detroit estimate; then the monthly fallback for ZIPs outside Detroit.
function monthlyTaxes(price, inputs, livingThere) {
  const typed = livingThere ? inputs.homesteadYearlyTaxes : inputs.nonHomesteadYearlyTaxes;
  if (typed > 0) return typed / 12;
  if (!isDetroitZip(inputs.zip)) return inputs.taxes;
  return yearlyTax({ price, sev: inputs.sev, trashFee: inputs.trashFee,
    ownerShare: livingThere ? ownerShare(inputs) : 0 }) / 12;
}
function perDoorAtPrice(price, inputs, totalRent, flood) {
  const units = inputs.units > 0 ? inputs.units : 1;
  const expenses = calcMortgage(price, inputs.downPaymentPercent, inputs.interestRate)
    + calcPmi(price, inputs.downPaymentPercent, inputs.annualPmiRate)
    + monthlyTaxes(price, inputs, false) + inputs.insurance + inputs.utilities + totalRent * 0.08 + flood;
  return (totalRent * 0.95 - expenses) / units;
}
// Highest price (rounded down to $100) that still meets the target per door.
function maxOffer(inputs, totalRent, flood) {
  const ok = (p) => perDoorAtPrice(p, inputs, totalRent, flood) >= inputs.targetPerDoor;
  if (!ok(1000)) return 0;
  let lo = 10, hi = 100000; // hundreds of dollars: $1,000 to $10,000,000
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ok(mid * 100)) lo = mid; else hi = mid - 1;
  }
  return lo * 100;
}
function compute(inputs) {
  const flood   = inputs.floodInsuranceRequired ? inputs.floodInsurance : 0;
  const units   = inputs.units > 0 ? inputs.units : 1;
  const dp      = inputs.purchasePrice * inputs.downPaymentPercent;
  const closing = inputs.purchasePrice * inputs.closingPercent;
  const totalCash = dp + closing + inputs.capex;
  const loan    = inputs.purchasePrice - dp;
  const mortgage = calcMortgage(inputs.purchasePrice, inputs.downPaymentPercent, inputs.interestRate);
  const pmi     = calcPmi(inputs.purchasePrice, inputs.downPaymentPercent, inputs.annualPmiRate);
  const hTaxMo  = monthlyTaxes(inputs.purchasePrice, inputs, true);
  const nhTaxMo = monthlyTaxes(inputs.purchasePrice, inputs, false);
  const ownerMaint = inputs.rentUnit1 * 0.08;
  const ownerOOP   = mortgage + pmi + hTaxMo + inputs.insurance + inputs.utilities + flood + ownerMaint - inputs.rentUnit1;
  const firstYearTaxMo = inputs.sellerYearlyTaxes / 12;
  const firstYearOOP   = ownerOOP - hTaxMo + firstYearTaxMo;
  const curTotal = inputs.rentUnit1 + inputs.currentYourUnitRent;
  const curMaint = curTotal * 0.08;
  const curOpEx  = nhTaxMo + inputs.insurance + inputs.utilities + curMaint + flood;
  const curNoi   = curTotal * 0.95 - curOpEx;
  const curDebt  = mortgage + pmi;
  const curCF    = curTotal * 0.95 - curOpEx - curDebt;
  const curPerDoor = curCF / units;
  const curCoC   = totalCash > 0 ? (curCF * 12 / totalCash) * 100 : 0;
  const impTotal = inputs.rentUnit1 + inputs.improvedYourUnitRent;
  const impMaint = impTotal * 0.08;
  const impOpEx  = nhTaxMo + inputs.insurance + inputs.utilities + impMaint + flood;
  const impNoi   = impTotal * 0.95 - impOpEx;
  const impDebt  = mortgage + pmi;
  const impCF    = impTotal * 0.95 - impOpEx - impDebt;
  const impPerDoor = impCF / units;
  const impCoC   = totalCash > 0 ? (impCF * 12 / totalCash) * 100 : 0;
  const mao        = maxOffer(inputs, impTotal, flood);
  const maoCurrent = maxOffer(inputs, curTotal, flood);
  return {
    flood, dp, closing, totalCash, loan, mortgage, pmi, hTaxMo, nhTaxMo,
    ownerOOP, ownerMaint, curTotal, curMaint, curOpEx, curNoi, curDebt, curCF, curPerDoor, curCoC,
    impTotal, impMaint, impOpEx, impNoi, impDebt, impCF, impPerDoor, impCoC, mao, maoCurrent, firstYearTaxMo, firstYearOOP,
    passStatus: impPerDoor >= inputs.targetPerDoor ? "PASS" : "FAIL",
  };
}

function vc(color) {
  if (color === "green") return C.green;
  if (color === "red")   return C.red;
  return C.textPrimary;
}

function Badge({ pass }) {
  return (
    <span style={{ display:"inline-block", padding:"3px 10px", borderRadius:999, fontSize:12, fontWeight:600,
      background: pass ? C.greenBg : C.redBg, color: pass ? C.green : C.red,
      border:`1px solid ${pass ? C.greenBorder : C.redBorder}` }}>
      {pass ? "PASS" : "FAIL"}
    </span>
  );
}

function Card({ title, children }) {
  return (
    <div style={{ background:C.cardBg, border:`1px solid ${C.border}`, borderRadius:12, marginBottom:12, overflow:"hidden" }}>
      {title && (
        <div style={{ padding:"11px 16px", borderBottom:`1px solid ${C.border}`,
          fontSize:11, fontWeight:600, color:C.textTertiary, textTransform:"uppercase", letterSpacing:"0.07em" }}>
          {title}
        </div>
      )}
      <div style={{ padding:"4px 16px 14px" }}>{children}</div>
    </div>
  );
}

function Row({ label, value, color, last=false, large=false, wrap=false }) {
  return (
    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center",
      padding:"9px 0", borderBottom: last ? "none" : `1px solid ${C.border}` }}>
      <span style={{ fontSize:14, color:C.textSecondary, paddingRight:8, flexShrink:1 }}>{label}</span>
      <span style={{ fontSize:large?20:14, fontWeight:large?600:500, color:vc(color),
        fontVariantNumeric:"tabular-nums", whiteSpace: wrap ? "normal" : "nowrap", textAlign:"right", flexShrink: wrap ? 1 : 0 }}>
        {value}
      </span>
    </div>
  );
}

function MetricGrid({ items }) {
  return (
    <div style={{ display:"grid", gridTemplateColumns:"repeat(2, minmax(0,1fr))", gap:10, marginTop:4, marginBottom:4 }}>
      {items.map(({ label, value, color }) => (
        <div key={label} style={{ background:C.surfaceBg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 12px" }}>
          <div style={{ fontSize:12, color:C.textTertiary, marginBottom:4 }}>{label}</div>
          <div style={{ fontSize:18, fontWeight:600, color:vc(color), fontVariantNumeric:"tabular-nums" }}>{value}</div>
        </div>
      ))}
    </div>
  );
}

function Field({ label, value, onChange, type="whole", span=1, disabled=false, hint, placeholder="" }) {
  // While you type, show exactly what you typed. Tidy it up when you leave the box.
  const [draft, setDraft] = useState(null);
  const shown = type==="whole" ? fmtW(value) : type==="percent" ? fmtRate(value) : String(value??"");
  return (
    <label style={{ display:"flex", flexDirection:"column", gridColumn:`span ${span}` }}>
      <span style={{ fontSize:13, color:C.textSecondary, marginBottom:4 }}>{label}</span>
      {hint && <span style={{ fontSize:11, color:C.textTertiary, marginBottom:4 }}>{hint}</span>}
      <input type="text"
        inputMode={type==="text" ? "numeric" : "decimal"}
        value={draft ?? shown}
        onFocus={(e) => e.target.select()}
        onBlur={() => setDraft(null)}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => { if (type !== "text") setDraft(e.target.value); onChange(e); }}
        style={{ width:"100%", padding:"10px 12px", borderRadius:8,
          border:`1px solid ${C.borderStrong}`,
          background: disabled ? C.surfaceBg : C.cardBg,
          color:C.textPrimary, fontSize:14, boxSizing:"border-box",
          fontVariantNumeric:"tabular-nums", outline:"none" }} />
    </label>
  );
}

function ScenarioCard({ title, pass, children }) {
  return (
    <div style={{ background:C.cardBg, border:`1px solid ${C.border}`, borderRadius:12, marginBottom:12, overflow:"hidden" }}>
      <div style={{ padding:"12px 16px", borderBottom:`1px solid ${C.border}`,
        display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <span style={{ fontSize:14, fontWeight:600, color:C.textPrimary }}>{title}</span>
        <Badge pass={pass} />
      </div>
      <div style={{ padding:"4px 16px 14px" }}>{children}</div>
    </div>
  );
}

function AnalyzeTab({ inputs, set, setWhole, setPct, reset, setSavedDeals, results }) {
  const fg = { display:"grid", gridTemplateColumns:"repeat(2, minmax(0,1fr))", gap:12, marginTop:4, alignItems:"end" };
  const detroit = isDetroitZip(inputs.zip);
  const sharedCity = sharedZipCity(inputs.zip);

  function saveDeal() {
    setSavedDeals((p) => [{
      id: Date.now(), savedAt: new Date().toLocaleString(), ...inputs,
      address: inputs.address.trim() || "Untitled",
      totalCash: results.totalCash, ownerOOP: results.ownerOOP,
      curPerDoor: results.curPerDoor, impPerDoor: results.impPerDoor,
      mao: results.mao, passStatus: results.passStatus,
    }, ...p]);
  }

  return (
    <>
      <Card title="Property">
        <div style={{ marginTop:8, marginBottom:12 }}>
          <span style={{ fontSize:13, color:C.textSecondary, marginBottom:4, display:"block" }}>Address</span>
          <input type="text" value={inputs.address} placeholder="Enter property address"
            onChange={(e) => set("address", e.target.value)}
            style={{ width:"100%", padding:"10px 12px", borderRadius:8, border:`1px solid ${C.borderStrong}`,
              background:C.cardBg, color:C.textPrimary, fontSize:14, boxSizing:"border-box", outline:"none" }} />
        </div>
        <div style={fg}>
          <Field label="ZIP code" value={inputs.zip} type="text"
            onChange={(e) => set("zip", e.target.value.replace(/\D/g,"").slice(0,5))} />
          <Field label="Units" value={inputs.units}
            onChange={(e) => set("units", Math.floor(parseMoney(e.target.value)))} />
          <Field label="Purchase price" value={inputs.purchasePrice}
            onChange={(e) => setWhole("purchasePrice", e.target.value)} />
          <Field label="Target / door" value={inputs.targetPerDoor}
            onChange={(e) => setWhole("targetPerDoor", e.target.value)} />
        </div>
      </Card>

      <Card title="Financing">
        <div style={fg}>
          <Field label="Down payment %" value={inputs.downPaymentPercent} type="percent"
            hint="Type 3 or 0.03"
            onChange={(e) => setPct("downPaymentPercent", e.target.value)} />
          <Field label="Interest rate" value={inputs.interestRate} type="percent"
            hint="Type 6.5 or 0.065"
            onChange={(e) => setPct("interestRate", e.target.value)} />
          <Field label="Annual PMI rate" value={inputs.annualPmiRate} type="percent"
            hint="Type 0.8 or 0.008"
            onChange={(e) => setPct("annualPmiRate", e.target.value, 0.1)} />
          <Field label="Closing cost %" value={inputs.closingPercent} type="percent"
            hint="Type 3 or 0.03"
            onChange={(e) => setPct("closingPercent", e.target.value)} />
          <Field label="CapEx / reno" value={inputs.capex} span={2}
            placeholder="Enter renovation budget"
            onChange={(e) => setWhole("capex", e.target.value)} />
        </div>
      </Card>

      <Card title="Income">
        <div style={fg}>
          <Field label="Unit 1 current rent" value={inputs.rentUnit1} span={2}
            onChange={(e) => setWhole("rentUnit1", e.target.value)} />
          <Field label="Unit 2 rent (current)" value={inputs.currentYourUnitRent}
            hint="After you move out"
            onChange={(e) => setWhole("currentYourUnitRent", e.target.value)} />
          <Field label="Unit 2 rent (updated)" value={inputs.improvedYourUnitRent}
            hint="After improvements"
            onChange={(e) => setWhole("improvedYourUnitRent", e.target.value)} />
        </div>
      </Card>

      <Card title="Property taxes">
        <div style={{ fontSize:13, color:C.textSecondary, margin:"8px 0 12px", lineHeight:1.45 }}>
          {detroit
            ? `Calculated from the price with Detroit's ${TAX_YEAR} rates, after the sale resets the taxable value.`
            : "Automatic taxes only cover Detroit ZIPs. Enter this property's taxes yourself."}
          {sharedCity && (
            <div style={{ color:C.red, marginTop:6 }}>
              {`This ZIP also covers ${sharedCity}, which has its own rate. Check which city the property is in.`}
            </div>
          )}
        </div>
        <div style={fg}>
          {detroit && <>
            <Field label="Current SEV" value={inputs.sev} hint="Optional. Used if above half the price"
              onChange={(e) => setWhole("sev", e.target.value)} />
            <Field label="Your unit, % of building" value={inputs.ownerSharePct} hint="0 = split evenly by unit"
              onChange={(e) => setWhole("ownerSharePct", e.target.value)} />
            <Field label="Trash fees / yr" value={inputs.trashFee} hint="$270 each. Confirm one or two"
              onChange={(e) => setWhole("trashFee", e.target.value)} />
          </>}
          {!detroit && (
            <Field label="Monthly taxes" value={inputs.taxes} hint="Used if no yearly amount below"
              onChange={(e) => setWhole("taxes", e.target.value)} />
          )}
          <Field label="Seller's taxes / yr" value={inputs.sellerYearlyTaxes} hint="Optional. For your first year"
            onChange={(e) => setWhole("sellerYearlyTaxes", e.target.value)} />
          <Field label="Living there / yr" value={inputs.homesteadYearlyTaxes} hint={detroit ? "Optional. Replaces estimate" : "After the sale"}
            onChange={(e) => setWhole("homesteadYearlyTaxes", e.target.value)} />
          <Field label="Full rental / yr" value={inputs.nonHomesteadYearlyTaxes} hint={detroit ? "Optional. Replaces estimate" : "After the sale"}
            onChange={(e) => setWhole("nonHomesteadYearlyTaxes", e.target.value)} />
        </div>
      </Card>

      <Card title="Expenses">
        <div style={fg}>
          <Field label="Monthly insurance" value={inputs.insurance}
            onChange={(e) => setWhole("insurance", e.target.value)} />
          <Field label="Water / utilities" value={inputs.utilities}
            onChange={(e) => setWhole("utilities", e.target.value)} />
        </div>
        <div style={{ marginTop:14, paddingTop:14, borderTop:`1px solid ${C.border}` }}>
          <label style={{ display:"flex", alignItems:"center", gap:10, cursor:"pointer" }}>
            <input type="checkbox" checked={inputs.floodInsuranceRequired}
              onChange={(e) => set("floodInsuranceRequired", e.target.checked)} />
            <span style={{ fontSize:14, color:C.textPrimary }}>Flood insurance required</span>
          </label>
          {inputs.floodInsuranceRequired && (
            <div style={{ marginTop:12 }}>
              <Field label="Monthly flood insurance" value={inputs.floodInsurance}
                onChange={(e) => setWhole("floodInsurance", e.target.value)} />
            </div>
          )}
        </div>
      </Card>

      <button onClick={saveDeal} style={{ width:"100%", padding:13, borderRadius:10, border:"none",
        background:C.textPrimary, color:"#ffffff", fontSize:15, fontWeight:600, cursor:"pointer", marginBottom:10 }}>
        Save deal
      </button>
      <button onClick={reset} style={{ width:"100%", padding:13, borderRadius:10,
        border:`1px solid ${C.border}`, background:C.cardBg,
        color:C.textSecondary, fontSize:15, fontWeight:500, cursor:"pointer", marginBottom:24 }}>
        Reset to defaults
      </button>
    </>
  );
}

function ResultsTab({ inputs, results }) {
  const zipG = ZIP_GUIDANCE[inputs.zip] || { marketNote:"No guidance for this ZIP.", marketRentToday:"—", marketRentImproved:"—", section8:"Verify manually." };
  const curPass = results.curPerDoor >= inputs.targetPerDoor;
  const impPass = results.impPerDoor >= inputs.targetPerDoor;
  const detroit = isDetroitZip(inputs.zip);
  const share   = ownerShare(inputs);
  return (
    <>
      <Card title="Cash required">
        <MetricGrid items={[
          { label:"Down payment",  value:fmt(results.dp) },
          { label:"Closing costs", value:fmt(results.closing), color:"red" },
          { label:"CapEx / reno",  value:fmt(inputs.capex),    color:"red" },
          { label:"Total needed",  value:fmt(results.totalCash) },
        ]} />
      </Card>

      <Card title="Debt service">
        <Row label="Loan amount"    value={fmt(results.loan)} />
        <Row label="Mortgage (P&I)" value={fmtDec(results.mortgage)} color="red" />
        <Row label="PMI"            value={fmtDec(results.pmi)}      color="red" />
        <Row label="Total / month"  value={fmtDec(results.mortgage + results.pmi)} color="red" last large />
      </Card>

      <Card title="Monthly costs (non-debt)">
        <Row label="Taxes, living there" value={fmtDec(results.hTaxMo)}  color="red" />
        <Row label="Taxes, full rental" value={fmtDec(results.nhTaxMo)} color="red" />
        <Row label="Insurance"           value={fmtDec(inputs.insurance)} color="red" />
        <Row label="Utilities"           value={fmtDec(inputs.utilities)} color="red" />
        {results.flood > 0 && <Row label="Flood insurance" value={fmt(results.flood)} color="red" />}
        <Row label="Maintenance (8% of rent)" value="varies" last />
      </Card>

      {detroit && (
        <Card title="How taxes were figured">
          <Row label="Taxable value after sale" value={fmt(taxableValueAfterSale(inputs.purchasePrice, inputs.sev))} />
          <Row label={`Living there (${Math.round(share * 100)}% yours)`}
            value={inputs.homesteadYearlyTaxes > 0 ? "You entered it" : `${millsFor(share).toFixed(4)} mills`} />
          <Row label="Full rental"
            value={inputs.nonHomesteadYearlyTaxes > 0 ? "You entered it" : `${millsFor(0).toFixed(4)} mills`} last />
          <div style={{ fontSize:12, color:C.textTertiary, marginTop:6, lineHeight:1.45 }}>
            {`${TAX_YEAR} Wayne County rates, plus a 1% city fee and trash. The reset hits the year after you buy. An estimate, not a bill.`}
          </div>
        </Card>
      )}

      <Card title="While living there">
        <Row label="Rent collected"      value={fmt(inputs.rentUnit1)}      color="green" />
        <Row label="Maintenance reserve" value={fmtDec(results.ownerMaint)} color="red" />
        <Row label="Out of pocket / mo"  value={fmtDec(results.ownerOOP)}
          color={results.ownerOOP < 0 ? "green" : "red"} last={!inputs.sellerYearlyTaxes} large />
        {inputs.sellerYearlyTaxes > 0 && (
          <Row label="First year, before reset" value={fmtDec(results.firstYearOOP)}
            color={results.firstYearOOP < 0 ? "green" : "red"} last />
        )}
      </Card>

      <Card title="Max allowable offer">
        <Row label="Target / door" value={fmt(inputs.targetPerDoor)} />
        <Row label="At full rent" value={results.mao > 0 ? fmt(results.mao) : "Not achievable"}
          color={results.mao > 0 ? "green" : "red"} large />
        <Row label="At current rents" value={results.maoCurrent > 0 ? fmt(results.maoCurrent) : "Not achievable"}
          color={results.maoCurrent > 0 ? "green" : "red"} last large />
      </Card>

      <ScenarioCard title="After move-out — current rents" pass={curPass}>
        <Row label="Gross rent"          value={fmt(results.curTotal)}        color="green" />
        <Row label="Vacancy (5%)"        value={fmt(results.curTotal * 0.05)} color="red" />
        <Row label="Maintenance (8%)"    value={fmtDec(results.curMaint)}     color="red" />
        <Row label="Operating expenses"  value={fmtDec(results.curOpEx)}      color="red" />
        <Row label="NOI"                 value={fmtDec(results.curNoi)}       color={results.curNoi >= 0 ? "green" : "red"} />
        <Row label="Debt service"        value={fmtDec(results.curDebt)}      color="red" />
        <Row label="Cash flow"           value={fmtDec(results.curCF)}        color={results.curCF >= 0 ? "green" : "red"} />
        <Row label="Per door"            value={fmtDec(results.curPerDoor)}   color={curPass ? "green" : "red"} large />
        <Row label="Annual cash flow"    value={fmt(results.curCF * 12)}      color={results.curCF >= 0 ? "green" : "red"} />
        <Row label="Cash-on-cash"        value={fmtPct(results.curCoC)}       color={results.curCoC >= 8 ? "green" : "red"} last />
      </ScenarioCard>

      <ScenarioCard title="After move-out — full rent" pass={impPass}>
        <Row label="Gross rent"          value={fmt(results.impTotal)}        color="green" />
        <Row label="Vacancy (5%)"        value={fmt(results.impTotal * 0.05)} color="red" />
        <Row label="Maintenance (8%)"    value={fmtDec(results.impMaint)}     color="red" />
        <Row label="Operating expenses"  value={fmtDec(results.impOpEx)}      color="red" />
        <Row label="NOI"                 value={fmtDec(results.impNoi)}       color={results.impNoi >= 0 ? "green" : "red"} />
        <Row label="Debt service"        value={fmtDec(results.impDebt)}      color="red" />
        <Row label="Cash flow"           value={fmtDec(results.impCF)}        color={results.impCF >= 0 ? "green" : "red"} />
        <Row label="Per door"            value={fmtDec(results.impPerDoor)}   color={impPass ? "green" : "red"} large />
        <Row label="Annual cash flow"    value={fmt(results.impCF * 12)}      color={results.impCF >= 0 ? "green" : "red"} />
        <Row label="Cash-on-cash"        value={fmtPct(results.impCoC)}       color={results.impCoC >= 8 ? "green" : "red"} last />
      </ScenarioCard>

      <Card title="ZIP guidance">
        <Row label="ZIP"           value={inputs.zip} />
        <Row label="Note"          value={zipG.marketNote} wrap />
        <Row label="Rent today"    value={zipG.marketRentToday}    color="green" wrap />
        <Row label="Rent improved" value={zipG.marketRentImproved} color="green" wrap />
        <Row label="Section 8"     value={zipG.section8}           color="green" last wrap />
      </Card>

      {detroit && (
        <Card title={`Detroit tax reference — ${TAX_YEAR} rates`}>
          {TAX_REFERENCE_SEVS.map((sev, i) => {
            const at = (ownerPart) => fmt(sev * millsFor(ownerPart) / 1000);
            return (
              <Row key={sev} label={`SEV ${fmt(sev)}`} value={`${at(1)} / ${at(0)}`}
                last={i === TAX_REFERENCE_SEVS.length - 1} />
            );
          })}
          <div style={{ fontSize:12, color:C.textTertiary, marginTop:6 }}>Full homestead / non-homestead per year, before fees</div>
        </Card>
      )}
    </>
  );
}

function DealsTab({ savedDeals, setSavedDeals, setInputs, setActiveTab }) {
  function load(deal) {
    setInputs(Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, deal[k] ?? DEFAULTS[k]])));
    setActiveTab("analyze");
  }
  if (savedDeals.length === 0)
    return (
      <div style={{ textAlign:"center", padding:"48px 0", color:C.textTertiary, fontSize:14 }}>
        No saved deals yet.<br />Fill out a deal and tap Save.
      </div>
    );
  return (
    <>
      {savedDeals.map((deal) => {
        const pass = deal.passStatus === "PASS";
        return (
          <div key={deal.id} style={{ background:C.cardBg, border:`1px solid ${C.border}`, borderRadius:12, marginBottom:12, overflow:"hidden" }}>
            <div style={{ padding:"14px 16px" }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:10 }}>
                <div>
                  <div style={{ fontSize:15, fontWeight:600, color:C.textPrimary }}>{deal.address || "Untitled"}</div>
                  <div style={{ fontSize:12, color:C.textTertiary, marginTop:2 }}>{deal.savedAt}</div>
                </div>
                <Badge pass={pass} />
              </div>
              <div style={{ height:1, background:C.border, marginBottom:10 }} />
              <div style={{ display:"grid", gridTemplateColumns:"repeat(2, minmax(0,1fr))", gap:8 }}>
                {[
                  { label:"Cash needed",        value:fmt(deal.totalCash),     color:null },
                  { label:"While there / mo",   value:fmtDec(deal.ownerOOP),   color: deal.ownerOOP < 0 ? "green" : "red" },
                  { label:"Per door (current)", value:fmtDec(deal.curPerDoor), color: deal.curPerDoor >= deal.targetPerDoor ? "green" : "red" },
                  { label:"Per door (full)",    value:fmtDec(deal.impPerDoor), color: deal.impPerDoor >= deal.targetPerDoor ? "green" : "red" },
                  { label:"Max offer (full)",                value: deal.mao > 0 ? fmt(deal.mao) : "—", color:null },
                  { label:"Purchase price",     value:fmt(deal.purchasePrice), color:null },
                ].map(({ label, value, color }) => (
                  <div key={label} style={{ background:C.surfaceBg, borderRadius:8, padding:"8px 10px" }}>
                    <div style={{ fontSize:11, color:C.textTertiary, marginBottom:3 }}>{label}</div>
                    <div style={{ fontSize:15, fontWeight:600, color:vc(color) }}>{value}</div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop:12, display:"flex", gap:8 }}>
                <button onClick={() => load(deal)} style={{ padding:"8px 16px", borderRadius:8,
                  border:`1px solid ${C.borderStrong}`, background:C.cardBg,
                  color:C.textPrimary, fontSize:13, fontWeight:500, cursor:"pointer" }}>Load</button>
                <button onClick={() => setSavedDeals((p) => p.filter((d) => d.id !== deal.id))} style={{ padding:"8px 16px", borderRadius:8,
                  border:`1px solid ${C.redBorder}`, background:"transparent",
                  color:C.red, fontSize:13, fontWeight:500, cursor:"pointer" }}>Delete</button>
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}

export default function App() {
  const [inputs, setInputs] = useState(DEFAULTS);
  const set      = (k, v)   => setInputs((p) => ({ ...p, [k]: v }));
  const setWhole = (k, raw) => set(k, parseMoney(raw));
  const setPct   = (k, raw, percentFrom) => set(k, parsePercent(raw, percentFrom));
  const reset    = ()       => setInputs(DEFAULTS);

  const [activeTab,  setActiveTab]  = useState("analyze");
  const [savedDeals, setSavedDeals] = useState(() => {
    try { const p = JSON.parse(localStorage.getItem(STORAGE_KEY)); return Array.isArray(p) ? p : []; }
    catch { return []; }
  });

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(savedDeals)); }, [savedDeals]);

  const results = useMemo(() => compute(inputs), [inputs]);

  const tabs = [
    { id:"analyze", label:"Analyze" },
    { id:"results", label:"Results" },
    { id:"deals",   label: savedDeals.length > 0 ? `Saved (${savedDeals.length})` : "Saved" },
  ];

  // Inject global styles to force light mode and fix body background
  useEffect(() => {
    document.body.style.margin = "0";
    document.body.style.padding = "0";
    document.body.style.background = C.pageBg;
    document.body.style.colorScheme = "light";
    document.documentElement.style.colorScheme = "light";
  }, []);

  // Start each tab at the top
  useEffect(() => { window.scrollTo(0, 0); }, [activeTab]);

  return (
    <div style={{ minHeight:"100vh", background:C.pageBg,
      fontFamily:"system-ui, -apple-system, sans-serif", color:C.textPrimary }}>

      {/* Header stays pinned but takes up its own space, so it never covers the first card */}
      <div style={{ background:C.cardBg, borderBottom:`1px solid ${C.border}`,
        position:"sticky", top:0, zIndex:100 }}>
        <div style={{ maxWidth:600, margin:"0 auto", padding:"14px 16px 0" }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:12 }}>
            <div>
              <div style={{ fontSize:17, fontWeight:700, color:C.textPrimary, letterSpacing:"-0.02em" }}>
                Deal Analyzer
              </div>
              {inputs.address
                ? <div style={{ fontSize:13, color:C.textSecondary, marginTop:2 }}>{inputs.address}</div>
                : <div style={{ fontSize:13, color:C.textTertiary, marginTop:2 }}>No address entered</div>
              }
            </div>
            <Badge pass={results.passStatus === "PASS"} />
          </div>
          <div style={{ display:"flex" }}>
            {tabs.map((t) => (
              <button key={t.id} onClick={() => setActiveTab(t.id)} style={{
                padding:"10px 16px", fontSize:14, background:"none", cursor:"pointer",
                fontWeight: activeTab === t.id ? 600 : 400,
                color: activeTab === t.id ? C.textPrimary : C.textSecondary,
                border:"none",
                borderBottom: activeTab === t.id ? `2px solid ${C.textPrimary}` : "2px solid transparent",
              }}>{t.label}</button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div style={{ maxWidth:600, margin:"0 auto", padding:"16px 16px 48px" }}>
        {activeTab === "analyze" && (
          <AnalyzeTab inputs={inputs} set={set} setWhole={setWhole} setPct={setPct}
            reset={reset} setSavedDeals={setSavedDeals} results={results} />
        )}
        {activeTab === "results" && <ResultsTab inputs={inputs} results={results} />}
        {activeTab === "deals"   && (
          <DealsTab savedDeals={savedDeals} setSavedDeals={setSavedDeals}
            setInputs={setInputs} setActiveTab={setActiveTab} />
        )}
      </div>
    </div>
  );
}
