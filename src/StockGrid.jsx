import React from "react";
import { Package } from "lucide-react";
import "./StockGrid.css";

/*
  Shared stock grid for BART, GLOR and MOOMA.

  Layout rules (these are what keep it perfectly aligned and glitch-free):
  - ONE pinned column on the left (product + SKU + UOM together), never several.
  - Every date column has the same fixed width, header and cells centred.
  - table-layout: fixed, so widths never depend on content.
  - Pinned and header cells are fully opaque; no blur, no transforms.
*/

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function parseStockDate(value) {
  const s = String(value ?? "").trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  return null;
}

function num(v) {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function fmt(n) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n);
}

export default function StockGrid({ rows, dates, getName, getSku, getUom, getTag, itemLabel = "Product" }) {
  return (
    <div className="sg-frame">
      <div className="sg-scroll" tabIndex={0} role="region" aria-label="Stock table">
        <table className="sg-table" style={{ "--sg-dates": dates.length }}>
          <colgroup>
            <col className="sg-col-item" />
            {dates.map((d) => (
              <col key={d} className="sg-col-date" />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="sg-item-head" scope="col">
                <span>{itemLabel}</span>
                <small>{rows.length} item{rows.length === 1 ? "" : "s"}</small>
              </th>
              {dates.map((d, i) => {
                const dt = parseStockDate(d);
                return (
                  <th key={d} scope="col" className={`sg-date-head ${i === 0 ? "is-latest" : ""}`} title={d}>
                    <b>{dt ? String(dt.getDate()).padStart(2, "0") : d}</b>
                    <span>{dt ? `${MONTHS[dt.getMonth()]} · ${DAYS[dt.getDay()]}` : ""}</span>
                    {i === 0 && <em>Latest</em>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => {
              const name = getName(row) || "Unnamed item";
              const sku = getSku(row);
              const uom = getUom(row);
              const tag = getTag ? getTag(row) : "";
              return (
                <tr key={`${sku}-${name}-${r}`}>
                  <th scope="row" className="sg-item">
                    <span className="sg-avatar" aria-hidden="true"><Package size={16} /></span>
                    <span className="sg-item-text">
                      <b title={name}>{name}</b>
                      <span className="sg-sub">
                        {tag && <i className="sg-chip tag">{tag}</i>}
                        <i className="sg-chip mono">{sku || "No SKU"}</i>
                        {uom && <i className="sg-chip">{uom}</i>}
                      </span>
                    </span>
                  </th>
                  {dates.map((d, i) => {
                    const n = num(row[d]);
                    const state = n === null ? "none" : n > 0 ? "has" : n < 0 ? "neg" : "zero";
                    return (
                      <td key={d} className={i === 0 ? "is-latest" : ""}>
                        <span className={`sg-pill ${state}`}>{n === null ? "—" : fmt(n)}</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
