import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  Layers,
  PackageCheck,
  RefreshCcw,
  Search,
  Store,
  Truck,
  User,
  X,
} from "lucide-react";
import "./DeliveryHistoryView.css";

/* ------------------------------------------------------------------ helpers */

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function parseDate(value) {
  const s = String(value ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function sortStamp(h) {
  const d = parseDate(h.date) || parseDate(h.deliveryDate);
  return d ? d.getTime() : 0;
}

function toNumber(v) {
  const m = String(v ?? "").replace(",", ".").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/* "1. SKU | Item | UOM: x | PRINTED SKU: y | ORDERED: a | DELIVERED: b" */
function parseItems(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i) => {
      const parts = line.split(/\s+\|\s+/);
      const first = (parts[0] || "").replace(/^\d+\.\s*/, "");
      const out = { n: i + 1, sku: first, item: parts[1] || "", uom: "", ordered: "", delivered: "", qty: "", printed: "" };
      parts.slice(2).forEach((p) => {
        const k = p.match(/^([A-Z ]+):\s*(.*)$/);
        if (!k) return;
        const key = k[1].trim();
        const val = k[2].trim();
        if (key === "UOM") out.uom = val === "-" ? "" : val;
        else if (key === "PRINTED SKU") out.printed = val === "-" ? "" : val;
        else if (key === "ORDERED") out.ordered = val;
        else if (key === "DELIVERED") out.delivered = val;
        else if (key === "QTY") out.qty = val;
      });
      const o = toNumber(out.ordered);
      const d = toNumber(out.delivered);
      out.delta = o !== null && d !== null ? d - o : null;
      return out;
    });
}

function initials(name) {
  const p = String(name || "?").trim().split(/\s+/);
  return ((p[0]?.[0] || "?") + (p[1]?.[0] || "")).toUpperCase();
}

function orderTone(type) {
  const t = String(type || "").toLowerCase();
  if (t.startsWith("dry")) return "dry";
  if (t.startsWith("food")) return "food";
  if (t.startsWith("bakery")) return "bakery";
  return "other";
}

const FILTERS = [
  ["all", "All orders"],
  ["dry", "Dry"],
  ["food", "Food"],
  ["bakery", "Bakery"],
];

/* ---------------------------------------------------------------- component */

function NoteCard({ h, index, onSave }) {
  const [open, setOpen] = useState(false);
  const [showOcr, setShowOcr] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const fields = [ ["deliveryNoteNo","Delivery note number"], ["deliveryDate","Delivery date (DD/MM/YYYY)"], ["supplier","Supplier"], ["submittedBy","Staff name"], ["orderType","Order type"] ];
  function beginEdit() {
    setMessage(""); setFailed(false);
    setDraft({...Object.fromEntries(fields.map(([k])=>[k,h[k]||""])), receivedTime:h.receivedTime||'', items:parseItems(h.items).map(x=>({ordered:x.ordered,delivered:x.delivered,qty:x.qty}))});
  }
  async function saveEdit(e) {
    e.preventDefault(); setSaving(true); setMessage(""); setFailed(false);
    try { await onSave(h,draft); setDraft(null); setMessage("Delivery note updated successfully."); }
    catch(err) { setFailed(true); setMessage(err.message); }
    finally { setSaving(false); }
  }
  function changeQty(i,k,v) { setDraft(d=>({...d,items:d.items.map((x,j)=>j===i?{...x,[k]:v}:x)})); }

  const items = useMemo(() => parseItems(h.items), [h.items]);
  const d = parseDate(h.deliveryDate) || parseDate(h.date);
  const short = items.filter((x) => x.delta !== null && x.delta < 0).length;
  const excess = items.filter((x) => x.delta !== null && x.delta > 0).length;
  const tone = orderTone(h.orderType);
  const hasQtyOnly = items.some((x) => x.qty);

  return (
    <article className={`dhx-card tone-${tone} ${open ? "is-open" : ""}`} style={{ "--i": Math.min(index, 12) }}>
      <button type="button" className="dhx-card-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <div className="dhx-date" aria-hidden="true">
          <b>{d ? String(d.getDate()).padStart(2, "0") : "--"}</b>
          <span>{d ? MONTHS[d.getMonth()] : ""}</span>
          <i>{d ? d.getFullYear() : ""}</i>
        </div>

        <div className="dhx-main">
          <div className="dhx-title-row">
            <h3>{h.deliveryNoteNo || "No note number"}</h3>
            {h.orderType && <span className={`dhx-tag tone-${tone}`}>{h.orderType}</span>}
          </div>
          <p className="dhx-supplier">
            <Truck size={14} /> {h.supplier || "Supplier not recorded"}
          </p>
          <div className="dhx-meta">
            <span><Boxes size={14} /> {h.itemCount || items.length} items</span>
            <span><Layers size={14} /> {h.pageCount || 0} page{Number(h.pageCount) === 1 ? "" : "s"}</span>
            <span><User size={14} /> {h.submittedBy || "Unknown"}</span>
          </div>
        </div>

        <div className="dhx-side">
          {short > 0 && <span className="dhx-flag bad"><AlertTriangle size={13} /> {short} short</span>}
          {excess > 0 && <span className="dhx-flag warn">{excess} excess</span>}
          {short === 0 && excess === 0 && !hasQtyOnly && items.length > 0 && (
            <span className="dhx-flag good"><CheckCircle2 size={13} /> Matched</span>
          )}
          <span className="dhx-chevron"><ChevronDown size={18} /></span>
        </div>
      </button>

      {open && (
        <div className="dhx-body">
          {message && <p role={failed?"alert":"status"} className={failed?"dhx-edit-error":"dhx-edit-success"}>{message}</p>}
          {!draft && <button type="button" className="dhx-btn solid" onClick={beginEdit}>Edit delivery note</button>}
          {draft && <form className="dhx-edit" onSubmit={saveEdit}>
            <fieldset disabled={saving}>
              <div className="dhx-edit-fields">{fields.map(([k,label])=><label key={k}>{label}{k==="orderType"?<select required value={draft[k]} onChange={e=>setDraft(d=>({...d,[k]:e.target.value}))}><option value="">Select order type</option>{["Dry Order","Food Order","Bakery Order"].map(t=><option key={t}>{t}</option>)}</select>:<input required={k!=="supplier"} value={draft[k]} onChange={e=>setDraft(d=>({...d,[k]:e.target.value}))}/>}</label>)}{draft.orderType==="Bakery Order"&&<label>Received time (Saudi time)<input type="time" required={!!h.receivedTime||h.orderType!=="Bakery Order"} value={draft.receivedTime} onChange={e=>setDraft(d=>({...d,receivedTime:e.target.value}))}/></label>}</div>
              <div className="dhx-table-wrap"><table className="dhx-table"><thead><tr><th>Product (locked)</th><th>UOM</th><th>Ordered / Qty</th><th>Delivered</th></tr></thead><tbody>{items.map((x,i)=><tr key={i}><td><b>{x.item}</b><small>{x.sku}</small></td><td>{x.uom}</td>{x.qty!==""?<><td><input aria-label={`Quantity ${x.item}`} inputMode="decimal" value={draft.items[i].qty} onChange={e=>changeQty(i,"qty",e.target.value)}/></td><td>—</td></>:<>{["ordered","delivered"].map(k=><td key={k}><input aria-label={`${k} ${x.item}`} inputMode="decimal" value={draft.items[i][k]} onChange={e=>changeQty(i,k,e.target.value)}/></td>)}</>}</tr>)}</tbody></table></div>
              <div className="dhx-edit-actions"><button type="button" className="dhx-btn ghost" onClick={()=>{setDraft(null);setMessage("");}}>Cancel</button><button className="dhx-btn solid" type="submit">{saving?"Saving…":"Submit Changes"}</button></div>
            </fieldset>
          </form>}

          <div className="dhx-facts">
            <div><small>Delivery date</small><strong>{h.deliveryDate || "—"}</strong></div>{h.receivedTime&&<div><small>Received time (Saudi time)</small><strong>{h.receivedTime}</strong></div>}
            <div><small>Submitted</small><strong>{h.date || "—"}</strong></div>
            <div><small>Branch</small><strong>{h.branch || "—"}</strong></div>
            <div><small>Transaction</small><strong className="mono">{h.transactionId}</strong></div>
          </div>

          <div className="dhx-table-wrap">
            <table className="dhx-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Product</th>
                  <th>UOM</th>
                  {hasQtyOnly ? <th className="num">Qty</th> : (<><th className="num">Ordered</th><th className="num">Delivered</th><th className="num">Diff</th></>)}
                </tr>
              </thead>
              <tbody>
                {items.map((x) => (
                  <tr key={x.n}>
                    <td className="n">{x.n}</td>
                    <td>
                      <b>{x.item || "—"}</b>
                      <small>{x.sku || "No SKU"}{x.printed && x.printed !== x.sku ? ` · printed ${x.printed}` : ""}</small>
                    </td>
                    <td>{x.uom || "—"}</td>
                    {hasQtyOnly ? (
                      <td className="num">{x.qty || "—"}</td>
                    ) : (
                      <>
                        <td className="num">{x.ordered || "—"}</td>
                        <td className="num">{x.delivered || "—"}</td>
                        <td className="num">
                          {x.delta === null ? "—" : (
                            <span className={`dhx-diff ${x.delta < 0 ? "bad" : x.delta > 0 ? "warn" : "good"}`}>
                              {x.delta > 0 ? "+" : ""}{Math.round(x.delta * 100) / 100}
                            </span>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
                {!items.length && (
                  <tr><td colSpan={6} className="empty">No item lines were stored for this note.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {h.ocr && (
            <div className="dhx-ocr">
              <button type="button" className="dhx-linkbtn" onClick={() => setShowOcr((v) => !v)}>
                <FileText size={15} /> {showOcr ? "Hide" : "Show"} original scanned text
              </button>
              {showOcr && <pre>{h.ocr}</pre>}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export default function DeliveryHistoryView({ branchLabel, history, busy, error, onBack, onRefresh, onSave }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");

  const sorted = useMemo(
    () => [...history].sort((a, b) => sortStamp(b) - sortStamp(a)),
    [history]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((h) => {
      if (kind !== "all" && orderTone(h.orderType) !== kind) return false;
      if (!q) return true;
      return [h.deliveryNoteNo, h.supplier, h.submittedBy, h.orderType, h.items, h.transactionId]
        .some((v) => String(v ?? "").toLowerCase().includes(q));
    });
  }, [sorted, query, kind]);

  const stats = useMemo(() => {
    const suppliers = new Set(history.map((h) => String(h.supplier || "").trim()).filter(Boolean));
    const items = history.reduce((n, h) => n + (Number(h.itemCount) || 0), 0);
    const latest = sorted[0];
    return { notes: history.length, items, suppliers: suppliers.size, latest: latest?.deliveryDate || "—" };
  }, [history, sorted]);

  return (
    <div className="dhx">
      <div className="dhx-glow dhx-glow-a" />
      <div className="dhx-glow dhx-glow-b" />

      <div className="dhx-wrap">
        <nav className="dhx-nav">
          <button type="button" className="dhx-btn ghost" onClick={onBack}>
            <ArrowLeft size={17} /> Back to entry
          </button>
          <button type="button" className="dhx-btn solid" onClick={onRefresh} disabled={busy}>
            <RefreshCcw size={16} className={busy ? "dhx-spin" : ""} /> {busy ? "Refreshing" : "Refresh"}
          </button>
        </nav>

        <header className="dhx-hero">
          <div className="dhx-hero-icon"><Clock3 size={30} /></div>
          <div className="dhx-hero-copy">
            <span className="dhx-eyebrow">RECEIVING · DOCUMENT ARCHIVE</span>
            <h1>Delivery Notes History</h1>
            <p><Store size={15} /> {branchLabel || "Your branch"} · latest submissions first · read-only</p>
          </div>
          <div className="dhx-stats">
            <div><PackageCheck size={18} /><b>{stats.notes}</b><span>Notes</span></div>
            <div><Boxes size={18} /><b>{stats.items}</b><span>Items</span></div>
            <div><Truck size={18} /><b>{stats.suppliers}</b><span>Suppliers</span></div>
            <div><CalendarDays size={18} /><b className="sm">{stats.latest}</b><span>Latest</span></div>
          </div>
        </header>

        <section className="dhx-tools">
          <label className="dhx-search">
            <Search size={18} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search note number, supplier, staff or product…"
              aria-label="Search delivery notes"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X size={16} /></button>
            )}
          </label>
          <div className="dhx-seg" role="group" aria-label="Order type">
            {FILTERS.map(([v, label]) => (
              <button key={v} type="button" className={kind === v ? "on" : ""} onClick={() => setKind(v)}>{label}</button>
            ))}
          </div>
        </section>

        {busy && !history.length ? (
          <div className="dhx-list" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="dhx-skel" style={{ "--i": i }} />)}
          </div>
        ) : error ? (
          <div className="dhx-state bad" role="alert">
            <AlertTriangle size={34} />
            <h3>Could not load the history</h3>
            <p>{error}</p>
            <button type="button" className="dhx-btn solid" onClick={onRefresh}><RefreshCcw size={16} /> Try again</button>
          </div>
        ) : !history.length ? (
          <div className="dhx-state">
            <PackageCheck size={38} />
            <h3>No delivery notes yet</h3>
            <p>Submitted delivery notes for this branch will appear here.</p>
          </div>
        ) : !filtered.length ? (
          <div className="dhx-state">
            <Search size={34} />
            <h3>No matches</h3>
            <p>Try a different search or order type.</p>
            <button type="button" className="dhx-btn ghost" onClick={() => { setQuery(""); setKind("all"); }}>Clear filters</button>
          </div>
        ) : (
          <>
            <p className="dhx-count">Showing <b>{filtered.length}</b> of {history.length} delivery notes</p>
            <div className="dhx-list">
              {filtered.map((h, i) => <NoteCard key={h.transactionId || i} h={h} index={i} onSave={onSave} />)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
