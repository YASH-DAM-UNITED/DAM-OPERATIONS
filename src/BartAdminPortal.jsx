import ProductAdmin from "./ProductAdmin.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Boxes,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  CircleGauge,
  ClipboardCheck,
  Command,
  Database,
  Download,
  FileChartColumn,
  FileSpreadsheet,
  Filter,
  Gauge,
  GitCompareArrows,
  HeartPulse,
  History,
  Layers3,
  LayoutDashboard,
  MapPinned,
  PackageSearch,
  RefreshCcw,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  Sun,
  Moon,
  Table2,
  Tags,
  TrendingDown,
  TrendingUp,
  UserRoundCog,
  UsersRound,
  Warehouse,
  XCircle,
} from "lucide-react";

import "./BartAdminPortal.css";
import "./BartAdminGlassTheme.css";
import StreamlitReportPage from "./StreamlitReportPage.jsx";
import TopManagement from "./top-management/TopManagement.jsx";

/* =========================================================
   NAVIGATION
========================================================= */

const GROUPS = [
  {
    id: "command",
    label: "COMMAND",
    tabs: [
      ["command-center", "Command Center", LayoutDashboard],
      ["live-operations", "Live Operations", Activity],
      ["branch-network", "Branch Network", Building2],
      ["attention-center", "Attention Center", ShieldAlert],
    ],
  },

  {
    id: "inventory",
    label: "INVENTORY",
    tabs: [
      ["inventory-matrix", "Inventory Matrix", Table2],
      ["daily-inventory", "Daily Inventory", ClipboardCheck],
      ["weekly-inventory", "Weekly Inventory", CalendarDays],
      ["global-search", "Global Item Search", Search],
      ["sku-explorer", "SKU Explorer", PackageSearch],
      ["category-explorer", "Category Explorer", Tags],
    ],
  },

  {
    id: "intelligence",
    label: "INTELLIGENCE",
    tabs: [
      ["stock-movement", "Stock Movement", ChartNoAxesCombined],
      ["item-history", "Item History", History],
      ["branch-trends", "Branch Trends", TrendingUp],
      ["fast-movers", "Fast Movers", Gauge],
      ["slow-movers", "Slow Movers", TrendingDown],
      ["stock-distribution", "Stock Distribution", Warehouse],
    ],
  },

  {
    id: "analysis",
    label: "ANALYSIS",
    tabs: [
      ["branch-comparison", "Branch Comparison", GitCompareArrows],
      ["item-comparison", "Item Comparison", Layers3],
      ["date-comparison", "Date Comparison", CalendarDays],
      ["category-comparison", "Category Comparison", BarChart3],
      ["variance-analyzer", "Variance Analyzer", CircleGauge],
    ],
  },

  {
    id: "exceptions",
    label: "EXCEPTIONS",
    tabs: [
      ["exception-center", "Exception Center", AlertTriangle],
      ["zero-stock", "Zero Stock", XCircle],
      ["missing-submissions", "Missing Data", ShieldAlert],
      ["uncategorized", "Uncategorized", Tags],
      ["data-anomalies", "Data Anomalies", HeartPulse],
    ],
  },

  {
    id: "management",
    label: "MANAGEMENT",
    tabs: [
      ["area-managers", "Area Managers", UserRoundCog],
      ["manager-branches", "Manager Branch View", UsersRound],
      ["area-comparison", "Area Comparison", MapPinned],
    ],
  },

  {
    id: "reports",
    label: "REPORTS",
    tabs: [
      ["report-studio", "Report Studio", FileSpreadsheet],
      ["date-range-reports", "Date Range Reports", FileChartColumn],
      ["executive-report", "Executive Report", Download],
      ["custom-export", "Custom Export", Filter],
      ["report-history", "Report History", History],
    ],
  },

  {
    id: "system",
    label: "SYSTEM",
    tabs: [
      ["data-health", "Data Health", Database],
      ["system-settings", "System Settings", Settings2],
    ],
  },
];

const ALL_TABS = [
  { id: "streamlit-report-page", label: "Streamlit Report Page", Icon: FileSpreadsheet, group: "reports" },
  { id: "top-management", label: "Delivery Note / Delivery Schedule", Icon: FileSpreadsheet, group: "reports" },
  { id: "area-managers", label: "Area Managers", Icon: FileSpreadsheet, group: "reports" },
  { id: "products", label: "Add and Remove Products", Icon: FileSpreadsheet, group: "reports" },
  ...GROUPS.flatMap((group) =>
    group.tabs.map(([id, label, Icon]) => ({
      id,
      label,
      Icon,
      group: group.id,
    }))
  ),
];

/* =========================================================
   HELPERS
========================================================= */

function n(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function fmt(value) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(n(value));
}

function yesterdayString() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.toISOString().slice(0, 10);
}

function weekAgoString() {
  const date = new Date();
  date.setDate(date.getDate() - 8);
  return date.toISOString().slice(0, 10);
}

/* =========================================================
   SMALL COMPONENTS
========================================================= */

function Metric({ label, value, detail, Icon = Activity }) {
  return (
    <motion.article
      className="ba-metric"
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{
        type: "spring",
        stiffness: 120,
        damping: 18,
      }}
      whileHover={{
        y: -6,
        transition: {
          type: "spring",
          stiffness: 300,
          damping: 18,
        },
      }}
    >
      <div className="metric-icon">
        <Icon />
      </div>

      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </motion.article>
  );
}

function PageHead({ eyebrow, title, text, children }) {
  return (
    <motion.section
      className="page-head"
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        type: "spring",
        stiffness: 110,
        damping: 18,
      }}
    >
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        {text && <p>{text}</p>}
      </div>

      {children}
    </motion.section>
  );
}

function Empty({ text }) {
  return (
    <div className="empty">
      <PackageSearch />
      <b>{text}</b>
    </div>
  );
}

function TabLoader({ tab }) {
  const meta = ALL_TABS.find((item) => item.id === tab);

  return (
    <div className="ba-loader">
      <div className="ba-loader-stage">
        <div className="orbit o1" />
        <div className="orbit o2" />
        <div className="orbit o3" />

        <motion.div
          className="loader-core"
          animate={{
            scale: [1, 1.14, 1],
            rotate: [0, 8, -8, 0],
          }}
          transition={{
            duration: 1.6,
            repeat: Infinity,
          }}
        >
          <Sparkles />
        </motion.div>
      </div>

      <b>{meta?.label || "BART Admin"}</b>
      <span>Connecting to live operations...</span>
    </div>
  );
}

/* =========================================================
   TABLE
========================================================= */

function AdminTable({ rows = [], branches = [] }) {
  return (
    <div className="ba-table-wrap">
      <table className="ba-table">
        <thead>
          <tr>
            <th>SKU</th>
            <th>ITEM NAME</th>
            <th>UOM</th>

            {branches.map((branch) => (
              <th key={branch}>{branch}</th>
            ))}

            <th>TOTAL</th>
          </tr>
        </thead>

        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.SKU}-${row["Item Name"]}-${index}`}>
              <td>
                <b>{row.SKU || "—"}</b>
              </td>

              <td>{row["Item Name"]}</td>

              <td>{row.UOM}</td>

              {branches.map((branch) => (
                <td
                  key={branch}
                  className={n(row[branch]) === 0 ? "zero" : ""}
                >
                  {fmt(row[branch])}
                </td>
              ))}

              <td className="total">
                {fmt(row.total ?? row.Total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* =========================================================
   NEW INFINITE MARQUEE COMMAND CENTER
========================================================= */

function InfiniteMarquee({ reverse = false }) {
  const words = [
    "BART OPERATIONS",
    "LIVE INVENTORY",
    "BRANCH INTELLIGENCE",
    "REPORTING",
    "STOCK CONTROL",
    "DAM UNITED",
  ];

  return (
    <div className={`bart-marquee ${reverse ? "reverse" : ""}`}>
      <div className="bart-marquee-track">
        {[...words, ...words].map((word, index) => (
          <div key={`${word}-${index}`}>
            <span>{word}</span>
            <i>•</i>
          </div>
        ))}
      </div>
    </div>
  );
}

function CommandCenter({ data, date, setTab }) {
  const operationsCarouselRef = useRef(null);
  const reportsCarouselRef = useRef(null);
  const scrollCarousel = (ref, direction) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: direction * Math.max(300, el.clientWidth * 0.78), behavior: "smooth" });
  };
  const all = [
    ...(data.daily || []),
    ...(data.weekly || []),
  ];

  const uncategorized = all.filter(
    (item) => item.category === "UNCATEGORIZED DETECTED"
  ).length;

  const zeroCells = all.reduce((sum, row) => {
    return (
      sum +
      (data.branches || []).filter(
        (branch) => n(row[branch.name]) === 0
      ).length
    );
  }, 0);

  const operations = [
    {
      id: "global-search",
      number: "01",
      title: "GLOBAL SEARCH",
      description:
        "Search Daily and Weekly stock together across the complete BART network.",
      Icon: Search,
    },

    {
      id: "daily-inventory",
      number: "02",
      title: "DAILY STOCK",
      description:
        "Selected-date Daily inventory across every loaded BART branch.",
      Icon: ClipboardCheck,
    },

    {
      id: "weekly-inventory",
      number: "03",
      title: "WEEKLY STOCK",
      description:
        "Weekly inventory with branch quantities and network totals.",
      Icon: CalendarDays,
    },

    {
      id: "category-explorer",
      number: "04",
      title: "CATEGORIES",
      description:
        "Food, Dry, Miscellaneous and Uncategorized inventory intelligence.",
      Icon: Tags,
    },

    {
      id: "report-studio",
      number: "05",
      title: "REPORT CENTER",
      description:
        "Professional reporting, exports and operational stock intelligence.",
      Icon: FileSpreadsheet,
    },

    {
      id: "area-managers",
      number: "06",
      title: "AREA MANAGERS",
      description:
        "Management mapping and branch-level operational visibility.",
      Icon: UserRoundCog,
    },
  ];

  const networkPercent = data.branchCount
    ? ((data.loadedBranchCount || 0) / data.branchCount) * 100
    : 0;

  return (
    <div className="bart-command-new">

      {/* HERO */}

      <section className="bart-editorial-hero">

        <motion.div
          className="bart-hero-kicker"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <i />
          BART ADMIN / LIVE OPERATIONS / {date}
        </motion.div>

        <div className="bart-hero-layout">

          <motion.div
            initial={{ opacity: 0, y: 60 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              type: "spring",
              stiffness: 90,
              damping: 17,
            }}
          >
            <h1>
              INVENTORY
              <br />
              <em>INTELLIGENCE.</em>
            </h1>

            <p>
              One operational surface for BART stock visibility,
              branch intelligence and management reporting.
            </p>
          </motion.div>

          <motion.button
            className="bart-network-orb"
            onClick={() => setTab("data-health")}
            initial={{
              opacity: 0,
              scale: 0.7,
              rotate: -12,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              rotate: 0,
            }}
            transition={{
              delay: 0.15,
              type: "spring",
              stiffness: 100,
              damping: 15,
            }}
            whileHover={{
              scale: 1.05,
              rotate: 3,
            }}
            whileTap={{
              scale: 0.96,
            }}
          >
            <span>NETWORK LIVE</span>

            <strong>
              {data.loadedBranchCount || 0}
            </strong>

            <small>
              OF {data.branchCount || 0} BRANCHES
            </small>

            <ArrowUpRight />
          </motion.button>

        </div>

      </section>

      <InfiniteMarquee />

      {/* CORE OPERATIONS */}

      <section className="bart-operation-zone">

        <div className="bart-section-head">

          <div>
            <span>01 / PRIORITY OPERATIONS</span>
            <h2>
              Everything you
              <br />
              actually use.
            </h2>
          </div>

          <p>
            Your core Streamlit operations rebuilt as a faster,
            cleaner React command environment.
          </p>

        </div>

        <div className="bart-carousel-controls" aria-label="Browse priority operations">
          <span>Explore operations</span>
          <div>
            <button type="button" aria-label="Previous operations" onClick={() => scrollCarousel(operationsCarouselRef, -1)}><ArrowLeft size={16} /></button>
            <button type="button" aria-label="Next operations" onClick={() => scrollCarousel(operationsCarouselRef, 1)}><ArrowRight size={16} /></button>
          </div>
        </div>
        <div className="bart-operation-carousel" ref={operationsCarouselRef}>

          {operations.map(
            ({
              id,
              number,
              title,
              description,
              Icon,
            }, index) => (

              <motion.button
                key={id}
                className="bart-operation-card"
                onClick={() => setTab(id)}
                initial={{
                  opacity: 0,
                  y: 55,
                }}
                whileInView={{
                  opacity: 1,
                  y: 0,
                }}
                viewport={{
                  once: true,
                  amount: 0.15,
                }}
                transition={{
                  delay: index * 0.055,
                  type: "spring",
                  stiffness: 115,
                  damping: 17,
                }}
                whileHover={{
                  y: -12,
                  rotate: -0.6,
                }}
                whileTap={{
                  scale: 0.965,
                }}
              >

                <div className="bart-op-top">
                  <span>{number}</span>
                  <ArrowUpRight />
                </div>

                <Icon className="bart-op-icon" />

                <div className="bart-op-copy">
                  <small>OPEN OPERATION</small>

                  <h3>{title}</h3>

                  <p>{description}</p>
                </div>

              </motion.button>

            )
          )}

        </div>

      </section>

      {/* LIVE SIGNALS */}

      <section className="bart-signal-zone">

        <motion.article
          className="bart-network-panel"
          initial={{
            opacity: 0,
            x: -40,
          }}
          whileInView={{
            opacity: 1,
            x: 0,
          }}
          viewport={{
            once: true,
          }}
          transition={{
            type: "spring",
            stiffness: 100,
            damping: 17,
          }}
        >

          <span className="eyebrow">
            NETWORK CONDITION
          </span>

          <div className="bart-network-number">
            {data.loadedBranchCount || 0}

            <small>
              /{data.branchCount || 0}
            </small>
          </div>

          <div className="health-bar">
            <i
              style={{
                width: `${networkPercent}%`,
              }}
            />
          </div>

          <div className="health-numbers">
            <b>
              {data.loadedBranchCount || 0} responding
            </b>

            <span>
              {(data.failedBranches || []).length} unavailable
            </span>
          </div>

          <button
            onClick={() => setTab("data-health")}
          >
            DATA HEALTH
            <ArrowUpRight />
          </button>

        </motion.article>

        <div className="bart-signal-stack">

          <motion.button
            onClick={() => setTab("daily-inventory")}
            whileHover={{ x: 8 }}
          >
            <ClipboardCheck />

            <span>
              DAILY ITEMS
            </span>

            <strong>
              {(data.daily || []).length}
            </strong>

            <ArrowRight />
          </motion.button>

          <motion.button
            onClick={() => setTab("weekly-inventory")}
            whileHover={{ x: 8 }}
          >
            <CalendarDays />

            <span>
              WEEKLY ITEMS
            </span>

            <strong>
              {(data.weekly || []).length}
            </strong>

            <ArrowRight />
          </motion.button>

          <motion.button
            onClick={() => setTab("uncategorized")}
            whileHover={{ x: 8 }}
          >
            <Tags />

            <span>
              UNCATEGORIZED
            </span>

            <strong>
              {uncategorized}
            </strong>

            <ArrowRight />
          </motion.button>

          <motion.button
            onClick={() => setTab("exception-center")}
            whileHover={{ x: 8 }}
          >
            <AlertTriangle />

            <span>
              ZERO CELLS
            </span>

            <strong>
              {fmt(zeroCells)}
            </strong>

            <ArrowRight />
          </motion.button>

        </div>

      </section>

      {/* REPORT CENTER PROMOTION */}

      <section className="bart-report-feature">

        <motion.div
          className="bart-report-copy"
          initial={{
            opacity: 0,
            y: 35,
          }}
          whileInView={{
            opacity: 1,
            y: 0,
          }}
          viewport={{
            once: true,
          }}
        >

          <span>
            02 / REPORT CENTER
          </span>

          <h2>
            Operational
            <br />
            <em>reporting.</em>
          </h2>

          <p>
            Live stock reports, selected-item exports,
            historical movement and management intelligence.
          </p>

          <button
            onClick={() => setTab("streamlit-report-page")}
          >
            ENTER REPORT CENTER
            <ArrowUpRight />
          </button>

        </motion.div>

        <div className="bart-report-carousel-wrap">
          <div className="bart-carousel-controls" aria-label="Browse report previews">
            <span>Report previews</span>
            <div>
              <button type="button" aria-label="Previous reports" onClick={() => scrollCarousel(reportsCarouselRef, -1)}><ArrowLeft size={16} /></button>
              <button type="button" aria-label="Next reports" onClick={() => scrollCarousel(reportsCarouselRef, 1)}><ArrowRight size={16} /></button>
            </div>
          </div>
        <div className="bart-report-carousel" ref={reportsCarouselRef}>

          {[
            {
              no: "01",
              tag: "LIVE",
              title: "Professional Inventory",
              text: "Daily + Weekly + category reporting.",
              target: "streamlit-report-page",
            },

            {
              no: "02",
              tag: "SEARCH",
              title: "Selected Items",
              text: "Search and inspect multiple products across branches.",
              target: "global-search",
            },

            {
              no: "03",
              tag: "RANGE",
              title: "Stock Movement",
              text: "Historical movement across your selected date range.",
              target: "date-range-reports",
            },
          ].map((card, index) => (

            <motion.button
              key={card.no}
              onClick={() => setTab(card.target)}
              initial={{
                opacity: 0,
                y: 35,
              }}
              whileInView={{
                opacity: 1,
                y: 0,
              }}
              viewport={{
                once: true,
              }}
              transition={{
                delay: index * 0.08,
                type: "spring",
              }}
              whileHover={{
                y: -8,
              }}
            >

              <b>{card.tag}</b>

              <h3>{card.title}</h3>

              <p>{card.text}</p>

              <span>{card.no}</span>

              <ArrowUpRight />

            </motion.button>

          ))}

        </div>
        </div>

      </section>

      <InfiniteMarquee reverse />

    </div>
  );
}

/* =========================================================
   BRANCH NETWORK
========================================================= */

function BranchNetwork({ data, onBranch }) {
  return (
    <div className="ba-stack">

      <PageHead
        eyebrow="NETWORK"
        title={`${data.branchCount || 0} BART branches`}
        text="Open a branch workspace or inspect its current data connection."
      />

      <div className="branch-grid">

        {(data.branches || []).map(
          (branch, index) => (

            <motion.button
              className="branch-card"
              key={branch.code || branch.name}
              onClick={() => onBranch(branch)}
              initial={{
                opacity: 0,
                y: 22,
              }}
              whileInView={{
                opacity: 1,
                y: 0,
              }}
              viewport={{
                once: true,
              }}
              transition={{
                delay: Math.min(index * 0.02, 0.3),
              }}
              whileHover={{
                y: -5,
              }}
            >

              <span>
                {String(index + 1).padStart(2, "0")}
              </span>

              <div>
                <b>{branch.name}</b>
                <small>{branch.code}</small>
              </div>

              <i className="online" />

              <ChevronRight />

            </motion.button>

          )
        )}

      </div>

    </div>
  );
}

/* =========================================================
   INVENTORY
========================================================= */

function InventoryView({
  data,
  mode = "all",
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("ALL");

  const branches = (data.branches || []).map(
    (branch) => branch.name
  );

  let source =
    mode === "daily"
      ? data.daily || []
      : mode === "weekly"
      ? data.weekly || []
      : [
          ...(data.daily || []),
          ...(data.weekly || []),
        ];

  const rows = source.filter((row) => {
    const text =
      `${row.SKU || ""} ${row["Item Name"] || ""} ${row.UOM || ""}`.toLowerCase();

    const searchMatch =
      !query.trim() ||
      text.includes(query.toLowerCase());

    const categoryMatch =
      category === "ALL" ||
      row.category === category;

    return searchMatch && categoryMatch;
  });

  const title =
    mode === "daily"
      ? "Daily Inventory"
      : mode === "weekly"
      ? "Weekly Inventory"
      : "Inventory Matrix";

  return (
    <div className="ba-stack">

      <PageHead
        eyebrow="INVENTORY"
        title={title}
        text={`${rows.length} visible items across ${branches.length} branches.`}
      />

      <div className="toolbar">

        <div className="searchbox">
          <Search />

          <input
            value={query}
            onChange={(event) =>
              setQuery(event.target.value)
            }
            placeholder="Search SKU, item or UOM..."
          />
        </div>

        <select
          value={category}
          onChange={(event) =>
            setCategory(event.target.value)
          }
        >
          <option>ALL</option>
          <option>FOOD ITEMS</option>
          <option>DRY ITEMS</option>
          <option>MISC ITEMS</option>
          <option>UNCATEGORIZED DETECTED</option>
        </select>

      </div>

      <AdminTable
        rows={rows}
        branches={branches}
      />

    </div>
  );
}

/* =========================================================
   GLOBAL SEARCH
========================================================= */

function SearchView({ data }) {
  const [query, setQuery] = useState("");

  const branches = (data.branches || []).map(
    (branch) => branch.name
  );

  const all = [
    ...(data.daily || []).map((item) => ({
      ...item,
      schedule: "Daily",
    })),

    ...(data.weekly || []).map((item) => ({
      ...item,
      schedule: "Weekly",
    })),
  ];

  const rows = query.trim()
    ? all.filter((row) =>
        `${row.SKU || ""} ${row["Item Name"] || ""}`
          .toLowerCase()
          .includes(query.toLowerCase())
      )
    : [];

  return (
    <div className="ba-stack">

      <PageHead
        eyebrow="GLOBAL SEARCH"
        title="Find stock anywhere."
        text="Search an SKU or item name and inspect its distribution across the complete BART network."
      />

      <motion.div
        className="hero-search"
        initial={{
          opacity: 0,
          y: 25,
        }}
        animate={{
          opacity: 1,
          y: 0,
        }}
        transition={{
          type: "spring",
        }}
      >

        <Search />

        <input
          autoFocus
          value={query}
          onChange={(event) =>
            setQuery(event.target.value)
          }
          placeholder="Try K242, milk, cups..."
        />

        <kbd>LIVE</kbd>

      </motion.div>

      {query && !rows.length ? (

        <Empty text="No matching stock item found for this date." />

      ) : rows.length ? (

        <>

          <div className="ba-metrics">

            <Metric
              label="MATCHES"
              value={rows.length}
              detail="daily + weekly records"
              Icon={Search}
            />

            <Metric
              label="NETWORK TOTAL"
              value={fmt(
                rows.reduce(
                  (sum, row) =>
                    sum + n(row.total),
                  0
                )
              )}
              detail="matching quantity"
              Icon={Boxes}
            />

          </div>

          <AdminTable
            rows={rows}
            branches={branches}
          />

        </>

      ) : (

        <Empty text="Start typing to search across every loaded branch." />

      )}

    </div>
  );
}

/* =========================================================
   SKU EXPLORER
========================================================= */

function SkuExplorer({ data }) {
  const [sku, setSku] = useState("");

  const branches = (data.branches || []).map(
    (branch) => branch.name
  );

  const all = [
    ...(data.daily || []),
    ...(data.weekly || []),
  ];

  const options = [
    ...new Set(
      all
        .map((item) => item.SKU)
        .filter(Boolean)
    ),
  ].sort();

  const row = all.find(
    (item) => item.SKU === sku
  );

  const distribution = row
    ? branches
        .map((branch) => ({
          branch,
          qty: n(row[branch]),
        }))
        .sort(
          (a, b) =>
            b.qty - a.qty
        )
    : [];

  return (
    <div className="ba-stack">

      <PageHead
        eyebrow="INVENTORY"
        title="SKU Explorer"
        text="Select one SKU and inspect its exact branch distribution."
      />

      <div className="toolbar">

        <select
          value={sku}
          onChange={(event) =>
            setSku(event.target.value)
          }
        >

          <option value="">
            Select SKU…
          </option>

          {options.map((item) => (
            <option key={item}>
              {item}
            </option>
          ))}

        </select>

      </div>

      {row ? (

        <>

          <div className="ba-metrics">

            <Metric
              label="SKU"
              value={row.SKU}
              detail={row["Item Name"]}
              Icon={PackageSearch}
            />

            <Metric
              label="NETWORK TOTAL"
              value={fmt(row.total)}
              detail={row.UOM}
              Icon={Boxes}
            />

            <Metric
              label="BRANCHES WITH STOCK"
              value={
                distribution.filter(
                  (item) =>
                    item.qty > 0
                ).length
              }
              detail={`of ${branches.length}`}
              Icon={Building2}
            />

          </div>

          <section className="ba-panel">

            <div className="rank-list">

              {distribution.map(
                (item, index) => (

                  <div key={item.branch}>

                    <span>
                      {String(index + 1).padStart(
                        2,
                        "0"
                      )}
                    </span>

                    <b>
                      {item.branch}
                    </b>

                    <small>
                      {row["Item Name"]}
                    </small>

                    <strong>
                      {fmt(item.qty)} {row.UOM}
                    </strong>

                  </div>

                )
              )}

            </div>

          </section>

        </>

      ) : (

        <Empty text="Choose an SKU to open its branch distribution." />

      )}

    </div>
  );
}

/* =========================================================
   EXCEPTIONS
========================================================= */

function Exceptions({
  data,
  type = "all",
}) {
  const all = [
    ...(data.daily || []),
    ...(data.weekly || []),
  ];

  const branches = (data.branches || []).map(
    (branch) => branch.name
  );

  let rows = all;

  if (type === "unc") {
    rows = all.filter(
      (row) =>
        row.category ===
        "UNCATEGORIZED DETECTED"
    );
  }

  if (type === "zero") {
    rows = all.filter((row) =>
      branches.some(
        (branch) =>
          n(row[branch]) === 0
      )
    );
  }

  const title =
    type === "unc"
      ? "Uncategorized Items"
      : type === "zero"
      ? "Zero Stock Signals"
      : "Exception Center";

  return (
    <div className="ba-stack">

      <PageHead
        eyebrow="EXCEPTIONS"
        title={title}
        text="Fact-based exceptions detected from the currently loaded inventory data."
      />

      <div className="ba-metrics">

        <Metric
          label="FAILED BRANCHES"
          value={
            (data.failedBranches || [])
              .length
          }
          detail="Google Sheet fetch failures"
          Icon={Database}
        />

        <Metric
          label="UNCATEGORIZED"
          value={
            all.filter(
              (row) =>
                row.category ===
                "UNCATEGORIZED DETECTED"
            ).length
          }
          detail="records requiring classification"
          Icon={Tags}
        />

        <Metric
          label="ZERO-SIGNAL ITEMS"
          value={
            all.filter((row) =>
              branches.some(
                (branch) =>
                  n(row[branch]) === 0
              )
            ).length
          }
          detail="items with ≥1 zero branch"
          Icon={XCircle}
        />

      </div>

      <AdminTable
        rows={rows.slice(0, 250)}
        branches={branches}
      />

    </div>
  );
}

/* =========================================================
   DATA HEALTH
========================================================= */

function DataHealth({ data }) {
  return (
    <div className="ba-stack">

      <PageHead
        eyebrow="SYSTEM"
        title="Data Health"
        text="Visibility into the Admin data pipeline without exposing credentials."
      />

      <div className="ba-metrics">

        <Metric
          label="LOADED"
          value={data.loadedBranchCount || 0}
          detail="branch sheets responding"
          Icon={Database}
        />

        <Metric
          label="EXPECTED"
          value={data.branchCount || 0}
          detail="branches from master"
          Icon={Building2}
        />

        <Metric
          label="SOURCE"
          value={
            (
              data.source || "google"
            ).toUpperCase()
          }
          detail="current aggregation source"
          Icon={Activity}
        />

        <Metric
          label="GENERATED"
          value={
            data.generatedAt
              ? new Date(
                  data.generatedAt
                ).toLocaleTimeString()
              : "—"
          }
          detail="latest response time"
          Icon={History}
        />

      </div>

      <section className="ba-panel">

        <header>
          <div>
            <span className="eyebrow">
              FAILED BRANCHES
            </span>

            <h3>
              Connection exceptions
            </h3>
          </div>
        </header>

        {(data.failedBranches || []).length ? (

          (data.failedBranches || []).map(
            (item, index) => (

              <div
                className="failure"
                key={index}
              >
                <XCircle />

                <span>
                  {typeof item === "string"
                    ? item
                    : item.name ||
                      item.branch ||
                      "Unknown branch"}
                </span>

                <small>
                  {item.error ||
                    "Could not load branch sheet"}
                </small>
              </div>

            )
          )

        ) : (

          <div className="success-state">
            <ClipboardCheck />
            <b>
              All loaded branches are responding.
            </b>
          </div>

        )}

      </section>

    </div>
  );
}

/* =========================================================
   SNAPSHOT OPERATIONS
========================================================= */

function SnapshotSpecial({
  tab,
  data,
  setTab,
}) {
  const all = [
    ...(data.daily || []).map(
      (item) => ({
        ...item,
        mode: "Daily",
      })
    ),

    ...(data.weekly || []).map(
      (item) => ({
        ...item,
        mode: "Weekly",
      })
    ),
  ];

  const branches = (data.branches || []).map(
    (branch) => branch.name
  );

  if (tab === "live-operations") {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="COMMAND"
          title="Live Operations"
          text="Current selected-date branch response and inventory activity."
        />

        <div className="ba-metrics">

          <Metric
            label="BRANCHES LIVE"
            value={
              data.loadedBranchCount || 0
            }
            detail={`of ${
              data.branchCount || 0
            }`}
            Icon={Building2}
          />

          <Metric
            label="INVENTORY ROWS"
            value={all.length}
            detail="Daily + Weekly"
            Icon={Boxes}
          />

          <Metric
            label="FAILED"
            value={
              (data.failedBranches || [])
                .length
            }
            detail="branch reads"
            Icon={AlertTriangle}
          />

        </div>

      </div>
    );
  }

  if (tab === "attention-center") {
    return (
      <Exceptions
        data={data}
        type="all"
      />
    );
  }

  if (tab === "category-explorer") {
    const categories = [
      "FOOD ITEMS",
      "DRY ITEMS",
      "MISC ITEMS",
      "UNCATEGORIZED DETECTED",
    ];

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="INVENTORY"
          title="Category Explorer"
          text="The same operational categories used by the BART stock system."
        />

        <div className="category-cards">

          {categories.map(
            (category, index) => {

              const rows = all.filter(
                (item) =>
                  item.category ===
                  category
              );

              return (
                <motion.button
                  key={category}
                  onClick={() =>
                    setTab(
                      category ===
                        "UNCATEGORIZED DETECTED"
                        ? "uncategorized"
                        : "inventory-matrix"
                    )
                  }
                  initial={{
                    opacity: 0,
                    y: 25,
                  }}
                  whileInView={{
                    opacity: 1,
                    y: 0,
                  }}
                  viewport={{
                    once: true,
                  }}
                  transition={{
                    delay: index * 0.06,
                  }}
                  whileHover={{
                    y: -6,
                  }}
                >

                  <span>
                    {String(
                      index + 1
                    ).padStart(2, "0")}
                  </span>

                  <b>{category}</b>

                  <strong>
                    {rows.length}
                  </strong>

                  <small>
                    {fmt(
                      rows.reduce(
                        (sum, row) =>
                          sum +
                          n(row.total),
                        0
                      )
                    )}{" "}
                    network qty
                  </small>

                </motion.button>
              );
            }
          )}

        </div>

      </div>
    );
  }

  if (
    tab === "missing-submissions" ||
    tab === "data-anomalies"
  ) {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="EXCEPTIONS"
          title={
            tab === "missing-submissions"
              ? "Missing Data"
              : "Data Anomalies"
          }
          text="This screen only reports facts supported by the currently loaded branch data."
        />

        <div className="notice">
          <ShieldAlert />

          <div>
            <b>
              No fake operational result is generated.
            </b>

            <span>
              Use Data Health and Exceptions for
              branch-fetch failures and inventory
              signals currently supported by the API.
            </span>
          </div>
        </div>

      </div>
    );
  }

  if (tab === "stock-distribution") {
    const branchTotals = branches
      .map((branch) => ({
        branch,
        qty: all.reduce(
          (sum, row) =>
            sum + n(row[branch]),
          0
        ),
      }))
      .sort(
        (a, b) =>
          b.qty - a.qty
      );

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="INTELLIGENCE"
          title="Stock Distribution"
          text="Current selected-date inventory quantity by branch."
        />

        <section className="ba-panel">

          <div className="rank-list">

            {branchTotals.map(
              (item, index) => (

                <div key={item.branch}>

                  <span>
                    {String(
                      index + 1
                    ).padStart(2, "0")}
                  </span>

                  <b>
                    {item.branch}
                  </b>

                  <small>
                    Daily + Weekly
                  </small>

                  <strong>
                    {fmt(item.qty)}
                  </strong>

                </div>

              )
            )}

          </div>

        </section>

      </div>
    );
  }

  if (tab === "system-settings") {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="SYSTEM"
          title="System Settings"
          text="Operational settings are intentionally kept separate from Google credentials."
        />

        <div className="notice">
          <Settings2 />

          <div>
            <b>
              No credentials are exposed in the frontend.
            </b>

            <span>
              Google service-account secrets remain
              protected in Cloudflare.
            </span>
          </div>
        </div>

      </div>
    );
  }

  return null;
}

/* =========================================================
   END PART 1
   PART 2 CONTINUES DIRECTLY BELOW THIS POINT
========================================================= */


/* =========================================================
   PART 2
   HISTORICAL / MOVEMENT INTELLIGENCE
========================================================= */

function HistoricalWorkspace({
  tab,
  data,
  historical,
  historicalLoading,
  range,
  setRange,
  loadHistorical,
}) {
  const allCurrent = [
    ...(data.daily || []),
    ...(data.weekly || []),
  ];

  const dates = historical?.dates || [];
  const byDate = historical?.byDate || {};

  const [sku, setSku] = useState("");
  const [branch, setBranch] = useState("");

  const skus = [
    ...new Set(
      allCurrent
        .map((item) => item.SKU)
        .filter(Boolean)
    ),
  ].sort();

  const branches = (data.branches || []).map(
    (item) => item.name
  );

  function rowsForDate(date) {
    return [
      ...(byDate?.[date]?.daily || []),
      ...(byDate?.[date]?.weekly || []),
    ];
  }

  function dateTotal(date) {
    return rowsForDate(date).reduce(
      (sum, row) => sum + n(row.total),
      0
    );
  }

  const seriesForSku = sku
    ? dates.map((date) => {
        const rows = rowsForDate(date);

        const row = rows.find(
          (item) => item.SKU === sku
        );

        return {
          date,
          total: n(row?.total),
          row,
        };
      })
    : [];

  const branchSeries = branch
    ? dates.map((date) => {
        const rows = rowsForDate(date);

        return {
          date,
          total: rows.reduce(
            (sum, row) =>
              sum + n(row[branch]),
            0
          ),
        };
      })
    : [];

  const first = dates[0];
  const last = dates[dates.length - 1];

  const movement = useMemo(() => {
    if (!first || !last) {
      return [];
    }

    const startRows = rowsForDate(first);
    const endRows = rowsForDate(last);

    const startMap = new Map(
      startRows.map((row) => [
        `${row.SKU}|${row.UOM}`,
        row,
      ])
    );

    return endRows.map((row) => {
      const oldRow = startMap.get(
        `${row.SKU}|${row.UOM}`
      );

      const start = n(oldRow?.total);
      const end = n(row.total);
      const change = end - start;

      return {
        ...row,
        start,
        end,
        change,
        abs: Math.abs(change),
      };
    });
  }, [first, last, byDate]);

  const rangeBar = (
    <div className="toolbar">

      <label>
        From

        <input
          type="date"
          value={range.start}
          onChange={(event) =>
            setRange((current) => ({
              ...current,
              start: event.target.value,
            }))
          }
        />
      </label>

      <label>
        To

        <input
          type="date"
          value={range.end}
          onChange={(event) =>
            setRange((current) => ({
              ...current,
              end: event.target.value,
            }))
          }
        />
      </label>

      <button
        className="primary-action"
        onClick={() =>
          loadHistorical(false)
        }
        disabled={historicalLoading}
      >
        <RefreshCcw
          className={
            historicalLoading
              ? "spin"
              : ""
          }
        />

        Load Range
      </button>

    </div>
  );

  if (historicalLoading) {
    return <TabLoader tab={tab} />;
  }

  if (!historical) {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="HISTORICAL"
          title="Historical Intelligence"
          text="Choose a date range to load real historical stock data."
        />

        {rangeBar}

        <Empty text="Load a date range to activate this workspace." />

      </div>
    );
  }

  /* STOCK MOVEMENT */

  if (tab === "stock-movement") {
    const rows = [...movement]
      .sort(
        (a, b) =>
          b.abs - a.abs
      )
      .slice(0, 100);

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="INTELLIGENCE"
          title="Stock Movement"
          text="Quantity movement between the first and last loaded dates."
        />

        {rangeBar}

        <div className="ba-metrics">

          <Metric
            label="FROM"
            value={first || "—"}
            detail="starting snapshot"
            Icon={CalendarDays}
          />

          <Metric
            label="TO"
            value={last || "—"}
            detail="ending snapshot"
            Icon={CalendarDays}
          />

          <Metric
            label="ITEMS"
            value={movement.length}
            detail="movement records"
            Icon={Boxes}
          />

        </div>

        <section className="ba-panel">

          <div className="rank-list">

            {rows.map((row, index) => (

              <motion.div
                key={`${row.SKU}-${index}`}
                initial={{
                  opacity: 0,
                  x: -15,
                }}
                animate={{
                  opacity: 1,
                  x: 0,
                }}
                transition={{
                  delay: Math.min(
                    index * 0.012,
                    0.3
                  ),
                }}
              >

                <span>
                  {String(
                    index + 1
                  ).padStart(2, "0")}
                </span>

                <b>
                  {row["Item Name"]}
                </b>

                <small>
                  {row.SKU} · {fmt(row.start)} →{" "}
                  {fmt(row.end)}
                </small>

                <strong>
                  {row.change > 0
                    ? "+"
                    : ""}
                  {fmt(row.change)}
                </strong>

              </motion.div>

            ))}

          </div>

        </section>

      </div>
    );
  }

  /* ITEM HISTORY */

  if (tab === "item-history") {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="INTELLIGENCE"
          title="Item History"
          text="Follow one SKU through every loaded historical date."
        />

        {rangeBar}

        <div className="toolbar">

          <select
            value={sku}
            onChange={(event) =>
              setSku(event.target.value)
            }
          >

            <option value="">
              Select SKU…
            </option>

            {skus.map((item) => (
              <option key={item}>
                {item}
              </option>
            ))}

          </select>

        </div>

        {sku ? (

          <section className="ba-panel">

            <div className="rank-list">

              {seriesForSku.map(
                (item, index) => (

                  <div key={item.date}>

                    <span>
                      {String(
                        index + 1
                      ).padStart(2, "0")}
                    </span>

                    <b>{item.date}</b>

                    <small>
                      {item.row?.[
                        "Item Name"
                      ] || sku}
                    </small>

                    <strong>
                      {fmt(item.total)}
                    </strong>

                  </div>

                )
              )}

            </div>

          </section>

        ) : (

          <Empty text="Choose an SKU to view its date history." />

        )}

      </div>
    );
  }

  /* BRANCH TRENDS */

  if (tab === "branch-trends") {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="INTELLIGENCE"
          title="Branch Trends"
          text="Total loaded inventory quantity for one branch across the selected date range."
        />

        {rangeBar}

        <div className="toolbar">

          <select
            value={branch}
            onChange={(event) =>
              setBranch(
                event.target.value
              )
            }
          >

            <option value="">
              Select branch…
            </option>

            {branches.map((item) => (
              <option key={item}>
                {item}
              </option>
            ))}

          </select>

        </div>

        {branch ? (

          <section className="ba-panel">

            <div className="rank-list">

              {branchSeries.map(
                (item, index) => (

                  <div key={item.date}>

                    <span>
                      {String(
                        index + 1
                      ).padStart(2, "0")}
                    </span>

                    <b>
                      {item.date}
                    </b>

                    <small>
                      {branch}
                    </small>

                    <strong>
                      {fmt(item.total)}
                    </strong>

                  </div>

                )
              )}

            </div>

          </section>

        ) : (

          <Empty text="Choose a branch to inspect its trend." />

        )}

      </div>
    );
  }

  /* FAST / SLOW MOVERS */

  if (
    tab === "fast-movers" ||
    tab === "slow-movers"
  ) {
    const rows = [...movement]
      .filter(
        (row) =>
          row.category !==
          "FOOD ITEMS"
      )
      .sort((a, b) =>
        tab === "fast-movers"
          ? b.abs - a.abs
          : a.abs - b.abs
      )
      .slice(0, 100);

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="INTELLIGENCE"
          title={
            tab === "fast-movers"
              ? "Fast Movers"
              : "Slow Movers"
          }
          text="DRY + MISC items ranked by absolute movement between the first and last loaded dates."
        />

        {rangeBar}

        <section className="ba-panel">

          <div className="rank-list">

            {rows.map((row, index) => (

              <div
                key={`${row.SKU}-${index}`}
              >

                <span>
                  {String(
                    index + 1
                  ).padStart(2, "0")}
                </span>

                <b>
                  {row["Item Name"]}
                </b>

                <small>
                  {row.SKU} ·{" "}
                  {row.category}
                </small>

                <strong>
                  {fmt(row.abs)}
                </strong>

              </div>

            ))}

          </div>

        </section>

      </div>
    );
  }

  /* DATE COMPARISON */

  if (tab === "date-comparison") {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="ANALYSIS"
          title="Date Comparison"
          text="Network inventory total for every loaded date."
        />

        {rangeBar}

        <section className="ba-panel">

          <div className="rank-list">

            {dates.map(
              (date, index) => (

                <div key={date}>

                  <span>
                    {String(
                      index + 1
                    ).padStart(2, "0")}
                  </span>

                  <b>
                    {date}
                  </b>

                  <small>
                    Daily + Weekly
                    network quantity
                  </small>

                  <strong>
                    {fmt(
                      dateTotal(date)
                    )}
                  </strong>

                </div>

              )
            )}

          </div>

        </section>

      </div>
    );
  }

  /* VARIANCE */

  if (tab === "variance-analyzer") {
    const rows = [...movement]
      .sort(
        (a, b) =>
          Math.abs(b.change) -
          Math.abs(a.change)
      )
      .slice(0, 100);

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="ANALYSIS"
          title="Variance Analyzer"
          text="Largest positive and negative changes between the first and last loaded dates."
        />

        {rangeBar}

        <section className="ba-panel">

          <div className="rank-list">

            {rows.map((row, index) => (

              <div
                key={`${row.SKU}-${index}`}
              >

                <span>
                  {String(
                    index + 1
                  ).padStart(2, "0")}
                </span>

                <b>
                  {row["Item Name"]}
                </b>

                <small>
                  {row.SKU} ·{" "}
                  {fmt(row.start)} →{" "}
                  {fmt(row.end)}
                </small>

                <strong>
                  {row.change > 0
                    ? "+"
                    : ""}
                  {fmt(row.change)}
                </strong>

              </div>

            ))}

          </div>

        </section>

      </div>
    );
  }

  /* DATE RANGE REPORT */

  if (tab === "date-range-reports") {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="REPORTS"
          title="Date Range Reports"
          text="Audit the exact historical dates currently loaded for reporting."
        />

        {rangeBar}

        <div className="ba-metrics">

          <Metric
            label="DATES"
            value={dates.length}
            detail={`${first || "—"} → ${
              last || "—"
            }`}
            Icon={CalendarDays}
          />

          <Metric
            label="BRANCHES"
            value={
              (
                historical.branches ||
                []
              ).length
            }
            detail="included in range"
            Icon={Building2}
          />

          <Metric
            label="FAILED"
            value={
              (
                historical.failedBranches ||
                []
              ).length
            }
            detail="branch reads"
            Icon={ShieldAlert}
          />

        </div>

        <section className="ba-panel">

          <div className="rank-list">

            {dates.map(
              (date, index) => (

                <div key={date}>

                  <span>
                    {String(
                      index + 1
                    ).padStart(2, "0")}
                  </span>

                  <b>
                    {date}
                  </b>

                  <small>
                    Historical inventory
                    snapshot
                  </small>

                  <strong>
                    {fmt(
                      dateTotal(date)
                    )}
                  </strong>

                </div>

              )
            )}

          </div>

        </section>

      </div>
    );
  }

  return null;
}

/* =========================================================
   COMPARISON WORKSPACES
========================================================= */

function ComparisonWorkspace({
  tab,
  data,
}) {
  const all = [
    ...(data.daily || []),
    ...(data.weekly || []),
  ];

  const branches = (
    data.branches || []
  ).map(
    (item) => item.name
  );

  const [branchA, setBranchA] =
    useState(
      branches[0] || ""
    );

  const [branchB, setBranchB] =
    useState(
      branches[1] || ""
    );

  const [skuA, setSkuA] =
    useState(
      all[0]?.SKU || ""
    );

  const [skuB, setSkuB] =
    useState(
      all[1]?.SKU || ""
    );

  /* BRANCH COMPARISON */

  if (tab === "branch-comparison") {
    const qtyA = all.reduce(
      (sum, row) =>
        sum + n(row[branchA]),
      0
    );

    const qtyB = all.reduce(
      (sum, row) =>
        sum + n(row[branchB]),
      0
    );

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="ANALYSIS"
          title="Branch Comparison"
          text="Side-by-side selected-date branch totals and item coverage."
        />

        <div className="toolbar">

          <select
            value={branchA}
            onChange={(event) =>
              setBranchA(
                event.target.value
              )
            }
          >
            {branches.map((item) => (
              <option key={item}>
                {item}
              </option>
            ))}
          </select>

          <select
            value={branchB}
            onChange={(event) =>
              setBranchB(
                event.target.value
              )
            }
          >
            {branches.map((item) => (
              <option key={item}>
                {item}
              </option>
            ))}
          </select>

        </div>

        <div className="ba-metrics">

          <Metric
            label={
              branchA || "BRANCH A"
            }
            value={fmt(qtyA)}
            detail={`${
              all.filter(
                (row) =>
                  n(row[branchA]) > 0
              ).length
            } active items`}
            Icon={Building2}
          />

          <Metric
            label={
              branchB || "BRANCH B"
            }
            value={fmt(qtyB)}
            detail={`${
              all.filter(
                (row) =>
                  n(row[branchB]) > 0
              ).length
            } active items`}
            Icon={Building2}
          />

          <Metric
            label="DIFFERENCE"
            value={fmt(
              qtyA - qtyB
            )}
            detail={`${branchA} minus ${branchB}`}
            Icon={GitCompareArrows}
          />

        </div>

      </div>
    );
  }

  /* ITEM COMPARISON */

  if (tab === "item-comparison") {
    const rowA = all.find(
      (row) =>
        row.SKU === skuA
    );

    const rowB = all.find(
      (row) =>
        row.SKU === skuB
    );

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="ANALYSIS"
          title="Item Comparison"
          text="Compare two SKUs by network total."
        />

        <div className="toolbar">

          <select
            value={skuA}
            onChange={(event) =>
              setSkuA(
                event.target.value
              )
            }
          >
            {all.map(
              (row, index) => (
                <option
                  key={`${row.SKU}-${index}`}
                  value={row.SKU}
                >
                  {row.SKU} ·{" "}
                  {row["Item Name"]}
                </option>
              )
            )}
          </select>

          <select
            value={skuB}
            onChange={(event) =>
              setSkuB(
                event.target.value
              )
            }
          >
            {all.map(
              (row, index) => (
                <option
                  key={`${row.SKU}-${index}`}
                  value={row.SKU}
                >
                  {row.SKU} ·{" "}
                  {row["Item Name"]}
                </option>
              )
            )}
          </select>

        </div>

        <div className="ba-metrics">

          <Metric
            label={
              skuA || "SKU A"
            }
            value={fmt(
              rowA?.total
            )}
            detail={
              rowA?.[
                "Item Name"
              ] || "—"
            }
            Icon={Boxes}
          />

          <Metric
            label={
              skuB || "SKU B"
            }
            value={fmt(
              rowB?.total
            )}
            detail={
              rowB?.[
                "Item Name"
              ] || "—"
            }
            Icon={Boxes}
          />

          <Metric
            label="TOTAL GAP"
            value={fmt(
              n(rowA?.total) -
                n(rowB?.total)
            )}
            detail="A minus B"
            Icon={Layers3}
          />

        </div>

      </div>
    );
  }

  /* CATEGORY COMPARISON */

  if (
    tab === "category-comparison"
  ) {
    const categories = [
      "FOOD ITEMS",
      "DRY ITEMS",
      "MISC ITEMS",
      "UNCATEGORIZED DETECTED",
    ];

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="ANALYSIS"
          title="Category Comparison"
          text="Selected-date quantity and item count by category."
        />

        <div className="category-cards">

          {categories.map(
            (category) => {
              const rows =
                all.filter(
                  (row) =>
                    row.category ===
                    category
                );

              return (
                <section
                  className="ba-panel"
                  key={category}
                >

                  <span className="eyebrow">
                    {category}
                  </span>

                  <h2>
                    {fmt(
                      rows.reduce(
                        (sum, row) =>
                          sum +
                          n(row.total),
                        0
                      )
                    )}
                  </h2>

                  <p>
                    {rows.length} items
                  </p>

                </section>
              );
            }
          )}

        </div>

      </div>
    );
  }

  return null;
}

/* =========================================================
   MANAGEMENT
========================================================= */

function ManagementWorkspace({
  tab,
  data,
  managers,
  managerLoading,
  loadManagers,
}) {
  const [selected, setSelected] =
    useState("");

  const list =
    managers?.managers || [];

  const manager = list.find(
    (item) =>
      item.name === selected
  );

  const all = [
    ...(data.daily || []),
    ...(data.weekly || []),
  ];

  useEffect(() => {
    if (
      !managers &&
      !managerLoading
    ) {
      loadManagers(false);
    }
  }, [
    managers,
    managerLoading,
  ]);

  if (managerLoading) {
    return (
      <TabLoader tab={tab} />
    );
  }

  if (!managers) {
    return (
      <Empty text="Manager mapping has not loaded." />
    );
  }

  /* AREA MANAGERS */

  if (tab === "area-managers") {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="MANAGEMENT"
          title="Area Managers"
          text="Directly from the AreaManager / BranchName mapping sheet."
        />

        <div className="manager-grid">

          {list.map(
            (item, index) => (

              <motion.section
                className="ba-panel"
                key={item.name}
                initial={{
                  opacity: 0,
                  y: 20,
                }}
                whileInView={{
                  opacity: 1,
                  y: 0,
                }}
                viewport={{
                  once: true,
                }}
                transition={{
                  delay: Math.min(
                    index * 0.05,
                    0.3
                  ),
                }}
              >

                <span className="eyebrow">
                  AREA MANAGER{" "}
                  {String(
                    index + 1
                  ).padStart(2, "0")}
                </span>

                <h3>
                  {item.name}
                </h3>

                <p>
                  {item.branches.length}{" "}
                  assigned branches
                </p>

                <div className="chip-row">

                  {item.branches.map(
                    (branch) => (
                      <span key={branch}>
                        {branch}
                      </span>
                    )
                  )}

                </div>

              </motion.section>

            )
          )}

        </div>

      </div>
    );
  }

  /* MANAGER BRANCH VIEW */

  if (
    tab === "manager-branches"
  ) {
    const selectedBranches =
      manager?.branches || [];

    const managerTotal =
      all.reduce(
        (sum, row) =>
          sum +
          selectedBranches.reduce(
            (branchSum, branch) =>
              branchSum +
              n(row[branch]),
            0
          ),
        0
      );

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="MANAGEMENT"
          title="Manager Branch View"
          text="Select an Area Manager and inspect only their assigned branches."
        />

        <div className="toolbar">

          <select
            value={selected}
            onChange={(event) =>
              setSelected(
                event.target.value
              )
            }
          >

            <option value="">
              Select Area Manager…
            </option>

            {list.map((item) => (
              <option
                key={item.name}
                value={item.name}
              >
                {item.name}
              </option>
            ))}

          </select>

        </div>

        {manager ? (

          <>

            <div className="ba-metrics">

              <Metric
                label="AREA MANAGER"
                value={manager.name}
                detail="selected manager"
                Icon={UserRoundCog}
              />

              <Metric
                label="BRANCHES"
                value={
                  selectedBranches.length
                }
                detail="assigned locations"
                Icon={Building2}
              />

              <Metric
                label="NETWORK QTY"
                value={fmt(
                  managerTotal
                )}
                detail="assigned branch stock"
                Icon={Boxes}
              />

            </div>

            <AdminTable
              rows={all}
              branches={
                selectedBranches
              }
            />

          </>

        ) : (

          <Empty text="Choose an Area Manager to open the assigned branch inventory." />

        )}

      </div>
    );
  }

  /* AREA COMPARISON */

  if (
    tab === "area-comparison"
  ) {
    const ranked = list
      .map((item) => {
        const qty =
          all.reduce(
            (sum, row) =>
              sum +
              item.branches.reduce(
                (
                  branchSum,
                  branch
                ) =>
                  branchSum +
                  n(row[branch]),
                0
              ),
            0
          );

        return {
          ...item,
          qty,
        };
      })
      .sort(
        (a, b) =>
          b.qty - a.qty
      );

    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="MANAGEMENT"
          title="Area Comparison"
          text="Current inventory quantity grouped by Area Manager assignments."
        />

        <section className="ba-panel">

          <div className="rank-list">

            {ranked.map(
              (item, index) => (

                <div key={item.name}>

                  <span>
                    {String(
                      index + 1
                    ).padStart(2, "0")}
                  </span>

                  <b>
                    {item.name}
                  </b>

                  <small>
                    {item.branches.length}{" "}
                    branches
                  </small>

                  <strong>
                    {fmt(item.qty)}
                  </strong>

                </div>

              )
            )}

          </div>

        </section>

      </div>
    );
  }

  return null;
}

/* =========================================================
   REPORTS

   IMPORTANT:
   This uses the real loaded Admin data.
   No fake report history is created.
========================================================= */

function ReportsWorkspace({
  brandName="BART",
  tab,
  data,
}) {
  const all = [
    ...(data.daily || []),
    ...(data.weekly || []),
  ];

  const branches = (
    data.branches || []
  ).map(
    (item) => item.name
  );

  function exportCsv() {
    const header = [
      "SKU",
      "Item Name",
      "UOM",
      "Category",
      ...branches,
      "Total",
    ];

    const body = all.map(
      (row) => [
        row.SKU,
        row["Item Name"],
        row.UOM,
        row.category,
        ...branches.map(
          (branch) =>
            row[branch]
        ),
        row.total,
      ]
    );

    const csv = [
      header,
      ...body,
    ]
      .map((row) =>
        row
          .map(
            (value) =>
              `"${String(
                value ?? ""
              ).replaceAll(
                '"',
                '""'
              )}"`
          )
          .join(",")
      )
      .join("\n");

    const blob = new Blob(
      [csv],
      {
        type:
          "text/csv;charset=utf-8",
      }
    );

    const link =
      document.createElement(
        "a"
      );

    link.href =
      URL.createObjectURL(blob);

    link.download =
      `${brandName}_Admin_${
        data.date ||
        "inventory"
      }.csv`;

    document.body.appendChild(
      link
    );

    link.click();
    link.remove();

    URL.revokeObjectURL(
      link.href
    );
  }

  if (tab === "report-studio") {
    return (
      <div className="ba-stack">

        <section className="download-hero">

          <span className="eyebrow">
            {brandName} REPORT CENTER
          </span>

          <h2>
            Operational
            <br />
            reporting.
          </h2>

          <p>
            The report workspace uses
            the currently loaded {brandName}
            Admin inventory dataset.
          </p>

          <div className="download-tags">
            <span>
              DAILY INVENTORY
            </span>

            <span>
              WEEKLY INVENTORY
            </span>

            <span>
              CATEGORY DATA
            </span>

            <span>
              BRANCH MATRIX
            </span>
          </div>

        </section>

        <div className="ba-metrics">

          <Metric
            label="ROWS"
            value={all.length}
            detail="Daily + Weekly"
            Icon={FileSpreadsheet}
          />

          <Metric
            label="BRANCHES"
            value={branches.length}
            detail="network columns"
            Icon={Building2}
          />

          <Metric
            label="DATE"
            value={
              data.date || "—"
            }
            detail="selected snapshot"
            Icon={CalendarDays}
          />

        </div>

        <div className="report-grid">

          <motion.section
            className="download-main"
            whileHover={{
              y: -5,
            }}
          >

            <FileSpreadsheet />

            <span className="eyebrow">
              CURRENT SNAPSHOT
            </span>

            <h3>
              Inventory CSV
            </h3>

            <p>
              SKU, Item Name, UOM,
              Category, every branch and
              network Total.
            </p>

            <button
              className="primary-action"
              onClick={exportCsv}
            >
              <Download />
              Download CSV
            </button>

          </motion.section>

          <motion.section
            className="download-main"
            whileHover={{
              y: -5,
            }}
          >

            <FileChartColumn />

            <span className="eyebrow">
              HISTORICAL
            </span>

            <h3>
              Date Range Movement
            </h3>

            <p>
              Use Date Range Reports
              for historical stock
              movement and audit data.
            </p>

          </motion.section>

        </div>

      </div>
    );
  }

  if (
    tab === "executive-report"
  ) {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="REPORTS"
          title="Executive Report"
          text="Compact management summary of the selected-date snapshot."
        />

        <div className="ba-metrics">

          <Metric
            label="NETWORK QTY"
            value={fmt(
              all.reduce(
                (sum, row) =>
                  sum +
                  n(row.total),
                0
              )
            )}
            detail="Daily + Weekly"
            Icon={Boxes}
          />

          <Metric
            label="FAILED BRANCHES"
            value={
              (
                data.failedBranches ||
                []
              ).length
            }
            detail="data pipeline"
            Icon={ShieldAlert}
          />

          <Metric
            label="UNCATEGORIZED"
            value={
              all.filter(
                (row) =>
                  row.category ===
                  "UNCATEGORIZED DETECTED"
              ).length
            }
            detail="classification"
            Icon={Tags}
          />

        </div>

      </div>
    );
  }

  if (tab === "custom-export") {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="REPORTS"
          title="Custom Export"
          text="Export the complete current snapshot without modifying Google Sheets."
        />

        <div className="notice">

          <FileSpreadsheet />

          <div>

            <b>
              Current export includes
              identity, category, every
              branch and total.
            </b>

            <span>
              This operation only reads
              the current Admin dataset.
            </span>

          </div>

        </div>

        <button
          className="primary-action"
          onClick={exportCsv}
        >
          <Download />
          Download CSV
        </button>

      </div>
    );
  }

  if (tab === "report-history") {
    return (
      <div className="ba-stack">

        <PageHead
          eyebrow="REPORTS"
          title="Report History"
          text="Generated report history is not currently persisted by the backend."
        />

        <div className="notice">

          <History />

          <div>

            <b>
              Report persistence is not
              enabled.
            </b>

            <span>
              No fake report history is
              shown.
            </span>

          </div>

        </div>

      </div>
    );
  }

  return null;
}

/* =========================================================
   BRANCH WORKSPACE
========================================================= */

function BranchWorkspace({
  brandName="BART",
  branch,
  data,
  onBack,
}) {
  const status = (
    data.failedBranches || []
  ).find(
    (item) =>
      (item.name ||
        item.branch) ===
        branch.name ||
      item.code ===
        branch.code
  );

  const daily = (
    data.daily || []
  ).filter(
    (row) =>
      row[branch.name] !==
      undefined
  );

  const weekly = (
    data.weekly || []
  ).filter(
    (row) =>
      row[branch.name] !==
      undefined
  );

  return (
    <div className="branch-workspace">

      <button
        className="backline"
        onClick={onBack}
      >
        <ArrowLeft />
        {brandName} / BRANCHES
      </button>

      <section className="branch-hero">

        <div>

          <span className="eyebrow">
            BRANCH WORKSPACE
          </span>

          <h1>
            {branch.name}
          </h1>

          <p>
            {branch.code} · Selected
            inventory snapshot
          </p>

        </div>

        <div className="branch-health">

          <i />

          {status
            ? "FETCH FAILED"
            : "DATA CONNECTED"}

        </div>

      </section>

      <div className="ba-metrics">

        <Metric
          label="DAILY RECORDS"
          value={daily.length}
          detail="available item rows"
          Icon={ClipboardCheck}
        />

        <Metric
          label="WEEKLY RECORDS"
          value={weekly.length}
          detail="available item rows"
          Icon={CalendarDays}
        />

        <Metric
          label="DAILY QTY"
          value={fmt(
            daily.reduce(
              (sum, row) =>
                sum +
                n(
                  row[
                    branch.name
                  ]
                ),
              0
            )
          )}
          detail="branch snapshot"
          Icon={Boxes}
        />

        <Metric
          label="WEEKLY QTY"
          value={fmt(
            weekly.reduce(
              (sum, row) =>
                sum +
                n(
                  row[
                    branch.name
                  ]
                ),
              0
            )
          )}
          detail="branch snapshot"
          Icon={Warehouse}
        />

      </div>

      <section className="ba-panel">

        <header>

          <div>

            <span className="eyebrow">
              BRANCH INVENTORY
            </span>

            <h3>
              Complete loaded stock
            </h3>

          </div>

        </header>

        <div className="branch-items">

          {[
            ...daily,
            ...weekly,
          ].map(
            (row, index) => (

              <div key={index}>

                <b>
                  {row["Item Name"]}
                </b>

                <span>
                  {row.SKU || "—"} ·{" "}
                  {row.UOM}
                </span>

                <strong>
                  {fmt(
                    row[
                      branch.name
                    ]
                  )}
                </strong>

              </div>

            )
          )}

        </div>

      </section>

    </div>
  );
}

/* =========================================================
   BART ADMIN PORTAL
   IMPORTANT:
   - Same proven Admin API endpoints
   - Main brand gateway is NOT changed
   - Staff operations are NOT touched
========================================================= */

function AreaWater({branches,done}) {
  const canvas=useRef(null); const finish=useRef(done); finish.current=done;
  useEffect(()=>{
    const c=canvas.current,g=c.getContext('2d'); if(!g){finish.current();return;}
    let W,H,raf,balls=[],start=performance.now(),ended=false,cycle=0;
    const rand=(a,b)=>a+Math.random()*(b-a), clamp=x=>Math.max(0,Math.min(1,x));
    function resize(){W=c.clientWidth;H=c.clientHeight;const d=Math.min(devicePixelRatio||1,2);c.width=W*d;c.height=H*d;g.setTransform(d,0,0,d,0,0);const base=Math.min(70,Math.sqrt(W*H/Math.max(1,branches.length))*.29,W*.16);balls=[];branches.forEach((name,i)=>{let r=base*rand(.82,1.13),x,y,k=0;do{x=rand(r+8,W-r-8);y=rand(r+8,H-r-8);k++;}while(k<700&&balls.some(b=>Math.hypot(b.x-x,b.y-y)<b.r+r+12));const direction=rand(0,6.28);balls.push({x,y,r,name,phase:rand(0,6.28),speed:rand(.65,1.5),burst:1.25+i/Math.max(1,branches.length-1)*.70,direction,particles:Array.from({length:Math.min(145,Math.max(35,Math.floor(1200/branches.length)))},()=>{let a=rand(0,6.28),v=rand(35,235);return {x:Math.cos(a)*r*rand(.1,.95),y:Math.sin(a)*r*rand(.1,.95),vx:Math.cos(a)*v+Math.cos(direction)*40,vy:Math.sin(a)*v+Math.sin(direction)*40,r:rand(.65,4.3),life:rand(.4,1),stretch:rand(1,2.6)}})});});}
    function water(x,y,r,t,alpha,name,deform=.035){if(r<.1)return;g.save();g.translate(x,y);g.globalAlpha=alpha;g.beginPath();for(let j=0;j<=64;j++){let a=j/64*Math.PI*2,rr=r*(1+deform*(.55*Math.sin(a*2+t*1.8)+.28*Math.cos(a*3-t)+.17*Math.sin(a*7+t)));j?g.lineTo(Math.cos(a)*rr,Math.sin(a)*rr):g.moveTo(Math.cos(a)*rr,Math.sin(a)*rr);}g.closePath();let q=g.createRadialGradient(-r*.22,-r*.28,r*.09,0,0,r*1.12);[[0,'#fff'],[.46,'#fbfdfd'],[.7,'#eef5f7'],[.84,'#d4e3e9'],[.92,'#a6bfcc'],[.97,'#668b9e'],[1,'#e5eef2']].forEach(v=>q.addColorStop(...v));g.fillStyle=q;g.fill();g.strokeStyle='rgba(111,149,166,.43)';g.lineWidth=.7;g.stroke();g.lineCap='round';g.strokeStyle='rgba(255,255,255,.95)';g.lineWidth=r*.045;g.beginPath();g.arc(0,0,r*.86,3.65,4.6);g.stroke();g.beginPath();g.arc(0,0,r*.91,.3,1.6);g.stroke();if(name){g.textAlign='center';g.textBaseline='middle';g.fillStyle='#263e4b';g.font=`650 ${Math.min(14,r*.245,r*1.68/(name.name.length*.61))}px system-ui`;g.fillText(name.name,0,-r*.09);g.fillStyle='#657d8a';g.font=`500 ${r*.235}px system-ui`;g.fillText(name.code,0,r*.22);}g.restore();}
    function burst(b,x,y,p){let r=b.r;if(p<.28){g.save();g.translate(x,y);g.rotate(b.direction);g.globalAlpha=(1-p/.28)*.85;g.beginPath();g.moveTo(-r*.85,-r*.18);g.bezierCurveTo(-r*.65,-r*(1.1+p),r*.15,-r*.65,r*(.85+p),-r*.92);g.bezierCurveTo(r*.58,-r*.25,r*(1.1+p),r*.12,r*.62,r*.45);g.bezierCurveTo(r*.05,r*.78,-r*.32,r*.18,-r*.72,r*.63);g.bezierCurveTo(-r*.32,r*.02,-r*.95,r*.12,-r*.85,-r*.18);g.closePath();let q=g.createLinearGradient(-r,-r,r,r);[[0,'#8eb4c5'],[.3,'#e6f4f9'],[.5,'#fff'],[.8,'#91b8ca'],[1,'#ecf8fb']].forEach(v=>q.addColorStop(...v));g.fillStyle=q;g.fill();g.restore();}for(const d of b.particles){if(p>d.life)continue;g.save();g.translate(x+d.x+d.vx*p,y+d.y+d.vy*p+160*p*p);g.rotate(Math.atan2(d.vy+320*p,d.vx));g.scale(1+(d.stretch-1)*Math.exp(-p*4),1);water(0,0,d.r*(1-.3*p),p,Math.pow(1-p/d.life,.65),null,.07);g.restore();}}
    function frame(now){let elapsed=(now-start)/1000;let nextCycle=Math.min(1,Math.floor(elapsed/3));if(nextCycle!==cycle){cycle=nextCycle;resize();}let t=elapsed-cycle*3;g.clearRect(0,0,W,H);balls.forEach((b,i)=>{let appear=i/Math.max(1,balls.length)*.65;if(t<appear)return;let time=Math.min(t,b.burst),x=b.x+Math.sin(time*b.speed+b.phase)*9,y=b.y+Math.cos(time*b.speed*.8+b.phase)*12;if(t<b.burst){let p=clamp((t-appear)/.5),strain=clamp((t-b.burst+.22)/.22);water(x,y,b.r*(1-Math.pow(1-p,3))*(1+strain*.045),t,p,b.name,.035+strain*.13);}else if(t<b.burst+1)burst(b,x,y,t-b.burst);});if(elapsed<6)raf=requestAnimationFrame(frame);else if(!ended){ended=true;finish.current();}}
    resize();const ro=new ResizeObserver(resize);ro.observe(c);raf=requestAnimationFrame(frame);return()=>{cancelAnimationFrame(raf);ro.disconnect();};
  },[branches]);
  return <div className="am-water" role="status"><canvas ref={canvas}/><div><strong>Preparing your workspace</strong><p>Loading your assigned branches…</p></div></div>;
}
function AreaManagersWorkspace({date,brand="bart"}) {
  const [mode,setMode]=useState('login');
  const [resetAdmin,setResetAdmin]=useState(''),[notice,setNotice]=useState('');
  const [waterDone,setWaterDone]=useState(false);
  const [managers,setManagers]=useState([]),[chosen,setChosen]=useState(null),[water,setWater]=useState(null),[showPass,setShowPass]=useState(false);
  useEffect(()=>{api('directory',{passcode:''}).then(r=>{setManagers(r.managers||[]);setBranches(r.branches||[]);}).catch(e=>setError(e.message));},[]);
  const [name,setName]=useState(''); const [passcode,setPasscode]=useState(''); const [confirm,setConfirm]=useState('');
  const [profile,setProfile]=useState(null); const [branches,setBranches]=useState([]); const [codes,setCodes]=useState([]);
  const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [data,setData]=useState(null);
  const [historical,setHistorical]=useState(null); const [historicalLoading,setHistoricalLoading]=useState(false);
  const [range,setRange]=useState({start:date,end:date}); const [search,setSearch]=useState('');
  async function api(action,body={}) {
    const response=await fetch('/api/admin/'+brand+'/area-managers/'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({passcode,...body}),cache:'no-store'});
    const result=await response.json(); if(!response.ok||!result.success) throw new Error(result.message||'Request failed'); return result;
  }
  async function run(fn) {setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}}
  async function openSetup(edit=false) {await run(async()=>{const result=await api('directory',{passcode:edit?passcode:''});setBranches(result.branches);setCodes(edit?profile.codes:[]);setSearch('');setMode(edit?'edit':'register');});}
  async function loadSnapshot() {setData(null);setHistorical(null);const result=await api('inventory',{date});setData(result);}
  useEffect(()=>{if(profile&&mode==='report') run(loadSnapshot);},[date,profile,mode]);
  async function submit(e) {e.preventDefault();await run(async()=>{if((mode==='register'||mode==='reset')&&passcode!==confirm)throw new Error('Passcodes do not match.');if(mode==='reset'){await api('reset',{managerId:chosen?.id,adminPassword:resetAdmin});setResetAdmin('');setPasscode('');setConfirm('');setMode('login');setNotice('Passcode reset successfully. Sign in with your new passcode.');return;}const result=await api(mode,{name,codes,managerId:chosen?.id});setProfile(result.manager);setWaterDone(false);setWater(result.manager.codes.map(code=>({code,name:branches.find(b=>b.code===code)?.name||code})));setChosen(null);setMode('report');setConfirm('');});}
  useEffect(()=>{if(water&&waterDone&&!busy&&(data||error))setWater(null);},[water,waterDone,busy,data,error]);
  async function loadHistorical(){setHistoricalLoading(true);setError('');try{setHistorical(await api('history',range));}catch(e){setError(e.message);}finally{setHistoricalLoading(false);}}
  function logout(){setProfile(null);setPasscode('');setConfirm('');setName('');setCodes([]);setData(null);setHistorical(null);setMode('login');setError('');setChosen(null);setWater(null);api('directory',{passcode:''}).then(r=>{setManagers(r.managers||[]);setBranches(r.branches||[]);}).catch(e=>setError(e.message));}
  return <div className="srp-page am-workspace"><style>{` .am-workspace .am-hero{padding:24px;border-radius:24px;background:linear-gradient(125deg,#f7fafb,#e5eff3);color:#20343f;margin:16px 0;display:flex;justify-content:space-between;align-items:center}.am-hero strong{font-size:32px}.am-profiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:16px 0}.am-profile,.am-new{border:1px solid #dce5ea;border-radius:18px;background:#fff;color:#20343f;padding:18px;text-align:left;cursor:pointer;display:flex;align-items:center;gap:12px}.am-profile small{display:block;color:#64748b;margin-top:5px}.am-profile:hover,.am-new:hover{box-shadow:0 8px 24px #19384b15;transform:translateY(-2px)}.am-modal{position:fixed;inset:0;z-index:10000;background:#152d4050;backdrop-filter:blur(12px);display:grid;place-items:center;padding:18px}.am-form{width:min(100%,540px);max-height:90vh;overflow:auto;background:white;color:#20343f;padding:28px;border-radius:26px;box-shadow:0 24px 80px #10233330}.am-form label{display:block;font-size:13px;font-weight:600;margin:12px 0}.am-form input:not([type=checkbox]){display:block;width:100%;box-sizing:border-box;padding:13px;border:1px solid #dce5ea;border-radius:12px;background:#f7fafb;color:#20343f;margin-top:6px}.am-form button,.am-new{border:0;border-radius:12px;padding:12px 18px;cursor:pointer}.am-primary{background:#20343f;color:white}.am-secondary{background:#edf3f5;color:#20343f}.am-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:18px}.am-branch{padding:12px;border:1px solid #e2e8ee;border-radius:12px}.am-water{position:fixed;inset:0;z-index:11000;background:white;color:#20343f;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}.am-water canvas{width:100%;height:78vh;display:block}.am-water strong{font-size:22px}.am-water p{color:#71818d}  .am-workspace .am-toolbar{display:flex;flex-wrap:wrap;gap:10px;padding:16px;margin:16px 0;border:1px solid #dce5ea;border-radius:18px;background:#f7fafc}.am-workspace button.am-btn,.am-workspace button.am-primary,.am-workspace button.am-secondary,.am-workspace button.am-new{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:44px;padding:12px 18px;border:1px solid transparent;border-radius:12px;font:600 14px/1.4 system-ui;cursor:pointer;transition:transform .18s,box-shadow .18s,background .18s}.am-workspace button.am-btn-primary,.am-workspace button.am-primary{background:#172b4d!important;color:#fff!important}.am-workspace button.am-btn-outline,.am-workspace button.am-secondary,.am-workspace button.am-new{background:#fff!important;color:#20343f!important;border-color:#cbd5e1}.am-workspace button.am-btn-danger{background:#b42318!important;color:#fff!important}.am-workspace button.am-btn:hover:not(:disabled),.am-workspace button.am-primary:hover:not(:disabled),.am-workspace button.am-secondary:hover:not(:disabled){transform:translateY(-2px);box-shadow:0 5px 15px #20343f26}.am-workspace button:focus-visible{outline:3px solid #60a5fa;outline-offset:3px}.am-workspace button:disabled{cursor:not-allowed;opacity:.65}.am-workspace .am-form .am-branch{display:flex;align-items:center;gap:12px;background:#f8fafc;transition:background .2s,border-color .2s}.am-workspace .am-branch:has(input:checked){background:#eaf2ff;border-color:#6595e0}.am-workspace .am-branch input{width:19px;height:19px;accent-color:#2563eb;flex-shrink:0}.am-workspace .am-form input:focus{outline:2px solid #93c5fd;outline-offset:1px}.am-workspace .am-actions>button{flex:1}.am-workspace .am-profile{color:#20343f!important}.am-workspace .am-profile b{color:#20343f!important}@media(max-width:560px){.am-workspace .am-toolbar>button{flex:1 1 100%}.am-workspace .am-form{padding:20px}}  `}</style>{water&&<AreaWater branches={water} done={()=>setWaterDone(true)}/>}<div className="srp-heading"><div><span className="srp-eyebrow">{brand.toUpperCase()} / AREA MANAGERS</span><h2>{profile?profile.name:'Area Managers'}</h2><p>Assigned branch reporting workspace</p></div></div>
    {error&&<div role="alert" className="srp-warning">{error}</div>}
    {mode==='report'?<><div className="am-toolbar"><button className="am-btn am-btn-danger" disabled={busy||historicalLoading} onClick={logout}>Logout</button><button className="am-btn am-btn-primary" disabled={busy||historicalLoading} onClick={()=>openSetup(true)}><UserRoundCog size={18}/> Edit Assigned Branches</button><button className="am-btn am-btn-outline" disabled={busy||historicalLoading} onClick={()=>run(loadSnapshot)}>Refresh Report</button></div>{busy?<p>Loading assigned branches…</p>:data?<StreamlitReportPage brand={brand.toUpperCase()} key={profile.id+profile.codes.join(',')} data={data} date={date} historical={historical} historicalLoading={historicalLoading} range={range} setRange={setRange} loadHistorical={loadHistorical}/>:null}</>:<><div className="am-hero"><div><small>{brand.toUpperCase()} / OPERATIONS</small><h2>Area Managers</h2><p>Your branches. Your workspace.</p></div><div><strong>{managers.length}</strong><div>Registered managers</div></div></div><div className="am-profiles">{managers.map(m=><button key={m.id} className="am-profile" onClick={()=>{setChosen(m);setMode('login');setNotice('');setResetAdmin('');setConfirm('');setPasscode('');setError('');setShowPass(false);}}><UsersRound size={28}/><span><b>{m.name}</b><small>{m.count} assigned branches</small></span><ChevronRight size={16}/></button>)}</div>{<button className="am-new" disabled={busy} onClick={()=>{setPasscode('');setConfirm('');setName('');openSetup();}}><UserRoundCog/> New registration</button>}</>}
    <AnimatePresence>{(chosen||mode==='register'||mode==='edit')&&<motion.div className="am-modal" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}><motion.form className="am-form" initial={{opacity:0,y:20,scale:.96}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:12}} onSubmit={submit}><small>{brand.toUpperCase()} / AREA MANAGERS</small><h2>{mode==='login'?`Welcome, ${chosen?.name}`:mode==='register'?'Create your workspace':mode==='reset'?'Reset passcode':'Edit assigned branches'}</h2>{error&&<p role="alert" style={{color:'#b42318'}}>{error}</p>}{mode==='register'&&<label>Full name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>}{notice&&<p role="status" style={{color:'#166534'}}>{notice}</p>}{mode==='reset'&&<label>Admin authorization password<input required type="password" autoComplete="off" value={resetAdmin} onChange={e=>setResetAdmin(e.target.value)}/></label>}{mode!=='edit'&&<><label>{mode==='reset'?'New personal passcode':'Personal passcode'}<input required type={showPass?'text':'password'} value={passcode} onChange={e=>setPasscode(e.target.value)} autoComplete={mode==='register'||mode==='reset'?'new-password':'current-password'}/></label><button type="button" className="am-secondary" onClick={()=>setShowPass(v=>!v)}>{showPass?'Hide':'Show'} passcode</button></>}{(mode==='register'||mode==='reset')&&<label>Confirm passcode<input required type="password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>}{(mode==='register'||mode==='edit')&&<><h3>{codes.length} branches selected</h3><label>Search branches<input value={search} onChange={e=>setSearch(e.target.value)}/></label><div style={{maxHeight:280,overflow:'auto'}}>{branches.filter(b=>`${b.code} ${b.name}`.toLowerCase().includes(search.toLowerCase())).map(b=><label className="am-branch" key={b.code} style={{opacity:b.taken ? .5 : 1}}><input type="checkbox" disabled={busy||b.taken} checked={codes.includes(b.code)} onChange={e=>setCodes(old=>e.target.checked?[...old,b.code]:old.filter(c=>c!==b.code))}/> {b.name} · {b.code}{b.taken?' — Already assigned':''}</label>)}</div></>}<div className="am-actions">{mode==='login'&&<button type="button" className="am-secondary" disabled={busy} onClick={()=>{setMode('reset');setPasscode('');setConfirm('');setResetAdmin('');setNotice('');setError('');setShowPass(false);}}>Reset Passcode</button>}<button className="am-primary" disabled={busy||((mode==='register'||mode==='edit')&&!codes.length)}>{busy?'Please wait…':mode==='login'?'Access workspace':mode==='reset'?'Reset passcode':'Save assignments'}</button><button type="button" className="am-secondary" disabled={busy} onClick={()=>{setChosen(null);setError('');setNotice('');setResetAdmin('');setConfirm('');setMode(profile?'report':'login');}}>Cancel</button></div></motion.form></motion.div>}</AnimatePresence></div>;
}

export default function BartAdminPortal({
  onBack, brand="bart",
}) {
  const brandName=brand.toUpperCase();
  // The Streamlit reporting workspace is the default BART Admin landing page.
  // Command Center remains available through the sidebar.
  const [tab, setTab] = useState("streamlit-report-page");

  const [openGroup, setOpenGroup] = useState("reports");

  const [theme, setTheme] = useState(() => {
    try {
      const saved = window.localStorage.getItem(`dam-${brand}-admin-theme`);
      if (saved === "light" || saved === "dark") return saved;
      return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  useEffect(() => {
    try { window.localStorage.setItem(`dam-${brand}-admin-theme`, theme); } catch { /* storage disabled */ }
  }, [theme]);

  const [date, setDate] =
    useState(
      yesterdayString
    );

  const [data, setData] =
    useState(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  // BART Admin APIs require a signed HttpOnly admin-session cookie.
  const [sessionStatus, setSessionStatus] = useState("checking");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [supplementalError, setSupplementalError] = useState("");

  const [branch, setBranch] =
    useState(null);

  const [navOpen, setNavOpen] =
    useState(false);

  const [managers, setManagers] =
    useState(null);

  const [
    managerLoading,
    setManagerLoading,
  ] = useState(false);

  const [
    historical,
    setHistorical,
  ] = useState(null);

  const [
    historicalLoading,
    setHistoricalLoading,
  ] = useState(false);

  const [range, setRange] =
    useState({
      start:
        weekAgoString(),
      end:
        yesterdayString(),
    });

  async function getJson(
    url,
    options
  ) {
    const response =
      await fetch(
        url,
        { credentials: "same-origin", cache: "no-store", ...options }
      );

    let json;

    try {
      json =
        await response.json();
    } catch {
      throw new Error(
        `Invalid server response (${response.status})`
      );
    }

    if (
      !response.ok ||
      json.success === false
    ) {
      const err = new Error(
        json.error ||
          json.message ||
          `HTTP ${response.status}`
      );
      err.status = response.status;
      // A 401 means the signed admin session is missing or expired.
      // Never bypass the backend check or put admin secrets in the browser.
      if (response.status === 401 && !url.startsWith("/api/admin/bart/login")) {
        setSessionStatus("unauthenticated");
        setData(null);
      }
      throw err;
    }

    return json;
  }

  // Verify the session before requesting protected inventory endpoints.
  useEffect(() => {
    let live = true;
    getJson("/api/admin/bart/session")
      .then((result) => {
        if (live) setSessionStatus(result.authenticated ? "authenticated" : "unauthenticated");
      })
      .catch((err) => {
        if (live) {
          setSessionStatus("unauthenticated");
          setLoginError(err.message || "Could not verify admin session.");
        }
      });
    return () => { live = false; };
  }, []);

  async function loginAdmin(event) {
    event.preventDefault();
    if (!loginPassword || loginBusy) return;
    setLoginBusy(true);
    setLoginError("");
    try {
      await getJson("/api/admin/bart/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: loginPassword }),
      });
      setLoginPassword("");
      setError("");
      setSupplementalError("");
      setSessionStatus("authenticated");
    } catch (err) {
      setLoginError(err.message || "Unable to sign in.");
    } finally {
      setLoginBusy(false);
    }
  }

  /* MAIN INVENTORY */

  async function load(
    force = false
  ) {
    setLoading(true);
    setError("");

    try {
      const result =
        await getJson(
          `/api/admin/${brand}/inventory?date=${encodeURIComponent(
            date
          )}${
            force
              ? "&force=1"
              : ""
          }`
        );

      setData(result);

    } catch (err) {

      console.error(
        "BART Admin inventory:",
        err
      );

      if (err?.status !== 401) {
        setError(
          err?.message ||
            "Unable to load Admin inventory"
        );
      }

    } finally {

      setLoading(false);

    }
  }

  /* MANAGER MAPPING */

  async function loadManagers(
    force = false
  ) {
    setManagerLoading(true);

    try {
      const result =
        await getJson(
          `/api/admin/${brand}/manager-mapping${
            force
              ? "?force=1"
              : ""
          }`
        );

      setManagers(result);

    } catch (err) {

      console.error(
        "Manager mapping:",
        err
      );

      if (err?.status !== 401) {
        setSupplementalError(err?.message || "Unable to load manager mapping");
      }

    } finally {

      setManagerLoading(false);

    }
  }

  /* HISTORICAL */

  async function loadHistorical(
    force = false
  ) {
    if (
      !range.start ||
      !range.end
    ) {
      return;
    }

    setHistoricalLoading(true);

    try {
      const result =
        await getJson(
          `/api/admin/${brand}/date-range?start=${encodeURIComponent(
            range.start
          )}&end=${encodeURIComponent(
            range.end
          )}${
            force
              ? "&force=1"
              : ""
          }`
        );

      setHistorical(result);

    } catch (err) {

      console.error(
        "Historical Admin data:",
        err
      );

      if (err?.status !== 401) {
        setSupplementalError(err?.message || "Unable to load historical data");
      }

    } finally {

      setHistoricalLoading(
        false
      );

    }
  }

  /* LOAD INVENTORY WHEN DATE CHANGES */

  useEffect(() => {
    if (sessionStatus === "authenticated") load(false);
  }, [date, sessionStatus]);

  const historicalTabs =
    useMemo(
      () =>
        new Set([
          "stock-movement",
          "item-history",
          "branch-trends",
          "fast-movers",
          "slow-movers",
          "date-comparison",
          "variance-analyzer",
          "date-range-reports",
        ]),
      []
    );

  useEffect(() => {
    if (
      sessionStatus === "authenticated" &&
      historicalTabs.has(tab) &&
      !historical &&
      !historicalLoading
    ) {
      loadHistorical(false);
    }
  }, [
    tab,
    historical,
    historicalLoading,
    sessionStatus,
  ]);

  function choose(
    id,
    group
  ) {
    if(tab==="products" && id!=="products" && sessionStatus==="authenticated")load(false);
    setTab(id);
    setOpenGroup(group);
    setBranch(null);
    setNavOpen(false);
  }

  const meta =
    ALL_TABS.find(
      (item) =>
        item.id === tab
    );

  let body = null;

  if (data) {
    const special =
      (
        <SnapshotSpecial
          tab={tab}
          data={data}
          setTab={setTab}
        />
      );

    const comparison =
      (
        <ComparisonWorkspace
          tab={tab}
          data={data}
        />
      );

    const management =
      (
        <ManagementWorkspace
          tab={tab}
          data={data}
          managers={managers}
          managerLoading={
            managerLoading
          }
          loadManagers={
            loadManagers
          }
        />
      );

    const reports =
      (
        <ReportsWorkspace
          brandName={brandName}
          tab={tab}
          data={data}
        />
      );

    const historicalBody =
      (
        <HistoricalWorkspace
          tab={tab}
          data={data}
          historical={
            historical
          }
          historicalLoading={
            historicalLoading
          }
          range={range}
          setRange={setRange}
          loadHistorical={
            loadHistorical
          }
        />
      );

    if (
      tab ===
      "command-center"
    ) {
      body = (
        <CommandCenter
          data={data}
          date={date}
          setTab={setTab}
        />
      );
    }

    else if (
      tab ===
      "branch-network"
    ) {
      body = (
        <BranchNetwork
          data={data}
          onBranch={
            setBranch
          }
        />
      );
    }

    else if (
      tab ===
      "inventory-matrix"
    ) {
      body = (
        <InventoryView
          data={data}
        />
      );
    }

    else if (
      tab ===
      "daily-inventory"
    ) {
      body = (
        <InventoryView
          data={data}
          mode="daily"
        />
      );
    }

    else if (
      tab ===
      "weekly-inventory"
    ) {
      body = (
        <InventoryView
          data={data}
          mode="weekly"
        />
      );
    }

    else if (tab === "area-managers") {
      body = <AreaManagersWorkspace date={date} brand={brand}/>;
    }
    else if (tab === "streamlit-report-page") {
      body = (
        <StreamlitReportPage
          brand={brandName}
          data={data}
          date={date}
          historical={historical}
          historicalLoading={historicalLoading}
          range={range}
          setRange={setRange}
          loadHistorical={loadHistorical}
        />
      );
    }

    else if (
      tab ===
      "global-search"
    ) {
      body = (
        <SearchView
          data={data}
        />
      );
    }

    else if (
      tab ===
      "sku-explorer"
    ) {
      body = (
        <SkuExplorer
          data={data}
        />
      );
    }

    else if (
      tab ===
      "exception-center"
    ) {
      body = (
        <Exceptions
          data={data}
        />
      );
    }

    else if (
      tab ===
      "zero-stock"
    ) {
      body = (
        <Exceptions
          data={data}
          type="zero"
        />
      );
    }

    else if (
      tab ===
      "uncategorized"
    ) {
      body = (
        <Exceptions
          data={data}
          type="unc"
        />
      );
    }

    else if (
      tab ===
      "data-health"
    ) {
      body = (
        <DataHealth
          data={data}
        />
      );
    }

    else if (tab === "top-management") {
      body = <TopManagement brand={brand}/>;
    }

    else if (special) {
      body = special;
    }

    else if (
      historicalTabs.has(tab)
    ) {
      body =
        historicalBody;
    }

    else if (comparison) {
      body =
        comparison;
    }

    else if (
      [
        "area-managers",
        "manager-branches",
        "area-comparison",
      ].includes(tab)
    ) {
      body =
        management;
    }

    else if (
      [
        "report-studio",
        "executive-report",
        "custom-export",
        "report-history",
      ].includes(tab)
    ) {
      body =
        reports;
    }

    else {
      body = (
        <div className="ba-stack">

          <PageHead
            eyebrow={
              meta?.group?.toUpperCase() ||
              `${brandName} ADMIN`
            }
            title={
              meta?.label ||
              "Workspace"
            }
            text={`This workspace only displays data supported by the current ${brandName} Admin source.`}
          />

          <Empty text="No unsupported or duplicated analytics are shown here." />

        </div>
      );
    }
  }

  return (
    <div className="bart-admin bart-glass" data-theme={theme}>

      {/* ===================================================
          LEFT ADMIN NAVIGATION
      =================================================== */}

      <aside
        className={
          navOpen
            ? "open"
            : ""
        }
      >

        <div className="admin-brand">

          <div className="brand-mark">
            {brandName[0]}
          </div>

          <div>
            <b>{brandName}</b>
            <span>
              ADMIN COMMAND
            </span>
          </div>

        </div>

        <button
          type="button"
          className={`bart-featured-report ${tab === "streamlit-report-page" ? "active" : ""}`}
          onClick={() => choose("streamlit-report-page", "reports")}
          aria-current={tab === "streamlit-report-page" ? "page" : undefined}
        >
          <span className="bart-featured-icon"><FileSpreadsheet size={19} /></span>
          <span className="bart-featured-copy">
            <strong>Streamlit Report Page</strong>
            <small>Inventory · Excel · History</small>
          </span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </button>

        <button type="button" className={`bart-featured-report ${tab === "top-management" ? "active" : ""}`} onClick={() => choose("top-management", "reports")} aria-current={tab === "top-management" ? "page" : undefined}>
          <span className="bart-featured-icon"><FileSpreadsheet size={19}/></span>
          <span className="bart-featured-copy"><strong>Delivery Note / Delivery Schedule</strong><small>{brandName} · All branches</small></span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </button>

        <button type="button" className={`bart-featured-report ${tab === "area-managers" ? "active" : ""}`} onClick={() => choose("area-managers", "reports")}>
          <span className="bart-featured-icon"><FileSpreadsheet size={19}/></span><span className="bart-featured-copy"><strong>Area Managers</strong><small>{brandName} · Assigned branches</small></span><ArrowUpRight size={16}/>
        </button>
        <button type="button" className={`bart-featured-report ${tab === "products" ? "active" : ""}`} onClick={()=>choose("products","reports")}><span className="bart-featured-icon"><FileSpreadsheet size={19}/></span><span className="bart-featured-copy"><strong>Add and Remove Products</strong><small>{brandName} · Stock master</small></span><ArrowUpRight size={16}/></button>
        <nav>

          {GROUPS.map(
            (group) => (

              <div
                className="nav-group"
                key={group.id}
              >

                <button
                  className="group-title"
                  onClick={() =>
                    setOpenGroup(
                      openGroup ===
                        group.id
                        ? ""
                        : group.id
                    )
                  }
                >

                  <span>
                    {group.label}
                  </span>

                  <small>
                    {group.tabs.length}
                  </small>

                </button>

                <AnimatePresence
                  initial={false}
                >

                  {openGroup ===
                    group.id && (

                    <motion.div
                      className="group-tabs"
                      initial={{
                        height: 0,
                        opacity: 0,
                      }}
                      animate={{
                        height: "auto",
                        opacity: 1,
                      }}
                      exit={{
                        height: 0,
                        opacity: 0,
                      }}
                    >

                      {group.tabs.map(
                        ([
                          id,
                          label,
                          Icon,
                        ]) => (

                          <button
                            key={id}
                            className={
                              tab === id
                                ? "active"
                                : ""
                            }
                            onClick={() =>
                              choose(
                                id,
                                group.id
                              )
                            }
                          >

                            <Icon />

                            <span>
                              {label}
                            </span>

                          </button>

                        )
                      )}

                    </motion.div>

                  )}

                </AnimatePresence>

              </div>

            )
          )}

        </nav>



      </aside>

      {/* ===================================================
          MAIN BART ADMIN
      =================================================== */}

      <main>

        <header className="admin-top">
          <div className="dam-admin-nav"><button onClick={onBack}><ArrowLeft size={16}/> All brands</button>{sessionStatus==="authenticated"&&<button onClick={async()=>{try{await getJson("/api/admin/bart/logout",{method:"POST"});setSessionStatus("unauthenticated");setData(null);setBranch(null);}catch(e){setLoginError(e.message);}}}>Logout</button>}</div>

          <button
            className="mobile-nav"
            onClick={() =>
              setNavOpen(
                !navOpen
              )
            }
          >
            <Command />
          </button>

          <div className="crumb">

            <span>
              DAM UNITED / {brandName}
            </span>

            <b>
              {meta?.label ||
                "Command Center"}
            </b>

          </div>

          <div className="top-actions">

            <button
              type="button"
              className="bart-theme-switch"
              onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>

            <label>

              <CalendarDays />

              <input
                type="date"
                value={date}
                onChange={(
                  event
                ) =>
                  setDate(
                    event.target
                      .value
                  )
                }
              />

            </label>

            <button
              onClick={() =>
                load(true)
              }
              disabled={loading || sessionStatus !== "authenticated"}
            >

              <RefreshCcw
                className={
                  loading
                    ? "spin"
                    : ""
                }
              />

              Refresh

            </button>

          </div>

        </header>

        <div className="admin-content">
          {sessionStatus === "authenticated" && supplementalError && (
            <div role="alert" className="bart-supplemental-warning">
              Report data warning: {supplementalError}
              <button type="button" onClick={() => setSupplementalError("")} style={{ marginLeft: 12 }}>Dismiss</button>
            </div>
          )}

          {tab === "area-managers" ? (
            <AreaManagersWorkspace date={date} brand={brand}/>
          ) : sessionStatus === "checking" ? (
            <div className="fatal">
              <Database />
              <h2>Checking Admin access</h2>
              <p>Verifying your secure DAM Operations Admin session.</p>
            </div>
          ) : sessionStatus !== "authenticated" ? (
            <div className="fatal">
              <ShieldAlert />
              <h2>{brandName} Admin sign in</h2>
              <p>Enter your existing DAM Admin password to access inventory and reports.</p>
              <form onSubmit={loginAdmin} style={{ display: "grid", gap: 12, width: "min(100%, 380px)", textAlign: "left" }}>
                <label htmlFor="bart-admin-login-password">Admin password</label>
                <input
                  id="bart-admin-login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={loginPassword}
                  onChange={(event) => setLoginPassword(event.target.value)}
                  className="bart-login-input"
                />
                {loginError && <p role="alert" className="bart-login-error">{loginError}</p>}
                <button type="submit" disabled={loginBusy} className="bart-login-submit">
                  {loginBusy ? "Signing in..." : `Sign in to ${brandName} Admin`}
                </button>
              </form>
              <button type="button" className="bart-login-submit" style={{background:"#172b4d",color:"#fff",borderRadius:12,padding:"12px 20px",marginTop:12}} onClick={()=>choose("area-managers","reports")}>Area Managers — personal passcode login</button>
            </div>
          ) : tab === "products" ? (
            <ProductAdmin brand={brand} onChanged={()=>{setHistorical(null);setData(null);}}/>
          ) : branch && data ? (

            <BranchWorkspace
              brandName={brandName}
              branch={branch}
              data={data}
              onBack={() =>
                setBranch(null)
              }
            />

          ) : error ? (

            <div className="fatal">

              <AlertTriangle />

              <h2>
                Admin data unavailable
              </h2>

              <p>{error}</p>

              <button
                onClick={() => {
                  setError("");
                  load(true);
                }}
              >
                Retry connection
              </button>

            </div>

          ) : (

            <AnimatePresence
              mode="wait"
            >

              {loading ? (

                <motion.div
                  key={`load-${tab}`}
                  initial={{
                    opacity: 0,
                  }}
                  animate={{
                    opacity: 1,
                  }}
                  exit={{
                    opacity: 0,
                  }}
                >

                  <TabLoader
                    tab={tab}
                  />

                </motion.div>

              ) : (

                <motion.div
                  key={tab}
                  initial={{
                    opacity: 0,
                    y: 24,
                    scale: 0.995,
                  }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    scale: 1,
                  }}
                  exit={{
                    opacity: 0,
                    y: -12,
                  }}
                  transition={{
                    type: "spring",
                    stiffness: 120,
                    damping: 20,
                  }}
                >

                  {body}

                </motion.div>

              )}

            </AnimatePresence>

          )}

        </div>

      </main>

    </div>
  );
}
