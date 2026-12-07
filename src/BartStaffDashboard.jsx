import StockFilters,{datesFor,matchStock,exportStock,recentDates,rowHasDates} from "./StaffStockTable";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";



import {
  AnimatePresence,
  motion,
} from "framer-motion";

import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Coffee,
  Database,
  Eye,
  FileScan,
  LoaderCircle,
  LogOut,
  MapPin,
  PackageCheck,
  PackagePlus,
  PackageOpen,
  PackageX,
  RefreshCcw,
  RotateCcw,
  ShieldCheck,
  Truck,
  X,
  XCircle,
} from "lucide-react";

import BartStockRecord from "./BartStockRecord";
import BartStockTransfer from "./BartStockTransfer";
import BartStaffSchedule from "./BartStaffSchedule";
import BartDeliveryNotes from "./BartDeliveryNotes";
import BartItemManagement from "./BartItemManagement";


/* ============================================================
   CONFIG
============================================================ */

const SESSION_TIMEOUT_MS =
  30 * 60 * 1000;

const TRANSFER_POLL_MS =
  15000;

const MODULE_TRANSITION_MS =
  140;


/* ============================================================
   MODULES
============================================================ */

const modules = [
  {
    id: "stock-record",
    icon: ClipboardList,
    number: "01",
    title: "Stock Record",
    subtitle: "DAILY & WEEKLY ENTRY",
    description:
      "Record daily, weekly and bakery stock with review and submission controls.",
  },
  {
    id: "schedule",
    icon: CalendarDays,
    number: "02",
    title: "Staff Schedule",
    subtitle: "SHIFT OPERATIONS",
    description:
      "View branch staffing, shift assignments and operational schedules.",
  },
  {
    id: "stock-view",
    icon: Boxes,
    number: "03",
    title: "Stock View",
    subtitle: "BRANCH INVENTORY",
    description:
      "Review current Daily and Weekly stock data for this branch.",
  },
  {
    id: "transfer",
    icon: ArrowLeftRight,
    number: "04",
    title: "Stock Transfer",
    subtitle: "INTERNAL MOVEMENT",
    description:
      "Send and receive stock between DAM branches with transfer tracking.",
  },
  {
    id: "delivery-notes",
    icon: FileScan,
    number: "05",
    title: "Delivery Notes",
    subtitle: "SCAN & VERIFY",
    description:
      "Scan delivery notes with Google Vision, verify detected details and submit confirmed receiving data.",
  },
  {
    id: "add-items",
    icon: PackagePlus,
    number: "06",
    title: "Add Items to Branch",
    subtitle: "BART STOCK MASTER",
    description: "Add new items to every BART branch, or securely alter existing items.",
  },
];


/* ============================================================
   SCROLL
============================================================ */

function smoothTop() {
  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });
}


function scrollToElement(
  ref,
  block = "start"
) {
  window.requestAnimationFrame(
    () => {
      window.setTimeout(
        () => {
          ref?.current?.scrollIntoView({
            behavior: "smooth",
            block,
          });
        },
        100
      );
    }
  );
}


/* ============================================================
   TRANSFER ITEM FORMATTER
============================================================ */

function normalizeTransferItems(
  transfer
) {
  const itemText =
    String(
      transfer?.items || ""
    ).replace(
      /â€¢/g,
      "•"
    );

  const items =
    itemText
      .split("\n")
      .map(
        (item) =>
          item
            .replace(
              /^•\s*/,
              ""
            )
            .trim()
      )
      .filter(Boolean);

  const quantities =
    String(
      transfer?.quantities || ""
    )
      .split("\n")
      .map(
        (qty) =>
          qty.trim()
      )
      .filter(Boolean);

  const length =
    Math.max(
      items.length,
      quantities.length
    );

  return Array.from(
    { length },
    (_, index) => ({
      item:
        items[index] ||
        "Item",

      quantity:
        quantities[index] ||
        "-",
    })
  );
}


/* ============================================================
   MODULE TRANSITION
============================================================ */

function ModuleTransition({
  module,
}) {
  if (!module) {
    return null;
  }

  const Icon =
    module.icon;

  return (
    <motion.div
      className="dam-module-transition"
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
      <motion.div
        className="dam-module-transition-card"
        initial={{
          opacity: 0,
          scale: 0.92,
          y: 20,
        }}
        animate={{
          opacity: 1,
          scale: 1,
          y: 0,
        }}
        exit={{
          opacity: 0,
          scale: 1.04,
        }}
        transition={{
          type: "spring",
          stiffness: 240,
          damping: 24,
        }}
      >
        <motion.div
          className="dam-module-transition-icon"
          animate={{
            rotate: [
              0,
              -5,
              5,
              0,
            ],
            scale: [
              1,
              1.07,
              1,
            ],
          }}
          transition={{
            duration: 1.1,
            repeat: Infinity,
          }}
        >
          <Icon
            size={30}
          />
        </motion.div>

        <span>
          BART OPERATIONS
        </span>

        <h2>
          Opening {module.title}
        </h2>

        <p>
          Preparing {module.subtitle.toLowerCase()}...
        </p>

        <div className="dam-module-transition-line">
          <motion.div
            initial={{
              x: "-100%",
            }}
            animate={{
              x: "250%",
            }}
            transition={{
              repeat: Infinity,
              duration: 1,
              ease: "easeInOut",
            }}
          />
        </div>
      </motion.div>
    </motion.div>
  );
}


/* ============================================================
   TRANSFER POPUP
============================================================ */

function TransferPopup({
  transfer,
  busy,
  onClose,
  onAccept,
  onReject,
}) {
  const items =
    useMemo(
      () =>
        normalizeTransferItems(
          transfer
        ),
      [transfer]
    );

  if (!transfer) {
    return null;
  }

  return (
    <AnimatePresence>
      <motion.div
        className="dam-transfer-overlay"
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
        <motion.div
          className="dam-transfer-popup"
          initial={{
            opacity: 0,
            scale: 0.94,
            y: 30,
          }}
          animate={{
            opacity: 1,
            scale: 1,
            y: 0,
          }}
          exit={{
            opacity: 0,
            scale: 0.95,
            y: 18,
          }}
          transition={{
            type: "spring",
            stiffness: 270,
            damping: 23,
          }}
        >
          <button
            type="button"
            className="dam-transfer-x"
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>

          <div className="dam-transfer-logo">
            <Truck size={25} />
          </div>

          <span className="dam-transfer-label">
            NEW TRANSFER RECEIVED
          </span>

          <h2>
            Incoming Transfer
          </h2>

          <div className="dam-transfer-id">
            {transfer.id}
          </div>

          <div className="dam-transfer-route">
            <div>
              <small>
                FROM
              </small>

              <strong>
                {transfer.origin}
              </strong>
            </div>

            <ArrowRight
              size={18}
            />

            <div>
              <small>
                TO
              </small>

              <strong>
                {transfer.destination}
              </strong>
            </div>
          </div>

          <div className="dam-transfer-items">
            {items.map(
              (
                entry,
                index
              ) => (
                <div
                  className="dam-transfer-item"
                  key={`${entry.item}-${index}`}
                >
                  <span>
                    {entry.item}
                  </span>

                  <strong>
                    {entry.quantity}
                  </strong>
                </div>
              )
            )}
          </div>

          <div className="dam-transfer-reason">
            <small>
              REASON / REFERENCE
            </small>

            <strong>
              {transfer.reason ||
                "No reason provided"}
            </strong>
          </div>

          <div className="dam-transfer-warning">
            <AlertTriangle
              size={15}
            />

            Rejecting this transfer returns stock to the origin branch and removes it from the destination branch.
          </div>

          <div className="dam-transfer-buttons">
            <button
              type="button"
              className="dam-reject-transfer"
              disabled={busy}
              onClick={onReject}
            >
              {busy ? (
                <LoaderCircle
                  size={17}
                  className="dam-spin"
                />
              ) : (
                <PackageX
                  size={17}
                />
              )}

              REJECT
            </button>

            <button
              type="button"
              className="dam-accept-transfer"
              disabled={busy}
              onClick={onAccept}
            >
              {busy ? (
                <LoaderCircle
                  size={17}
                  className="dam-spin"
                />
              ) : (
                <PackageCheck
                  size={17}
                />
              )}

              ACCEPT
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}


/* ============================================================
   STOCK TABLE
============================================================ */

function StockTable({
  title,
  rows,
  dates,
}) {
  if (
    !Array.isArray(
      rows
    ) ||
    rows.length === 0
  ) {
    return (
      <div className="dam-stock-empty">
        No {title.toLowerCase()} found.
      </div>
    );
  }

  const columns = [...Object.keys(rows[0]).filter(k=>!datesFor([rows[0]]).includes(k)&&k!=="__section"&&/item|sku|uom|name|categor|unit/i.test(k)&&!/total/i.test(k)),...dates];

  return (
    <section className="dam-stock-section">
      <div className="dam-stock-section-head">
        <div>
          <span>
            STOCK VIEW
          </span>

          <h3>
            {title}
          </h3>
        </div>

        <strong>
          {rows.length} ITEMS
        </strong>
      </div>

      <div className="dam-stock-table-wrap">
        <table className="dam-stock-table dsv-table">
          <thead>
            <tr>
              {columns.map(
                (column) => {
                  const dateIdx = dates.indexOf(column);
                  return (
                    <th
                      key={column}
                      className={dateIdx === 0 ? "is-latest" : dateIdx < 0 ? "is-text" : ""}
                    >
                      {column}
                    </th>
                  );
                }
              )}
            </tr>
          </thead>

          <tbody>
            {rows.map(
              (
                row,
                index
              ) => (
                <tr
                  key={index}
                >
                  {columns.map(
                    (
                      column
                    ) => {
                      const dateIdx = dates.indexOf(column);
                      if (dateIdx < 0) {
                        return (
                          <td key={column} className="is-text">
                            {row[column]}
                          </td>
                        );
                      }
                      const raw = row[column];
                      const num = Number(raw);
                      const has = raw !== "" && raw != null && Number.isFinite(num) && num > 0;
                      return (
                        <td
                          key={column}
                          className={dateIdx === 0 ? "is-latest" : ""}
                        >
                          <span className={`dsv-pill ${has ? "has-stock" : "zero-stock"}`}>
                            {raw === "" || raw == null ? "—" : raw}
                          </span>
                        </td>
                      );
                    }
                  )}
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}


/* ============================================================
   MAIN DASHBOARD
============================================================ */

export default function BartStaffDashboard({
  branch,
  onBack,
  onLogout,
  onRefresh,
  on,
}) {
  const [stockFilters,setStockFilters]=useState({});
  const [
    active,
    setActive,
  ] =
    useState(null);

  const [
    openingModule,
    setOpeningModule,
  ] =
    useState(null);

  const [
    pendingTransfers,
    setPendingTransfers,
  ] =
    useState([]);

  const [
    transfersLoading,
    setTransfersLoading,
  ] =
    useState(true);

  const [
    activeTransfer,
    setActiveTransfer,
  ] =
    useState(null);

  const [
    transferBusy,
    setTransferBusy,
  ] =
    useState(false);

  const [
    transferMessage,
    setTransferMessage,
  ] =
    useState(null);

  const [
    showStockView,
    setShowStockView,
  ] =
    useState(false);

  const [
    stockLoading,
    setStockLoading,
  ] =
    useState(false);

  const [
    stockData,
    setStockData,
  ] =
    useState(null);

  const [
    stockError,
    setStockError,
  ] =
    useState("");

  const [
    stockSource,
    setStockSource,
  ] =
    useState("");

  const [
    stockSyncedAt,
    setStockSyncedAt,
  ] =
    useState(null);

  const [
    databaseRefreshing,
    setDatabaseRefreshing,
  ] =
    useState(false);

  const [
    databaseStatus,
    setDatabaseStatus,
  ] =
    useState({
      branches: 0,
      transfers: 0,
      drafts: 0,
      lastSync: null,
    });

  const [
    databaseMessage,
    setDatabaseMessage,
  ] =
    useState(null);

  const operationsSectionRef = useRef(null);
  const [branchCardActivated,setBranchCardActivated] = useState(false);
  const stockViewRef =
    useRef(null);

  const operationMessageRef =
    useRef(null);

  const lastActivityRef =
    useRef(
      Date.now()
    );

  const logoutTriggeredRef =
    useRef(false);


  const touchSession =
    useCallback(
      () => {
        lastActivityRef.current =
          Date.now();
      },
      []
    );


  /* ==========================================================
     AUTO POSITIONING
  ========================================================== */

  useEffect(
    () => {
      if (
        showStockView
      ) {
        scrollToElement(
          stockViewRef
        );
      }
    },
    [
      showStockView,
    ]
  );


  useEffect(
    () => {
      if (
        transferMessage ||
        databaseMessage
      ) {
        scrollToElement(
          operationMessageRef,
          "center"
        );
      }
    },
    [
      transferMessage,
      databaseMessage,
    ]
  );


  /* ==========================================================
     SESSION
  ========================================================== */

  useEffect(() => {
    const events = [
      "mousedown",
      "keydown",
      "touchstart",
      "scroll",
    ];

    const activityHandler =
      () => {
        touchSession();
      };

    events.forEach(
      (eventName) => {
        window.addEventListener(
          eventName,
          activityHandler,
          {
            passive: true,
          }
        );
      }
    );

    const timer =
      window.setInterval(
        () => {
          const inactive =
            Date.now() -
            lastActivityRef.current;

          if (
            inactive >=
              SESSION_TIMEOUT_MS &&
            !logoutTriggeredRef.current
          ) {
            logoutTriggeredRef.current =
              true;

            alert(
              "Session expired due to 30 minutes of inactivity."
            );

            onLogout?.();
          }
        },
        15000
      );

    return () => {
      window.clearInterval(
        timer
      );

      events.forEach(
        (eventName) => {
          window.removeEventListener(
            eventName,
            activityHandler
          );
        }
      );
    };
  }, [
    onLogout,
    touchSession,
  ]);


  /* ==========================================================
     DATABASE STATUS
  ========================================================== */

  const loadDatabaseStatus =
    useCallback(
      async () => {
        try {
          const response =
            await fetch(
              "/api/admin/database-status",
              {
                cache:
                  "no-store",
              }
            );

          const data =
            await response.json();

          if (
            !response.ok ||
            !data.success
          ) {
            return;
          }

          setDatabaseStatus({
            branches:
              Number(
                data.bartBranches ||
                0
              ),

            transfers:
              Number(
                data.transfers ||
                0
              ),

            drafts:
              Number(
                data.stockDrafts ||
                0
              ),

            lastSync:
              data.lastSync ||
              null,
          });
        } catch (
          error
        ) {
          console.error(
            "Database status error:",
            error
          );
        }
      },
      []
    );


  /* ==========================================================
     LIVE TRANSFERS
  ========================================================== */

  const loadPendingTransfers =
    useCallback(
      async ({
        openPopup =
          false,
      } = {}) => {
        if (
          !branch?.code
        ) {
          return;
        }

        try {
          setTransfersLoading(
            true
          );

          const response =
            await fetch(
              `/api/staff/bart/pending-transfers?branch=${encodeURIComponent(
                branch.code
              )}`,
              {
                cache:
                  "no-store",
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
              "Unable to check transfers."
            );
          }

          const transfers =
            Array.isArray(
              data.transfers
            )
              ? data.transfers
              : [];

          setPendingTransfers(
            transfers
          );

          if (
            openPopup &&
            transfers.length >
              0
          ) {
            setActiveTransfer(
              transfers[0]
            );
          }
        } catch (
          error
        ) {
          console.error(
            "Transfer load error:",
            error
          );
        } finally {
          setTransfersLoading(
            false
          );
        }
      },
      [
        branch?.code,
      ]
    );


  useEffect(() => {
    if (
      active !== null ||
      openingModule
    ) {
      return undefined;
    }

    touchSession();

    loadDatabaseStatus();

    loadPendingTransfers({
      openPopup:
        true,
    });

    const interval =
      window.setInterval(
        () => {
          loadPendingTransfers({
            openPopup:
              false,
          });
        },
        TRANSFER_POLL_MS
      );

    return () => {
      window.clearInterval(
        interval
      );
    };
  }, [
    active,
    openingModule,
    branch?.code,
    loadDatabaseStatus,
    loadPendingTransfers,
    touchSession,
  ]);


  /* ==========================================================
     TRANSFER RESPONSE
  ========================================================== */

  async function respondToTransfer(
    action
  ) {
    if (
      !activeTransfer ||
      transferBusy
    ) {
      return;
    }

    if (
      action ===
      "reject"
    ) {
      const confirmed =
        window.confirm(
          "Reject this transfer?\n\nStock will be returned to the origin branch and removed from this destination branch."
        );

      if (
        !confirmed
      ) {
        return;
      }
    }

    try {
      touchSession();

      setTransferBusy(
        true
      );

      setTransferMessage(
        null
      );

      const response =
        await fetch(
          "/api/staff/bart/transfer/respond",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                transferId:
                  activeTransfer.id,

                action,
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
          "Transfer operation failed."
        );
      }

      setTransferMessage({
        type:
          "success",

        text:
          data.message ||
          (
            action ===
            "accept"
              ? "Transfer accepted."
              : "Transfer rejected."
          ),
      });

      setActiveTransfer(
        null
      );

      if (
        action ===
        "reject"
      ) {
        setStockData(
          null
        );
      }

      await loadPendingTransfers({
        openPopup:
          false,
      });

      await loadDatabaseStatus();
    } catch (
      error
    ) {
      setTransferMessage({
        type:
          "error",

        text:
          error.message ||
          "Transfer operation failed.",
      });
    } finally {
      setTransferBusy(
        false
      );
    }
  }


  /* ==========================================================
     STOCK VIEW
  ========================================================== */

  async function loadStockView(
    forceRefresh =
      false
  ) {
    if (
      !branch?.code
    ) {
      return;
    }

    try {
      touchSession();

      setStockLoading(
        true
      );

      setStockError(
        ""
      );

      const url =
        `/api/staff/bart/stock-view?branch=${encodeURIComponent(
          branch.code
        )}${
          forceRefresh
            ? "&refresh=1"
            : ""
        }`;

      const response =
        await fetch(
          url,
          {
            cache:
              "no-store",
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
          "Unable to load stock."
        );
      }

      setStockData(
        data.stock
      );

      setStockSource(
        data.source ||
        ""
      );

      setStockSyncedAt(
        data.syncedAt ||
        null
      );
    } catch (
      error
    ) {
      setStockError(
        error.message ||
        "Unable to load stock."
      );
    } finally {
      setStockLoading(
        false
      );

      scrollToElement(
        stockViewRef
      );
    }
  }


  async function toggleStockView() {
    touchSession();

    if (
      showStockView
    ) {
      setShowStockView(
        false
      );

      return;
    }

    /*
      Show it FIRST.

      Staff immediately sees the screen move instead
      of waiting for the API before anything happens.
    */

    setShowStockView(
      true
    );

    scrollToElement(
      stockViewRef
    );

    if (
      !stockData
    ) {
      await loadStockView(
        false
      );
    }
  }


  /* ==========================================================
     DATABASE REFRESH
  ========================================================== */

  async function refreshDatabase() {
    const password =
      window.prompt(
        "Enter database refresh password:"
      );

    if (
      !password
    ) {
      return;
    }

    try {
      touchSession();

      setDatabaseRefreshing(
        true
      );

      setDatabaseMessage({
        type:
          "info",

        text:
          "Refreshing master database from Google Sheets...",
      });

      scrollToElement(
        operationMessageRef,
        "center"
      );

      const response =
        await fetch(
          "/api/admin/sync-bart",
          {
            method:
              "POST",

            headers: {
              "X-Admin-Key":
                password,
            },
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
          "Database refresh failed."
        );
      }

      setDatabaseMessage({
        type:
          "success",

        text:
          `Database refreshed: ${data.branches} branches and ${data.transfers} transfers.`,
      });

      await loadDatabaseStatus();

      await loadPendingTransfers({
        openPopup:
          false,
      });

      onRefresh?.();
    } catch (
      error
    ) {
      setDatabaseMessage({
        type:
          "error",

        text:
          error.message ||
          "Database refresh failed.",
      });
    } finally {
      setDatabaseRefreshing(
        false
      );
    }
  }


  async function refreshDashboard() {
    touchSession();

    await Promise.all([
      loadDatabaseStatus(),

      loadPendingTransfers({
        openPopup:
          false,
      }),
    ]);

    if (
      showStockView
    ) {
      await loadStockView(
        false
      );
    }

    onRefresh?.();
  }


  /* ==========================================================
     OPEN FULL PAGE MODULE
  ========================================================== */

  function openFullModule(
    moduleId
  ) {
    if (
      openingModule
    ) {
      return;
    }

    const module =
      modules.find(
        (
          item
        ) =>
          item.id ===
          moduleId
      );

    if (
      !module
    ) {
      return;
    }

    touchSession();

    setOpeningModule(
      module
    );

    smoothTop();

    window.setTimeout(
      () => {
        if (
          moduleId ===
          "schedule"
        ) {
          setActive(
            "staff-schedule"
          );
        } else if (
          moduleId ===
          "stock-record"
        ) {
          setActive(
            "stock-record"
          );
        } else if (
          moduleId ===
          "delivery-notes"
        ) {
          setActive(
            "delivery-notes"
          );
        } else if (moduleId === "add-items") {
          setActive("add-items");
        } else {
          setActive(
            "stock-transfer"
          );
        }

        setOpeningModule(
          null
        );

        window.scrollTo({
          top: 0,
          behavior: "auto",
        });
      },
      MODULE_TRANSITION_MS
    );
  }


  async function openModule(
    moduleId
  ) {
    if (
      openingModule
    ) {
      return;
    }

    if (
      moduleId ===
      "stock-view"
    ) {
      await toggleStockView();

      return;
    }

    if (
      moduleId ===
      "stock-record"
    ) {
      openFullModule(
        "stock-record"
      );

      return;
    }

    if (
      moduleId ===
      "schedule"
    ) {
      openFullModule(
        "schedule"
      );

      return;
    }

    if (
      moduleId ===
      "delivery-notes"
    ) {
      openFullModule(
        "delivery-notes"
      );

      return;
    }

    if (moduleId === "add-items") {
      openFullModule("add-items");
      return;
    }

    if (
      moduleId ===
        "transfer" ||
      moduleId ===
        "stock-transfer"
    ) {
      openFullModule(
        "transfer"
      );

      return;
    }

    on?.(
      moduleId
    );
  }


  function returnToDashboard({
    clearStock =
      false,
  } = {}) {
    if (
      clearStock
    ) {
      setStockData(
        null
      );
    }

    setActive(
      null
    );

    window.requestAnimationFrame(
      () => {
        window.scrollTo({
          top: 0,
          behavior:
            "smooth",
        });
      }
    );
  }


  function formatTime(
    value
  ) {
    if (!value) {
      return "Not synced";
    }

    try {
      const actual =
        typeof value ===
        "number"
          ? value * 1000
          : value;

      return new Date(
        actual
      ).toLocaleString();
    } catch {
      return String(
        value
      );
    }
  }


  /* ==========================================================
     CHILD PAGES
  ========================================================== */

  if (
    active ===
    "stock-record"
  ) {
    return (
      <BartStockRecord
        branch={branch}
        onBack={() =>
          returnToDashboard({
            clearStock:
              true,
          })
        }
      />
    );
  }


  if (
    active ===
    "staff-schedule"
  ) {
    return (
      <BartStaffSchedule
        branch={branch}
        onBack={() =>
          returnToDashboard()
        }
      />
    );
  }


  if (active === "add-items") {
    return <BartItemManagement branch={branch} onBack={() => returnToDashboard()} />;
  }

  if (
    active ===
    "delivery-notes"
  ) {
    return (
      <BartDeliveryNotes
        branch={branch}
        onBack={() =>
          returnToDashboard()
        }
      />
    );
  }


  if (
    active ===
    "stock-transfer"
  ) {
    return (
      <BartStockTransfer
        branch={branch}
        onBack={() =>
          returnToDashboard({
            clearStock:
              true,
          })
        }
      />
    );
  }


  /* ==========================================================
     DASHBOARD
  ========================================================== */

  return (
    <div className="bart-dashboard">

      <AnimatePresence>
        {openingModule && (
          <ModuleTransition
            module={
              openingModule
            }
          />
        )}
      </AnimatePresence>

      <div className="bart-dashboard-grid" />

      <div className="bart-dashboard-glow glow-one" />
      <div className="bart-dashboard-glow glow-two" />


      <header className="bart-dashboard-nav">
        <motion.div
          className="bart-dash-brand"
          initial={{
            opacity: 0,
            x: -15,
          }}
          animate={{
            opacity: 1,
            x: 0,
          }}
        >
          <div className="bart-dash-logo">
            <Coffee
              size={19}
            />
          </div>

          <div>
            <strong>
              BART
            </strong>

            <span>
              STAFF OPERATIONS
            </span>
          </div>
        </motion.div>


        <motion.div
          className="bart-nav-actions"
          initial={{
            opacity: 0,
            x: 15,
          }}
          animate={{
            opacity: 1,
            x: 0,
          }}
        >
          <div className="bart-session-status">
            <span />

            LIVE SESSION
          </div>

          <button
            type="button"
            className="bart-icon-button"
            disabled={
              databaseRefreshing
            }
            onClick={
              refreshDatabase
            }
            title="Refresh Database"
          >
            {databaseRefreshing ? (
              <LoaderCircle
                size={17}
                className="dam-spin"
              />
            ) : (
              <Database
                size={17}
              />
            )}
          </button>

          <button
            type="button"
            className="bart-icon-button"
            onClick={
              refreshDashboard
            }
            title="Refresh Dashboard"
          >
            <RefreshCcw
              size={17}
            />
          </button>

          <button
            type="button"
            className="bart-icon-button danger"
            onClick={() => {
              touchSession();

              onLogout?.();
            }}
            title="Logout"
          >
            <LogOut
              size={17}
            />
          </button>
        </motion.div>
      </header>


      <main className="bart-dashboard-main">

        <motion.button
          type="button"
          className="bart-back-button"
          onClick={() => {
            touchSession();

            smoothTop();

            onBack?.();
          }}
          initial={{
            opacity: 0,
            x: -10,
          }}
          animate={{
            opacity: 1,
            x: 0,
          }}
        >
          <ArrowLeft
            size={15}
          />

          CHANGE BRANCH
        </motion.button>


        <section className="bart-dashboard-hero">

          <motion.div
            className="bart-hero-copy"
            initial={{
              opacity: 0,
              y: 25,
            }}
            animate={{
              opacity: 1,
              y: 0,
            }}
          >
            <div className="bart-mini-label">
              <Activity
                size={12}
              />

              BART BRANCH NETWORK
            </div>

            <h1>
              Branch operations,
              <br />

              <span>
                in one place.
              </span>
            </h1>

            <p>
              Manage stock records, inventory, transfers, schedules and branch operations through one workspace.
            </p>
          </motion.div>


          <motion.button
            type="button"
            aria-label="Go to branch operations"
            title="Go to branch operations"
            onClick={() => {
              touchSession();
              setBranchCardActivated(true);
              window.requestAnimationFrame(() => {
                operationsSectionRef.current?.scrollIntoView({behavior:'smooth',block:'start'});
                operationsSectionRef.current?.focus({preventScroll:true});
              });
            }}
            style={{cursor:'pointer',textAlign:'left',width:'100%',fontFamily:'inherit',outline:branchCardActivated?'2px solid #06b6d4':undefined,outlineOffset:'3px',transition:'outline-color .2s'}}
            className={`bart-branch-card ${branchCardActivated?"dam-branch-selected":""}`}
            initial={{
              opacity: 0,
              y: 25,
              scale: 0.97,
            }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
            }}
          >
            <div className="bart-branch-top">
              <div className="bart-branch-location">
                <MapPin
                  size={16}
                />
              </div>

              <span>
                ACTIVE BRANCH
              </span>
            </div>

            <h2>
              {branch?.name ||
                "BART Branch"}
            </h2>

            <div className="bart-branch-code">
              {branch?.code ||
                "B000"}
            </div>

            <div className="bart-branch-meta">
              <div>
                <Clock3
                  size={14}
                />

                <span>
                  30 Min Session
                </span>
              </div>

              <div>
                <ShieldCheck
                  size={14}
                />

                <span>
                  Authenticated
                </span>
              </div>
            </div>
          </motion.button>
        </section>


        <motion.section
          className={
            `bart-notification-strip ${
              pendingTransfers.length >
              0
                ? "dam-has-transfer"
                : ""
            }`
          }
          initial={{
            opacity: 0,
            y: 15,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
        >
          <div className="bart-notification-icon">
            <Bell
              size={17}
            />
          </div>

          <div className="bart-notification-text">
            <small>
              LIVE TRANSFER CENTER
            </small>

            <strong>
              {transfersLoading
                ? "Checking latest transfers..."
                : pendingTransfers.length >
                    0
                ? `${pendingTransfers.length} pending transfer${
                    pendingTransfers.length >
                    1
                      ? "s"
                      : ""
                  }`
                : "No pending transfers right now"}
            </strong>
          </div>

          <button
            type="button"
            disabled={
              transfersLoading ||
              pendingTransfers.length ===
                0
            }
            onClick={() => {
              touchSession();

              if (
                pendingTransfers.length >
                0
              ) {
                setActiveTransfer(
                  pendingTransfers[0]
                );
              }
            }}
          >
            {pendingTransfers.length >
            0
              ? "Review Transfer"
              : "No Transfers"}

            <ArrowRight
              size={15}
            />
          </button>
        </motion.section>


        <div
          ref={
            operationMessageRef
          }
        >
          <AnimatePresence>
            {transferMessage && (
              <motion.div
                className={
                  `bart-operation-message ${transferMessage.type}`
                }
                initial={{
                  opacity: 0,
                  y: -8,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                exit={{
                  opacity: 0,
                }}
              >
                {transferMessage.type ===
                "success" ? (
                  <CheckCircle2
                    size={16}
                  />
                ) : (
                  <XCircle
                    size={16}
                  />
                )}

                <span>
                  {transferMessage.text}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setTransferMessage(
                      null
                    )
                  }
                >
                  <X
                    size={14}
                  />
                </button>
              </motion.div>
            )}
          </AnimatePresence>


          <AnimatePresence>
            {databaseMessage && (
              <motion.div
                className={
                  `bart-operation-message ${databaseMessage.type}`
                }
                initial={{
                  opacity: 0,
                  y: -8,
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                }}
                exit={{
                  opacity: 0,
                }}
              >
                {databaseMessage.type ===
                "success" ? (
                  <CheckCircle2
                    size={16}
                  />
                ) : databaseMessage.type ===
                  "error" ? (
                  <XCircle
                    size={16}
                  />
                ) : (
                  <LoaderCircle
                    size={16}
                    className="dam-spin"
                  />
                )}

                <span>
                  {databaseMessage.text}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setDatabaseMessage(
                      null
                    )
                  }
                >
                  <X
                    size={14}
                  />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>


        <motion.section
          className="bart-database-status-card"
          initial={{
            opacity: 0,
            y: 15,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
        >
          <div className="bart-db-status-left">
            <div className="bart-db-icon">
              <Database
                size={17}
              />
            </div>

            <div>
              <small>
                LIVE CACHE
              </small>

              <strong>
                CLOUDFLARE D1
              </strong>
            </div>
          </div>

          <div className="bart-db-stat">
            <small>
              BRANCHES
            </small>

            <strong>
              {databaseStatus.branches}
            </strong>
          </div>

          <div className="bart-db-stat">
            <small>
              TRANSFERS
            </small>

            <strong>
              {databaseStatus.transfers}
            </strong>
          </div>

          <div className="bart-db-stat">
            <small>
              DRAFTS
            </small>

            <strong>
              {databaseStatus.drafts}
            </strong>
          </div>

          <div className="bart-db-sync">
            <small>
              MASTER SYNC
            </small>

            <strong>
              {formatTime(
                databaseStatus.lastSync
              )}
            </strong>
          </div>

          <button
            type="button"
            className="database-refresh-btn"
            disabled={
              databaseRefreshing
            }
            onClick={
              refreshDatabase
            }
          >
            {databaseRefreshing ? (
              <LoaderCircle
                size={15}
                className="dam-spin"
              />
            ) : (
              <RotateCcw
                size={15}
              />
            )}

            {databaseRefreshing
              ? "SYNCING"
              : "REFRESH DATABASE"}
          </button>
        </motion.section>


        <section ref={operationsSectionRef} tabIndex={-1} style={{scrollMarginTop:24,outline:"none"}} className={`bart--header ${branchCardActivated?"dam-operations-focused":""}`}>
          <div>
            <span>
              OPERATIONS
            </span>

            <h2>
              What do you need to do?
            </h2>
          </div>

          <div className="bart--count">
            05 MODULES
          </div>
        </section>


        <section className="bart--grid">
          {modules.map(
            (
              module,
              index
            ) => {
              const Icon =
                module.icon;

              const isStockViewOpen =
                module.id ===
                  "stock-view" &&
                showStockView;

              const currentlyOpening =
                openingModule?.id ===
                module.id;

              return (
                <motion.button
                  type="button"
                  key={
                    module.id
                  }
                  disabled={
                    Boolean(
                      openingModule
                    )
                  }
                  className={
                    `bart--card ${
                      isStockViewOpen
                        ? "dam--active"
                        : ""
                    } ${
                      currentlyOpening
                        ? "dam--opening"
                        : ""
                    }`
                  }
                  onClick={() =>
                    openModule(
                      module.id
                    )
                  }
                  initial={{
                    opacity: 0,
                    y: 28,
                  }}
                  animate={{
                    opacity: 1,
                    y: 0,
                  }}
                  transition={{
                    delay:
                      0.12 +
                      index *
                        0.07,
                  }}
                  whileHover={
                    openingModule
                      ? undefined
                      : {
                          y:
                            -7,
                        }
                  }
                  whileTap={
                    openingModule
                      ? undefined
                      : {
                          scale:
                            0.985,
                        }
                  }
                >
                  <div className="bart-card-light" />

                  <div className="bart--top">
                    <div className="bart--icon">
                      {currentlyOpening ? (
                        <LoaderCircle
                          size={22}
                          className="dam-spin"
                        />
                      ) : (
                        <Icon
                          size={22}
                        />
                      )}
                    </div>

                    <span className="bart--number">
                      {module.number}
                    </span>
                  </div>

                  <div className="bart--subtitle">
                    {module.subtitle}
                  </div>

                  <h3>
                    {module.title}
                  </h3>

                  <p>
                    {module.description}
                  </p>

                  <div className="bart--open">
                    <span>
                      {currentlyOpening
                        ? "OPENING..."
                        : isStockViewOpen
                        ? "CLOSE VIEW"
                        : "OPEN MODULE"}
                    </span>

                    <div>
                      {currentlyOpening ? (
                        <LoaderCircle
                          size={16}
                          className="dam-spin"
                        />
                      ) : isStockViewOpen ? (
                        <Eye
                          size={16}
                        />
                      ) : (
                        <ArrowRight
                          size={16}
                        />
                      )}
                    </div>
                  </div>
                </motion.button>
              );
            }
          )}
        </section>


        <AnimatePresence>
          {showStockView && (
            <motion.section
              ref={
                stockViewRef
              }
              className="dam-stock-view"
              initial={{
                opacity: 0,
                y: 30,
                scale: 0.99,
              }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
              }}
              exit={{
                opacity: 0,
                y: 15,
              }}
              transition={{
                duration: 0.35,
              }}
            >
              <div className="dam-stock-view-header">
                <div>
                  <span>
                    {branch?.code} / STOCK VIEW
                  </span>

                  <h2>
                    {branch?.name} Inventory
                  </h2>

                  <p>
                    Current Daily and Weekly stock information.
                  </p>
                </div>

                <div className="dam-stock-actions">
                  {stockSource && (
                    <span className="dam-stock-source">
                      {stockSource}
                    </span>
                  )}

                  {stockSyncedAt && (
                    <span className="dam-stock-source">
                      {formatTime(
                        stockSyncedAt
                      )}
                    </span>
                  )}

                  <button
                    type="button"
                    className="dam-stock-actions-btn is-primary"
                    disabled={
                      stockLoading
                    }
                    onClick={() =>
                      loadStockView(
                        true
                      )
                    }
                  >
                    {stockLoading ? (
                      <LoaderCircle
                        size={15}
                        className="dam-spin"
                      />
                    ) : (
                      <RotateCcw
                        size={15}
                      />
                    )}

                    {stockLoading
                      ? "Refreshing…"
                      : "Refresh stock"}
                  </button>

                  <button
                    type="button"
                    className="dam-stock-actions-btn is-ghost is-icon"
                    aria-label="Close stock view"
                    title="Close"
                    onClick={() => {
                      setShowStockView(
                        false
                      );
                    }}
                  >
                    <X
                      size={17}
                    />
                  </button>
                </div>
              </div>

              {stockLoading &&
              !stockData ? (
                <motion.div
                  className="dam-stock-loading"
                  initial={{
                    opacity: 0,
                  }}
                  animate={{
                    opacity: 1,
                  }}
                >
                  <LoaderCircle
                    size={25}
                    className="dam-spin"
                  />

                  Loading branch stock...
                </motion.div>
              ) : stockError ? (
                <div className="dam-stock-error">
                  <XCircle
                    size={18}
                  />

                  {stockError}
                </div>
              ) : stockData ? (
                <>
                  <StockFilters f={stockFilters} set={setStockFilters} category totalDates={datesFor(['daily','weekly'].flatMap(k=>stockData[k]||[]))?.length||0} download={()=>{const groups=Object.keys(stockData).filter(k=>['daily','weekly','bakery'].includes(k)&&(stockFilters.category?stockFilters.category===k:k!=='bakery'));const rows=groups.flatMap(k=>(stockData[k]||[]).map(r=>({...r,__section:k})));const dates=datesFor(rows,stockFilters);exportStock(rows.filter(r=>matchStock(r,stockFilters,dates)),dates,branch?.code);}}/>
                  {['daily','weekly','bakery'].filter(k=>stockFilters.category?stockFilters.category===k:k!=='bakery').map(k=>{const rows=stockData[k]||[];const dates=recentDates(datesFor(rows,stockFilters),stockFilters);return <StockTable key={k} title={`${k.toUpperCase()} Items Stock`} rows={rows.filter(r=>rowHasDates(r,datesFor(rows,stockFilters))&&matchStock(r,stockFilters,dates))} dates={dates}/>;})}
                </>
              ) : null}
            </motion.section>
          )}
        </AnimatePresence>


        <motion.section
          className="bart-bottom-status"
          initial={{
            opacity: 0,
          }}
          animate={{
            opacity: 1,
          }}
          transition={{
            delay: 0.4,
          }}
        >
          <div>
            <PackageOpen
              size={17}
            />

            <span>
              <strong>
                Branch Operations
              </strong>

              <small>
                Staff system ready
              </small>
            </span>
          </div>

          <div className="bart-status-line" />

          <div>
            <ShieldCheck
              size={17}
            />

            <span>
              <strong>
                Smart D1 Cache
              </strong>

              <small>
                Google API protected
              </small>
            </span>
          </div>

          <div className="bart-status-line" />

          <div>
            <Bell
              size={17}
            />

            <span>
              <strong>
                Live Transfers
              </strong>

              <small>
                Automatic checks active
              </small>
            </span>
          </div>
        </motion.section>
      </main>


      <TransferPopup
        transfer={
          activeTransfer
        }
        busy={
          transferBusy
        }
        onClose={() =>
          setActiveTransfer(
            null
          )
        }
        onAccept={() =>
          respondToTransfer(
            "accept"
          )
        }
        onReject={() =>
          respondToTransfer(
            "reject"
          )
        }
      />
    </div>
  );
}