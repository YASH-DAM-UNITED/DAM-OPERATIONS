import { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";


import {
  ArrowRight,
  ArrowLeft,
  Building2,
  ShieldCheck,
  Users,
  UserCog,
  LockKeyhole,
  X,
  Eye,
  EyeOff,
  Activity,
  Boxes,
  Sparkles,
  Search,
  MapPin,
  ChevronRight,
  LoaderCircle,
  RefreshCcw,
  AlertCircle,
  Sun,
  Moon,
} from "lucide-react";

import "./index.css";
import "./CinematicBranch.css";
import BartStaffDashboard from "./BartStaffDashboard.jsx";
import MoomaPortal from "./mooma/MoomaPortal.jsx";
import GlorPortal from "./glor/GlorPortal.jsx";
import BrandAdminPortal from "./BrandAdminPortal.jsx";
import UnifiedStreamlitReport from "./UnifiedStreamlitReport.jsx";
import AdminBrandGateway from "./AdminBrandGateway.jsx";
import BartAdminPortal from "./BartAdminPortal.jsx";
import "./HomePrism.css";

/* =========================================================
   API
========================================================= */

const API = {
  bartBranches: "/api/staff/bart/branches",
  bartLogin: "/api/staff/bart/login",
};

/* =========================================================
   MAIN PORTALS
========================================================= */

const portals = [
  {
    id: "staff",
    number: "01",
    icon: Users,
    title: "Staff",
    subtitle: "Branch Operations",
    description:
      "Stock entries, transfers, daily operations and branch-level tools.",
    button: "Enter Staff Portal",
    badge: "BRANCH ACCESS",
  },
  {
    id: "hr",
    number: "02",
    icon: UserCog,
    title: "HR",
    subtitle: "People & Scheduling",
    description:
      "Employee records, schedules, attendance and workforce operations.",
    button: "Enter HR Portal",
    badge: "SECURE ACCESS",
  },
  {
    id: "admin",
    number: "03",
    icon: ShieldCheck,
    title: "Admin",
    subtitle: "Command Center",
    description:
      "Analytics, branch controls, configuration and management intelligence.",
    button: "Enter Admin Portal",
    badge: "RESTRICTED",
  },
];

/* =========================================================
   BRANDS
========================================================= */

const brands = [
  {
    id: "bart",
    name: "BART",
    code: "B",
    small: "01 / BART",
    label: "COFFEE CULTURE",
    tagline: "Built for the rush.",
    description:
      "Fast-moving branch operations engineered around people, coffee and momentum.",
    primary: "#ff5f57",
    secondary: "#ff9c75",
  },

  {
    id: "glor",
    name: "GLOR",
    code: "G",
    small: "02 / GLOR",
    label: "PREMIUM EXPERIENCE",
    tagline: "Precision in motion.",
    description:
      "A refined operational environment built around control, clarity and elevated service.",
    primary: "#b89858",
    secondary: "#ead7a5",
  },

  {
    id: "mooma",
    name: "MOOMA",
    code: "M",
    small: "03 / MOOMA",
    label: "CREATIVE CULTURE",
    tagline: "Made to feel different.",
    description:
      "A fluid operational world where creativity, warmth and everyday execution connect.",
    primary: "#e47ca7",
    secondary: "#ffc1d8",
  },
];

/* =========================================================
   LOGO lofdhj
========================================================= */

function DAMLogo({ light = false }) {
  return (
    <div className={`dam-logo ${light ? "dam-logo-light" : ""}`}>
      <div className="dam-logo-mark">
        <Building2 size={18} />
      </div>

      <div className="dam-logo-text">
        <strong>DAM</strong>
        <span>OPERATIONS</span>
      </div>
    </div>
  );
}

/* =========================================================
   SYSTEM STATUS
========================================================= */

function SystemStatus({ light = false, text = "SYSTEM ONLINE" }) {
  return (
    <div className={`system-status ${light ? "status-light" : ""}`}>
      <span className="system-status-dot" />
      {text}
    </div>
  );
}

/* =========================================================
   HR + ADMIN LOGIN MODAL
========================================================= */

function LoginModal({ portal, close }) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!portal) return null;

  const Icon = portal.icon;

  function submit(e) {
    e.preventDefault();

    if (!password.trim()) return;

    setLoading(true);

    setTimeout(() => {
      setLoading(false);
      alert(`${portal.title} backend will be connected later.`);
    }, 500);
  }

  return (
    <AnimatePresence>
      <motion.div
        className="modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onMouseDown={close}
      >
        <motion.div
          className="login-modal"
          initial={{
            opacity: 0,
            y: 35,
            scale: 0.94,
          }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
          }}
          exit={{
            opacity: 0,
            y: 20,
            scale: 0.96,
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button className="modal-close" onClick={close}>
            <X size={18} />
          </button>

          <div className="modal-icon">
            <Icon size={26} />
          </div>

          <div className="modal-security">
            <LockKeyhole size={12} />
            SECURITY VERIFICATION
          </div>

          <h2>{portal.title} Access</h2>

          <p>Authenticate your credentials to continue.</p>

          <form onSubmit={submit}>
            <label>PASSWORD</label>

            <div className="password-box">
              <LockKeyhole size={17} />

              <input
                autoFocus
                type={showPassword ? "text" : "password"}
                value={password}
                placeholder="Enter system password"
                onChange={(e) => setPassword(e.target.value)}
              />

              <button
                type="button"
                className="show-password"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? (
                  <EyeOff size={17} />
                ) : (
                  <Eye size={17} />
                )}
              </button>
            </div>

            <button className="verify-button" disabled={loading}>
              {loading ? (
                <span className="loader" />
              ) : (
                <>
                  Verify & Continue
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

/* =========================================================
   HOME
========================================================= */

const HOME_THEME_KEY = "dam-home-theme";
const HOME_THEME_QUERY = "(prefers-color-scheme: dark)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function readHomePreference() {
  try {
    const value = window.localStorage.getItem(HOME_THEME_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function systemHomeTheme() {
  return window.matchMedia?.(HOME_THEME_QUERY).matches ? "dark" : "light";
}

function MercuryThemeToggle({ theme, onChange }) {
  const position = useRef(theme === "dark" ? 64 : 20);
  const pathRef = useRef(null);
  const frameRef = useRef(0);
  useEffect(() => {
    const end = theme === "dark" ? 64 : 20;
    const start = position.current;
    const reduced = window.matchMedia?.(REDUCED_MOTION_QUERY).matches;
    const shape = (x, w, h) => {
      const l = x - w, r = x + w;
      pathRef.current?.setAttribute("d",
        `M${l} 18 C${l} ${18-h*.93} ${x-w*.63} ${18-h} ${x} ${18-h} C${x+w*.63} ${18-h} ${r} ${18-h*.93} ${r} 18 C${r} ${18+h*.93} ${x+w*.63} ${18+h} ${x} ${18+h} C${x-w*.63} ${18+h} ${l} ${18+h*.93} ${l} 18Z`);
    };
    if (reduced || start === end) {
      position.current = end;
      shape(end, 15, 14);
      return;
    }
    const began = performance.now();
    const tick = now => {
      const t = Math.min(1, (now - began) / 620);
      const eased = t*t*(3-2*t), stretch = Math.sin(t*Math.PI);
      position.current = start + (end-start)*eased;
      shape(position.current, 15 + 9*stretch, 14 - 5*stretch);
      if (t < 1) frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [theme]);

  return (
    <div className="home-mercury" role="group" aria-label="Landing page appearance">
      <svg viewBox="0 0 84 36" aria-hidden="true">
        <defs><linearGradient id="home-mercury-metal" x1="0" y1="0" x2=".4" y2="1">
          <stop stopColor="#fff"/><stop offset=".25" stopColor="#dce4eb"/><stop offset=".48" stopColor="#8796a4"/><stop offset=".65" stopColor="#c2cbd2"/><stop offset=".85" stopColor="#fff"/><stop offset="1" stopColor="#a1afbb"/>
        </linearGradient></defs>
        <path ref={pathRef} fill="url(#home-mercury-metal)" d="M5 18 Q5 4 20 4 Q35 4 35 18 Q35 32 20 32 Q5 32 5 18Z"/>
      </svg>
      <button type="button" aria-label="Light mode" aria-pressed={theme === "light"} onClick={() => onChange("light")}><Sun size={18}/></button>
      <button type="button" aria-label="Dark mode" aria-pressed={theme === "dark"} onClick={() => onChange("dark")}><Moon size={18}/></button>
    </div>
  );
}

function Home({ openPortal, activePortal, closePortal }) {
  const [theme, setTheme] = useState(() => readHomePreference() || systemHomeTheme());
  const manual = useRef(Boolean(readHomePreference()));
  const [opening, setOpening] = useState(null);
  const pending = useRef(null);
  const timer = useRef(null);
  const magnetic = useRef({ target: null, frame: 0, rect: null, x: 0, y: 0 });

  useEffect(() => {
    const mq = window.matchMedia?.(HOME_THEME_QUERY);
    const change = e => { if (!manual.current) setTheme(e.matches ? "dark" : "light"); };
    const sync = e => {
      if (e.key !== HOME_THEME_KEY) return;
      const saved = readHomePreference();
      manual.current = Boolean(saved);
      setTheme(saved || systemHomeTheme());
    };
    if (mq?.addEventListener) mq.addEventListener("change", change);
    else mq?.addListener?.(change);
    window.addEventListener("storage", sync);
    return () => {
      if (mq?.removeEventListener) mq.removeEventListener("change", change);
      else mq?.removeListener?.(change);
      window.removeEventListener("storage", sync);
      clearTimeout(timer.current);
      cancelAnimationFrame(magnetic.current.frame);
    };
  }, []);

  function chooseTheme(mode) {
    manual.current = true;
    setTheme(mode);
    try { window.localStorage.setItem(HOME_THEME_KEY, mode); } catch {}
  }

  function resetMagnet() {
    const m = magnetic.current;
    cancelAnimationFrame(m.frame);
    if (m.target) {
      m.target.style.removeProperty("--mag-x");
      m.target.style.removeProperty("--mag-y");
    }
    m.target = null;
    m.frame = 0;
    m.rect = null;
  }

  function moveMagnet(event) {
    if (pending.current || event.pointerType !== "mouse" ||
      !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ||
      window.matchMedia?.(REDUCED_MOTION_QUERY).matches) return;
    const target = event.target.closest?.("[data-magnet]");
    const m = magnetic.current;
    if (!target || !event.currentTarget.contains(target)) {
      resetMagnet();
      return;
    }
    if (target !== m.target) {
      resetMagnet();
      m.target = target;
      m.rect = target.getBoundingClientRect();
    }
    m.x = event.clientX;
    m.y = event.clientY;
    if (m.frame) return;
    m.frame = requestAnimationFrame(() => {
      m.frame = 0;
      if (!m.target || !m.rect) return;
      const r = m.rect, limit = Number(m.target.dataset.magnet) || 2;
      const clamp = value => Math.max(-limit, Math.min(limit, value));
      m.target.style.setProperty("--mag-x", `${clamp((m.x-r.left-r.width/2)*.045)}px`);
      m.target.style.setProperty("--mag-y", `${clamp((m.y-r.top-r.height/2)*.045)}px`);
    });
  }

  function enterPortal(portal) {
    if (pending.current || activePortal) return;
    resetMagnet();
    pending.current = portal.id;
    setOpening(portal.id);
    timer.current = setTimeout(() => {
      pending.current = null;
      setOpening(null);
      openPortal(portal);
    }, window.matchMedia?.(REDUCED_MOTION_QUERY).matches ? 0 : 1050);
  }

  return (
    <div className="app dam-original-home" data-home-theme={theme} onPointerMove={moveMagnet} onPointerLeave={resetMagnet}>
      <div className="background-grid" />
      <div className="noise" />
      <div className="orb orb-one" />
      <div className="orb orb-two" />
      <div className="orb orb-three" />

      <nav className="navbar">
        <div data-magnet="2"><DAMLogo /></div>
        <div className="home-nav-right">
          <div data-magnet="2"><SystemStatus /></div>
          <MercuryThemeToggle theme={theme} onChange={chooseTheme}/>
        </div>
      </nav>

      <main className="hero">
        <div className="hero-badge" data-magnet="2">
          <Sparkles size={13} />
          INTERNAL OPERATIONS NETWORK
        </div>
        <h1 data-magnet="3">One network.<br/><span>Every operation.</span></h1>
        <p className="hero-description" data-magnet="2">
          The central operating system for branch teams, workforce management,
          inventory movement and executive control.
        </p>
        <div className="live-info">
          <div data-magnet="2"><Activity size={15}/>Live Operations</div>
          <span className="info-divider"/>
          <div data-magnet="2"><Boxes size={15}/>Multi-Brand Network</div>
          <span className="info-divider"/>
          <div data-magnet="2"><ShieldCheck size={15}/>Secure Access</div>
        </div>
        <div className="portal-grid">
          {portals.map(portal => {
            const Icon = portal.icon;
            const busy = opening === portal.id;
            return (
              <article key={portal.id} className={`portal-card ${portal.id}`} data-magnet="4">
                <div className="card-top">
                  <div className="portal-icon" data-magnet="2"><Icon size={23}/></div>
                  <span className="portal-number" data-magnet="2">{portal.number}</span>
                </div>
                <div className="portal-badge" data-magnet="2">{portal.badge}</div>
                <h2 data-magnet="2">{portal.title}</h2>
                <h3 data-magnet="2">{portal.subtitle}</h3>
                <p data-magnet="2">{portal.description}</p>
                <button type="button" className={`portal-button aurora-shutter ${busy ? "is-opening" : ""}`}
                  aria-label={portal.button} aria-busy={busy} disabled={opening !== null}
                  onClick={() => enterPortal(portal)}>
                  <span className="aurora-panels" aria-hidden="true">
                    {[0,1,2,3,4,5].map(i => <i key={i} style={{"--panel-delay": `${i*60}ms`}}/>)}
                  </span>
                  <span className="aurora-label">{portal.button}</span>
                  <span className="aurora-opening" aria-hidden="true">Opening {portal.title}</span>
                  <span className="arrow-circle"><ArrowRight size={17}/></span>
                </button>
              </article>
            );
          })}
        </div>
      </main>
      <LoginModal portal={activePortal} close={closePortal}/>
    </div>
  );
}

/* =========================================================
   BRAND SELECTION
========================================================= */

function BrandWorld({ onBack, selectBrand }) {
  const [hovered, setHovered] = useState(null);

  return (
    <motion.div
      className={`brand-world-screen ${
        hovered ? `world-${hovered}` : ""
      }`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="world-noise" />
      <div className="world-grid-lines" />

      <div className="world-topbar">
        <DAMLogo light />

        <div className="world-topbar-right">
          <SystemStatus light text="STAFF NETWORK" />

          <button
            className="world-exit"
            onClick={onBack}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="world-heading">
        <div className="world-kicker">
          DAM / BRAND GATEWAY
        </div>

        <h1>Select your world.</h1>

        <p>
          Three identities. One operational network.
        </p>
      </div>

      <div className="worlds">
        {brands.map((brand, index) => {
          const active =
            hovered === brand.id;

          const dimmed =
            hovered !== null &&
            !active;

          return (
            <motion.button
              key={brand.id}
              className={`world-panel ${brand.id}-world ${
                active ? "world-active" : ""
              } ${
                dimmed ? "world-dimmed" : ""
              }`}
              style={{
                "--brand-primary": brand.primary,
                "--brand-secondary": brand.secondary,
              }}
              onMouseEnter={() =>
                setHovered(brand.id)
              }
              onMouseLeave={() =>
                setHovered(null)
              }
              onClick={() =>
                selectBrand(brand)
              }
            >
              {brand.id === "bart" && (
                <div className="bart-art">
                  <div className="bart-sun" />
                  <div className="bart-orbit bart-orbit-1" />
                  <div className="bart-orbit bart-orbit-2" />
                  <div className="bart-dot bart-dot-1" />
                  <div className="bart-dot bart-dot-2" />
                </div>
              )}

              {brand.id === "glor" && (
                <div className="glor-art">
                  <div className="glor-light" />
                  <div className="glor-diamond glor-diamond-1" />
                  <div className="glor-diamond glor-diamond-2" />
                  <div className="glor-line" />
                </div>
              )}

              {brand.id === "mooma" && (
                <div className="mooma-art">
                  <div className="mooma-blob mooma-blob-1" />
                  <div className="mooma-blob mooma-blob-2" />
                  <div className="mooma-ball mooma-ball-1" />
                  <div className="mooma-ball mooma-ball-2" />
                </div>
              )}

              <div className="world-number">
                0{index + 1}
              </div>

              <div className="world-content">
                <span className="world-brand-label">
                  {brand.label}
                </span>

                <div className="world-letter">
                  {brand.code}
                </div>

                <h2>{brand.name}</h2>

                <h3>{brand.tagline}</h3>

                <p>{brand.description}</p>

                <div className="world-enter">
                  <span>ENTER WORLD</span>

                  <div>
                    <ArrowRight size={18} />
                  </div>
                </div>
              </div>

              <div className="world-bottom-code">
                {brand.small}
              </div>
            </motion.button>
          );
        })}
      </div>

      <div className="world-footer">
        <span>MOVE TO EXPLORE</span>
        <span>•</span>
        <span>CLICK TO ENTER</span>
      </div>
    </motion.div>
  );
}


/* =========================================================
   CINEMATIC BRANCH NETWORK LOADER
========================================================= */

function BranchNetworkLoader({ brand }) {
  const steps = [
    "Connecting branch directory",
    "Reading live D1 network",
    "Preparing secure branch access",
  ];

  return (
    <motion.div
      className="cin-branch-loader"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div
        className="cin-loader-aura"
        style={{
          "--cin-brand": brand.primary,
          "--cin-brand-2": brand.secondary,
        }}
      />

      <div className="cin-loader-grid" />

      <motion.div
        className="cin-loader-core"
        initial={{ scale: 0.82, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 130, damping: 18 }}
      >
        <motion.div
          className="cin-radar"
          animate={{ rotate: 360 }}
          transition={{
            repeat: Infinity,
            duration: 5,
            ease: "linear",
          }}
          style={{ "--cin-brand": brand.primary }}
        >
          <span />
          <span />
          <span />
          <i />
        </motion.div>

        <motion.div
          className="cin-brand-orbit"
          animate={{
            scale: [1, 1.06, 1],
          }}
          transition={{
            repeat: Infinity,
            duration: 2.2,
          }}
        >
          <strong>{brand.code}</strong>
        </motion.div>

        <span className="cin-loader-kicker">
          DAM / {brand.name} NETWORK
        </span>

        <h2>Locating your branches.</h2>

        <p>
          Synchronizing the operational network and preparing secure access.
        </p>

        <div className="cin-loader-progress">
          <motion.div
            initial={{ width: "8%" }}
            animate={{ width: ["8%", "58%", "88%", "100%"] }}
            transition={{
              duration: 1.8,
              repeat: Infinity,
              repeatType: "reverse",
              ease: "easeInOut",
            }}
            style={{ background: brand.primary }}
          />
        </div>

        <div className="cin-loader-steps">
          {steps.map((step, index) => (
            <motion.div
              key={step}
              initial={{ opacity: 0.25 }}
              animate={{ opacity: [0.25, 1, 0.25] }}
              transition={{
                delay: index * 0.35,
                repeat: Infinity,
                duration: 1.4,
              }}
            >
              <span style={{ background: brand.primary }} />
              {step}
            </motion.div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}


/* =========================================================
   CINEMATIC BRANCH LAUNCH SEQUENCE
========================================================= */

function BranchLaunchSequence({
  brand,
  branch,
  onComplete,
}) {
  const [phase, setPhase] =
    useState(0);

  const phases = [
    {
      icon: ShieldCheck,
      label: "AUTHENTICATED",
      text: "Branch identity verified",
    },
    {
      icon: Activity,
      label: "LIVE NETWORK",
      text: "Transfer channel connected",
    },
    {
      icon: Boxes,
      label: "OPERATIONS",
      text: "Inventory workspace ready",
    },
  ];

  useEffect(() => {
    const phase1 =
      setTimeout(
        () => setPhase(1),
        650
      );

    const phase2 =
      setTimeout(
        () => setPhase(2),
        1250
      );

    const finish =
      setTimeout(
        () => onComplete?.(),
        2450
      );

    return () => {
      clearTimeout(phase1);
      clearTimeout(phase2);
      clearTimeout(finish);
    };
  }, [onComplete]);

  return (
    <motion.div
      className="cin-launch"
      style={{
        "--cin-brand": brand.primary,
        "--cin-brand-2": brand.secondary,
      }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{
        opacity: 0,
        scale: 1.035,
        filter: "blur(10px)",
      }}
      transition={{ duration: 0.45 }}
    >
      <div className="cin-launch-grid" />
      <div className="cin-launch-noise" />
      <div className="cin-launch-beam cin-launch-beam-a" />
      <div className="cin-launch-beam cin-launch-beam-b" />

      <motion.div
        className="cin-launch-content"
        initial={{
          opacity: 0,
          scale: 0.92,
          y: 25,
        }}
        animate={{
          opacity: 1,
          scale: 1,
          y: 0,
        }}
        transition={{
          type: "spring",
          stiffness: 150,
          damping: 19,
        }}
      >
        <motion.div
          className="cin-launch-ring"
          animate={{ rotate: 360 }}
          transition={{
            repeat: Infinity,
            duration: 7,
            ease: "linear",
          }}
        >
          <span />
          <span />
          <span />
        </motion.div>

        <motion.div
          className="cin-launch-code"
          animate={{
            scale: [1, 1.04, 1],
          }}
          transition={{
            repeat: Infinity,
            duration: 2,
          }}
        >
          {branch.code}
        </motion.div>

        <motion.div
          className="cin-launch-status"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18 }}
        >
          <span />
          SECURE BRANCH LINK ESTABLISHED
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
        >
          {branch.name}
        </motion.h1>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.62 }}
          transition={{ delay: 0.38 }}
        >
          Entering the BART operations network.
        </motion.p>

        <div className="cin-launch-phases">
          {phases.map((item, index) => {
            const Icon = item.icon;
            const active = phase >= index;

            return (
              <motion.div
                key={item.label}
                className={`cin-launch-phase ${active ? "active" : ""}`}
                animate={{
                  opacity: active ? 1 : 0.28,
                  y: active ? 0 : 6,
                }}
              >
                <div>
                  {active ? (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                    >
                      <Icon size={15} />
                    </motion.span>
                  ) : (
                    <span className="cin-phase-dot" />
                  )}
                </div>

                <section>
                  <strong>{item.label}</strong>
                  <small>{item.text}</small>
                </section>
              </motion.div>
            );
          })}
        </div>

        <div className="cin-launch-line">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{
              duration: 2.2,
              ease: "easeInOut",
            }}
          />
        </div>

        <small className="cin-launch-footer">
          DAM OPERATIONS • BART STAFF NETWORK
        </small>
      </motion.div>
    </motion.div>
  );
}


/* =========================================================
   BRANCH SELECT

   BART NOW LOADS FROM REAL GOOGLE SHEET
========================================================= */

function BranchScreen({
  brand,
  onBack,
  onSelect,
}) {
  const [branches, setBranches] =
    useState([]);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [search, setSearch] =
    useState("");

  const [selected, setSelected] =
    useState(null);

  async function loadBranches() {
    setLoading(true);
    setError("");

    try {
      /*
        FOR NOW ONLY BART IS CONNECTED.
      */

      if (brand.id !== "bart") {
        setBranches([]);
        setError(
          `${brand.name} backend will be connected after BART.`
        );
        return;
      }

      const response =
        await fetch(API.bartBranches, {
          method: "GET",

          headers: {
            Accept: "application/json",
          },

          cache: "no-store",
        });

      const data =
        await response.json();

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.message ||
            "Unable to load branches."
        );
      }

      setBranches(
        Array.isArray(data.branches)
          ? data.branches
          : []
      );
    } catch (err) {
      console.error(
        "Branch loading error:",
        err
      );

      setError(
        err.message ||
          "Unable to load branches."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBranches();
  }, [brand.id]);

  const filtered =
    branches.filter(
      (branch) =>
        `${branch.code} ${branch.name}`
          .toLowerCase()
          .includes(
            search
              .trim()
              .toLowerCase()
          )
    );

  return (
    <motion.div
      className={`branch-world branch-world-${brand.id}`}
      style={{
        "--brand-primary":
          brand.primary,

        "--brand-secondary":
          brand.secondary,
      }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <div className="branch-world-bg" />
      <div className="world-noise" />

      <div className="branch-nav">
        <DAMLogo light />

        <SystemStatus
          light
          text={`${brand.name} NETWORK`}
        />
      </div>

      <main className="branch-main">
        <button
          className="branch-back"
          onClick={onBack}
        >
          <ArrowLeft size={16} />
          ALL BRANDS
        </button>

        <div className="branch-title-area">
          <span className="branch-brand-tag">
            {brand.name} / BRANCH ACCESS
          </span>

          <h1>
            Where are you
            <br />
            <em>operating?</em>
          </h1>

          <p>
            Select your {brand.name} branch
            to continue into the staff network.
          </p>
        </div>

        <motion.div
          className="branch-selector"
          initial={{
            opacity: 0,
            y: 30,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
        >
          <div className="branch-search-new">
            {loading ? (
              <LoaderCircle
                size={18}
                className="branch-loading-spinner"
              />
            ) : (
              <Search size={18} />
            )}

            <input
              value={search}
              disabled={loading}
              onChange={(e) =>
                setSearch(e.target.value)
              }
              placeholder={
                loading
                  ? "Loading branches..."
                  : `Search ${brand.name} branches`
              }
            />

            <span>
              {loading
                ? "LOADING"
                : `${filtered.length} LOCATIONS`}
            </span>
          </div>

          <AnimatePresence mode="wait">
            {loading && (
              <motion.div
                key="branch-loader"
                className="cin-inline-branch-loader"
                initial={{
                  opacity: 0,
                  y: 12,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                exit={{
                  opacity: 0,
                  y: -10,
                }}
              >
                <div className="cin-inline-radar">
                  <motion.span
                    animate={{
                      rotate: 360,
                    }}
                    transition={{
                      repeat: Infinity,
                      duration: 2.4,
                      ease: "linear",
                    }}
                    style={{
                      borderTopColor:
                        brand.primary,
                    }}
                  />

                  <motion.div
                    animate={{
                      scale: [
                        1,
                        1.12,
                        1,
                      ],
                    }}
                    transition={{
                      repeat: Infinity,
                      duration: 1.5,
                    }}
                    style={{
                      background:
                        brand.primary,
                    }}
                  >
                    {brand.code}
                  </motion.div>
                </div>

                <strong>
                  CONNECTING {brand.name} NETWORK
                </strong>

                <span>
                  Reading live branch directory from DAM Operations
                </span>

                <div className="cin-inline-progress">
                  <motion.i
                    animate={{
                      x: [
                        "-100%",
                        "330%",
                      ],
                    }}
                    transition={{
                      repeat: Infinity,
                      duration: 1.4,
                      ease: "easeInOut",
                    }}
                    style={{
                      background:
                        `linear-gradient(90deg, transparent, ${brand.primary}, transparent)`,
                    }}
                  />
                </div>

                <div className="cin-inline-pulses">
                  <span>
                    DIRECTORY
                  </span>

                  <span>
                    D1 CACHE
                  </span>

                  <span>
                    SECURE ACCESS
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {!loading && error && (
            <div
              style={{
                padding: "30px 20px",
                textAlign: "center",
              }}
            >
              <AlertCircle
                size={24}
                style={{
                  color: brand.primary,
                  marginBottom: "10px",
                }}
              />

              <div
                style={{
                  color:
                    "var(--text-soft)",
                  fontSize: "10px",
                }}
              >
                {error}
              </div>

              {brand.id === "bart" && (
                <button
                  type="button"
                  onClick={loadBranches}
                  style={{
                    marginTop: "15px",
                    border: 0,
                    padding:
                      "10px 15px",
                    borderRadius:
                      "10px",
                    background:
                      brand.primary,
                    cursor:
                      "pointer",
                    fontWeight: 800,
                    fontSize: "8px",
                  }}
                >
                  <RefreshCcw
                    size={13}
                    style={{
                      marginRight:
                        "5px",
                    }}
                  />

                  RETRY
                </button>
              )}
            </div>
          )}

          {!loading &&
            !error && (
              <>
                <div className="branch-items">
                  {filtered.map(
                    (
                      branch,
                      index
                    ) => {
                      const active =
                        selected?.code ===
                        branch.code;

                      return (
                        <motion.button
                          key={
                            branch.code
                          }
                          className={`branch-item-new ${
                            active
                              ? "selected"
                              : ""
                          }`}
                          type="button"
                          onClick={() => {
                            // One click selects the branch and opens its secure login.
                            // The old version only highlighted the row and required
                            // a second click on CONTINUE below the scrollable list.
                            setSelected(branch);
                            onSelect(branch);
                          }}
                          initial={{
                            opacity: 0,
                            x: -15,
                          }}
                          animate={{
                            opacity: 1,
                            x: 0,
                          }}
                          transition={{
                            delay:
                              Math.min(
                                index *
                                  0.02,
                                0.4
                              ),
                          }}
                        >
                          <span className="branch-index">
                            {String(
                              index +
                                1
                            ).padStart(
                              2,
                              "0"
                            )}
                          </span>

                          <div className="branch-location-icon">
                            <MapPin
                              size={17}
                            />
                          </div>

                          <div className="branch-item-info">
                            <strong>
                              {
                                branch.name
                              }
                            </strong>

                            <small>
                              {
                                branch.code
                              }
                            </small>
                          </div>

                          <ChevronRight
                            size={18}
                          />
                        </motion.button>
                      );
                    }
                  )}
                </div>

                {filtered.length ===
                  0 && (
                  <div
                    style={{
                      padding:
                        "35px 20px",
                      textAlign:
                        "center",
                      color:
                        "var(--text-muted)",
                      fontSize:
                        "9px",
                    }}
                  >
                    No branches found
                    matching "
                    {search}".
                  </div>
                )}

                {/* Selecting a branch now continues immediately.
                    No hidden CONTINUE footer is required. */}
              </>
            )}
        </motion.div>
      </main>

      <div className="giant-brand-word">
        {brand.name}
      </div>
    </motion.div>
  );
}

/* =========================================================
   REAL BART PASSWORD LOGIN
========================================================= */

function BranchLogin({
  brand,
  branch,
  onBack,
  onSuccess,
}) {
  const [password, setPassword] =
    useState("");

  const [show, setShow] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  async function authenticate() {
    if (loading) return;

    setError("");

    if (!password.trim()) {
      setError(
        "Enter branch password."
      );

      return;
    }

    if (brand.id !== "bart") {
      setError(
        `${brand.name} authentication will be connected later.`
      );

      return;
    }

    setLoading(true);

    try {
      const response =
        await fetch(
          API.bartLogin,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",

              Accept:
                "application/json",
            },

            body:
              JSON.stringify({
                branchCode:
                  branch.code,

                password,
              }),
          }
        );

      const data =
        await response.json();

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.message ||
            "Authentication failed."
        );
      }

      /*
        IMPORTANT:

        Use the branch returned
        by the backend.

        Password and SheetID
        never enter React.
      */

      onSuccess(
        {...data.branch, staffToken:data.staffToken}
      );
    } catch (err) {
      console.error(
        "Login error:",
        err
      );

      setError(
        err.message ||
          "Unable to authenticate."
      );

      setPassword("");
    } finally {
      setLoading(false);
    }
  }

  return (
    <motion.div
      className={`brand-login-screen login-${brand.id}`}
      style={{
        "--brand-primary":
          brand.primary,

        "--brand-secondary":
          brand.secondary,
      }}
      initial={{
        opacity: 0,
      }}
      animate={{
        opacity: 1,
      }}
    >
      <div className="login-world-bg" />
      <div className="world-noise" />

      <nav className="branch-nav">
        <DAMLogo light />

        <SystemStatus
          light
          text={branch.code}
        />
      </nav>

      <main className="brand-login-main">
        <button
          className="branch-back"
          onClick={onBack}
          disabled={loading}
        >
          <ArrowLeft size={16} />
          CHANGE BRANCH
        </button>

        <motion.div
          className="brand-login-box"
          initial={{
            opacity: 0,
            y: 35,
            scale: 0.96,
          }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
          }}
        >
          <span className="login-brand-mini">
            {brand.name} / STAFF ACCESS
          </span>

          <div className="login-letter">
            {brand.code}
          </div>

          <h1>{branch.name}</h1>

          <div className="login-branch-code">
            <MapPin size={13} />
            {branch.code}
          </div>

          <p>
            Authenticate this branch to enter
            the BART operations workspace.
          </p>

          <label>BRANCH PASSWORD</label>

          <div className="cinematic-password">
            <LockKeyhole size={18} />

            <input
              autoFocus
              disabled={loading}
              type={
                show
                  ? "text"
                  : "password"
              }
              placeholder="Enter branch password"
              value={password}
              onChange={(e) => {
                setPassword(
                  e.target.value
                );

                if (error) {
                  setError("");
                }
              }}
              onKeyDown={(e) => {
                if (
                  e.key ===
                  "Enter"
                ) {
                  authenticate();
                }
              }}
            />

            <button
              type="button"
              disabled={loading}
              onClick={() =>
                setShow(!show)
              }
            >
              {show ? (
                <EyeOff
                  size={17}
                />
              ) : (
                <Eye size={17} />
              )}
            </button>
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{
                  opacity: 0,
                  y: -5,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                exit={{
                  opacity: 0,
                }}
                style={{
                  marginTop:
                    "10px",

                  display:
                    "flex",

                  alignItems:
                    "center",

                  gap: "7px",

                  color:
                    "#ff6559",

                  fontSize:
                    "8px",

                  fontWeight:
                    700,
                }}
              >
                <AlertCircle
                  size={14}
                />

                {error}
              </motion.div>
            )}
          </AnimatePresence>

          <button
            className="cinematic-login-button"
            onClick={authenticate}
            disabled={loading}
          >
            {loading ? (
              <>
                <LoaderCircle
                  size={17}
                  className="branch-loading-spinner"
                />

                VERIFYING BRANCH...
              </>
            ) : (
              <>
                ENTER OPERATIONS

                <ArrowRight
                  size={18}
                />
              </>
            )}
          </button>

          <div className="login-security">
            <ShieldCheck
              size={13}
            />

            SECURE DAM OPERATIONS GATEWAY
          </div>
        </motion.div>
      </main>

      <div className="login-giant-word">
        {brand.name}
      </div>
    </motion.div>
  );
}

/* =========================================================
   APP
========================================================= */

function App() {
  const [page, setPage] =
    useState("home");

  const [
    activePortal,
    setActivePortal,
  ] = useState(null);

  const [
    selectedBrand,
    setSelectedBrand,
  ] = useState(null);

  const [
    selectedBranch,
    setSelectedBranch,
  ] = useState(null);

  const [
    authenticatedBranch,
    setAuthenticatedBranch,
  ] = useState(null);

  const [
    launchBranch,
    setLaunchBranch,
  ] = useState(null);

  /* =======================================================
     PORTAL
  ======================================================= */

  function portalClick(portal) {
    if (portal.id === "admin") {
      setActivePortal(null);
      setSelectedBrand(null);
      setPage("admin-brands");
      return;
    }

    if (portal.id === "staff") {
      setActivePortal(null);

      setPage("brands");

      return;
    }

    setActivePortal(portal);
  }

  /* =======================================================
     BRAND
  ======================================================= */

  function chooseBrand(brand) {
    setSelectedBrand(brand);
    setSelectedBranch(null);
    setAuthenticatedBranch(null);

    // MOOMA already has its own complete operational portal.
    // Keep it isolated from the BART branch/login flow.
    if (brand.id === "mooma") {
      setPage("mooma-portal");
      return;
    }
    if (brand.id === "glor") {
      setPage("glor-portal");
      return;
    }

    // Existing BART/GLOR flow remains untouched.
    setPage("branches");
  }

  /* =======================================================
     BRANCH
  ======================================================= */

  function chooseBranch(branch) {
    if (!branch?.code) return;
    setSelectedBranch(branch);
    // Preserve password authentication; only remove the extra Continue click.
    setPage("branch-login");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* =======================================================
     LOGIN SUCCESS
  ======================================================= */

  function handleBranchLoginSuccess(
    backendBranch
  ) {
    setAuthenticatedBranch(
      backendBranch
    );

    if (
      selectedBrand?.id ===
      "bart"
    ) {
      setLaunchBranch(
        backendBranch
      );

      setPage(
        "branch-launch"
      );

      return;
    }
  }

  /* =======================================================
     LOGOUT
  ======================================================= */

  function logoutStaff() {
    setAuthenticatedBranch(
      null
    );

    setLaunchBranch(
      null
    );

    setSelectedBranch(
      null
    );

    setSelectedBrand(
      null
    );

    setPage("brands");
  }

  /* =======================================================
     BART MODULES
  ======================================================= */

  function handleBartModule(
    module
  ) {
    /*
      NEXT WE BUILD THESE REAL PAGES:

      stock-record
      schedule
      stock-view
      transfer
    */

    console.log(
      "BART module:",
      module
    );

    alert(
      `Next module: ${module}`
    );
  }

  return (
    <AnimatePresence mode="wait">
      {/* HOME */}

      {page === "home" && (
        <motion.div
          key="home"
          exit={{ opacity: 0 }}
        >
          <Home
            openPortal={portalClick}
            activePortal={
              activePortal
            }
            closePortal={() =>
              setActivePortal(null)
            }
          />
        </motion.div>
      )}

      {/* ADMIN BRAND GATEWAY */}

      {page === "admin-brands" && (
        <AdminBrandGateway
          key="admin-brands"
          onBack={() => setPage("home")}
          onOpenCombinedReport={() => { setPage("unified-streamlit"); window.scrollTo({top:0,behavior:"instant"}); }}
          onSelectBrand={(brandId) => {
            const chosen = brands.find(item => item.id === brandId);
            if (!chosen) return;
            setSelectedBrand(chosen);
            setPage(brandId === "bart" ? "bart-admin" : "brand-admin");
            window.scrollTo({top:0,behavior:"instant"});
          }}
        />
      )}

      {page === "unified-streamlit" && (
        <UnifiedStreamlitReport onBack={() => setPage("admin-brands")} />
      )}

      {/* BART ADMIN */}

      {page === "bart-admin" && selectedBrand?.id === "bart" && (
        <BartAdminPortal
          key="bart-admin"
          onBack={() => {
            setSelectedBrand(null);
            setPage("admin-brands");
          }}
        />
      )}

      {/* GLOR / MOOMA ADMIN — READ-ONLY OVERVIEW, EXISTING ADMIN SESSION */}
      {page === "brand-admin" && ["glor","mooma"].includes(selectedBrand?.id) && (
        <BartAdminPortal
          key={`admin-${selectedBrand.id}`}
          brand={selectedBrand.id}
          onBack={() => setPage("admin-brands")}
        />
      )}

      {/* BRAND SELECTION */}

      {page === "brands" && (
        <BrandWorld
          key="brands"
          onBack={() =>
            setPage("home")
          }
          selectBrand={
            chooseBrand
          }
        />
      )}

      {/* MOOMA STAFF PORTAL — EXISTING MOOMA OPERATIONS */}

      {page === "mooma-portal" && selectedBrand?.id === "mooma" && (
        <MoomaPortal
          key="mooma-portal"
          onBack={() => {
            setSelectedBrand(null);
            setSelectedBranch(null);
            setAuthenticatedBranch(null);
            setPage("brands");
          }}
        />
      )}

      {/* GLOR STAFF PORTAL — independent sheets and password source */}
      {page === "glor-portal" && selectedBrand?.id === "glor" && (
        <GlorPortal
          key="glor-portal"
          onBack={() => {
            setSelectedBrand(null);
            setSelectedBranch(null);
            setAuthenticatedBranch(null);
            setPage("brands");
          }}
        />
      )}

      {/* REAL BRANCH LIST */}

      {page === "branches" &&
        selectedBrand && (
          <BranchScreen
            key={`branches-${selectedBrand.id}`}
            brand={
              selectedBrand
            }
            onBack={() => {
              setSelectedBranch(
                null
              );

              setSelectedBrand(
                null
              );

              setPage(
                "brands"
              );
            }}
            onSelect={
              chooseBranch
            }
          />
        )}

      {/* REAL PASSWORD */}

      {page ===
        "branch-login" &&
        selectedBrand &&
        selectedBranch && (
          <BranchLogin
            key={`login-${selectedBranch.code}`}
            brand={
              selectedBrand
            }
            branch={
              selectedBranch
            }
            onBack={() => {
              setSelectedBranch(
                null
              );

              setPage(
                "branches"
              );
            }}
            onSuccess={
              handleBranchLoginSuccess
            }
          />
        )}

      {/* CINEMATIC BART BRANCH LAUNCH */}

      {page ===
        "branch-launch" &&
        selectedBrand?.id ===
          "bart" &&
        launchBranch && (
          <BranchLaunchSequence
            key={`launch-${launchBranch.code}`}
            brand={
              selectedBrand
            }
            branch={
              launchBranch
            }
            onComplete={() => {
              setLaunchBranch(
                null
              );

              setPage(
                "bart-dashboard"
              );
            }}
          />
        )}

      {/* BART DASHBOARD */}

      {page ===
        "bart-dashboard" &&
        selectedBrand?.id ===
          "bart" &&
        authenticatedBranch && (
          <motion.div
            key="bart-dashboard"
            initial={{
              opacity: 0,
              scale: 1.018,
              filter: "blur(14px)",
            }}
            animate={{
              opacity: 1,
              scale: 1,
              filter: "blur(0px)",
            }}
            exit={{
              opacity: 0,
              scale: 0.992,
              filter: "blur(8px)",
            }}
            transition={{
              duration: 0.6,
              ease: [
                0.22,
                1,
                0.36,
                1,
              ],
            }}
          >
            <BartStaffDashboard
              branch={
                authenticatedBranch
              }

              onBack={() => {
                setAuthenticatedBranch(
                  null
                );

                setSelectedBranch(
                  null
                );

                setPage(
                  "branches"
                );
              }}

              onLogout={
                logoutStaff
              }

              onRefresh={() => {
                console.log(
                  "Refreshing BART data..."
                );
              }}

              onModule={
                handleBartModule
              }
            />
          </motion.div>
        )}
    </AnimatePresence>
  );
}

export default App;
