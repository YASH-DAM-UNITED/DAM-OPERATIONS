import { stockDateColumn, writeStockWithGrowth } from "./stockColumns.js";
import {productRows,planProducts} from "./productAdmin.js";
import { invalidateDelivery } from "./topManagementCache.js";
import { handleTopManagement } from "./topManagement.js";
/* ============================================================
   DAM OPERATIONS
   BART STAFF BACKEND

   VERSION:
   BART-STAFF-SCHEDULE-V8dfgc
============================================================ */



/* ============================================================
   CONFIG
============================================================ */


import {
  handleMoomaRequest,
} from "./moomaBackend.js";
import { handleGlorRequest } from "./glorBackend.js";



const GOOGLE_TOKEN_URL =
  "https://oauth2.googleapis.com/token";

const GOOGLE_SCOPE =
  "https://www.googleapis.com/auth/spreadsheets";

const TRANSFER_CACHE_SECONDS = 15;

const STOCK_VIEW_CACHE_SECONDS =
  30 * 60;

const STOCK_RECORD_CACHE_SECONDS =
  120;



/* ============================================================
   SMART MEMORY CACHE
   ------------------------------------------------------------
   IMPORTANT:
   - No D1 is used for Stock Record, Stock View, Stock Transfer
     or Staff Schedule data/cache paths.
   - This cache lives inside a Cloudflare Worker isolate.
   - It is intentionally short/medium lived and is invalidated
     immediately after writes.
   - In-flight request coalescing prevents many simultaneous
     requests for the same sheet from all hitting Google.
============================================================ */

const SMART_CACHE = new Map();
const SMART_INFLIGHT = new Map();

const SMART_TTL = {
  MASTER_BRANCHES: 10 * 60 * 1000,
  STOCK_SHEET: 2 * 60 * 1000,
  STOCK_VIEW: 5 * 60 * 1000,
  STOCK_RECORD: 2 * 60 * 1000,
  TRANSFER_INIT: 30 * 1000,
  TRANSFERS: 8 * 1000,
  SCHEDULE_SHEET: 60 * 1000,
  SCHEDULE_VIEW: 5 * 60 * 1000,
};

function smartCacheGet(key) {
  const hit = SMART_CACHE.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    SMART_CACHE.delete(key);
    return null;
  }
  return hit.value;
}

function smartCacheSet(key, value, ttlMs) {
  SMART_CACHE.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
  return value;
}

function smartCacheDelete(key) {
  SMART_CACHE.delete(key);
}

function smartCacheDeletePrefix(prefix) {
  for (const key of SMART_CACHE.keys()) {
    if (key.startsWith(prefix)) {
      SMART_CACHE.delete(key);
    }
  }
}

async function smartCoalesce(key, factory) {
  if (SMART_INFLIGHT.has(key)) {
    return SMART_INFLIGHT.get(key);
  }

  const promise = (async () => {
    try {
      return await factory();
    } finally {
      SMART_INFLIGHT.delete(key);
    }
  })();

  SMART_INFLIGHT.set(key, promise);
  return promise;
}

async function smartCached(
  key,
  ttlMs,
  force,
  factory
) {
  if (!force) {
    const cached = smartCacheGet(key);
    if (cached !== null) {
      return {
        value: cached,
        source: 'MEMORY',
      };
    }
  }

  const value = await smartCoalesce(
    key,
    async () => {
      if (!force) {
        const second = smartCacheGet(key);
        if (second !== null) return second;
      }
      const fresh = await factory();
      smartCacheSet(key, fresh, ttlMs);
      return fresh;
    }
  );

  return {
    value,
    source: 'GOOGLE',
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ============================================================
   BAKERY SKU LIST
============================================================ */

const BAKERY_SKUS = new Set([
  "F066",
  "F081",
  "CB054",
  "S019",
  "CB055",
  "CB076",
  "CB056",
  "K154",
  "K256",
  "CB078",
  "CB057",
  "CB072",
]);


/* ============================================================
   RESPONSE
============================================================ */

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",

    "Access-Control-Allow-Headers":
      "Content-Type, X-Admin-Key, X-Bart-Items-Token, X-Brand-Items-Token, X-Delivery-Token",

    "Access-Control-Allow-Methods":
      "GET, POST, DELETE, OPTIONS",
  };
}


function jsonResponse(
  data,
  status = 200
) {
  return new Response(
    JSON.stringify(
      data,
      null,
      2
    ),
    {
      status,

      headers: {
        "Content-Type":
          "application/json",

        ...corsHeaders(),
      },
    }
  );
}


/* ============================================================
   DATABASE
============================================================ */

async function ensureDatabase(env) {

  if (!env.DB) {
    throw new Error(
      "D1 binding DB is missing."
    );
  }


  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS branches (
      code TEXT PRIMARY KEY,
      brand TEXT NOT NULL,
      name TEXT NOT NULL,
      sheet_id TEXT,
      password_hash TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `).run();


  await env.DB.prepare(`
    CREATE INDEX IF NOT EXISTS idx_branches_brand
    ON branches(brand)
  `).run();


  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS transfers (
      id TEXT PRIMARY KEY,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      items TEXT,
      quantities TEXT,
      reason TEXT,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `).run();


  await env.DB.prepare(`
    CREATE INDEX IF NOT EXISTS
    idx_transfers_destination_status
    ON transfers(destination, status)
  `).run();


  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS stock_cache (
      branch_code TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      synced_at INTEGER NOT NULL
    )
  `).run();


  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS stock_record_cache (
      branch_code TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      synced_at INTEGER NOT NULL
    )
  `).run();


  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS stock_drafts (
      draft_key TEXT PRIMARY KEY,
      branch_code TEXT NOT NULL,
      stock_date TEXT NOT NULL,
      mode TEXT NOT NULL,
      payload TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `).run();


  await env.DB.prepare(`
    CREATE INDEX IF NOT EXISTS
    idx_stock_drafts_branch_date
    ON stock_drafts(branch_code, stock_date)
  `).run();


  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS schedule_cache (
      cache_key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      synced_at INTEGER NOT NULL
    )
  `).run();


  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS system_meta (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT NOT NULL
    )
  `).run();


  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS sync_locks (
      key TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    )
  `).run();
}


/* ============================================================
   PASSWORD HASH
============================================================ */

async function hashPassword(
  password
) {

  const encoded =
    new TextEncoder().encode(
      String(
        password ?? ""
      )
    );


  const digest =
    await crypto.subtle.digest(
      "SHA-256",
      encoded
    );


  return Array.from(
    new Uint8Array(
      digest
    )
  )
    .map(
      (byte) =>
        byte
          .toString(16)
          .padStart(2, "0")
    )
    .join("");
}


/* ============================================================
   GOOGLE ACCOUNTS
============================================================ */

function getGoogleAccounts(env) {

  const accounts = [];


  if (
    env.GOOGLE_CLIENT_EMAIL &&
    env.GOOGLE_PRIVATE_KEY
  ) {

    accounts.push({
      id:
        env.DN_GOOGLE_ACCOUNT_ID || "google-1",

      email:
        env.GOOGLE_CLIENT_EMAIL,

      privateKey:
        env.GOOGLE_PRIVATE_KEY,
    });
  }


  if (
    env.GOOGLE_CLIENT_EMAIL_2 &&
    env.GOOGLE_PRIVATE_KEY_2
  ) {

    accounts.push({
      id:
        "google-2",

      email:
        env.GOOGLE_CLIENT_EMAIL_2,

      privateKey:
        env.GOOGLE_PRIVATE_KEY_2,
    });
  }


  if (
    accounts.length === 0
  ) {

    throw new Error(
      "No Google service accounts configured."
    );
  }


  return accounts;
}


/* ============================================================
   JWT HELPERS
============================================================ */

function base64UrlEncodeString(
  input
) {

  return btoa(input)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}


function arrayBufferToBase64Url(
  buffer
) {

  const bytes =
    new Uint8Array(
      buffer
    );


  let binary = "";


  for (
    const byte of bytes
  ) {

    binary +=
      String.fromCharCode(
        byte
      );
  }


  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}


function pemToArrayBuffer(
  pem
) {

  const normalized =
    String(
      pem || ""
    )
      .replace(
        /\\n/g,
        "\n"
      )
      .trim();


  const clean =
    normalized
      .replace(
        /-----BEGIN PRIVATE KEY-----/g,
        ""
      )
      .replace(
        /-----END PRIVATE KEY-----/g,
        ""
      )
      .replace(
        /\s/g,
        ""
      );


  if (!clean) {

    throw new Error(
      "Google private key missing."
    );
  }


  const binary =
    atob(clean);


  const bytes =
    new Uint8Array(
      binary.length
    );


  for (
    let i = 0;
    i < binary.length;
    i++
  ) {

    bytes[i] =
      binary.charCodeAt(i);
  }


  return bytes.buffer;
}


/* ============================================================
   GOOGLE TOKEN CACHE
============================================================ */

const tokenCache =
  new Map();


async function getGoogleAccessToken(
  account
) {

  const now =
    Date.now();


  const cached =
    tokenCache.get(
      account.id
    );


  if (
    cached &&
    cached.token &&
    cached.expiresAt >
      now + 60000
  ) {

    return cached.token;
  }


  const timestamp =
    Math.floor(
      now / 1000
    );


  const header = {
    alg:
      "RS256",

    typ:
      "JWT",
  };


  const claims = {

    iss:
      account.email,

    scope:
      GOOGLE_SCOPE,

    aud:
      GOOGLE_TOKEN_URL,

    iat:
      timestamp,

    exp:
      timestamp + 3600,
  };


  const encodedHeader =
    base64UrlEncodeString(
      JSON.stringify(
        header
      )
    );


  const encodedClaims =
    base64UrlEncodeString(
      JSON.stringify(
        claims
      )
    );


  const unsignedJWT =
    `${encodedHeader}.${encodedClaims}`;


  const importedKey =
    await crypto.subtle.importKey(

      "pkcs8",

      pemToArrayBuffer(
        account.privateKey
      ),

      {
        name:
          "RSASSA-PKCS1-v1_5",

        hash:
          "SHA-256",
      },

      false,

      ["sign"]
    );


  const signature =
    await crypto.subtle.sign(

      "RSASSA-PKCS1-v1_5",

      importedKey,

      new TextEncoder().encode(
        unsignedJWT
      )
    );


  const jwt =
    `${unsignedJWT}.` +
    arrayBufferToBase64Url(
      signature
    );


  const response =
    await fetch(
      GOOGLE_TOKEN_URL,
      {
        method:
          "POST",

        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",
        },

        body:
          new URLSearchParams({

            grant_type:
              "urn:ietf:params:oauth:grant-type:jwt-bearer",

            assertion:
              jwt,
          }),
      }
    );


  const result =
    await response.json();


  if (!response.ok) {

    throw new Error(
      result.error_description ||
      result.error ||
      "Google authentication failed."
    );
  }


  tokenCache.set(
    account.id,
    {

      token:
        result.access_token,

      expiresAt:
        now +
        (
          result.expires_in ||
          3600
        ) *
        1000,
    }
  );


  return result.access_token;
}


/* ============================================================
   DUAL CONNECTION ROUND ROBIN
============================================================ */

let googleAccountCounter = 0;


function rotatedGoogleAccounts(
  env
) {

  const accounts =
    getGoogleAccounts(
      env
    );


  const start =
    googleAccountCounter %
    accounts.length;


  googleAccountCounter++;


  return [

    ...accounts.slice(
      start
    ),

    ...accounts.slice(
      0,
      start
    ),
  ];
}


async function googleRequest(
  env,
  factory
) {
  const accounts =
    rotatedGoogleAccounts(env);

  let lastError = null;

  for (const account of accounts) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const token =
          await getGoogleAccessToken(account);

        const response =
          await factory(token, account);

        if (response.ok) {
          return response;
        }

        const retryable =
          response.status === 429 ||
          response.status === 500 ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504;

        if (!retryable) {
          if (response.status === 403) {
            lastError = new Error(
              `${account.id} unavailable (403)`
            );
            break;
          }
          return response;
        }

        lastError = new Error(
          `${account.id} temporary Google error ${response.status}`
        );

        const backoff =
          250 * Math.pow(2, attempt) +
          Math.floor(Math.random() * 180);

        await sleep(backoff);
      } catch (error) {
        console.error(
          `${account.id} attempt ${attempt + 1} failed`,
          error
        );
        lastError = error;

        const backoff =
          250 * Math.pow(2, attempt) +
          Math.floor(Math.random() * 180);
        await sleep(backoff);
      }
    }
  }

  throw (
    lastError ||
    new Error('All Google service accounts failed.')
  );
}


/* ============================================================
   GOOGLE READ
============================================================ */

async function getSheetValues(
  env,
  spreadsheetId,
  range
) {

  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/` +
    `${encodeURIComponent(
      spreadsheetId
    )}/values/` +
    `${encodeURIComponent(
      range
    )}`;


  const response =
    await googleRequest(
      env,

      (
        token,
        account
      ) => {

        console.log(
          "GOOGLE READ:",
          account.id,
          range
        );


        return fetch(
          url,
          {

            method:
              "GET",

            headers: {

              Authorization:
                `Bearer ${token}`,
            },
          }
        );
      }
    );


  const data =
    await response.json();


  if (!response.ok) {

    throw new Error(
      data?.error?.message ||
      "Google Sheets read failed."
    );
  }


  return (
    data.values ||
    []
  );
}


/* ============================================================
   GOOGLE BATCH WRITE
============================================================ */

async function batchWriteSheet(
  env,
  spreadsheetId,
  data
) {

  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/` +
    `${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`;


  const response =
    await googleRequest(
      env,

      (
        token,
        account
      ) => {

        console.log(
          "GOOGLE WRITE:",
          account.id
        );


        return fetch(
          url,
          {

            method:
              "POST",

            headers: {

              Authorization:
                `Bearer ${token}`,

              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({

                valueInputOption:
                  "USER_ENTERED",

                data,
              }),
          }
        );
      }
    );


  const result =
    await response.json();


  if (!response.ok) {

    throw new Error(
      result?.error?.message ||
      "Google Sheets write failed."
    );
  }


  return result;
}


/* ============================================================
   GOOGLE APPEND
============================================================ */

async function appendSheetRow(
  env,
  spreadsheetId,
  range,
  row,
  valueInputOption = "USER_ENTERED"
) {

  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/` +
    `${encodeURIComponent(
      spreadsheetId
    )}/values/` +
    `${encodeURIComponent(
      range
    )}:append` +
    `?valueInputOption=${valueInputOption}` +
    `&insertDataOption=INSERT_ROWS`;


  const response =
    await googleRequest(
      env,

      (
        token,
        account
      ) => {

        console.log(
          "GOOGLE APPEND:",
          account.id,
          range
        );


        return fetch(
          url,
          {

            method:
              "POST",

            headers: {

              Authorization:
                `Bearer ${token}`,

              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({

                values:
                  [row],
              }),
          }
        );
      }
    );


  const result =
    await response.json();


  if (!response.ok) {

    throw new Error(
      result?.error?.message ||
      "Google append failed."
    );
  }


  return result;
}


/* ============================================================
   HELPERS
============================================================ */

function normalizeHeader(
  value
) {

  return String(
    value || ""
  )
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/_/g, "")
    .replace(/-/g, "");
}


function columnNumberToLetters(
  number
) {

  let output = "";


  while (
    number > 0
  ) {

    const remainder =
      (
        number - 1
      ) %
      26;


    output =
      String.fromCharCode(
        65 +
        remainder
      ) +
      output;


    number =
      Math.floor(
        (
          number - 1
        ) /
        26
      );
  }


  return output;
}


/* ============================================================
   JEDDAH TIME
============================================================ */

function getJeddahNow() {

  return new Date(
    new Date().toLocaleString(
      "en-US",
      {
        timeZone:
          "Asia/Riyadh",
      }
    )
  );
}


function getJeddahYesterdayISO() {

  const date =
    getJeddahNow();


  date.setDate(
    date.getDate() -
    1
  );


  return [

    date.getFullYear(),

    String(
      date.getMonth() + 1
    ).padStart(
      2,
      "0"
    ),

    String(
      date.getDate()
    ).padStart(
      2,
      "0"
    ),

  ].join("-");
}


function formatJeddahTimestamp() {

  const now =
    getJeddahNow();


  let hour =
    now.getHours();


  const ampm =
    hour >= 12
      ? "PM"
      : "AM";


  hour =
    hour % 12 ||
    12;


  return (

    `${now.getFullYear()}-` +

    `${String(
      now.getMonth() + 1
    ).padStart(2, "0")}-` +

    `${String(
      now.getDate()
    ).padStart(2, "0")} ` +

    `${String(
      hour
    ).padStart(2, "0")}:` +

    `${String(
      now.getMinutes()
    ).padStart(2, "0")}:` +

    `${String(
      now.getSeconds()
    ).padStart(2, "0")} ` +

    `${ampm}`
  );
}


/* ============================================================
   META
============================================================ */

async function setMeta(
  env,
  key,
  value
) {

  await env.DB.prepare(`
    INSERT INTO system_meta (
      key,
      value,
      updated_at
    )

    VALUES (?, ?, ?)

    ON CONFLICT(key)
    DO UPDATE SET

      value =
        excluded.value,

      updated_at =
        excluded.updated_at
  `)
    .bind(

      key,

      String(
        value
      ),

      new Date()
        .toISOString()
    )
    .run();
}


async function getMeta(
  env,
  key
) {

  const row =
    await env.DB.prepare(`
      SELECT value
      FROM system_meta
      WHERE key = ?
      LIMIT 1
    `)
      .bind(
        key
      )
      .first();


  return (
    row?.value ||
    null
  );
}


/* ============================================================
   LOCK
============================================================ */

async function acquireLock(
  env,
  key,
  seconds = 20
) {

  const now =
    Math.floor(
      Date.now() /
      1000
    );


  const expires =
    now +
    seconds;


  const result =
    await env.DB.prepare(`
      INSERT INTO sync_locks (
        key,
        expires_at
      )

      VALUES (?, ?)

      ON CONFLICT(key)
      DO UPDATE SET
        expires_at =
          excluded.expires_at

      WHERE
        sync_locks.expires_at < ?
    `)
      .bind(
        key,
        expires,
        now
      )
      .run();


  return (
    Number(
      result?.meta?.changes ||
      0
    ) > 0
  );
}


async function releaseLock(
  env,
  key
) {

  await env.DB.prepare(`
    DELETE FROM sync_locks
    WHERE key = ?
  `)
    .bind(
      key
    )
    .run();
}


/* ============================================================
   MASTER BRANCH READ
============================================================ */

async function readBartMaster(
  env,
  force = false
) {
  const cacheKey = 'master:bart:branches';

  const result = await smartCached(
    cacheKey,
    SMART_TTL.MASTER_BRANCHES,
    force,
    async () => {
      const rows =
        await getSheetValues(
          env,
          env.MASTER_SHEET_ID,
          'Sheet1!A:Z'
        );

      if (!rows.length) return [];

      const headers =
        rows[0].map(normalizeHeader);

      const codeIndex = headers.indexOf('branchcode');
      const nameIndex = headers.indexOf('branchname');
      const sheetIndex = headers.indexOf('sheetid');
      const passwordIndex = headers.indexOf('password');

      if (
        codeIndex === -1 ||
        nameIndex === -1
      ) {
        throw new Error(
          'BranchCode or BranchName missing.'
        );
      }

      const branches = [];

      for (const row of rows.slice(1)) {
        const code = String(
          row[codeIndex] || ''
        )
          .trim()
          .toUpperCase();

        if (!code.startsWith('B')) continue;

        const password =
          passwordIndex >= 0
            ? String(row[passwordIndex] || '').trim()
            : '';

        branches.push({
          code,
          brand: 'bart',
          name: String(row[nameIndex] || '').trim(),
          sheetId:
            sheetIndex >= 0
              ? String(row[sheetIndex] || '').trim()
              : '',
          passwordHash:
            await hashPassword(password),
        });
      }

      return branches;
    }
  );

  return result.value;
}


/* ============================================================
   GET BRANCH
============================================================ */

async function getBartBranch(
  env,
  code
) {

  return env.DB.prepare(`
    SELECT
      code,
      name,
      sheet_id,
      password_hash

    FROM branches

    WHERE
      code = ?
      AND brand = 'bart'

    LIMIT 1
  `)
    .bind(
      code
    )
    .first();
}



/* ============================================================
   GOOGLE-ONLY BART BRANCH LOOKUP
============================================================ */

async function getBartBranchGoogle(
  env,
  branchCode,
  force = false
) {
  const code = String(branchCode || '')
    .trim()
    .toUpperCase();

  const branches =
    await readBartMaster(env, force);

  const branch = branches.find(
    (item) =>
      String(item.code || '')
        .trim()
        .toUpperCase() === code
  );

  if (!branch) return null;

  return {
    code: branch.code,
    name: branch.name,
    sheet_id: branch.sheetId,
    password_hash: branch.passwordHash,
  };
}

async function getBartStockSheetSmart(
  env,
  branch,
  force = false
) {
  if (!branch?.sheet_id) {
    throw new Error('Branch SheetID missing.');
  }

  const key = `stock-sheet:${branch.code}`;

  const result = await smartCached(
    key,
    SMART_TTL.STOCK_SHEET,
    force,
    () =>
      getSheetValues(
        env,
        branch.sheet_id,
        'Stocks'
      )
  );

  return {
    rows: result.value,
    source: result.source,
  };
}

function invalidateBartStockMemory(branchCodes = []) {
  for (const raw of branchCodes) {
    const code = String(raw || '')
      .trim()
      .toUpperCase();
    if (!code) continue;

    smartCacheDelete(`stock-sheet:${code}`);
    smartCacheDelete(`stock-view:${code}`);
    smartCacheDeletePrefix(`stock-record:${code}:`);
    smartCacheDeletePrefix(`transfer-init:${code}`);
  }
}

/* ============================================================
   MANUAL SYNC AUTH
============================================================ */

function adminAuthorized(
  request,
  env
) {

  return (

    Boolean(
      env.ADMIN_SYNC_KEY
    ) &&

    request.headers.get(
      "X-Admin-Key"
    ) ===
    env.ADMIN_SYNC_KEY
  );
}


/* ============================================================
   TRANSFER GOOGLE READ
============================================================ */

async function readTransfersGoogle(
  env,
  force = false
) {
  const result = await smartCached(
    'transfers:all',
    SMART_TTL.TRANSFERS,
    force,
    () =>
      getSheetValues(
        env,
        env.MASTER_SHEET_ID,
        'Transfers!A:Z'
      )
  );

  const rows = result.value;

  if (!rows.length) return [];

  const headers =
    rows[0].map(normalizeHeader);

  const index = (name) =>
    headers.indexOf(normalizeHeader(name));

  const idIndex = index('ID');
  const originIndex = index('Origin');
  const destinationIndex = index('Destination');
  const itemsIndex = index('Items');
  const quantitiesIndex = index('Quantities');
  const reasonIndex = index('Reason');
  const statusIndex = index('Status');
  const timestampIndex = index('Timestamp');
  const stockDateIndex=index('StockDate');
  const uomIndex=index('ItemUOMs');

  if (
    idIndex === -1 ||
    originIndex === -1 ||
    destinationIndex === -1
  ) {
    throw new Error(
      'Required Transfers columns missing.'
    );
  }

  return rows
    .slice(1)
    .filter((row) =>
      String(row[idIndex] || '').trim()
    )
    .map((row) => ({
      id: String(row[idIndex] || '').trim(),
      origin: String(row[originIndex] || '').trim(),
      destination: String(row[destinationIndex] || '').trim(),
      items:
        itemsIndex >= 0
          ? String(row[itemsIndex] || '')
          : '',
      quantities:
        quantitiesIndex >= 0
          ? String(row[quantitiesIndex] || '')
          : '',
      reason:
        reasonIndex >= 0
          ? String(row[reasonIndex] || '')
          : '',
      status:
        statusIndex >= 0
          ? String(row[statusIndex] || 'Pending').trim()
          : 'Pending',
      stockDate:String(row[stockDateIndex]||''),
      itemUoms:String(row[uomIndex]||''),
      timestamp:
        timestampIndex >= 0
          ? String(row[timestampIndex] || '')
          : '',
    }));
}


/* ============================================================
   SAVE TRANSFERS D1
============================================================ */

async function saveTransfersToD1(
  env,
  transfers
) {

  const now =
    new Date()
      .toISOString();


  const statements = [

    env.DB.prepare(`
      DELETE FROM transfers
    `),
  ];


  for (
    const transfer of transfers
  ) {

    statements.push(

      env.DB.prepare(`
        INSERT INTO transfers (
          id,
          origin,
          destination,
          items,
          quantities,
          reason,
          status,
          updated_at
        )

        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
        .bind(

          transfer.id,
          transfer.origin,
          transfer.destination,
          transfer.items,
          transfer.quantities,
          transfer.reason,
          transfer.status,

          transfer.timestamp ||
          now
        )
    );
  }


  await env.DB.batch(
    statements
  );


  await setMeta(
    env,
    "transfers_last_sync_ms",
    Date.now()
  );
}


/* ============================================================
   LIVE TRANSFER REFRESH
============================================================ */

async function ensureTransfersFresh(
  env
) {

  await ensureDatabase(
    env
  );


  const lastSync =
    Number(
      await getMeta(
        env,
        "transfers_last_sync_ms"
      ) || 0
    );


  if (
    lastSync &&
    Date.now() -
    lastSync <
    TRANSFER_CACHE_SECONDS *
    1000
  ) {

    return {

      source:
        "D1",

      refreshed:
        false,
    };
  }


  const acquired =
    await acquireLock(

      env,

      "transfer-live-sync",

      20
    );


  if (!acquired) {

    return {

      source:
        "D1-SYNC-IN-PROGRESS",

      refreshed:
        false,
    };
  }


  try {

    const lastAgain =
      Number(
        await getMeta(
          env,
          "transfers_last_sync_ms"
        ) || 0
      );


    if (
      lastAgain &&
      Date.now() -
      lastAgain <
      TRANSFER_CACHE_SECONDS *
      1000
    ) {

      return {

        source:
          "D1",

        refreshed:
          false,
      };
    }


    const transfers =
      await readTransfersGoogle(
        env
      );


    await saveTransfersToD1(
      env,
      transfers
    );


    return {

      source:
        "GOOGLE->D1",

      refreshed:
        true,

      count:
        transfers.length,
    };

  } finally {

    await releaseLock(
      env,
      "transfer-live-sync"
    );
  }
}


/* ============================================================
   MANUAL MASTER SYNC
============================================================ */

async function syncBartDatabase(
  request,
  env
) {

  if (
    !adminAuthorized(
      request,
      env
    )
  ) {

    return jsonResponse(
      {

        success:
          false,

        message:
          "Invalid database refresh password.",
      },

      401
    );
  }


  await ensureDatabase(
    env
  );


  const branches =
    await readBartMaster(
      env
    );


  const now =
    new Date()
      .toISOString();


  const statements = [

    env.DB.prepare(`
      DELETE FROM branches
      WHERE brand = 'bart'
    `),
  ];


  for (
    const branch of branches
  ) {

    statements.push(

      env.DB.prepare(`
        INSERT INTO branches (
          code,
          brand,
          name,
          sheet_id,
          password_hash,
          updated_at
        )

        VALUES (?, ?, ?, ?, ?, ?)
      `)
        .bind(

          branch.code,
          branch.brand,
          branch.name,
          branch.sheetId,
          branch.passwordHash,
          now
        )
    );
  }


  await env.DB.batch(
    statements
  );


  const transfers =
    await readTransfersGoogle(
      env
    );


  await saveTransfersToD1(
    env,
    transfers
  );


  await setMeta(
    env,
    "bart_last_sync",
    now
  );


  return jsonResponse({

    success:
      true,

    message:
      "BART database refreshed.",

    branches:
      branches.length,

    transfers:
      transfers.length,

    lastSync:
      now,
  });
}


/* ============================================================
   LOGIN
============================================================ */

async function bartLogin(
  request,
  env
) {

  await ensureDatabase(
    env
  );


  const body =
    await request.json();


  const branchCode =
    String(
      body.branchCode ||
      ""
    )
      .trim()
      .toUpperCase();


  const password =
    String(
      body.password ||
      ""
    );


  const branch =
    await getBartBranch(
      env,
      branchCode
    );


  if (!branch) {

    return jsonResponse(
      {

        success:
          false,

        message:
          "Branch not found.",
      },

      404
    );
  }


  const hash =
    await hashPassword(
      password
    );


  if (
    hash !==
    branch.password_hash
  ) {

    return jsonResponse(
      {

        success:
          false,

        message:
          "Incorrect password.",
      },

      401
    );
  }


  return jsonResponse({

    success:
      true,

    branch: {
      code: branch.code,
      name: branch.name,
    },
    staffToken: await bartItemToken(env, {role:'staff',branch:branch.code}),
  });
}


/* ============================================================
   PENDING TRANSFERS
============================================================ */

async function getPendingTransfers(
  env,
  branchCode
) {
  const branch =
    await getBartBranchGoogle(env, branchCode);

  if (!branch) {
    return {
      transfers: [],
      freshness: {
        source: 'GOOGLE',
        refreshed: true,
      },
    };
  }

  const destination =
    `${branch.code} - ${branch.name}`;

  const all =
    await readTransfersGoogle(env, false);

  const transfers = all
    .filter((transfer) =>
      String(transfer.destination || '').trim() === destination &&
      String(transfer.status || '')
        .trim()
        .toLowerCase() === 'pending'
    )
    .reverse()
    .map((transfer) => ({
      ...transfer,
      updated_at: transfer.timestamp || '',
    }));

  return {
    transfers,
    freshness: {
      source: 'GOOGLE/MEMORY',
      refreshed: true,
    },
  };
}


/* ============================================================
   TRANSFER ITEM PARSER
============================================================ */

function parseTransferItems(
  transfer
) {

  const items =
    String(
      transfer.items ||
      ""
    )
      .replace(
        /â€¢/g,
        "•"
      )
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
      transfer.quantities ||
      ""
    )
      .split("\n")
      .map(
        (value) =>
          value.trim()
      )
      .filter(Boolean);


  const cart = [];


  for (
    let i = 0;
    i <
    Math.min(
      items.length,
      quantities.length
    );
    i++
  ) {

    let item =
      items[i];


    if (
      item.includes(
        "]"
      )
    ) {

      item =
        item
          .split("]")
          .slice(1)
          .join("]")
          .trim();
    }


    item =
      item
        .split(
          " ("
        )[0]
        .trim();


    cart.push({

      item,

      qty:
        quantities[i],
    });
  }


  return cart;
}


/* ============================================================
   MODIFY STOCK
============================================================ */

async function modifyBranchStock(
  env,
  spreadsheetId,
  cart,
  mode
) {

  const rows =
    await getSheetValues(

      env,

      spreadsheetId,

      "Stocks"
    );


  const targetDate =
    getJeddahYesterdayISO();


  const headers =
    rows[0] ||
    [];


  const columnIndex =
    headers.indexOf(
      targetDate
    );


  if (
    columnIndex === -1
  ) {

    throw new Error(
      `Stock date ${targetDate} not found.`
    );
  }


  const itemRows =
    new Map();


  for (
    let i = 1;
    i < rows.length;
    i++
  ) {

    const item =
      String(
        rows[i]?.[0] ||
        ""
      ).trim();


    if (item) {

      itemRows.set(
        item,
        i
      );
    }
  }


  const updates = [];


  const letter =
    columnNumberToLetters(
      columnIndex + 1
    );


  for (
    const entry of cart
  ) {

    if (
      !itemRows.has(
        entry.item
      )
    ) {

      continue;
    }


    const rowIndex =
      itemRows.get(
        entry.item
      );


    const raw =
      rows[
        rowIndex
      ]?.[
        columnIndex
      ];


    const current =
      Number(
        String(
          raw ?? ""
        )
          .replace(
            /,/g,
            ""
          )
          .trim() ||
        0
      ) ||
      0;


    const qty =
      Number(
        entry.qty
      ) ||
      0;


    const next =
      mode ===
      "subtract"

        ? current -
          qty

        : current +
          qty;


    updates.push({

      range:
        `Stocks!${letter}${rowIndex + 1}`,

      values:
        [[next]],
    });
  }


  if (!updates.length) {

    throw new Error(
      "Transfer items not found."
    );
  }


  await batchWriteSheet(

    env,

    spreadsheetId,

    updates
  );
}


/* ============================================================
   FIND TRANSFER ROW
============================================================ */

async function findTransferRow(
  env,
  transferId
) {

  const rows =
    await getSheetValues(

      env,

      env.MASTER_SHEET_ID,

      "Transfers!A:Z"
    );


  const headers =
    (
      rows[0] ||
      []
    ).map(
      normalizeHeader
    );


  const idIndex =
    headers.indexOf(
      "id"
    );


  const statusIndex =
    headers.indexOf(
      "status"
    );


  for (
    let i = 1;
    i < rows.length;
    i++
  ) {

    if (
      String(
        rows[i]?.[
          idIndex
        ] ||
        ""
      ).trim() ===
      transferId
    ) {

      return {

        row:
          i + 1,

        statusColumn:
          statusIndex + 1,
      };
    }
  }


  return null;
}


/* ============================================================
   TRANSFER STATUS WRITE
============================================================ */

async function updateTransferStatus(
  env,
  transferId,
  status
) {

  const location =
    await findTransferRow(
      env,
      transferId
    );


  if (!location) {

    throw new Error(
      "Transfer not found."
    );
  }


  const letter =
    columnNumberToLetters(
      location.statusColumn
    );


  await batchWriteSheet(

    env,

    env.MASTER_SHEET_ID,

    [
      {

        range:
          `Transfers!${letter}${location.row}`,

        values:
          [[status]],
      },
    ]
  );
}


/* ============================================================
   ACCEPT / REJECT
============================================================ */

async function respondTransfer(
  request,
  env
) {
  const body = await request.json();

  const transferId = String(
    body.transferId || ''
  ).trim();

  const action = String(
    body.action || ''
  )
    .trim()
    .toLowerCase();

  if (!['accept', 'reject'].includes(action)) {
    return jsonResponse({
      success: false,
      message: 'Invalid transfer action.',
    }, 400);
  }

  // Force a live Google read for a state-changing action.
  const transfers =
    await readTransfersGoogle(env, true);

  const transfer = transfers.find(
    (item) => String(item.id || '').trim() === transferId
  );

  if (!transfer) {
    return jsonResponse({
      success: false,
      message: 'Transfer not found.',
    }, 404);
  }

  if (
    String(transfer.status || '')
      .trim()
      .toLowerCase() !== 'pending'
  ) {
    return jsonResponse({
      success: false,
      message: 'Transfer already processed.',
    }, 409);
  }

  const status =
    action === 'accept'
      ? 'Accepted'
      : 'Rejected';

  await updateTransferStatus(
    env,
    transferId,
    status
  );

  smartCacheDelete('transfers:all');

  if (action === 'reject') {
    const cart = parseTransferItems(transfer);

    const originCode = transfer.origin
      .split(' - ')[0]
      .trim()
      .toUpperCase();

    const destinationCode = transfer.destination
      .split(' - ')[0]
      .trim()
      .toUpperCase();

    const [origin, destination] =
      await Promise.all([
        getBartBranchGoogle(env, originCode),
        getBartBranchGoogle(env, destinationCode),
      ]);

    if (!origin?.sheet_id || !destination?.sheet_id) {
      throw new Error(
        'Origin or destination SheetID missing.'
      );
    }

    await modifyBranchStock(
      env,
      origin.sheet_id,
      cart,
      'add'
    );

    await modifyBranchStock(
      env,
      destination.sheet_id,
      cart,
      'subtract'
    );

    invalidateBartStockMemory([
      originCode,
      destinationCode,
    ]);
  }

  return jsonResponse({
    success: true,
    source: 'GOOGLE',
    status,
    message:
      action === 'accept'
        ? 'Transfer accepted successfully.'
        : 'Transfer rejected and stock reversal completed.',
  });
}


/* ============================================================
   STOCK VIEW
============================================================ */

function parseStockViewData(
  rows
) {

  const headers =
    rows[0] ||
    [];


  const columns =
    headers.slice(1);


  const daily = [];

  const weekly = [];


  let section =
    null;


  for (
    const row of rows
  ) {

    const text =
      (row || [])
        .join(" ")
        .trim()
        .toLowerCase();


    if (
      text.includes(
        "daily item"
      )
    ) {

      section =
        "daily";

      continue;
    }


    if (
      text.includes(
        "weekly item"
      )
    ) {

      section =
        "weekly";

      continue;
    }


    if (
      !section ||
      !row?.[0]
    ) {

      continue;
    }


    const item =
      String(
        row[0]
      ).trim();


    const values =
      row.slice(1);


    while (
      values.length <
      columns.length
    ) {

      values.push("");
    }


    const object = {
      Item:
        item,
    };


    let total = 0;


    columns.forEach(
      (
        column,
        index
      ) => {

        if (
          index < 2
        ) {

          object[
            column
          ] =
            values[index] ??
            "";

        } else {

          const num =
            Number(
              values[index] ||
              0
            );


          const safe =
            Number.isFinite(
              num
            )

              ? num

              : 0;


          object[
            column
          ] =
            safe;


          total +=
            safe;
        }
      }
    );


    object.Total =
      total;


    if (
      section ===
      "daily"
    ) {

      daily.push(
        object
      );

    } else {

      weekly.push(
        object
      );
    }
  }


  return {daily,weekly,bakery:[...daily,...weekly].filter(r=>BAKERY_SKUS.has(String(Object.entries(r).find(([k])=>k.trim().toUpperCase()==="SKU")?.[1]||"").trim()))};
}


async function getStockView(
  env,
  branchCode,
  force = false
) {
  const branch =
    await getBartBranchGoogle(env, branchCode);

  if (!branch?.sheet_id) {
    throw new Error('Branch SheetID missing.');
  }

  const cacheKey = `stock-view:${branch.code}`;

  const result = await smartCached(
    cacheKey,
    SMART_TTL.STOCK_VIEW,
    force,
    async () => {
      const stock = await getBartStockSheetSmart(
        env,
        branch,
        force
      );
      return parseStockViewData(stock.rows);
    }
  );

  return {
    source: result.source,
    syncedAt: Math.floor(Date.now() / 1000),
    data: result.value,
  };
}


/* ============================================================
   STOCK STRUCTURE
============================================================ */

function findSectionIndex(
  values,
  name
) {

  const target =
    name
      .trim()
      .toUpperCase();


  for (
    let i = 0;
    i < values.length;
    i++
  ) {

    if (
      String(
        values[i] ||
        ""
      )
        .trim()
        .toUpperCase() ===
      target
    ) {

      return i;
    }
  }


  return null;
}


function buildStockRecordData(
  sheet
) {

  const columnA =
    sheet.map(
      (row) =>
        String(
          row?.[0] ||
          ""
        ).trim()
    );


  const dailyStart =
    findSectionIndex(
      columnA,
      "DAILY ITEM"
    );


  const weeklyStart =
    findSectionIndex(
      columnA,
      "WEEKLY ITEM"
    );


  if (
    dailyStart === null ||
    weeklyStart === null
  ) {

    throw new Error(
      "Daily or Weekly section missing."
    );
  }


  function sectionItems(
    mode
  ) {

    const items = [];


    const start =
      mode ===
      "daily"

        ? dailyStart + 1

        : weeklyStart + 1;


    const end =
      mode ===
      "daily"

        ? weeklyStart

        : sheet.length;


    for (
      let i = start;
      i < end;
      i++
    ) {

      const row =
        sheet[i] ||
        [];


      const name =
        String(
          row[0] ||
          ""
        ).trim();


      if (!name) {

        continue;
      }


      items.push({

        name,

        sku:
          String(
            row[1] ||
            ""
          ).trim(),

        uom:
          String(
            row[2] ||
            ""
          ).trim(),

        row:
          i + 1,
      });
    }


    return items;
  }


  const bakery = [];


  for (
    let i = 1;
    i < sheet.length;
    i++
  ) {

    const row =
      sheet[i] ||
      [];


    const sku =
      String(
        row[1] ||
        ""
      ).trim();


    if (
      BAKERY_SKUS.has(
        sku
      )
    ) {

      bakery.push({

        name:
          String(
            row[0] ||
            ""
          ).trim(),

        sku,

        uom:
          String(
            row[2] ||
            ""
          ).trim(),

        row:
          i + 1,
      });
    }
  }


  return {

    daily:
      sectionItems(
        "daily"
      ),

    weekly:
      sectionItems(
        "weekly"
      ),

    bakery,

    dailyStart,

    weeklyStart,
  };
}


/* ============================================================
   STOCK RECORD STRUCTURE CACHE
============================================================ */

async function loadStockRecordStructure(
  env,
  branchCode,
  force = false
) {
  const branch =
    await getBartBranchGoogle(env, branchCode);

  if (!branch?.sheet_id) {
    throw new Error('Branch SheetID missing.');
  }

  const result = await getBartStockSheetSmart(
    env,
    branch,
    force
  );

  return {
    branch,
    source: result.source,
    sheetData: result.rows,
  };
}


/* ============================================================
   DUPLICATE CHECK
============================================================ */

function stockAlreadySubmitted(
  sheet,
  structure,
  mode,
  date
) {

  if (
    mode ===
    "bakery"
  ) {

    return false;
  }


  const headers =
    sheet[0] ||
    [];


  const column =
    headers.indexOf(
      date
    );


  if (
    column === -1
  ) {

    return false;
  }


  const start =
    mode ===
    "daily"

      ? structure.dailyStart +
        1

      : structure.weeklyStart +
        1;


  const end =
    mode ===
    "daily"

      ? structure.weeklyStart

      : sheet.length;


  for (
    let row = start;
    row < end;
    row++
  ) {

    if (
      String(
        sheet[row]?.[
          column
        ] ||
        ""
      ).trim()
    ) {

      return true;
    }
  }


  return false;
}


/* ============================================================
   STOCK RECORD INIT
============================================================ */

async function stockRecordInit(
  env,
  branchCode,
  date
) {
  const cacheKey =
    `stock-record:${branchCode}:${date}`;

  const result = await smartCached(
    cacheKey,
    SMART_TTL.STOCK_RECORD,
    false,
    async () => {
      const loaded =
        await loadStockRecordStructure(
          env,
          branchCode,
          false
        );

      const structure =
        buildStockRecordData(
          loaded.sheetData
        );

      return {
        success: true,
        source: loaded.source,
        branch: {
          code: loaded.branch.code,
          name: loaded.branch.name,
        },
        date,
        duplicate: {
          daily: stockAlreadySubmitted(
            loaded.sheetData,
            structure,
            'daily',
            date
          ),
          weekly: stockAlreadySubmitted(
            loaded.sheetData,
            structure,
            'weekly',
            date
          ),
          bakery: false,
        },
        items: {
          daily: structure.daily,
          weekly: structure.weekly,
          bakery: structure.bakery,
        },
        // Server D1 drafts intentionally disabled.
        drafts: {},
      };
    }
  );

  return result.value;
}


/* ============================================================
   DRAFT
============================================================ */

function makeStockDraftKey(
  branch,
  date,
  mode
) {

  return (
    `${branch}_` +
    `${date}_` +
    `${mode}`
  );
}


async function saveStockDraft(
  env,
  body
) {
  // D1 draft writes are intentionally disabled to protect quota.
  // Frontend remains compatible because this endpoint still succeeds.
  return {
    success: true,
    source: 'NO-D1',
    storage: 'DISABLED',
  };
}


async function deleteStockDraft(
  env,
  branch,
  date,
  mode
) {
  return {
    success: true,
    source: 'NO-D1',
  };
}


/* ============================================================
   STOCK RECORD SUBMIT
============================================================ */

async function submitStockRecord(
  env,
  body
) {
  const branchCode = String(
    body.branchCode || ''
  )
    .trim()
    .toUpperCase();

  const date = String(body.date || '');
  const mode = String(body.mode || '')
    .trim()
    .toLowerCase();
  const values = body.values || {};

  const branch =
    await getBartBranchGoogle(env, branchCode);

  if (!branch?.sheet_id) {
    return {
      success: false,
      message: 'Branch or SheetID not found.',
    };
  }

  // Force live Google data before a real submission.
  const sheet = await getSheetValues(
    env,
    branch.sheet_id,
    'Stocks'
  );

  const structure =
    buildStockRecordData(sheet);

  if (
    stockAlreadySubmitted(
      sheet,
      structure,
      mode,
      date
    )
  ) {
    return {
      success: false,
      duplicate: true,
      message:
        'Data for this date has already been submitted.',
    };
  }

  const items = structure[mode] || [];
  const missing = [];

  for (const item of items) {
    if (
      !String(values[item.name] ?? '').trim()
    ) {
      missing.push(item.name);
    }
  }

  if (missing.length) {
    return {
      success: false,
      validation: true,
      type: 'missing',
      items: missing,
      message: 'Some quantities are empty.',
    };
  }

  const headers = sheet[0] || [];
  let dateIndex = headers.indexOf(date);
  const updates = [];

  if (dateIndex === -1) {
    dateIndex = stockDateColumn(sheet, date);
    const headerLetter =
      columnNumberToLetters(dateIndex + 1);

    updates.push({
      range: `Stocks!${headerLetter}1`,
      values: [[date]],
    });
  }

  const letter =
    columnNumberToLetters(dateIndex + 1);

  const itemRows = new Map();
  sheet.forEach((row, index) => {
    const name = String(row?.[0] || '').trim();
    if (name) itemRows.set(name, index + 1);
  });

  for (const item of items) {
    const row = itemRows.get(item.name);
    if (!row) continue;

    updates.push({
      range: `Stocks!${letter}${row}`,
      values: [[String(values[item.name]).trim()]],
    });
  }

  await writeStockWithGrowth(
    () => batchWriteSheet(env, branch.sheet_id, updates),
    async (url, payload) => {
      const response = await googleRequest(env, token => fetch(url, {
        method: payload ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      }));
      const result = await response.json();
      if (!response.ok) throw Error(result?.error?.message || 'Stock column expansion failed.');
      return result;
    }, branch.sheet_id, 'Stocks', dateIndex
  );

  invalidateBartStockMemory([branchCode]);

  return {
    success: true,
    source: 'GOOGLE',
    transactionId: crypto
      .randomUUID()
      .replace(/-/g, '')
      .slice(0, 8)
      .toUpperCase(),
    submissionTime: new Date().toISOString(),
    mode,
    date,
  };
}


/* ============================================================
   STOCK TRANSFER INIT
============================================================ */

function buildTransferItemsFromSheet(
  rows
) {

  const structure =
    buildStockRecordData(
      rows
    );


  const targetDate =
    getJeddahYesterdayISO();


  const headers =
    rows[0] ||
    [];


  const dateIndex =
    headers.indexOf(
      targetDate
    );


  function prepare(
    items
  ) {

    return items.map(
      (item) => {

        const raw =
          dateIndex >= 0
            ? rows[
                item.row -
                1
              ]?.[
                dateIndex
              ]

            : 0;


        const available =
          Number(
            String(
              raw ?? ""
            )
              .replace(
                /,/g,
                ""
              )
              .trim() ||
            0
          ) ||
          0;


        return {

          name:
            item.name,

          sku:
            item.sku,

          uom:
            item.uom,

          available,
        };
      }
    );
  }


  return {

    targetDate,

    dateAvailable:
      dateIndex !== -1,

    daily:
      prepare(
        structure.daily
      ),

    weekly:
      prepare(
        structure.weekly
      ),
  };
}


async function stockTransferInit(
  env,
  branchCode
) {
  const cleanCode = String(branchCode || '')
    .trim()
    .toUpperCase();

  const cacheKey = `transfer-init:${cleanCode}`;

  const result = await smartCached(
    cacheKey,
    SMART_TTL.TRANSFER_INIT,
    false,
    async () => {
      const origin =
        await getBartBranchGoogle(env, cleanCode);

      if (!origin?.sheet_id) {
        throw new Error(
          'Origin branch or SheetID not found.'
        );
      }

      const loaded = await getBartStockSheetSmart(
        env,
        origin,
        false
      );

      const stock =
        buildTransferItemsFromSheet(loaded.rows);

      const branchRows =
        await readBartMaster(env, false);

      const destinations = branchRows
        .filter((branch) => branch.code !== origin.code)
        .map((branch) => ({
          code: branch.code,
          name: branch.name,
          label: `${branch.code} - ${branch.name}`,
        }));

      return {
        success: true,
        source: loaded.source,
        origin: {
          code: origin.code,
          name: origin.name,
          label: `${origin.code} - ${origin.name}`,
        },
        targetDate: stock.targetDate,
        dateAvailable: stock.dateAvailable,
        items: {
          daily: stock.daily,
          weekly: stock.weekly,
        },
        destinations,
      };
    }
  );

  return result.value;
}


/* ============================================================
   CART NORMALIZER
============================================================ */

function normalizeTransferCart(
  rawCart
) {

  const merged =
    new Map();


  for (
    const raw of
    Array.isArray(
      rawCart
    )
      ? rawCart
      : []
  ) {

    const item =
      String(
        raw.item ||
        ""
      ).trim();


    const qty =
      Math.trunc(
        Number(
          raw.qty
        )
      );


    if (
      !item ||
      !Number.isFinite(
        qty
      ) ||
      qty < 1
    ) {

      continue;
    }


    if (
      merged.has(
        item
      )
    ) {

      merged.get(
        item
      ).qty +=
        qty;

    } else {

      merged.set(
        item,
        {

          item,

          sku:
            String(
              raw.sku ||
              ""
            ),

          uom:
            String(
              raw.uom ||
              ""
            ),

          qty,
        }
      );
    }
  }


  return Array.from(
    merged.values()
  );
}


/* ============================================================
   MOVEMENT PLAN
============================================================ */

function buildStockMovementPlan(
  rows,
  cart,
  mode
) {

  const targetDate =
    getJeddahYesterdayISO();


  const headers =
    rows[0] ||
    [];


  const columnIndex =
    headers.indexOf(
      targetDate
    );


  if (
    columnIndex === -1
  ) {

    throw new Error(
      `Column for ${targetDate} not found.`
    );
  }


  const itemRows =
    new Map();


  for (
    let i = 1;
    i < rows.length;
    i++
  ) {

    const item =
      String(
        rows[i]?.[0] ||
        ""
      ).trim();


    if (item) {

      itemRows.set(
        item,
        i
      );
    }
  }


  const shortages = [];

  const missing = [];

  const updates = [];

  const rollback = [];


  const letter =
    columnNumberToLetters(
      columnIndex + 1
    );


  for (
    const entry of cart
  ) {

    if (
      !itemRows.has(
        entry.item
      )
    ) {

      missing.push(
        entry.item
      );

      continue;
    }


    const rowIndex =
      itemRows.get(
        entry.item
      );


    const raw =
      rows[
        rowIndex
      ]?.[
        columnIndex
      ];


    const current =
      Number(
        String(
          raw ?? ""
        )
          .replace(
            /,/g,
            ""
          )
          .trim() ||
        0
      ) ||
      0;


    if (
      mode ===
      "subtract" &&
      current <
      entry.qty
    ) {

      shortages.push({

        item:
          entry.item,

        have:
          current,

        need:
          entry.qty,
      });


      continue;
    }


    const next =
      mode ===
      "subtract"

        ? current -
          entry.qty

        : current +
          entry.qty;


    const range =
      `Stocks!${letter}${rowIndex + 1}`;


    updates.push({

      range,

      values:
        [[next]],
    });


    rollback.push({

      range,

      values:
        [[current]],
    });
  }


  return {

    targetDate,

    updates,

    rollback,

    shortages,

    missing,
  };
}


/* ============================================================
   TRANSFER ID
============================================================ */

function generateTransferId() {

  const now =
    getJeddahNow();


  const date =

    `${now.getFullYear()}` +

    `${String(
      now.getMonth() + 1
    ).padStart(2, "0")}` +

    `${String(
      now.getDate()
    ).padStart(2, "0")}`;


  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";


  let suffix = "";


  for (
    let i = 0;
    i < 4;
    i++
  ) {

    suffix +=
      chars[
        Math.floor(
          Math.random() *
          chars.length
        )
      ];
  }


  return (
    `TR-${date}-${suffix}`
  );
}


/* ============================================================
   CREATE TRANSFER
============================================================ */

async function createStockTransfer(
  env,
  body
) {
  const originCode = String(
    body.originBranch || ''
  )
    .trim()
    .toUpperCase();

  const destinationCode = String(
    body.destinationBranch || ''
  )
    .trim()
    .toUpperCase();

  const reason = String(body.reason || '');
  const cart = normalizeTransferCart(body.cart);

  if (!originCode || !destinationCode) {
    return {
      success: false,
      message: 'Origin and destination are required.',
    };
  }

  if (originCode === destinationCode) {
    return {
      success: false,
      message:
        'Origin and destination cannot be the same branch.',
    };
  }

  if (!cart.length) {
    return {
      success: false,
      message: 'Transfer cart is empty.',
    };
  }

  const [origin, destination] =
    await Promise.all([
      getBartBranchGoogle(env, originCode),
      getBartBranchGoogle(env, destinationCode),
    ]);

  if (!origin?.sheet_id || !destination?.sheet_id) {
    return {
      success: false,
      message:
        'Origin or destination SheetID missing.',
    };
  }

  // Always use fresh Google reads before changing stock.
  const [originRows, destinationRows] =
    await Promise.all([
      getSheetValues(
        env,
        origin.sheet_id,
        'Stocks'
      ),
      getSheetValues(
        env,
        destination.sheet_id,
        'Stocks'
      ),
    ]);

  const originPlan = buildStockMovementPlan(
    originRows,
    cart,
    'subtract'
  );

  const destinationPlan = buildStockMovementPlan(
    destinationRows,
    cart,
    'add'
  );

  if (originPlan.shortages.length) {
    return {
      success: false,
      insufficient: true,
      items: originPlan.shortages,
      message: 'Insufficient stock.',
    };
  }

  if (
    originPlan.missing.length ||
    destinationPlan.missing.length
  ) {
    return {
      success: false,
      missingItems: true,
      originMissing: originPlan.missing,
      destinationMissing: destinationPlan.missing,
      message: 'Some stock items are missing.',
    };
  }

  const transferId = generateTransferId();
  const timestamp = formatJeddahTimestamp();
  const originLabel =
    `${origin.code} - ${origin.name}`;
  const destinationLabel =
    `${destination.code} - ${destination.name}`;

  let originWritten = false;
  let destinationWritten = false;

  try {
    await batchWriteSheet(
      env,
      origin.sheet_id,
      originPlan.updates
    );
    originWritten = true;

    await batchWriteSheet(
      env,
      destination.sheet_id,
      destinationPlan.updates
    );
    destinationWritten = true;

    const itemsText = cart
      .map(
        (entry) =>
          `• [${entry.sku}] ${entry.item} ` +
          `(${entry.qty} ${entry.uom})`
      )
      .join('\n');

    const quantitiesText = cart
      .map((entry) => String(entry.qty))
      .join('\n');

    // Google Sheets is the only transfer database.
    await appendSheetRow(
      env,
      env.MASTER_SHEET_ID,
      'Transfers!A:H',
      [
        transferId,
        originLabel,
        destinationLabel,
        itemsText,
        quantitiesText,
        reason,
        'Pending',
        timestamp,
      ]
    );

    smartCacheDelete('transfers:all');
    invalidateBartStockMemory([
      originCode,
      destinationCode,
    ]);

    return {
      success: true,
      source: 'GOOGLE',
      transferId,
      origin: originLabel,
      destination: destinationLabel,
      timestamp,
      targetDate: originPlan.targetDate,
      items: cart,
      message: 'Transfer completed successfully.',
    };
  } catch (error) {
    console.error('TRANSFER FAILURE:', error);

    if (destinationWritten) {
      try {
        await batchWriteSheet(
          env,
          destination.sheet_id,
          destinationPlan.rollback
        );
      } catch (rollbackError) {
        console.error(
          'Destination rollback failed:',
          rollbackError
        );
      }
    }

    if (originWritten) {
      try {
        await batchWriteSheet(
          env,
          origin.sheet_id,
          originPlan.rollback
        );
      } catch (rollbackError) {
        console.error(
          'Origin rollback failed:',
          rollbackError
        );
      }
    }

    invalidateBartStockMemory([
      originCode,
      destinationCode,
    ]);

    return {
      success: false,
      message:
        `Transfer failed: ${error?.message || 'Unknown error'}`,
    };
  }
}


/* ============================================================
   TRANSFER HISTORY
============================================================ */

async function getTransferHistory(
  env,
  branchCode,
  limit = 3,
  offset = 0
) {
  const branch =
    await getBartBranchGoogle(env, branchCode);

  if (!branch) {
    return {
      success: true,
      source: 'GOOGLE/MEMORY',
      total: 0,
      transfers: [],
    };
  }

  const label =
    `${branch.code} - ${branch.name}`;

  const all =
    await readTransfersGoogle(env, false);

  const filtered = all
    .filter(
      (transfer) =>
        transfer.origin === label ||
        transfer.destination === label
    )
    .reverse();

  return {
    success: true,
    source: 'GOOGLE/MEMORY',
    total: filtered.length,
    transfers: filtered
      .slice(offset, offset + limit)
      .map((transfer) => ({
        ...transfer,
        updated_at: transfer.timestamp || '',
      })),
  };
}


/* ============================================================
   BART STAFF SCHEDULE MODULE V8
   Add these functions ABOVE export default in worker/index.js
============================================================ */

const STAFF_SCHEDULE_FALLBACK_ID =
  "1UtHUn7miqYzaP-NnrwMR_5wnSgLnaYPRQX2c4I7_9B0";

const STAFF_SCHEDULE_TAB =
  "StaffSchedule";

const STAFF_SCHEDULE_CACHE_SECONDS =
  300;

const STAFF_SCHEDULE_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const STAFF_ROLE_OPTIONS = [
  "Team-Member",
  "Acting_Team_Leader",
  "Team_Leader",
  "Acting_Supervisor",
  "Supervisor",
  "Branch_Manager",
];

function getStaffScheduleSheetId(env) {
  return (
    env.STAFF_SCHEDULE_SHEET_ID ||
    STAFF_SCHEDULE_FALLBACK_ID
  );
}

function parseScheduleDate(isoDate) {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})$/.exec(
      String(isoDate || "")
    );

  if (!match) {
    throw new Error(
      "Invalid date. Expected YYYY-MM-DD."
    );
  }

  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3])
  );
}

function formatScheduleISO(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function scheduleWeekMeta(isoDate) {
  const selected =
    parseScheduleDate(isoDate);

  const weekStart =
    new Date(selected);

  weekStart.setDate(
    selected.getDate() -
    selected.getDay()
  );

  const dayLabels = {};

  STAFF_SCHEDULE_DAYS.forEach((day, index) => {
    const date = new Date(weekStart);
    date.setDate(
      weekStart.getDate() + index
    );

    dayLabels[day] =
      `${day} (${date.toLocaleDateString(
        "en-GB",
        {
          day: "2-digit",
          month: "short",
        }
      )})`;
  });

  const comparison =
    new Date(2026, 5, 1);

  const weekDiff =
    Math.floor(
      (weekStart - comparison) /
      (7 * 24 * 60 * 60 * 1000)
    );

  return {
    weekStartISO:
      formatScheduleISO(weekStart),

    weekStartDisplay:
      weekStart.toLocaleDateString(
        "en-GB",
        {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }
      ),

    dayLabels,

    otHeader:
      weekDiff === 0
        ? "Over-Time"
        : `Over-Time ${weekDiff}`,
  };
}

function findEmployeeIdColumn(headers) {
  const normalized =
    headers.map(normalizeHeader);

  const candidates = [
    "employeeid",
    "staffid",
    "empid",
    "id",
  ];

  for (const name of candidates) {
    const index =
      normalized.indexOf(name);

    if (index !== -1) {
      return index;
    }
  }

  return -1;
}

function scheduleShiftOT(value) {
  const match =
    /\(OT\s+(\d+(?:\.\d+)?)\s*h\)/i.exec(
      String(value || "")
    );

  return match
    ? Number(match[1]) || 0
    : 0;
}

function scheduleEmployeeOT(shifts) {
  return STAFF_SCHEDULE_DAYS.reduce(
    (total, day) =>
      total +
      scheduleShiftOT(
        shifts?.[day]
      ),
    0
  );
}

async function readStaffScheduleSheet(
  env,
  force = false
) {
  const result = await smartCached(
    'schedule:sheet',
    SMART_TTL.SCHEDULE_SHEET,
    force,
    () =>
      getSheetValues(
        env,
        getStaffScheduleSheetId(env),
        `${STAFF_SCHEDULE_TAB}!A:ZZ`
      )
  );

  return result.value;
}

function scheduleCacheKey(
  branchCode,
  weekStartISO
) {
  return `${branchCode}|${weekStartISO}`;
}

async function invalidateStaffScheduleCache(
  env,
  branchCodes = []
) {
  smartCacheDelete('schedule:sheet');

  for (
    const branchCode of
    Array.from(
      new Set(
        branchCodes
          .filter(Boolean)
          .map((code) =>
            String(code)
              .trim()
              .toUpperCase()
          )
      )
    )
  ) {
    smartCacheDeletePrefix(
      `schedule-view:${branchCode}:`
    );
  }
}

function parseStaffScheduleRows(
  rows,
  branchCode,
  selectedDate
) {
  if (!rows?.length) {
    throw new Error(
      "StaffSchedule sheet is empty."
    );
  }

  const headers = rows[0] || [];
  const normalized =
    headers.map(normalizeHeader);

  const branchIndex =
    normalized.indexOf("branch");
  const nameIndex =
    normalized.indexOf("name");
  const roleIndex =
    normalized.indexOf("role");
  const employeeIdIndex =
    findEmployeeIdColumn(headers);

  if (
    branchIndex < 0 ||
    nameIndex < 0 ||
    roleIndex < 0
  ) {
    throw new Error(
      "StaffSchedule requires Branch, Name and Role columns."
    );
  }

  const week =
    scheduleWeekMeta(selectedDate);

  const dayIndexes =
    Object.fromEntries(
      STAFF_SCHEDULE_DAYS.map((day) => [
        day,
        headers.indexOf(
          week.dayLabels[day]
        ),
      ])
    );

  const overtimeIndex =
    headers.indexOf(
      week.otHeader
    );

  let submitted = false;
  const employees = [];

  for (
    let index = 1;
    index < rows.length;
    index++
  ) {
    const row =
      rows[index] || [];

const rowBranch =
  String(
    row[branchIndex] || ""
  )
    .trim()
    .toUpperCase();

const cleanBranchCode =
  String(
    branchCode || ""
  )
    .trim()
    .toUpperCase();

/*
  Accept:
  B001
  B001 - MOHAMMADIYAH
  B001 MOHAMMADIYAH
  B001-MOHAMMADIYAH
*/
const branchMatches =
  rowBranch === cleanBranchCode ||
  rowBranch.startsWith(
    `${cleanBranchCode} `
  ) ||
  rowBranch.startsWith(
    `${cleanBranchCode}-`
  ) ||
  rowBranch.startsWith(
    `${cleanBranchCode} -`
  );

if (!branchMatches) {
  continue;
}

    const name =
      String(
        row[nameIndex] || ""
      ).trim();

    if (!name) {
      continue;
    }

    const shifts = {};

    for (
      const day of
      STAFF_SCHEDULE_DAYS
    ) {
      const column =
        dayIndexes[day];

      const value =
        column >= 0
          ? String(
              row[column] || ""
            )
          : "";

      shifts[day] = value;

      if (value.trim()) {
        submitted = true;
      }
    }

    employees.push({
      rowNumber:
        index + 1,

      employeeId:
        employeeIdIndex >= 0
          ? String(
              row[employeeIdIndex] || ""
            ).trim()
          : "",

      name,

      role:
        String(
          row[roleIndex] || ""
        ).trim(),

      shifts,

      overtime:
        overtimeIndex >= 0
          ? String(
              row[overtimeIndex] || ""
            ).trim()
          : `${scheduleEmployeeOT(
              shifts
            )} hrs`,
    });
  }

  return {
    week,
    headers,
    employees,
    submitted,
  };
}

async function getStaffScheduleInit(
  env,
  branchCode,
  selectedDate,
  force = false
) {
  const branch =
    await getBartBranchGoogle(env, branchCode);

  if (!branch) {
    throw new Error('Branch not found.');
  }

  const week = scheduleWeekMeta(selectedDate);
  const cacheKey =
    `schedule-view:${branchCode}:${week.weekStartISO}`;

  const result = await smartCached(
    cacheKey,
    SMART_TTL.SCHEDULE_VIEW,
    force,
    async () => {
      const rows =
        await readStaffScheduleSheet(env, force);

      const parsed = parseStaffScheduleRows(
        rows,
        branchCode,
        selectedDate
      );

      const branches =
        await readBartMaster(env, false);

      return {
        ...parsed,
        roles: STAFF_ROLE_OPTIONS,
        destinations: branches
          .filter((item) => item.code !== branchCode)
          .map((item) => ({
            code: item.code,
            name: item.name,
            label: `${item.code} - ${item.name}`,
          })),
      };
    }
  );

  return {
    success: true,
    source: result.source,
    branch: {
      code: branch.code,
      name: branch.name,
    },
    ...result.value,
  };
}

async function ensureStaffScheduleHeaders(
  env,
  rows,
  week
) {
  const headers =
    [...(rows[0] || [])];

  const updates = [];

  for (
    const day of
    STAFF_SCHEDULE_DAYS
  ) {
    const header =
      week.dayLabels[day];

    if (
      !headers.includes(header)
    ) {
      const column =
        headers.length + 1;

      updates.push({
        range:
          `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
            column
          )}1`,

        values:
          [[header]],
      });

      headers.push(header);
    }
  }

  if (
    !headers.includes(
      week.otHeader
    )
  ) {
    const column =
      headers.length + 1;

    updates.push({
      range:
        `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
          column
        )}1`,

      values:
        [[week.otHeader]],
    });

    headers.push(
      week.otHeader
    );
  }

  if (updates.length) {
    await batchWriteSheet(
      env,
      getStaffScheduleSheetId(env),
      updates
    );
  }

  return headers;
}

async function submitStaffSchedule(
  env,
  body
) {
  const branchCode =
    String(
      body.branchCode || ""
    )
      .trim()
      .toUpperCase();

  const selectedDate =
    String(
      body.selectedDate || ""
    ).trim();

  const employees =
    Array.isArray(
      body.employees
    )
      ? body.employees
      : [];

  if (
    !branchCode ||
    !selectedDate ||
    !employees.length
  ) {
    return {
      success: false,
      message:
        "Branch, date and employees are required.",
    };
  }

  const rows =
    await readStaffScheduleSheet(env, true);

  const current =
    parseStaffScheduleRows(
      rows,
      branchCode,
      selectedDate
    );

  if (current.submitted) {
    return {
      success: false,
      duplicate: true,
      message:
        "This week's schedule has already been submitted for this branch.",
    };
  }

  const week =
    scheduleWeekMeta(
      selectedDate
    );

  const headers =
    await ensureStaffScheduleHeaders(
      env,
      rows,
      week
    );

  const normalized =
    headers.map(normalizeHeader);

  const branchIndex =
    normalized.indexOf("branch");
  const nameIndex =
    normalized.indexOf("name");
  const roleIndex =
    normalized.indexOf("role");

  if (
    branchIndex < 0 ||
    nameIndex < 0 ||
    roleIndex < 0
  ) {
    throw new Error(
      "StaffSchedule requires Branch, Name and Role."
    );
  }

  const employeeIdIndex =
    findEmployeeIdColumn(
      headers
    );

  const sheetRows =
    rows.slice(1);

  const updates = [];

  for (
    const employee of employees
  ) {
    const name =
      String(
        employee.name || ""
      ).trim();

    if (!name) {
      continue;
    }

    let rowNumber = null;

    for (
      let index = 0;
      index < sheetRows.length;
      index++
    ) {
      const row =
        sheetRows[index] || [];

      const branchMatches =
        String(
          row[branchIndex] || ""
        )
          .trim()
          .toUpperCase() ===
        branchCode;

      const idMatches =
        employeeIdIndex >= 0 &&
        employee.employeeId &&
        String(
          row[employeeIdIndex] || ""
        ).trim() ===
        String(
          employee.employeeId
        ).trim();

      const nameMatches =
        String(
          row[nameIndex] || ""
        ).trim() ===
        name;

      if (
        branchMatches &&
        (
          idMatches ||
          nameMatches
        )
      ) {
        rowNumber =
          index + 2;
        break;
      }
    }

    if (!rowNumber) {
      rowNumber =
        sheetRows.length + 2;

      sheetRows.push([]);

      updates.push(
        {
          range:
            `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
              branchIndex + 1
            )}${rowNumber}`,
          values:
            [[branchCode]],
        },
        {
          range:
            `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
              nameIndex + 1
            )}${rowNumber}`,
          values:
            [[name]],
        },
        {
          range:
            `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
              roleIndex + 1
            )}${rowNumber}`,
          values:
            [[employee.role || ""]],
        }
      );

      if (
        employeeIdIndex >= 0 &&
        employee.employeeId
      ) {
        updates.push({
          range:
            `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
              employeeIdIndex + 1
            )}${rowNumber}`,
          values:
            [[employee.employeeId]],
        });
      }
    } else {
      updates.push({
        range:
          `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
            roleIndex + 1
          )}${rowNumber}`,
        values:
          [[employee.role || ""]],
      });
    }

    for (
      const day of
      STAFF_SCHEDULE_DAYS
    ) {
      const columnIndex =
        headers.indexOf(
          week.dayLabels[day]
        );

      if (
        columnIndex < 0
      ) {
        continue;
      }

      updates.push({
        range:
          `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
            columnIndex + 1
          )}${rowNumber}`,

        values:
          [[
            String(
              employee.shifts?.[day] ||
              ""
            ),
          ]],
      });
    }

    const otIndex =
      headers.indexOf(
        week.otHeader
      );

    if (
      otIndex >= 0
    ) {
      const total =
        scheduleEmployeeOT(
          employee.shifts || {}
        );

      updates.push({
        range:
          `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
            otIndex + 1
          )}${rowNumber}`,

        values:
          [[
            total > 0
              ? `${total} hrs`
              : "0 hrs",
          ]],
      });
    }
  }

  if (!updates.length) {
    return {
      success: false,
      message:
        "No schedule values to submit.",
    };
  }

  await batchWriteSheet(
    env,
    getStaffScheduleSheetId(env),
    updates
  );

  await invalidateStaffScheduleCache(
    env,
    [branchCode]
  );

  return {
    success: true,
    weekStart:
      week.weekStartISO,
    weekStartDisplay:
      week.weekStartDisplay,
    employees:
      employees.length,
    submittedAt:
      formatJeddahTimestamp(),
    message:
      "Schedule submitted successfully.",
  };
}

async function ensureEmployeeIdHeader(
  env,
  rows
) {
  const headers =
    [...(rows[0] || [])];

  let employeeIdIndex =
    findEmployeeIdColumn(
      headers
    );

  if (
    employeeIdIndex !== -1
  ) {
    return {
      headers,
      employeeIdIndex,
    };
  }

  employeeIdIndex =
    headers.length;

  await batchWriteSheet(
    env,
    getStaffScheduleSheetId(env),
    [
      {
        range:
          `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
            employeeIdIndex + 1
          )}1`,
        values:
          [["Employee ID"]],
      },
    ]
  );

  headers.push(
    "Employee ID"
  );

  return {
    headers,
    employeeIdIndex,
  };
}

async function addStaffScheduleEmployee(
  env,
  body
) {
  const branchCode =
    String(
      body.branchCode || ""
    )
      .trim()
      .toUpperCase();

  const employeeId =
    String(
      body.employeeId || ""
    ).trim();

  const name =
    String(
      body.name || ""
    ).trim();

  const role =
    String(
      body.role || ""
    ).trim();

  if (
    !branchCode ||
    !name ||
    !role
  ) {
    return {
      success: false,
      message:
        "Branch, employee name and role are required.",
    };
  }

  if (
    !STAFF_ROLE_OPTIONS.includes(
      role
    )
  ) {
    return {
      success: false,
      message:
        "Invalid employee role.",
    };
  }

  const rows =
    await readStaffScheduleSheet(env);

  const {
    headers,
    employeeIdIndex,
  } =
    await ensureEmployeeIdHeader(
      env,
      rows
    );

  const normalized =
    headers.map(normalizeHeader);

  const branchIndex =
    normalized.indexOf("branch");
  const nameIndex =
    normalized.indexOf("name");
  const roleIndex =
    normalized.indexOf("role");

  if (
    branchIndex < 0 ||
    nameIndex < 0 ||
    roleIndex < 0
  ) {
    throw new Error(
      "StaffSchedule requires Branch, Name and Role."
    );
  }

  for (
    let index = 1;
    index < rows.length;
    index++
  ) {
    const row =
      rows[index] || [];

    if (
      employeeId &&
      String(
        row[employeeIdIndex] || ""
      ).trim() ===
      employeeId
    ) {
      return {
        success: false,
        message:
          "This Employee ID already exists.",
      };
    }

    if (
      String(
        row[branchIndex] || ""
      )
        .trim()
        .toUpperCase() ===
        branchCode &&
      String(
        row[nameIndex] || ""
      )
        .trim()
        .toLowerCase() ===
        name.toLowerCase()
    ) {
      return {
        success: false,
        message:
          "This employee already exists in the branch.",
      };
    }
  }

  const row =
    new Array(
      headers.length
    ).fill("");

  row[branchIndex] =
    branchCode;

  row[nameIndex] =
    name;

  row[roleIndex] =
    role;

  row[employeeIdIndex] =
    employeeId;

  await appendSheetRow(
    env,
    getStaffScheduleSheetId(env),
    `${STAFF_SCHEDULE_TAB}!A:ZZ`,
    row
  );

  await invalidateStaffScheduleCache(
    env,
    [branchCode]
  );

  return {
    success: true,
    employee: {
      employeeId,
      name,
      role,
      branchCode,
    },
    message:
      `${name} added to ${branchCode}.`,
  };
}

function findStaffScheduleEmployeeRow(
  rows,
  branchCode,
  body
) {
  const headers =
    rows[0] || [];

  const normalized =
    headers.map(normalizeHeader);

  const branchIndex =
    normalized.indexOf("branch");
  const nameIndex =
    normalized.indexOf("name");
  const roleIndex =
    normalized.indexOf("role");
  const employeeIdIndex =
    findEmployeeIdColumn(
      headers
    );

  if (
    branchIndex < 0 ||
    nameIndex < 0 ||
    roleIndex < 0
  ) {
    throw new Error(
      "StaffSchedule requires Branch, Name and Role."
    );
  }

  const wantedId =
    String(
      body.employeeId || ""
    ).trim();

  const wantedName =
    String(
      body.name || ""
    ).trim();

  for (
    let index = 1;
    index < rows.length;
    index++
  ) {
    const row =
      rows[index] || [];

    if (
      String(
        row[branchIndex] || ""
      )
        .trim()
        .toUpperCase() !==
      branchCode
    ) {
      continue;
    }

    if (
      wantedId &&
      employeeIdIndex >= 0 &&
      String(
        row[employeeIdIndex] || ""
      ).trim() ===
      wantedId
    ) {
      return {
        rowNumber:
          index + 1,
        row,
        headers,
        branchIndex,
        nameIndex,
        roleIndex,
        employeeIdIndex,
      };
    }

    if (
      wantedName &&
      String(
        row[nameIndex] || ""
      )
        .trim()
        .toLowerCase() ===
      wantedName.toLowerCase()
    ) {
      return {
        rowNumber:
          index + 1,
        row,
        headers,
        branchIndex,
        nameIndex,
        roleIndex,
        employeeIdIndex,
      };
    }
  }

  return null;
}

async function removeStaffScheduleEmployee(
  env,
  body
) {
  const branchCode =
    String(
      body.branchCode || ""
    )
      .trim()
      .toUpperCase();

  const reason =
    String(
      body.reason || ""
    )
      .trim()
      .toLowerCase();

  const destinationBranch =
    String(
      body.destinationBranch || ""
    )
      .trim()
      .toUpperCase();

  if (
    ![
      "transfer",
      "terminated",
      "contract_finished",
    ].includes(reason)
  ) {
    return {
      success: false,
      message:
        "Invalid employee action.",
    };
  }

  const rows =
    await readStaffScheduleSheet(env);

  const match =
    findStaffScheduleEmployeeRow(
      rows,
      branchCode,
      body
    );

  if (!match) {
    return {
      success: false,
      message:
        "Employee not found in this branch.",
    };
  }

  const {
    rowNumber,
    row,
    branchIndex,
    nameIndex,
    roleIndex,
    employeeIdIndex,
  } = match;

  const name =
    String(
      row[nameIndex] ||
      body.name ||
      ""
    ).trim();

  if (
    reason === "transfer"
  ) {
    if (
      !destinationBranch ||
      destinationBranch ===
      branchCode
    ) {
      return {
        success: false,
        message:
          "Select another destination branch.",
      };
    }

    const destination =
      await getBartBranch(
        env,
        destinationBranch
      );

    if (!destination) {
      return {
        success: false,
        message:
          "Destination branch not found.",
      };
    }

    /*
      Move the same employee row to the destination.
      Historical weekly columns stay attached to the same row.
    */
    await batchWriteSheet(
      env,
      getStaffScheduleSheetId(env),
      [
        {
          range:
            `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
              branchIndex + 1
            )}${rowNumber}`,
          values:
            [[destinationBranch]],
        },
      ]
    );

    await invalidateStaffScheduleCache(
      env,
      [
        branchCode,
        destinationBranch,
      ]
    );

    return {
      success: true,
      action:
        "transfer",
      destinationBranch,
      message:
        `${name} transferred to ${destinationBranch}.`,
    };
  }

  /*
    For Terminated / Contract Finished:
    keep the historical row but remove it from active branch filtering.
  */

  const statusBranch =
    reason === "terminated"
      ? "TERMINATED"
      : "CONTRACT_FINISHED";

  const updates = [
    {
      range:
        `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
          branchIndex + 1
        )}${rowNumber}`,
      values:
        [[statusBranch]],
    },
  ];

  if (
    reason ===
      "contract_finished" &&
    employeeIdIndex >= 0
  ) {
    updates.push({
      range:
        `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
          employeeIdIndex + 1
        )}${rowNumber}`,
      values:
        [[""]],
    });
  }

  await batchWriteSheet(
    env,
    getStaffScheduleSheetId(env),
    updates
  );

  await invalidateStaffScheduleCache(
    env,
    [branchCode]
  );

  return {
    success: true,
    action:
      reason,
    message:
      reason === "terminated"
        ? `${name} removed from the active branch as terminated.`
        : `${name} marked contract finished and Employee ID cleared.`,
  };
}

/* ============================================================
   DATABASE STATUS
============================================================ */

async function databaseStatus(
  env
) {

  const branches =
    await env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM branches
      WHERE brand = 'bart'
    `)
      .first();


  const transfers =
    await env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM transfers
    `)
      .first();


  const drafts =
    await env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM stock_drafts
    `)
      .first();


  return jsonResponse({

    success:
      true,

    database:
      "D1",

    bartBranches:
      Number(
        branches?.total ||
        0
      ),

    transfers:
      Number(
        transfers?.total ||
        0
      ),

    stockDrafts:
      Number(
        drafts?.total ||
        0
      ),

    lastSync:
      await getMeta(
        env,
        "bart_last_sync"
      ),

    googleCalled:
      false,
  });
}


/* ============================================================
   STAFF EMPLOYEE VACATION
============================================================ */

async function setStaffEmployeeVacation(
  env,
  body
) {
  const branchCode =
    String(
      body.branchCode ||
      ""
    )
      .trim()
      .toUpperCase();

  const selectedDate =
    String(
      body.selectedDate ||
      ""
    ).trim();

  if (
    !branchCode ||
    !selectedDate
  ) {
    return {
      success: false,
      message:
        "Branch and selected week are required.",
    };
  }

  const rows =
    await readStaffScheduleSheet(
      env
    );

  const match =
    findStaffScheduleEmployeeRow(
      rows,
      branchCode,
      body
    );

  if (!match) {
    return {
      success: false,
      message:
        "Employee not found in this branch.",
    };
  }

  const week =
    scheduleWeekMeta(
      selectedDate
    );

  const headers =
    await ensureStaffScheduleHeaders(
      env,
      rows,
      week
    );

  const updates = [];

  for (
    const day of
    STAFF_SCHEDULE_DAYS
  ) {
    const columnIndex =
      headers.indexOf(
        week.dayLabels[day]
      );

    if (columnIndex < 0) {
      continue;
    }

    updates.push({
      range:
        `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
          columnIndex + 1
        )}${match.rowNumber}`,
      values:
        [["VACATION"]],
    });
  }

  const overtimeIndex =
    headers.indexOf(
      week.otHeader
    );

  if (overtimeIndex >= 0) {
    updates.push({
      range:
        `${STAFF_SCHEDULE_TAB}!${columnNumberToLetters(
          overtimeIndex + 1
        )}${match.rowNumber}`,
      values:
        [["0 hrs"]],
    });
  }

  await batchWriteSheet(
    env,
    getStaffScheduleSheetId(env),
    updates
  );

  await invalidateStaffScheduleCache(
    env,
    [branchCode]
  );

  const employeeName =
    String(
      match.row[match.nameIndex] ||
      body.name ||
      ""
    ).trim();

  return {
    success: true,
    action: "vacation",
    employee: employeeName,
    branchCode,
    weekStart:
      week.weekStartISO,
    message:
      `${employeeName} marked VACATION for the full week.`,
  };
}


/* ============================================================
   BART ADMIN API — GOOGLE ONLY / SEPARATE SERVICE ACCOUNT
   ------------------------------------------------------------
   Required Worker secrets:
     ADMIN_GOOGLE_CLIENT_EMAIL
     ADMIN_GOOGLE_PRIVATE_KEY

   Optional second Admin account:
     ADMIN_GOOGLE_CLIENT_EMAIL_2
     ADMIN_GOOGLE_PRIVATE_KEY_2

   Admin routes use ONLY the Admin Google accounts below.
   They never fall back to the BART staff Google accounts.
============================================================ */

const ADMIN_MANAGER_MAPPING_SHEET_ID =
  "1UtHUn7miqYzaP-NnrwMR_5wnSgLnaYPRQX2c4I7_9B0";

const ADMIN_CACHE = new Map();
const ADMIN_INFLIGHT = new Map();

const ADMIN_TTL = {
  MASTER: 10 * 60 * 1000,
  STOCK_SHEET: 2 * 60 * 1000,
  INVENTORY: 2 * 60 * 1000,
  MANAGERS: 10 * 60 * 1000,
};

const ADMIN_FOOD_SKUS = new Set([
  "-","B034","F066","B032","B029","F081","B019","B018","CF007","CF006",
  "F148","B028","K072","K176","CB036","K265","B016","CB078","K154","CB054",
  "K226","CB074","M&M","B014","K242","S019","B006","CB055","B017","CB076",
  "CB056","B026","CB037","K087","CB043","CB072","K063","MAM","F154","P000"
]);

const ADMIN_DRY_SKUS = new Set([
  "C013","IC013","P244","P245","P254","P095","P296","P343","P343(1)","P012",
  "P091","P155","P081","P253","P101","P218","P132","P264","P219","P338",
  "P341","P342","P210","P320","P322","P321","P082","P318","P208","P315",
  "C014","F070","P298","P178","CB009","C015","CF009","P145","P133","P156",
  "RS002","C011","C012","P189","P160","C005","P157","C010","C007","CB010",
  "P161","P039","P125","C045","RS001","P084","P163","P162","C016","C017",
  "P158","C048","P083","F212","P396","P337","P412"
]);

const ADMIN_MISC_SKUS = new Set([
  "K063","T063","T060","T066","TOY1","ΤΟΥ1","T026","SVP","F089","P130"
]);

function adminCacheGet(key) {
  const hit = ADMIN_CACHE.get(key);
  if (!hit) return null;
  // Admin snapshots are retained until an explicit refresh.
  return hit.value;
}

function adminCacheSet(key, value, ttl) {
  ADMIN_CACHE.set(key, { value, expiresAt: Date.now() + ttl });
  return value;
}

async function adminCached(key, ttl, force, factory) {
  if (!force) {
    const hit = adminCacheGet(key);
    if (hit !== null) return { value: hit, source: "MEMORY" };
  }
  if (ADMIN_INFLIGHT.has(key)) {
    return { value: await ADMIN_INFLIGHT.get(key), source: "COALESCED" };
  }
  const promise = (async () => {
    let value;
    try { value = await factory(); } catch (error) {
      const previous = adminCacheGet(key);
      if (previous !== null) return previous;
      throw error;
    }
    adminCacheSet(key, value, ttl);
    return value;
  })();
  ADMIN_INFLIGHT.set(key, promise);
  try {
    return { value: await promise, source: "GOOGLE" };
  } finally {
    ADMIN_INFLIGHT.delete(key);
  }
}

function getAdminGoogleAccounts(env) {
  const accounts = [];
  if (env.ADMIN_GOOGLE_CLIENT_EMAIL && env.ADMIN_GOOGLE_PRIVATE_KEY) {
    accounts.push({
      id: "admin-google-1",
      email: env.ADMIN_GOOGLE_CLIENT_EMAIL,
      privateKey: env.ADMIN_GOOGLE_PRIVATE_KEY,
    });
  }
  if (env.ADMIN_GOOGLE_CLIENT_EMAIL_2 && env.ADMIN_GOOGLE_PRIVATE_KEY_2) {
    accounts.push({
      id: "admin-google-2",
      email: env.ADMIN_GOOGLE_CLIENT_EMAIL_2,
      privateKey: env.ADMIN_GOOGLE_PRIVATE_KEY_2,
    });
  }
  if (!accounts.length) {
    throw new Error("No ADMIN Google service account configured.");
  }
  return accounts;
}

let adminGoogleAccountCounter = 0;
function rotatedAdminGoogleAccounts(env) {
  const accounts = getAdminGoogleAccounts(env);
  const start = adminGoogleAccountCounter++ % accounts.length;
  return [...accounts.slice(start), ...accounts.slice(0, start)];
}

async function adminGoogleRequest(env, factory) {
  const accounts = rotatedAdminGoogleAccounts(env);
  let lastError = null;
  for (const account of accounts) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const token = await getGoogleAccessToken(account);
        const response = await factory(token, account);
        if (response.ok) return response;
        const retryable = [429, 500, 502, 503, 504].includes(response.status);
        if (!retryable) {
          if (response.status === 403) {
            lastError = new Error(`${account.id} unavailable (403)`);
            break;
          }
          return response;
        }
        lastError = new Error(`${account.id} temporary Google error ${response.status}`);
      } catch (error) {
        lastError = error;
      }
      await sleep(250 * Math.pow(2, attempt) + Math.floor(Math.random() * 180));
    }
  }
  throw lastError || new Error("All ADMIN Google service accounts failed.");
}

async function adminGetSheetValues(env, spreadsheetId, range) {
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}` +
    `/values/${encodeURIComponent(range)}`;
  const response = await adminGoogleRequest(env, (token, account) => {
    console.log("ADMIN GOOGLE READ:", account.id, range);
    return fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || "Admin Google Sheets read failed.");
  }
  return data.values || [];
}

const ADMIN_SESSION_COOKIE = "dam_admin_session";
const ADMIN_SESSION_SECONDS = 8 * 60 * 60;

function adminLoginSecret(env) {
  return String(env.ADMIN_PORTAL_PASSWORD || env.ADMIN_API_KEY || env.ADMIN_SYNC_KEY || "");
}

function adminB64Url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function adminSign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return adminB64Url(new Uint8Array(sig));
}

async function createAdminSession(env) {
  const secret = adminLoginSecret(env);
  if (!secret) throw new Error("ADMIN_PORTAL_PASSWORD or ADMIN_API_KEY is not configured.");
  const payload = adminB64Url(new TextEncoder().encode(JSON.stringify({
    role: "bart-admin",
    exp: Date.now() + ADMIN_SESSION_SECONDS * 1000,
  })));
  return `${payload}.${await adminSign(payload, secret)}`;
}

function adminCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return "";
}

async function verifyAdminSession(request, env) {
  const token = adminCookie(request, ADMIN_SESSION_COOKIE);
  const secret = adminLoginSecret(env);
  if (!token || !secret || !token.includes(".")) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  const expected = await adminSign(payload, secret);
  if (signature.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < signature.length; i++) diff |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return false;
  try {
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
    const json = decodeURIComponent(Array.from(atob(padded)).map(c => "%" + c.charCodeAt(0).toString(16).padStart(2,"0")).join(""));
    const data = JSON.parse(json);
    return data.role === "bart-admin" && Number(data.exp) > Date.now();
  } catch {
    return false;
  }
}

async function adminApiAuthorized(request, env) {
  const direct = String(env.ADMIN_API_KEY || env.ADMIN_SYNC_KEY || "");
  const header = request.headers.get("X-Admin-Key") || "";
  if (direct && header === direct) return true;
  return verifyAdminSession(request, env);
}

async function adminReadBartMaster(env, force = false) {
  const result = await adminCached(
    "admin:master:bart",
    ADMIN_TTL.MASTER,
    force,
    async () => {
      const rows = await adminGetSheetValues(env, env.MASTER_SHEET_ID, "Sheet1!A:Z");
      if (!rows.length) return [];
      const headers = rows[0].map(normalizeHeader);
      const codeIndex = headers.indexOf("branchcode");
      const nameIndex = headers.indexOf("branchname");
      const sheetIndex = headers.indexOf("sheetid");
      if (codeIndex < 0 || nameIndex < 0 || sheetIndex < 0) {
        throw new Error("BranchCode, BranchName or SheetID missing from MASTERBRANCHSHEET.");
      }
      return rows.slice(1).map((row) => ({
        code: String(row[codeIndex] || "").trim().toUpperCase(),
        name: String(row[nameIndex] || "").trim(),
        sheetId: String(row[sheetIndex] || "").trim(),
      })).filter((b) => b.code.startsWith("B") && b.name && b.sheetId);
    }
  );
  return result.value;
}

async function adminReadBranchStock(env, branch, force = false) {
  const result = await adminCached(
    `admin:stock:${branch.code}`,
    ADMIN_TTL.STOCK_SHEET,
    force,
    () => adminGetSheetValues(env, branch.sheetId, "Stocks")
  );
  return { branch, rows: result.value, source: result.source };
}

async function adminMapLimit(items, limit, mapper) {
  const output = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      output[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return output;
}

async function adminLoadAllStocks(env, force = false) {
  const branches = await adminReadBartMaster(env, force);
  const results = await adminMapLimit(branches, 6, async (branch) => {
    try {
      const stock = await adminReadBranchStock(env, branch, force);
      return { ...stock, ok: true };
    } catch (error) {
      console.error("ADMIN BRANCH LOAD FAILED", branch.code, error);
      return { branch, rows: [], source: "ERROR", ok: false, error: error.message };
    }
  });
  return { branches, results };
}

function adminNumber(value) {
  const cleaned = String(value ?? "").replace(/,/g, "").trim();
  if (!cleaned || cleaned === "-" || cleaned.toLowerCase() === "none") return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function adminDetectCategory(sku) {
  const s = String(sku ?? "").replace(/\s+/g, "").trim().toUpperCase();
  if (!s || s === "-" || s === "NONE" || s === "NAN") return "FOOD ITEMS";
  if (ADMIN_FOOD_SKUS.has(s)) return "FOOD ITEMS";
  if (ADMIN_DRY_SKUS.has(s)) return "DRY ITEMS";
  if (ADMIN_MISC_SKUS.has(s)) return "MISC ITEMS";
  if (["B","F","K","CB","CF","S"].some((p) => s.startsWith(p))) return "FOOD ITEMS";
  if (["C","P","IC","RS"].some((p) => s.startsWith(p))) return "DRY ITEMS";
  if (["T","SVP","TOY","ΤΟΥ"].some((p) => s.startsWith(p))) return "MISC ITEMS";
  return "UNCATEGORIZED DETECTED";
}

function adminProcessStock(stockResults, selectedDate, branchNames) {
  const daily = new Map();
  const weekly = new Map();

  for (const entry of stockResults) {
    if (!entry?.ok || !entry.rows?.length) continue;
    const raw = entry.rows;
    const headers = (raw[0] || []).map((x) => String(x).trim());
    const dateIndex = headers.indexOf(selectedDate);
    let mode = null;

    for (const row of raw) {
      const text = (row || []).map((x) => String(x)).join(" ").toLowerCase();
      if (text.includes("daily item")) { mode = "daily"; continue; }
      if (text.includes("weekly item")) { mode = "weekly"; continue; }
      if (!mode) continue;

      const item = String(row?.[0] || "").trim();
      const sku = String(row?.[1] || "").replace(/\s+/g, "").trim();
      const uom = String(row?.[2] || "").trim();
      if (!item) continue;

      const key = `${item}_${sku}_${uom}`;
      const target = mode === "daily" ? daily : weekly;
      if (!target.has(key)) {
        const base = { itemName: item, sku, uom, category: adminDetectCategory(sku), branches: {} };
        for (const name of branchNames) base.branches[name] = 0;
        target.set(key, base);
      }
      const qty = dateIndex >= 0 ? adminNumber(row?.[dateIndex]) : 0;
      target.get(key).branches[entry.branch.name] = qty;
    }
  }

  const finalize = (map) => Array.from(map.values())
    .map((item) => ({
      ...item,
      total: branchNames.reduce((sum, name) => sum + adminNumber(item.branches[name]), 0),
    }))
    .sort((a, b) => a.itemName.localeCompare(b.itemName));

  return { daily: finalize(daily), weekly: finalize(weekly) };
}

async function adminInventory(env, selectedDate, force = false) {
  const date = String(selectedDate || getJeddahYesterdayISO()).trim();
  const cacheKey = `admin:inventory:${date}`;
  const result = await adminCached(cacheKey, ADMIN_TTL.INVENTORY, force, async () => {
    const loaded = await adminLoadAllStocks(env, force);
    const branchNames = loaded.branches.map((b) => b.name);
    const processed = adminProcessStock(loaded.results, date, branchNames);
    const failedBranches = loaded.results.filter((x) => !x.ok).map((x) => ({
      code: x.branch.code,
      name: x.branch.name,
      error: x.error || "Load failed",
    }));
    return {
      date,
      branches: loaded.branches.map((b) => ({ code: b.code, name: b.name })),
      branchCount: loaded.branches.length,
      loadedBranchCount: loaded.results.filter((x) => x.ok).length,
      failedBranches,
      ...processed,
    };
  });
  return { success: true, source: result.source, generatedAt: new Date().toISOString(), ...result.value };
}

async function adminManagerMapping(env, force = false) {
  const result = await adminCached(
    "admin:manager-mapping",
    ADMIN_TTL.MANAGERS,
    force,
    async () => {
      const rows = await adminGetSheetValues(env, ADMIN_MANAGER_MAPPING_SHEET_ID, "Sheet1!A:Z");
      if (!rows.length) return { managers: [], rows: [] };
      const headers = rows[0].map(normalizeHeader);
      const managerIndex = headers.indexOf("areamanager");
      const branchIndex = headers.indexOf("branchname");
      if (managerIndex < 0 || branchIndex < 0) {
        throw new Error("AreaManager or BranchName missing from manager mapping sheet.");
      }
      const mappingRows = rows.slice(1).map((row) => ({
        areaManager: String(row[managerIndex] || "").trim(),
        branchName: String(row[branchIndex] || "").trim(),
      })).filter((x) => x.areaManager && x.branchName);
      const grouped = new Map();
      for (const row of mappingRows) {
        if (!grouped.has(row.areaManager)) grouped.set(row.areaManager, []);
        grouped.get(row.areaManager).push(row.branchName);
      }
      return {
        managers: Array.from(grouped.entries()).map(([name, branches]) => ({ name, branches })),
        rows: mappingRows,
      };
    }
  );
  return { success: true, source: result.source, ...result.value };
}

function adminDateList(startDate, endDate) {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start > end) {
    throw new Error("Invalid date range.");
  }
  const out = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    out.push(`${cursor.getFullYear()}-${String(cursor.getMonth()+1).padStart(2,"0")}-${String(cursor.getDate()).padStart(2,"0")}`);
    cursor.setDate(cursor.getDate() + 1);
    if (out.length > 93) throw new Error("Date range is limited to 93 days per request.");
  }
  return out;
}

async function adminDateRange(env, startDate, endDate, force = false) {
  const dates = adminDateList(startDate, endDate);
  const loaded = await adminLoadAllStocks(env, force);
  const branchNames = loaded.branches.map((b) => b.name);
  const byDate = {};
  for (const date of dates) {
    byDate[date] = adminProcessStock(loaded.results, date, branchNames);
  }
  return {
    success: true,
    startDate,
    endDate,
    dates,
    branches: loaded.branches.map((b) => ({ code: b.code, name: b.name })),
    failedBranches: loaded.results.filter((x) => !x.ok).map((x) => ({ code: x.branch.code, name: x.branch.name, error: x.error })),
    byDate,
    generatedAt: new Date().toISOString(),
  };
}

function clearAdminCache() {
  ADMIN_CACHE.clear();
  return true;
}


/* ============================================================
   BART DELIVERY NOTES — AZURE AI VISION OCR
   Additive module. Does not alter Stock Record/View/Transfer,
   Staff Schedule, MOOMA, or existing login behavior.
============================================================ */

function dnNormalize(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function dnLevenshtein(a, b) {
  a = dnNormalize(a); b = dnNormalize(b);
  if (!a) return b.length; if (!b) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0]; prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = old;
    }
  }
  return prev[b.length];
}

function dnSimilarity(a, b) {
  const A = dnNormalize(a), B = dnNormalize(b);
  if (!A || !B) return 0;
  const lev = 1 - dnLevenshtein(A, B) / Math.max(A.length, B.length, 1);
  const at = new Set(A.split(' ')), bt = new Set(B.split(' '));
  let common = 0; for (const t of bt) if (at.has(t)) common++;
  const token = common / Math.max(bt.size, 1);
  const contains = A.includes(B) || B.includes(A) ? 1 : 0;
  return Math.max(0, Math.min(1, lev * 0.45 + token * 0.45 + contains * 0.10));
}

function dnStockMaster(stockRows) {
  const out = [], seen = new Set();
  for (const row of stockRows || []) {
    const item = String(row?.[0] || '').trim();
    const sku = String(row?.[1] || '').trim();
    const uom = String(row?.[2] || '').trim();
    const marker = item.toUpperCase();
    if (!item || marker === 'DAILY ITEM' || marker === 'WEEKLY ITEM' || marker === 'ITEM' || marker.includes('TOTAL')) continue;
    const key = `${dnNormalize(item)}|${sku.toUpperCase()}`;
    if (seen.has(key)) continue;
    seen.add(key); out.push({ item, sku, stockUom: uom, norm: dnNormalize(item) });
  }
  return out;
}

// Delivery Notes SKU, name and UOM are sourced exclusively from branch Stocks.
function dnCatalogMaster(brand, stockRows) {
  return dnStockMaster(stockRows).filter(row=>row.sku&&row.sku!=='-').map(row=>({...row,category:''}));
}

function dnVertices(poly) {
  const v = Array.isArray(poly?.vertices) ? poly.vertices : [];
  const xs = v.map((p) => Number(p?.x)).filter(Number.isFinite);
  const ys = v.map((p) => Number(p?.y)).filter(Number.isFinite);

  // IMPORTANT:
  // Do not include a literal 0 in Math.min(). Azure coordinates are positive.
  // Doing Math.min(...xs, 0) forced every word's x0/y0 to zero, destroying
  // the real word centres and causing the table-row reconstruction to collapse.
  if (!xs.length || !ys.length) {
    return { x0: 0, x1: 0, y0: 0, y1: 0 };
  }

  return {
    x0: Math.min(...xs),
    x1: Math.max(...xs),
    y0: Math.min(...ys),
    y1: Math.max(...ys),
  };
}

function dnVisionWords(annotation) {
  const words = [];
  for (const page of annotation?.pages || []) for (const block of page.blocks || []) for (const para of block.paragraphs || []) for (const word of para.words || []) {
    const text = (word.symbols || []).map(s => s.text || '').join('');
    if (!text.trim()) continue;
    const b = dnVertices(word.boundingBox);
    words.push({ text, ...b, cx:(b.x0+b.x1)/2, cy:(b.y0+b.y1)/2, h:Math.max(1,b.y1-b.y0) });
  }
  return words;
}

function dnClusterLines(words) {
  const sorted = [...words]
    .filter((w) => Number.isFinite(w.cy) && Number.isFinite(w.x0))
    .sort((a, b) => a.cy - b.cy || a.x0 - b.x0);

  const heights = sorted
    .map((w) => Number(w.h || 0))
    .filter((h) => h > 0)
    .sort((a, b) => a - b);

  const median = heights.length
    ? heights[Math.floor(heights.length / 2)]
    : 12;

  // Delivery-note rows are compact. Keep the tolerance conservative so two
  // neighbouring physical table rows are never merged into one OCR line.
  const tol = Math.max(3, Math.min(12, median * 0.55));
  const lines = [];

  for (const w of sorted) {
    let bestLine = null;
    let bestDistance = Infinity;

    for (const line of lines) {
      const distance = Math.abs(line.cy - w.cy);
      if (distance <= tol && distance < bestDistance) {
        bestLine = line;
        bestDistance = distance;
      }
    }

    if (!bestLine) {
      bestLine = { cy: w.cy, words: [] };
      lines.push(bestLine);
    }

    bestLine.words.push(w);
    bestLine.cy =
      bestLine.words.reduce((sum, item) => sum + item.cy, 0) /
      bestLine.words.length;
  }

  return lines
    .sort((a, b) => a.cy - b.cy)
    .map((line, index) => {
      line.words.sort((a, b) => a.x0 - b.x0);
      return {
        id: index + 1,
        cy: line.cy,
        words: line.words,
        text: line.words.map((w) => w.text).join(" ").trim(),
        x0: Math.min(...line.words.map((w) => w.x0)),
        x1: Math.max(...line.words.map((w) => w.x1)),
      };
    });
}

function dnBestStock(text, master) {
  const cleaned = String(text || '').replace(/\[[^\]]*\]/g,' ');
  let best = null, second = null;
  for (const s of master) {
    const score = dnSimilarity(cleaned, s.item);
    const hit = { ...s, score };
    if (!best || score > best.score) { second = best; best = hit; }
    else if (!second || score > second.score) second = hit;
  }
  return { best, second, margin:(best?.score || 0)-(second?.score || 0) };
}

function dnExtractPrintedSku(text) {
  const bracket = String(text || '').match(/\[\s*([A-Z0-9._/-]{2,})\s*\]/i);
  return bracket ? bracket[1].toUpperCase() : '';
}

function dnExtractColumnText(line, startX, endX = null) {
  const words = (line?.words || []).filter((w) => {
    if (Number.isFinite(startX) && w.cx < startX - 12) return false;
    if (Number.isFinite(endX) && w.cx >= endX - 12) return false;
    return true;
  });
  return words.map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim();
}

// Build the delivery-note grid from visible ruled row boundaries and OCR boxes.
// The photo is NEVER reduced to just SKU lines; unmatched content remains visible.
function dnBuildItems(annotation, master, imageGrid = null) {
  const words = dnVisionWords(annotation);
  const lines = dnClusterLines(words);
  const clean = text => String(text || '').replace(/[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]+/g,' ').replace(/\s+/g,' ').trim();
  const page = annotation?.azureResult?.analyzeResult?.readResults?.[0] || {};
  const pageW = Number(page.width) || Math.max(1,...words.map(w=>w.x1));
  const pageH = Number(page.height) || Math.max(1,...words.map(w=>w.y1));
  // An ORDERED and DELIVERED heading establishes the grid's vertical columns.
  // Use header left edges instead of arbitrary percentages whenever possible.
  const heading = lines.find(l => /ORDER(?:ED)?/i.test(l.text) && /DELIVER(?:ED)?/i.test(l.text));
  const orderWord = heading?.words.find(w=>/ORDER/i.test(w.text));
  const deliverWord = heading?.words.find(w=>/DELIVER/i.test(w.text));
  const d1 = orderWord ? orderWord.x0 - Math.max(16, orderWord.h*3) : pageW*.585;
  const d2 = deliverWord ? (orderWord?.x1 || pageW*.68) + ((deliverWord.x0-(orderWord?.x1||pageW*.68))*.5) : pageW*.775;
  const divider1 = Math.max(pageW*.43,Math.min(pageW*.70,d1));
  const divider2 = Math.max(divider1+pageW*.08,Math.min(pageW*.89,d2));
  const headerY = heading?.cy ?? pageH*.30;
  const skuRx = /\[\s*([A-Z]{1,5}\s*[-.]?\s*\d{2,6})\s*\]/i;
  const known = new Map(master.filter(m=>m.sku).map(m=>[String(m.sku).trim().toUpperCase(),m]));
  const anchors=[];
  for(const line of lines) {
    if(line.cy<=headerY+3) continue;
    const part=clean(line.words.filter(w=>w.cx<divider1).map(w=>w.text).join(' '));
    const explicit=skuRx.exec(part);
    const anyToken=part.match(/\b[A-Z]{1,5}[-.]?\d{2,6}\b/i);
    const sku=explicit?.[1]?.replace(/[^A-Z0-9]/gi,'').toUpperCase() || (anyToken && known.has(anyToken[0].toUpperCase())?anyToken[0].toUpperCase():'');
    if(sku && (!anchors.length || Math.abs(line.cy-anchors[anchors.length-1].y)>Math.max(4,line.words[0]?.h*.45||5))) anchors.push({y:line.cy,sku});
  }
  anchors.sort((a,b)=>a.y-b.y);
  // Client-side grayscale line detector returns the actual horizontal strokes.
  // Rescale to Azure page coordinates; reject spurious near-duplicate strokes.
  const inputH=Number(imageGrid?.height);
  const rawRules=Array.isArray(imageGrid?.horizontalRules) && inputH>0
    ? imageGrid.horizontalRules.map(y=>Number(y)*pageH/inputH).filter(y=>Number.isFinite(y)&&y>headerY+4&&y<pageH*.98).sort((a,b)=>a-b)
    : [];
  const rules=rawRules.filter((y,i)=>!i || y-rawRules[i-1]>Math.max(3,pageH*.004));
  const gapMedian = (()=>{ const ds=anchors.slice(1).map((a,i)=>a.y-anchors[i].y).filter(x=>x>5).sort((a,b)=>a-b); return ds[Math.floor(ds.length/2)]||pageH*.028; })();
  const validRules=rules.filter((y,i)=>!i||y-rules[i-1]>=Math.max(7,gapMedian*.38));
  const usableRules=anchors.length>=2 && validRules.length>=Math.max(3,Math.floor(anchors.length*.5)) && validRules.length<=anchors.length*2+4;
  const out=[];
  const bands=[];
  if(usableRules) {
    const cuts=[headerY+4,...validRules,pageH*.985].sort((a,b)=>a-b);
    for(let j=0;j<cuts.length-1;j++) {
      const top=cuts[j]+1,bottom=cuts[j+1]-1;
      if(bottom-top<Math.max(7,gapMedian*.38)) continue;
      // Count a row even if the SKU itself is unreadable. Staff can fix it.
      const group=words.filter(w=>w.cy>=top&&w.cy<bottom);
      const inside=anchors.filter(a=>a.y>=top&&a.y<bottom);
      if((group.some(w=>w.cx<divider1) || inside.length) && top>headerY) bands.push({top,bottom,sku:inside[0]?.sku||''});
    }
  }
  // OCR-derived boundaries: anchor positions are reliable when ruling is too faint.
  if(!bands.length) for(let i=0;i<anchors.length;i++) {
    const a=anchors[i];
    const top=i===0?Math.max(headerY+4,a.y-gapMedian*.49):(anchors[i-1].y+a.y)/2;
    const bottom=i===anchors.length-1?a.y+gapMedian*.53:(a.y+anchors[i+1].y)/2;
    bands.push({top,bottom,sku:a.sku});
  }
  for(const band of bands) {
    const within=words.filter(w=>w.cy>=band.top&&w.cy<band.bottom);
    const cell=(start,end)=>clean(dnClusterLines(within.filter(w=>w.cx>=start&&w.cx<end)).map(l=>l.text).join(' '));
    const product=cell(-Infinity,divider1);
    const ordered=cell(divider1,divider2);
    const delivered=cell(divider2,Infinity);
    const sku=band.sku || skuRx.exec(product)?.[1]?.replace(/[^A-Z0-9]/gi,'').toUpperCase() || '';
    if(!sku && !product && !ordered && !delivered) continue;
    const exact=known.get(sku);
    const named=dnBestStock(product,master);
    const matched=exact || ((named.best?.score||0)>.75?named.best:null);
    const crossedOut=/[-—_]{5,}/.test(product);
    out.push({rowId:`R${String(out.length+1).padStart(2,'0')}`,
      sku,deliverySku:sku,stockSku:matched?.sku||'', item:matched?.item||clean(product.replace(skuRx,'')),
      ordered,delivered,match:exact?'SKU_EXACT':matched?'ITEM_NAME':'REVIEW',
      score:exact?1:Number((named.best?.score||0).toFixed(4)),status:'REVIEW',
      reviewReason:crossedOut?'POSSIBLY_CROSSED_OUT':(!ordered||!delivered?'CHECK_MISSING_QUANTITY':'VERIFY_OCR'),
      ocrText:clean(dnClusterLines(within).map(l=>l.text).join(' | ')),crossedOut});
  }
  // Persist diagnostics on the array without changing the existing API item schema.
  out.detection={method:bands.length&&usableRules?'IMAGE_TABLE_LINES':'OCR_SKU_ROW_ANCHORS',detectedRules:rules.length,physicalRows:out.length,wordCount:words.length};
  return out;
}

// Landscape stock form: SKU-only OCR. Match against the branch's actual Stocks SKUs.
// Do not attempt to read handwriting, dates or quantities from this layout.

// V8: preserve every SKU anchor, including multiple SKUs inside one OCR line.
// Azure may output PRODUCT first, then both quantity columns in alternating order.
// Never guess a missing quantity or treat document footer text as an item.
function dnV8Extract(annotation, master, coordinateRows) {
  const text=String(annotation?.text||'');
  const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const start=lines.findIndex(x=>/^PRODUCT\s*$/i.test(x));
  const orderedHeader=lines.findIndex(x=>/^ORDERED\s*$/i.test(x));
  const deliveredHeader=lines.findIndex(x=>/^DELIVERED\s*$/i.test(x));
  const known=new Map(master.filter(m=>m.sku).map(m=>[String(m.sku).trim().toUpperCase(),m]));
  const skuPattern=/\[?\s*([A-Z]{1,5}\s*[-.]?\s*\d{2,6})\s*\]?/gi;
  const stripArabic=x=>String(x||'').replace(/[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]+/g,' ').replace(/\s+/g,' ').trim();
  const stop=orderedHeader>start?orderedHeader:lines.length;
  const productLines=start>=0?lines.slice(start+1,stop):lines;
  const entries=[];
  for(let i=0;i<productLines.length;i++) {
    const line=stripArabic(productLines[i]);
    const matches=[...line.matchAll(skuPattern)];
    for(let j=0;j<matches.length;j++) {
      const match=matches[j];
      const sku=match[1].replace(/[^A-Z0-9]/gi,'').toUpperCase();
      // Restrict SKU anchors to actual branch master SKUs or well-formed bracketed SKUs.
      if(!known.has(sku) && !match[0].includes('[') && !match[0].includes(']')) continue;
      const endAt=j+1<matches.length?matches[j+1].index:line.length;
      const raw=line.slice(match.index+match[0].length,endAt).replace(/^\s*[-\]]\s*/,'').trim();
      entries.push({sku,raw}); // Preserve repeated printed SKU rows; do not silently drop products.
    }
  }
  if(!entries.length) return coordinateRows;
  // The OCR may emit a separate PRODUCT line for each item, while some lines
  // contain several SKUs. Never collapse them into a single product row.
  const quantityPattern=/^[\$€£]?\s*\d+(?:[.,]\d+)?(?:\s|$)/;
  const uomContinuation=/^(?:liters?|kgs?|pcs?|pieces?|packets?|packs?|cartons?|gm|grams?|ml|bottles?|boxes?|gallons?|\d+\s*(?:liters?|kgs?|pcs?|gm|ml))$/i;
  function quantities(src) {
    const values=[];
    for(const raw of src) {
      const line=stripArabic(raw);
      if(quantityPattern.test(line)) values.push(line);
      else if(values.length && uomContinuation.test(line)) values[values.length-1]+=' '+line;
    }
    return values;
  }
  const afterHeaders=deliveredHeader>=0?lines.slice(deliveredHeader+1):[];
  const beforeDelivered=orderedHeader>=0&&deliveredHeader>orderedHeader?lines.slice(orderedHeader+1,deliveredHeader):[];
  const left=quantities(beforeDelivered);
  const right=quantities(afterHeaders);
  const n=entries.length;
  let ordered=[],delivered=[],mode='NO_QUANTITY_ALIGNMENT';
  if(left.length===n&&right.length===n) {ordered=left;delivered=right;mode='SEPARATE_COLUMN_LISTS';}
  else {
    // Azure Read often outputs the column HEADERS together, then OCR cells
    // as ORDERED,DELIVERED,ORDERED,DELIVERED... in reading order.
    const combined=quantities(lines.slice(Math.max(orderedHeader,deliveredHeader)+1));
    if(combined.length===2*n) {
      ordered=combined.filter((_,i)=>i%2===0);
      delivered=combined.filter((_,i)=>i%2===1);
      mode='ALTERNATING_QUANTITY_CELLS';
    } else if(left.length===n) {ordered=left;mode='ORDERED_LIST_ONLY';}
    else if(right.length===n) {delivered=right;mode='DELIVERED_LIST_ONLY';}
  }
  // Do not reuse a quantity from a different SKU just to fill a blank.
  // Coordinate-based rows can contribute independently when both values exist.
  const original=new Map(coordinateRows.filter(r=>r.sku).map(r=>[r.sku,r]));
  const result=entries.map((entry,i)=>{
    const old=original.get(entry.sku);
    const exact=known.get(entry.sku);
    const row={...(old||{}),rowId:`R${String(i+1).padStart(2,'0')}`,sku:entry.sku,
      deliverySku:entry.sku,stockSku:exact?.sku||'',
      item:exact?.item||old?.item||entry.raw,printedItem:entry.raw || old?.item || '',
      ordered:ordered[i]||old?.ordered||'',delivered:delivered[i]||old?.delivered||'',
      match:exact?'SKU_EXACT':old?.match||'REVIEW',score:exact?1:old?.score||0,
      status:'REVIEW',extractionMethod:mode,
      ocrText:old?.ocrText||entry.raw,
      reviewReason:!ordered[i]||!delivered[i]?'VERIFY_QUANTITY_ALIGNMENT':'VERIFY_OCR_QUANTITY'};
    if(/[\$€£]/.test(row.ordered+' '+row.delivered)) row.reviewReason='SUSPICIOUS_QUANTITY_SYMBOL';
    return row;
  });
  // Keep additional geometry-detected physical rows, including unreadable/mismatched SKUs.
  // Only merge when they are not already represented by an extracted row.
  for (const candidate of coordinateRows || []) {
    const candidateName=String(candidate.printedItem || candidate.item || '').trim();
    if (!candidateName && !candidate.sku) continue;
    const exists=result.some(r =>
      (candidate.sku && r.sku===candidate.sku && dnSimilarity(candidateName,r.item)>=.65) ||
      (candidateName && dnSimilarity(candidateName,r.item)>=.84)
    );
    if (!exists) result.push({...candidate,rowId:`GEO-${result.length+1}`,status:'REVIEW',
      reviewReason:'Additional physical row; verify product and quantities',
      ordered:'',delivered:'',alignmentStatus:'uncertain'});
  }
  result.detection={method:'V8_SKU_ANCHORED_'+mode,detectedRules:coordinateRows.detection?.detectedRules||0,
    physicalRows:result.length,wordCount:coordinateRows.detection?.wordCount||0,
    skuCount:entries.length,quantityPairs:Math.min(ordered.length,delivered.length),
    missingQuantities:result.filter(r=>!r.ordered||!r.delivered).length,
    unmatchedCoordinateRows:coordinateRows.filter(r=>!r.sku).length};
  return result;
}

// Verified feedback is kept in a separate tab in the SAME branch spreadsheet.
// Suggestions require repeated confirmations; this does NOT train Azure itself.
async function dnEnsureLearningSheet(env, spreadsheetId) {
  const url=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`;
  const res=await googleRequest(env,token=>fetch(url,{headers:{Authorization:`Bearer ${token}`}}));
  if(!res.ok) throw new Error('Could not inspect OCR learning tab');
  const data=await res.json();
  if(!(data.sheets||[]).some(x=>x.properties?.title==='OCR Learning')) {
    const add=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`;
    const created=await googleRequest(env,token=>fetch(add,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requests:[{addSheet:{properties:{title:'OCR Learning',gridProperties:{frozenRowCount:1}}}}]})}));
    if(!created.ok) throw new Error('Could not create OCR learning tab');
  }
  await batchWriteSheet(env,spreadsheetId,[{range:"'OCR Learning'!A1:H1",values:[["Timestamp","Transaction ID","Branch","Document Type","SKU","Field","Original OCR","Staff Confirmed"]]}]);
}
async function dnLearningSuggestions(env, spreadsheetId) {
  let data=[];
  try {data=await getSheetValues(env,spreadsheetId,"'OCR Learning'!D2:H2000");}catch{return []}
  const counts=new Map();
  for(const r of data) {
    const [type,sku,field,before,after]=r.map(v=>String(v||'').trim());
    if(!['ordered','delivered','sku','quantity'].includes(field)||!before||!after||before===after) continue;
    const key=JSON.stringify([type,sku,field,before,after]);counts.set(key,(counts.get(key)||0)+1);
  }
  return [...counts].filter(([,n])=>n>=2).slice(-100).map(([key,n])=>{const [documentType,sku,field,before,after]=JSON.parse(key);return {documentType,sku,field,before,after,confirmations:n}});
}
function dnApplyLearningSuggestions(items, suggestions, documentType) {
  for(const r of items) {
    r.learningSuggestions=[];
    for(const rule of suggestions) {
      if(rule.documentType!==documentType||rule.sku!==r.sku||!['ordered','delivered','quantity'].includes(rule.field))continue;
      if(String(r[rule.field]||'').trim()===rule.before) {
        r.learningSuggestions.push({field:rule.field,original:rule.before,suggested:rule.after,confirmations:rule.confirmations});
        r.status='REVIEW';r.reviewReason='LEARNED_SUGGESTION_VERIFY';
      }
    }
  }
  return items;
}

function dnBuildStockDocumentItems(annotation, master) {
  const words = dnVisionWords(annotation);
  const lines = dnClusterLines(words);
  const known = new Map(master.filter(x => x.sku).map(x => [String(x.sku).trim().toUpperCase(), x]));
  const detected = [];
  const seen = new Set();
  const add = (raw, source) => {
    const token = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const match = known.get(token);
    if (!match || seen.has(token)) return;
    seen.add(token);
    detected.push({
      rowId: `R${String(detected.length + 1).padStart(2, '0')}`,
      sku: match.sku, stockSku: match.sku, item: match.item,
      detailedQty: '', expireDate: '', quantity: '', ordered: '', delivered: '',
      match: 'SKU_EXACT', score: 1, status: 'REVIEW',
      reviewReason: 'ENTER_STOCK_DOCUMENT_QUANTITY', ocrText: source || token
    });
  };
  // Azure can return a sideways form with words in a different reading order.
  // Search both individual OCR words and reconstructed lines; don't rely on
  // finding the SHELF# header or accurately reconstructing table rows.
  for (const line of lines) {
    for (const w of line.words) add(w.text, line.text);
    for (const token of line.text.match(/[A-Z]{1,4}\s*[-.]?\s*\d{2,5}/gi) || []) add(token, line.text);
  }
  // Fallback: Azure's full text sometimes has better word ordering than boxes.
  const rawText = String(annotation?.text || '');
  for (const token of rawText.match(/[A-Z]{1,4}\s*[-.]?\s*\d{2,5}/gi) || []) add(token, token);
  return detected;
}

// Parse STAFF-CORRECTED OCR text without invoking Azure or consuming an OCR scan.
// Lines can be separated with tabs, pipes, or spaced columns. Uncertain values
// remain REVIEW instead of silently inheriting an obsolete Azure quantity.
function dnReparseCorrectedText(text, master, documentType) {
  const sourceLines = String(text || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const known = new Map(master.filter(x => x.sku).map(x => [String(x.sku).toUpperCase().replace(/[^A-Z0-9]/g,''), x]));
  const results = [];
  const skuPattern = /\[\s*([A-Z]{1,5}[\s._/-]*\d{2,6})\s*\]|\b([A-Z]{1,5}[._/-]?\d{2,6})\b/ig;
  const isStock = documentType === 'STOCK_DOCUMENT';
  const findQuantities = (value) => {
    const v = String(value || '').trim();
    // Capture decimal/integer amounts with optional UOM, preserving original wording.
    return [...v.matchAll(/\b\d+(?:[.,]\d+)?(?:\s*(?:PCS?|KG|G|GM|CTN|CARTONS?|BOX(?:ES)?|PACKS?|BAGS?|BOTTLES?|LTR?|ML|TRAYS?|UNITS?))?\b/gi)].map(m=>m[0].trim());
  };
  for (let n=0;n<sourceLines.length;n++) {
    const line=sourceLines[n];
    const matches=[...line.matchAll(skuPattern)];
    if (!matches.length) continue;
    for (let j=0;j<matches.length;j++) {
      const hit=matches[j];
      const rawSku=hit[1] || hit[2];
      const normalized=rawSku.toUpperCase().replace(/[^A-Z0-9]/g,'');
      const masterItem=known.get(normalized);
      const begin=hit.index+hit[0].length;
      const end=matches[j+1]?.index ?? line.length;
      const rest=line.slice(begin,end).replace(/^\s*[-:|]\s*/,'').trim();
      const segments=rest.split(/\s*\|\s*|\t+|\s{2,}/).map(x=>x.trim()).filter(Boolean);
      const nonSkuText=segments.join(' ');
      const values=findQuantities(nonSkuText);
      // Do not misinterpret digits in an item name as a confirmed quantity.
      // Prefer explicit ORDERED/DELIVERED labels, then separated columns.
      const labelledOrdered=rest.match(/\bORDER(?:ED)?\s*[:=]\s*([^|;]+?)(?=\s+DELIVER(?:ED)?\s*[:=]|$)/i)?.[1]?.trim() || '';
      const labelledDelivered=rest.match(/\bDELIVER(?:ED)?\s*[:=]\s*([^|;]+)$/i)?.[1]?.trim() || '';
      let ordered='', delivered='', detailedQty='', expireDate='', quantity='';
      if (isStock) {
        if (segments.length >= 4) {
          // Item | Shelf# | Expire Date | Quantity (location may be present between).
          detailedQty=segments[1] || '';
          expireDate=segments.length>=5 ? segments[3] : segments[2];
          quantity=segments.at(-1) || '';
        } else {
          quantity=rest.match(/\bQUANTITY\s*[:=]\s*([^|;]+)/i)?.[1]?.trim() || '';
          detailedQty=rest.match(/\bSHELF\s*#?\s*[:=]\s*([^|;]+)/i)?.[1]?.trim() || '';
          expireDate=rest.match(/\bEXPIR(?:E|Y)(?:\s*DATE)?\s*[:=]\s*([^|;]+)/i)?.[1]?.trim() || '';
        }
      } else {
        ordered=labelledOrdered; delivered=labelledDelivered;
        if ((!ordered || !delivered) && segments.length >= 3) {
          ordered ||= segments.at(-2); delivered ||= segments.at(-1);
        } else if ((!ordered || !delivered) && values.length >= 2) {
          ordered ||= values.at(-2); delivered ||= values.at(-1);
        }
      }
      const sku=masterItem?.sku || normalized;
      const item=masterItem?.item || '';
      results.push({rowId:`CORRECTED-${n+1}-${j+1}`, sku, stockSku:masterItem?.sku || '', item,
        ordered, delivered, detailedQty, expireDate, quantity,
        match:masterItem?'SKU_EXACT':'SKU_NOT_FOUND',
        status:'REVIEW', reviewReason:'VERIFY_CORRECTED_OCR', ocrText:line});
    }
  }
  return results;
}

async function dnVisionScan(env, imageBase64) {
  const key = String(env.AZURE_VISION_KEY || '').trim();
  const endpoint = String(env.AZURE_VISION_ENDPOINT || 'https://dam-operations-rg.cognitiveservices.azure.com/').trim().replace(/\/+$/, '');
  if (!key) throw new Error('AZURE_VISION_KEY is not configured in Cloudflare.');
  if (!endpoint) throw new Error('AZURE_VISION_ENDPOINT is not configured in Cloudflare.');

  let binary;
  try {
    const clean = String(imageBase64 || '').replace(/^data:image\/[^;]+;base64,/, '');
    const bytes = Uint8Array.from(atob(clean), c => c.charCodeAt(0));
    binary = bytes.buffer;
  } catch {
    throw new Error('Could not decode delivery-note image.');
  }

  // One POST analyzes one single-page delivery-note image. Azure bills the
  // analyzed image/page as the OCR transaction; result polling only retrieves it.
  const analyzeUrl = `${endpoint}/vision/v3.2/read/analyze?readingOrder=natural`;
  const submit = await fetch(analyzeUrl, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/octet-stream',
    },
    body: binary,
  });

  if (!submit.ok) {
    const detail = await submit.text().catch(() => '');
    let message = detail;
    try { message = JSON.parse(detail)?.error?.message || detail; } catch {}
    throw new Error(message || `Azure Vision OCR request failed (${submit.status}).`);
  }

  const operationLocation = submit.headers.get('Operation-Location') || submit.headers.get('operation-location');
  if (!operationLocation) throw new Error('Azure Vision did not return an OCR operation location.');

  let result = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 1000));
    const poll = await fetch(operationLocation, {
      headers: { 'Ocp-Apim-Subscription-Key': key },
    });
    const data = await poll.json().catch(() => ({}));
    if (!poll.ok) throw new Error(data?.error?.message || `Azure OCR result request failed (${poll.status}).`);
    const status = String(data?.status || '').toLowerCase();
    if (status === 'succeeded') { result = data; break; }
    if (status === 'failed') throw new Error(data?.error?.message || 'Azure Vision could not read this delivery note.');
  }
  if (!result) throw new Error('Azure Vision OCR timed out. Please scan again.');

  // Convert Azure Read coordinates into the annotation shape already consumed
  // by DAM's proven row reconstruction and Stocks matching logic.
  const readResults = result?.analyzeResult?.readResults || [];
  const pages = readResults.map(page => ({
    blocks: [{
      paragraphs: (page.lines || []).map(line => ({
        words: (line.words || []).map(word => {
          const b = Array.isArray(word.boundingBox) ? word.boundingBox : [];
          const vertices = [];
          for (let i = 0; i + 1 < b.length; i += 2) vertices.push({ x: Number(b[i] || 0), y: Number(b[i + 1] || 0) });
          return {
            symbols: Array.from(String(word.text || '')).map(ch => ({ text: ch })),
            boundingBox: { vertices },
            confidence: Number(word.confidence || 0),
          };
        }),
      })),
    }],
  }));
  const text = readResults.flatMap(page => (page.lines || []).map(line => String(line.text || ''))).join('\n');
  return { text, pages, azureResult: result };
}

// Gemini is an interpretation layer, never the source of truth. Azure's raw
// transcript/geometry and staff-confirmed quantities remain authoritative.
function dnV2PreserveGeometryRows(items, coordinateRows) {
  const result=[...(items||[])];
  for(const candidate of coordinateRows||[]) {
    const name=String(candidate.printedItem||candidate.item||'').trim();
    const sku=String(candidate.deliverySku||candidate.sku||'').trim().toUpperCase();
    if(!name&&!sku)continue;
    const already=result.some(r=>
      (sku&&sku===String(r.deliverySku||r.sku||'').toUpperCase()&&dnSimilarity(name,r.printedItem||r.item)>=.60) ||
      (name&&dnSimilarity(name,r.printedItem||r.item)>=.84)
    );
    if(!already)result.push({...candidate,rowId:`ADDITIONAL-${result.length+1}`,
      ordered:'',delivered:'',status:'REVIEW',alignmentStatus:'uncertain',
      reviewReason:'Additional detected product row; verify against photo'});
  }
  return result;
}

// V2: never collapse OCR column lists into one quantity cell.
function dnSafeQuantity(value) {
  const v = String(value || '').trim();
  if (!v || v.length > 65 || /[\n\r|;]/.test(v)) return '';
  if ((v.match(/\b\d+(?:[.,]\d+)?\b/g) || []).length > 3) return '';
  if (!/^\s*\d+(?:[.,]\d+)?(?:\s*[A-Za-z0-9.%/-]+){0,5}\s*$/.test(v)) return '';
  return v;
}
function dnV2MatchRows(rows, master, documentType='DELIVERY_NOTE') {
  const bySku = new Map(master.filter(x=>x.sku).map(x=>[String(x.sku).toUpperCase(),x]));
  return (rows || []).map((source, i) => {
    const r = {...source};
    const printedSku = String(r.deliverySku || r.sku || '').trim().toUpperCase();
    const printedName = String(r.printedItem || r.item || '').trim();
    r.deliverySku = printedSku;
    r.printedItem = printedName;
    const skuHit = bySku.get(printedSku);
    const cleanName = printedName.replace(/\[\s*[A-Z0-9._/-]+\s*\]/gi,' ').replace(/^\s*[A-Z]{1,5}[-.]?\d{2,6}\b/i,' ').replace(/^[\s:–—-]+/,'').trim();
    const name = dnBestStock(cleanName, master);
    const strong = name.best && name.best.score >= .79 && name.margin >= .08;
    const agrees = skuHit && dnSimilarity(cleanName, skuHit.item) >= .69;
    let chosen = null;
    if (strong && (!skuHit || !agrees)) { chosen=name.best; r.match=printedSku && printedSku!==chosen.sku?'NAME_CORRECTED':'NAME_MATCH'; }
    else if (skuHit && (agrees || !cleanName)) { chosen=skuHit; r.match='SKU_EXACT'; }
    else if (strong) { chosen=name.best; r.match='NAME_MATCH'; }
    else { r.match=skuHit?'SKU_NAME_CONFLICT':'UNMATCHED'; }
    r.sku = chosen?.sku || printedSku;
    r.stockSku = chosen?.sku || '';
    r.uom = chosen?.stockUom || '';
    r.item = chosen?.item || cleanName || printedName;
    r.score = chosen ? Number((chosen === skuHit ? 1 : name.best?.score || 0).toFixed(3)) : 0;
    r.status = 'REVIEW';
    if (r.match==='NAME_CORRECTED') r.reviewReason = [r.reviewReason,'Printed SKU differs; matched by product name'].filter(Boolean).join('; ');
    if (!chosen) r.reviewReason = [r.reviewReason,'Product not matched to stock master; verify manually'].filter(Boolean).join('; ');
    if (documentType !== 'STOCK_DOCUMENT') {
      r.ordered = dnSafeQuantity(r.ordered);
      r.delivered = dnSafeQuantity(r.delivered);
      // Text-only fallback column ordering is not sufficient proof of row alignment.
      if (r.extractionMethod || (r.alignmentStatus && r.alignmentStatus !== 'geometry')) {
        r.ordered='';r.delivered='';
      }
      // A single OCR quantity cell containing multiple values is never accepted.
    }
    r.rowId ||= `V2-${i+1}`;
    return r;
  });
}

async function dnGeminiInterpret(env, annotation, master, fallbackItems) {
  const key = String(env.GEMINI_API_KEY || '').trim();
  if (!key) return { items: fallbackItems, state: 'NOT_CONFIGURED' };
  const readResults = annotation.azureResult?.analyzeResult?.readResults || [];
  const lines = readResults.flatMap((page, pi) => (page.lines || []).map((line, li) => ({
    id: `P${pi + 1}-L${li + 1}`, page: pi + 1, text: String(line.text || ''),
    boundingBox: line.boundingBox || [],
    words: (line.words || []).map((w, wi) => ({ id: `P${pi + 1}-L${li + 1}-W${wi + 1}`,
      text: String(w.text || ''), boundingBox: w.boundingBox || [], confidence: w.confidence ?? null }))
  })));
  const skuMaster = master.filter(x => x.sku).slice(0, 1500).map(x => ({ sku: x.sku, item: x.item, uom: x.stockUom || "" }));
  const prompt = `You reconstruct DAM UNITED delivery-note tables from Azure OCR.
OCR may be column-wise, row-wise, or mixed. Use physical bounding boxes before text order.
Preserve every physical product row, including crossed-out or unreadable rows. Never invent a SKU, quantity or missing row. Never infer DELIVERED=ORDERED.
If a quantity is absent, use null. Do not shift all following values based only on count or matching units.
Read the printed SKU even if it is not in the master. Preserve the original printed product name and printed SKU. The server will independently resolve against the branch stock master, prioritizing a strong product-name match when printed SKU conflicts. Never omit an item because its SKU or name is unmatched.
Do not mistake wrapped product text for a new row unless visual evidence supports a separate physical row.
Every uncertain association must be marked needs_review. Preserve full unit strings and the 90 ordered vs 30 delivered discrepancy. Only fill ordered_raw and delivered_raw when independently and unambiguously assigned to this physical row by OCR bounding boxes; otherwise return null. Never put a column list into a single cell.
Output ONLY JSON: {"product_rows":[{"sku":string|null,"product_name":string|null,"ordered_raw":string|null,"delivered_raw":string|null,"needs_review":boolean,"review_reasons":string[],"ocr_line_ids":string[],"alignment_status":"geometry"|"inferred_text"|"uncertain"}],"document_warnings":string[]}.
If you cannot distinguish rows, emit an uncertain row with null values, not a guessed value.
INPUT:\n${JSON.stringify({ocr_text:annotation.text,ocr_lines:lines,sku_master:skuMaster}).slice(0,170000)}`;
  const configuredModel = 'gemma-4-31b-it'; // Fixed model: no paid-model auto-selection.
  if (!/^[a-zA-Z0-9._-]{3,70}$/.test(configuredModel)) throw new Error('Invalid GEMINI_MODEL setting');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  let payload;
  const requestBody = JSON.stringify({
    contents:[{parts:[{text:prompt}]}],
    generationConfig:{temperature:0,maxOutputTokens:8192}
  });
  const callModel = async (model) => {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method:'POST', signal:controller.signal,
      headers:{'Content-Type':'application/json','x-goog-api-key':key}, body:requestBody
    });
    if (!response.ok) {
      const errorPayload = await response.json().catch(() => ({}));
      // Only the API's public error message is logged; never log request headers or secrets.
      const detail = String(errorPayload?.error?.message || '').slice(0,450);
      const error = new Error(`Gemma HTTP ${response.status} (model ${model})${detail ? ': '+detail : ''}`);
      error.httpStatus = response.status;
      throw error;
    }
    const result = await response.json();
    const content = (result.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('');
    // Gemma may return JSON in a Markdown code fence. Accept only a JSON object.
    const cleaned = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/,'').trim();
    return JSON.parse(cleaned);
  };
  try {
    payload = await callModel(configuredModel);
    console.log('Gemma interpretation model:', configuredModel);
  } finally { clearTimeout(timer); }
  if (!Array.isArray(payload?.product_rows) || !payload.product_rows.length || payload.product_rows.length > 120) throw new Error('Gemma returned invalid product rows');
  const lineIds = new Set(lines.map(x => x.id));
  const items = payload.product_rows.map((row, i) => {
    const printedSku = String(row.sku || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const printedName = String(row.product_name || '').trim().slice(0,250);
    const refs = Array.isArray(row.ocr_line_ids) ? row.ocr_line_ids.filter(x => lineIds.has(x)).slice(0, 30) : [];
    const reasons = Array.isArray(row.review_reasons) ? row.review_reasons.map(String).slice(0, 8) : [];
    const alignment = ['geometry','inferred_text','uncertain'].includes(row.alignment_status) ? row.alignment_status : 'uncertain';
    // Only geometry-backed, referenced quantities are eligible for automatic filling.
    const quantitiesTrusted = alignment === 'geometry' && refs.length > 0 && !row.needs_review;
    const ordered = quantitiesTrusted && typeof row.ordered_raw === 'string' ? dnSafeQuantity(row.ordered_raw) : '';
    const delivered = quantitiesTrusted && typeof row.delivered_raw === 'string' ? dnSafeQuantity(row.delivered_raw) : '';
    if (!quantitiesTrusted || !ordered || !delivered) reasons.push('Check quantities against the original document');
    return { rowId:`DOC-${i+1}`,sku:printedSku,deliverySku:printedSku,stockSku:'',
      item:printedName,printedItem:printedName,ordered,delivered,
      quantity:'',detailedQty:'',expireDate:'',status:'REVIEW',match:'REVIEW',
      reviewReason:[...new Set(reasons)].join('; ') || 'Verify document row',
      alignmentStatus:alignment,ocrLineIds:refs,
      ocrText:refs.map(id => lines.find(l => l.id === id)?.text || '').join(' | ') || printedName,
      crossedOut:!!row.crossed_out };
  });
  return { items, state:'READY', warnings:Array.isArray(payload.document_warnings)?payload.document_warnings.slice(0,15):[] };
}

// Extract all valid interpretations; ambiguous numeric dates require staff confirmation.
function detectedDeliveryDates(pages) {
  const dates = new Set();
  for (const page of pages) {
    const text = String(page || '').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
    const pattern = /(?<![\d/.-])(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})(?![\d/.-])/g;
    for (const match of text.matchAll(pattern)) {
      const parts=match[1].split(/[-/.]/);
      const interpretations=parts[0].length===4?[parts]:[[parts[2],parts[1],parts[0]],[parts[2],parts[0],parts[1]]];
      for(const [y,m,d] of interpretations){
        const iso=`${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`;
        const date=new Date(iso+'T00:00:00Z');
        if(y!=='0000'&&Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso) dates.add(iso);
      }
    }
  }
  return [...dates];
}
function deliveryDateWarning(pages, selectedISO, referenceISO) {
  const dates=detectedDeliveryDates(pages);
  const display=iso=>iso.split('-').reverse().join('/');
  if(!dates.length) return 'Delivery date could not be detected reliably. Check the original document and scan a clear image containing the delivery date.';
  const reference=dates.length===1?dates[0]:referenceISO;
  if(!dates.includes(reference)) return 'Select the correct delivery date from the detected document dates.';
  if(reference!==selectedISO) return `Delivery Date Mismatch\nDelivery note date: ${display(reference)}\nSelected date: ${display(selectedISO)}\nPlease edit the selected date before submitting.`;
  return '';
}

function dnMetaFromText(text) {
  const t = String(text || '');
  const note = t.match(/(?:DELIVERY\s*(?:NOTE|NO|NUMBER)|DN\s*(?:NO)?)[\s:#-]*([A-Z0-9/-]{3,})/i);
  const dates=detectedDeliveryDates([t]);
  const iso=dates.length===1?dates[0]:'';
  return { deliveryNoteNo:note?.[1] || '', deliveryDate:iso, supplier:'' };
}

async function dnEnsureDeliverySheet(env, spreadsheetId) {
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties`;
  const response = await googleRequest(env, token => fetch(metaUrl,{headers:{Authorization:`Bearer ${token}`}}));
  const meta = await response.json();
  if (!response.ok) throw new Error(meta?.error?.message || 'Could not inspect Delivery Note tab.');

  let sheet = (meta.sheets || []).find(s => s?.properties?.title === 'Delivery Note');
  if (!sheet) {
    const addUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`;
    const addRes = await googleRequest(env, token => fetch(addUrl,{
      method:'POST',
      headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
      body:JSON.stringify({requests:[{addSheet:{properties:{title:'Delivery Note',gridProperties:{frozenRowCount:1}}}}]})
    }));
    const addData = await addRes.json();
    if (!addRes.ok) throw new Error(addData?.error?.message || 'Could not create Delivery Note tab.');
    sheet = addData?.replies?.[0]?.addSheet;
  }

  const sheetId = Number(sheet?.properties?.sheetId ?? sheet?.sheetId);
  const headers = ["Timestamp","Transaction ID","Branch","Delivery Note No","Delivery Date","Supplier","Pages","Total Items","Items Data","Submitted By","OCR Raw","Order Type"];
  // M:N are reserved for the existing daily scan counter. O:P are per-note metadata.
  const gridColumns=Number(sheet?.properties?.gridProperties?.columnCount||0);
  if(gridColumns&&gridColumns<16){
    const resizeUrl=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`;
    const resize=await googleRequest(env,token=>fetch(resizeUrl,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requests:[{appendDimension:{sheetId,dimension:'COLUMNS',length:16-gridColumns}}]})}));
    if(!resize.ok)throw Error('Could not extend Delivery Note columns for original OCR and receipt time.');
  }
  const rows = await getSheetValues(env, spreadsheetId, "'Delivery Note'!A1:P2");
  if (!rows.length || String(rows[0]?.[0] || '').trim() !== 'Timestamp') {
    await batchWriteSheet(env, spreadsheetId, [{ range:"'Delivery Note'!A1:L1", values:[headers] }]);
  }

  // Existing sheets keep columns A:K unchanged; add the new field in L only.
  if (rows.length && String(rows[0]?.[0] || '').trim() === 'Timestamp' && String(rows[0]?.[11] || '').trim() !== 'Order Type') {
    if (String(rows[0]?.[11] || '').trim()) throw new Error('Delivery Note column L already contains another header; cannot safely add Order Type.');
    await batchWriteSheet(env, spreadsheetId, [{range:"'Delivery Note'!L1",values:[["Order Type"]]}]);
  }

  const extraHeaders=["Original OCR","Received Time"];
  if(extraHeaders.some((name,i)=>String(rows[0]?.[14+i]||'').trim()&&String(rows[0]?.[14+i]).trim()!==name))throw Error('Delivery Note column O or P already has another header.');
  if(extraHeaders.some((name,i)=>String(rows[0]?.[14+i]||'').trim()!==name)){
    await batchWriteSheet(env,spreadsheetId,[{range:"'Delivery Note'!O1:P1",values:[extraHeaders]}]);
  }

  if (Number.isFinite(sheetId)) {
    const formatUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`;
    const widths = [155,210,120,180,125,180,70,90,620,150,360,150];
    const requests = [
      { updateSheetProperties:{ properties:{sheetId,gridProperties:{frozenRowCount:1}}, fields:'gridProperties.frozenRowCount' } },
      { repeatCell:{ range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:12}, cell:{userEnteredFormat:{textFormat:{bold:true},wrapStrategy:'WRAP',verticalAlignment:'MIDDLE'}}, fields:'userEnteredFormat(textFormat,wrapStrategy,verticalAlignment)' } },
      { repeatCell:{ range:{sheetId,startRowIndex:1,startColumnIndex:0,endColumnIndex:12}, cell:{userEnteredFormat:{wrapStrategy:'WRAP',verticalAlignment:'TOP'}}, fields:'userEnteredFormat(wrapStrategy,verticalAlignment)' } },
    ];
    requests.push({repeatCell:{range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:14,endColumnIndex:16},cell:{userEnteredFormat:{textFormat:{bold:true},wrapStrategy:'WRAP'}},fields:'userEnteredFormat(textFormat,wrapStrategy)'}});
    requests.push({updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:14,endIndex:15},properties:{pixelSize:360},fields:'pixelSize'}},{updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:15,endIndex:16},properties:{pixelSize:130},fields:'pixelSize'}});
    widths.forEach((pixelSize, i) => requests.push({updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:i,endIndex:i+1},properties:{pixelSize},fields:'pixelSize'}}));
    await googleRequest(env, token => fetch(formatUrl,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requests})}));
  }
  return { sheetId };
}

async function dnDuplicateExists(env, spreadsheetId, deliveryNoteNo) {
  const target = dnNormalize(deliveryNoteNo);
  if (!target) return false;
  let rows = [];
  try { rows = await getSheetValues(env, spreadsheetId, "'Delivery Note'!D2:D"); } catch { return false; }
  return rows.some(row => dnNormalize(row?.[0]) === target);
}

function dnItemsCell(items) {
  return items.map((x, i) =>
    `${i + 1}. ${String(x.sku || x.stockSku || '').trim()} | ${String(x.item || '').trim()} | UOM: ${String(x.uom || '').trim() || '-'} | PRINTED SKU: ${String(x.deliverySku || '').trim() || '-'} | ${x.quantity !== undefined && x.quantity !== "" ? `DETAILED QTY: ${String(x.detailedQty || "")} | EXPIRE: ${String(x.expireDate || "")} | QTY: ${String(x.quantity || "")}` : `ORDERED: ${String(x.ordered || "").trim()} | DELIVERED: ${String(x.delivered || "").trim()}`}`
  ).join('\n');
}

async function dnFormatAppendedRow(env, spreadsheetId, sheetId, rowNumber, itemCount) {
  if (!Number.isFinite(sheetId) || !rowNumber) return;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`;
  const pixelSize = Math.max(42, Math.min(420, 26 + Number(itemCount || 1) * 22));
  const requests = [
    { updateDimensionProperties:{range:{sheetId,dimension:'ROWS',startIndex:rowNumber-1,endIndex:rowNumber},properties:{pixelSize},fields:'pixelSize'} },
    { repeatCell:{range:{sheetId,startRowIndex:rowNumber-1,endRowIndex:rowNumber,startColumnIndex:0,endColumnIndex:11},cell:{userEnteredFormat:{wrapStrategy:'WRAP',verticalAlignment:'TOP'}},fields:'userEnteredFormat(wrapStrategy,verticalAlignment)'} },
  ];
  await googleRequest(env, token => fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requests})}));
}

function dnSaudiDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const get = (type) => parts.find(p => p.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// Schedule only: Riyadh operational day starts at 04:00 (UTC+03:00).
// Shift the instant before formatting; scan quotas retain calendar-day logic.
function dnScheduleOperationalDate(now = new Date()) {
  const shifted = new Date(now.getTime() - 4 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(shifted);
  const get = type => parts.find(p => p.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// Daily delivery schedule: one cell per branch/date, atomic revision guard.
const DN_SCHEDULE_TAB='Delivery Schedule', DN_SCHEDULE_REV='DAM_DELIVERY_SCHEDULE_REV';
const DN_SCHEDULE_TYPES=['DRY','FOOD','BAKERY'];
async function dnSchedule(env,brand,code,selection,expectedDate) {
  const id=env[brand==='bart'?'MASTER_SHEET_ID':brand.toUpperCase()+'_MASTER_SHEET_ID'];
  if(!id)throw Error('Brand master sheet is not configured.');
  const today=dnScheduleOperationalDate(), display=today.split('-').reverse().join('/');
  if(selection!==null && expectedDate!==today)throw Error('The delivery schedule day has changed (4:00 AM Saudi time). Check again or reopen the delivery page.');
  const google=async(suffix,body)=>{
    const res=await googleRequest(env,token=>fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}${suffix}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));
    const data=await res.json();if(!res.ok)throw Error(data.error?.message||'Delivery schedule sheet operation failed.');return data;
  };
  const directory=selection===null?null:(brand==='bart'?await readBartMaster(env):await extraBranchDirectory(env,brand));
  if(directory&&!directory.some(b=>b.code===code))throw Error('Branch not found in master sheet.');
  const cell=stringValue=>({userEnteredValue:{stringValue}});
  for(let attempt=0;attempt<4;attempt++){
    const meta=await google('?fields=sheets.properties(sheetId,title,gridProperties),namedRanges(namedRangeId,name)');
    const sheet=meta.sheets?.find(x=>x.properties.title===DN_SCHEDULE_TAB)?.properties;
    const rev=meta.namedRanges?.find(x=>x.name===DN_SCHEDULE_REV);
    const rows=sheet?await getSheetValues(env,id,"'Delivery Schedule'"):[];
    const headers=rows[0]||[];
    if(headers.length&&(headers[0]!=='Branch Code'||headers[1]!=='Branch Name'))throw Error('Delivery Schedule headers do not match. Contact admin.');
    let row=rows.findIndex((r,i)=>i>0&&String(r[0]).trim().toUpperCase()===code), col=headers.indexOf(display);
    if(rows.filter((r,i)=>i>0&&String(r[0]).trim().toUpperCase()===code).length>1||headers.filter(h=>h===display).length>1)throw Error('Duplicate schedule rows or dates. Contact admin.');
    if(row>0&&col>=2&&String(rows[row]?.[col]||'').trim())return {success:true,submitted:true,date:today,value:rows[row][col]};
    if(selection===null)return {success:true,submitted:false,date:today};
    const sheetId=sheet?.sheetId??184726502;
    const requests=[];
    const nextHeaders=headers.length?[...headers]:['Branch Code','Branch Name','15/12/2026','16/12/2026','17/12/2026'];
    // Fill missing calendar dates since the schedule start, retaining existing columns.
    for(let d=new Date('2026-12-15T00:00:00Z');d.toISOString().slice(0,10)<=today;d.setUTCDate(d.getUTCDate()+1)){
      const h=d.toISOString().slice(0,10).split('-').reverse().join('/');if(!nextHeaders.includes(h))nextHeaders.push(h);
    }
    if(!nextHeaders.includes(display))nextHeaders.push(display);
    col=nextHeaders.indexOf(display);
    const newBranches=directory.filter((b,i)=>directory.findIndex(x=>x.code===b.code)===i).filter(b=>!rows.some((r,i)=>i>0&&String(r[0]).trim().toUpperCase()===b.code));
    const start=Math.max(1,rows.length);
    if(row<0)row=start+newBranches.findIndex(b=>b.code===code);
    const neededRows=Math.max(start+newBranches.length,row+1,2),neededCols=nextHeaders.length;
    if(!sheet)requests.push({addSheet:{properties:{sheetId,title:DN_SCHEDULE_TAB,gridProperties:{rowCount:Math.max(100,neededRows),columnCount:Math.max(26,neededCols),frozenRowCount:1,frozenColumnCount:2}}}});
    else {
      if(neededRows>sheet.gridProperties.rowCount)requests.push({appendDimension:{sheetId,dimension:'ROWS',length:neededRows-sheet.gridProperties.rowCount}});
      if(neededCols>sheet.gridProperties.columnCount)requests.push({appendDimension:{sheetId,dimension:'COLUMNS',length:neededCols-sheet.gridProperties.columnCount}});
    }
    if(rev)requests.push({deleteNamedRange:{namedRangeId:rev.namedRangeId}});
    requests.push({addNamedRange:{namedRange:{namedRangeId:crypto.randomUUID(),name:DN_SCHEDULE_REV,range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}});
    const write=(r,c,values)=>({updateCells:{start:{sheetId,rowIndex:r,columnIndex:c},rows:values.map(v=>({values:v.map(cell)})),fields:'userEnteredValue'}});
    if(nextHeaders.length!==headers.length)requests.push(write(0,0,[nextHeaders]));
    if(newBranches.length)requests.push(write(start,0,newBranches.map(b=>[b.code,b.name])));
    const value=DN_SCHEDULE_TYPES.map(t=>`${t}: ${selection.includes(t)?'YES':'NO'}`).join('\n');
    requests.push(write(row,col,[[value]]));
    requests.push({repeatCell:{range:{sheetId,startRowIndex:row,endRowIndex:row+1,startColumnIndex:col,endColumnIndex:col+1},cell:{userEnteredFormat:{wrapStrategy:'WRAP'}},fields:'userEnteredFormat.wrapStrategy'}});
    try{await google(':batchUpdate',{requests});return {success:true,submitted:true,date:today,value};}catch(e){if(attempt===3)throw e;}
  }
}

async function dnGetScanUsage(env, spreadsheetId) {
  await dnEnsureDeliverySheet(env, spreadsheetId);
  const today = dnSaudiDate();
  let rows = [];
  try { rows = await getSheetValues(env, spreadsheetId, "'Delivery Note'!M1:N2"); } catch {}
  const savedDate = String(rows?.[1]?.[0] || '').trim();
  const savedCount = Number(rows?.[1]?.[1] || 0);
  const used = savedDate === today && Number.isFinite(savedCount) ? Math.max(0, savedCount) : 0;
  return { date: today, used, remaining: Math.max(0, 3 - used), limit: 3 };
}

async function dnConsumeScan(env, spreadsheetId) {
  const usage = await dnGetScanUsage(env, spreadsheetId);
  if (usage.used >= usage.limit) return { ...usage, allowed: false };
  const next = usage.used + 1;
  await batchWriteSheet(env, spreadsheetId, [
    { range: "'Delivery Note'!M1:N2", values: [
      ['Daily Scan Date', 'Daily Scan Count'],
      [usage.date, next]
    ] }
  ]);
  return { date: usage.date, used: next, remaining: Math.max(0, usage.limit - next), limit: usage.limit, allowed: true };
}

function dnTransactionId(branchCode) {
  return `DN-${String(branchCode||'BART').toUpperCase()}-${Date.now()}-${crypto.randomUUID().slice(0,8).toUpperCase()}`;
}


/* ============================================================
   GLOR / MOOMA — additive brand isolation for delivery and admin
   Master passwords are NEVER returned to browser responses.
============================================================ */
const EXTRA_BRANDS = {
  glor: { envKey: 'GLOR_MASTER_SHEET_ID', gid: 627415313, prefix: 'G' },
  mooma: { envKey: 'MOOMA_MASTER_SHEET_ID', gid: 0, prefix: 'M' },
};
const extraHeader = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Delivery Note routes must use the credentials for their own brand.
// The legacy stock modules and BART credentials remain untouched.
// Brand-specific token IDs also prevent cross-brand token-cache reuse.
function dnGoogleEnv(env, brand) {
  if (brand === 'bart') return env;
  if (brand !== 'glor' && brand !== 'mooma') {
    throw new Error('Unsupported Delivery Note brand.');
  }

  const prefix = brand.toUpperCase();
  const email = env[`${prefix}_GOOGLE_CLIENT_EMAIL`];
  const privateKey = env[`${prefix}_GOOGLE_PRIVATE_KEY`];

  // Preserve existing shared-account deployments when no brand-specific
  // credentials have been configured. Never mix a brand email with a BART key.
  if (!email && !privateKey) return env;
  if (!email || !privateKey) {
    throw new Error(`${prefix} Delivery Notes: configure both ${prefix}_GOOGLE_CLIENT_EMAIL and ${prefix}_GOOGLE_PRIVATE_KEY.`);
  }

  return Object.assign(Object.create(env), {
    GOOGLE_CLIENT_EMAIL: email,
    GOOGLE_PRIVATE_KEY: privateKey,
    GOOGLE_CLIENT_EMAIL_2: undefined,
    GOOGLE_PRIVATE_KEY_2: undefined,
    DN_GOOGLE_ACCOUNT_ID: `${brand}-delivery`,
  });
}

// Delivery-only credentials: reuse a complete configured pair for the approved account.
function dnStaffGoogleEnv(env, brand) {
  if (brand === 'bart') return env;
  const expected = 'variance-calculator@variance-calculator.iam.gserviceaccount.com';
  const prefixes = [brand.toUpperCase()+'_', 'GLOR_', 'MOOMA_', '', 'ADMIN_', 'TOP_MANAGEMENT_'];
  const pairs = prefixes.map(p=>[env[p+'GOOGLE_CLIENT_EMAIL'],env[p+'GOOGLE_PRIVATE_KEY']]);
  pairs.push([env.GOOGLE_CLIENT_EMAIL_2,env.GOOGLE_PRIVATE_KEY_2],[env.ADMIN_GOOGLE_CLIENT_EMAIL_2,env.ADMIN_GOOGLE_PRIVATE_KEY_2]);
  const pair = pairs.find(([email,key])=>String(email||'').trim().toLowerCase()===expected && key);
  if (!pair) throw Error(`${brand.toUpperCase()} Delivery Notes: approved Google service account credentials are not configured.`);
  return Object.assign(Object.create(env), {GOOGLE_CLIENT_EMAIL:pair[0],GOOGLE_PRIVATE_KEY:pair[1],GOOGLE_CLIENT_EMAIL_2:undefined,GOOGLE_PRIVATE_KEY_2:undefined,DN_GOOGLE_ACCOUNT_ID:`${brand}-staff-delivery`});
}
function dnSessionSecret(env,brand) {
  return String(env.DELIVERY_SESSION_SECRET || adminLoginSecret(env) || dnStaffGoogleEnv(env,brand).GOOGLE_PRIVATE_KEY || '');
}
async function dnStaffToken(env,brand,branch) {
  const secret=dnSessionSecret(env,brand);
  if(!secret) throw Error('Delivery session signing secret missing.');
  const payload=adminB64Url(new TextEncoder().encode(JSON.stringify({role:'delivery-staff',brand,branch:String(branch).trim().toUpperCase(),exp:Date.now()+8*60*60*1000})));
  return `${payload}.${await adminSign('delivery-session:'+payload,secret)}`;
}
async function dnStaffClaims(request,env,brand) {
  try {
    const [payload,sig,...extra]=String(request.headers.get('X-Delivery-Token')||'').split('.');
    if(!payload||!sig||extra.length)return null;
    const secret=dnSessionSecret(env,brand); if(!secret)return null;
    const expected=await adminSign('delivery-session:'+payload,secret);
    if(expected.length!==sig.length)return null;
    let diff=0;for(let i=0;i<sig.length;i++)diff|=sig.charCodeAt(i)^expected.charCodeAt(i);if(diff)return null;
    const raw=payload.replace(/-/g,'+').replace(/_/g,'/');
    const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw+'='.repeat((4-raw.length%4)%4)),x=>x.charCodeAt(0))));
    return data.role==='delivery-staff'&&data.brand===brand&&data.exp>Date.now()?data:null;
  }catch{return null;}
}

async function extraMasterTab(env, brand) {
  const config = EXTRA_BRANDS[brand];
  if (!config) throw Error('Unsupported brand.');
  const forced = env[`${brand.toUpperCase()}_MASTER_TAB`];
  if (forced) return String(forced);
  const id = env[config.envKey];
  if (!id) throw Error(`${config.envKey} not configured.`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}?fields=sheets.properties`;
  const response = await googleRequest(env, token => fetch(url,{headers:{Authorization:`Bearer ${token}`}}));
  const json = await response.json();
  if (!response.ok) throw Error(json?.error?.message || 'Master sheet metadata unavailable.');
  const gid = Number(env[`${brand.toUpperCase()}_MASTER_GID`] ?? config.gid);
  const tab = (json.sheets || []).find(x => Number(x?.properties?.sheetId) === gid);
  if (!tab?.properties?.title) throw Error(`${brand.toUpperCase()} master gid ${gid} not found.`);
  return tab.properties.title;
}
async function extraBranchDirectory(env, brand, requireAllSheets = false) {
  const cfg = EXTRA_BRANDS[brand];
  if (!cfg) throw Error('Unsupported brand.');
  const id = env[cfg.envKey];
  if (!id) throw Error(`${cfg.envKey} missing.`);
  const tab = await extraMasterTab(env,brand);
  const rows = await getSheetValues(env,id,`'${tab.replace(/'/g,"''")}'!A:Z`);
  if (!rows.length) throw Error('Master branch sheet is empty.');
  const headers = rows[0].map(extraHeader);
  const ci = headers.indexOf('branchcode'), ni = headers.indexOf('branchname'), si = headers.indexOf('sheetid');
  if (ci < 0 || ni < 0 || si < 0) throw Error(`${brand.toUpperCase()} master must contain BranchCode, BranchName and SheetID headers.`);
  const directory = rows.slice(1).map(r => ({
    code: String(r[ci] || '').trim().toUpperCase(),
    name: String(r[ni] || '').trim(),
    sheet_id: String(r[si] || '').trim(),
  })).filter(r => r.code.startsWith(cfg.prefix) && r.name);
  if(requireAllSheets && directory.some(r=>!r.sheet_id))throw Error("Missing SheetID for "+directory.filter(r=>!r.sheet_id).map(r=>r.code).join(", "));
  return directory.filter(r=>r.sheet_id);
}
async function dnBrandBranch(env, brand, code) {
  if (brand === 'bart') return getBartBranchGoogle(env,code);
  const branches = await extraBranchDirectory(env,brand);
  return branches.find(b => b.code === String(code || '').trim().toUpperCase()) || null;
}
async function extraAdminOverview(env, brand) {
  const branches = await extraBranchDirectory(env,brand);
  const results = await Promise.allSettled(branches.map(async branch => {
    const rows = await getSheetValues(env,branch.sheet_id,'Stocks!A:Z');
    const stockItems = dnStockMaster(rows);
    return {code:branch.code,name:branch.name,stockItems:stockItems.length,stocksRows:rows.length};
  }));
  return {
    success:true,brand:brand.toUpperCase(),branchCount:branches.length,
    branches:branches.map((b,i)=> results[i].status === 'fulfilled' ? results[i].value : ({code:b.code,name:b.name,stockItems:null,stocksRows:null,error:'Stocks tab could not be read.'})),
    readOnly:true,
  };
}

/* GLOR / MOOMA Streamlit reporting: read-only, brand-isolated and cached.
   Uses the same response contract as BART's Streamlit Report Page.
   No staff write endpoint or existing BART admin handler is changed. */
async function extraAdminStockBundle(env, brand, force = false) {
  const scopedEnv = dnGoogleEnv(env, brand);
  const directory = await adminCached(`streamlit:${brand}:master`, ADMIN_TTL.MASTER, force,
    () => extraBranchDirectory(scopedEnv, brand));
  const branches = directory.value.map(b => ({ code: b.code, name: b.name, sheetId: b.sheet_id }));
  const results = await adminMapLimit(branches, 4, async branch => {
    try {
      const cached = await adminCached(`streamlit:${brand}:stocks:${branch.code}`, 6 * 60 * 60 * 1000, force,
        () => getSheetValues(scopedEnv, branch.sheetId, 'Stocks'));
      return { branch, rows: cached.value, ok: true };
    } catch (error) {
      console.error('STREAMLIT BRAND STOCK READ FAILED', brand, branch.code, error);
      return { branch, rows: [], ok: false, error: error.message };
    }
  });
  return { branches, results };
}
async function extraAdminInventory(env, brand, selectedDate, force = false) {
  const date = String(selectedDate || getJeddahYesterdayISO()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T00:00:00Z`))) {
    throw new Error('Invalid stock date. Use YYYY-MM-DD.');
  }
  const cached = await adminCached(`streamlit:${brand}:inventory:${date}`, 6 * 60 * 60 * 1000, force, async () => {
    const {branches,results} = await extraAdminStockBundle(env,brand,force);
    return {
      date, branches: branches.map(({code,name})=>({code,name})), branchCount:branches.length,
      loadedBranchCount:results.filter(x=>x.ok).length,
      failedBranches:results.filter(x=>!x.ok).map(x=>({code:x.branch.code,name:x.branch.name,error:x.error})),
      ...adminProcessStock(results,date,branches.map(b=>b.name)),
    };
  });
  return {success:true,brand:brand.toUpperCase(),source:cached.source,generatedAt:new Date().toISOString(),...cached.value};
}
async function extraAdminDateRange(env, brand, startDate, endDate, force = false) {
  const dates = adminDateList(startDate,endDate);
  const cached = await adminCached(`streamlit:${brand}:history:${startDate}:${endDate}`, 6 * 60 * 60 * 1000, force, async () => {
    const {branches,results} = await extraAdminStockBundle(env,brand,force);
    const names = branches.map(b=>b.name);
    const byDate = {};
    for (const date of dates) byDate[date] = adminProcessStock(results,date,names);
    return {
      startDate,endDate,dates,branches:branches.map(({code,name})=>({code,name})),
      failedBranches:results.filter(x=>!x.ok).map(x=>({code:x.branch.code,name:x.branch.name,error:x.error})),
      byDate,
    };
  });
  return {success:true,brand:brand.toUpperCase(),source:cached.source,generatedAt:new Date().toISOString(),...cached.value};
}

/* ============================================================
   WORKER
============================================================ */


/* BART ITEM MANAGEMENT: Google Sheets only, no D1/R2/KV. Each branch operation
   is a separate HTTP invocation to stay under Worker subrequest limits. */
const BART_ITEM_UOMS = new Set(['PCS','Gram','ML']);
const bartItemNorm = v => String(v ?? '').trim().replace(/\s+/g,' ').toUpperCase();
const bartItemName = v => String(v ?? '').trim().replace(/\s+/g,' ').replace(/\b\p{L}/gu,c=>c.toUpperCase());
const bartItemSku = v => bartItemNorm(v);
function bartItemValidate(item) {
  const name=bartItemName(item.item), sku=bartItemSku(item.sku), uom=String(item.uom||'').trim();
  if (!name || name.length>180 || !sku || sku.length>60 || !/^[A-Z0-9][A-Z0-9._/-]*$/.test(sku) || !BART_ITEM_UOMS.has(uom)) throw Error('Valid item name, SKU and UOM (PCS, Gram, ML) are required.');
  return {item:name,sku,uom};
}
function bartItemBase64(bytes) { return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
async function bartItemSign(env, payload) {
  const secret=String(env.BART_ALTER_ITEMS_PASSWORD||env.ADMIN_API_KEY||'');
  if (!secret) throw Error('Configure BART_ALTER_ITEMS_PASSWORD in Cloudflare.');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return bartItemBase64(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload))));
}
async function bartItemToken(env, claims) {
  const payload=bartItemBase64(new TextEncoder().encode(JSON.stringify({...claims,exp:Date.now()+30*60*1000})));
  return `${payload}.${await bartItemSign(env,payload)}`;
}
async function bartItemClaims(request,env) {
  const token=String(request.headers.get('X-Bart-Items-Token')||'');
  const [payload,sig,...extra]=token.split('.');
  if (!payload||!sig||extra.length) return null;
  const expected=await bartItemSign(env,payload);
  if (expected.length!==sig.length) return null;
  let diff=0;for(let i=0;i<sig.length;i++)diff|=expected.charCodeAt(i)^sig.charCodeAt(i);
  if(diff)return null;
  try { const raw=payload.replace(/-/g,'+').replace(/_/g,'/');const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw+'='.repeat((4-raw.length%4)%4)),x=>x.charCodeAt(0))));return data.exp>Date.now()?data:null; }catch{return null;}
}
const BART_ITEMS_CACHE=new Map();
async function bartItemsBranches(env) {
  const cached=BART_ITEMS_CACHE.get('branches');if(cached&&cached.exp>Date.now())return cached.value;
  const value=await adminReadBartMaster(env);
  BART_ITEMS_CACHE.set('branches',{value,exp:Date.now()+5*60*1000});return value;
}
async function bartItemsBranch(env,code) {
  const branch=(await bartItemsBranches(env)).find(x=>x.code===code);
  if(!branch)throw Error(`Unknown BART branch ${code}.`);
  return branch;
}
async function bartItemsRows(env,branch,force=false) {
  const key=`rows:${branch.code}`,cached=BART_ITEMS_CACHE.get(key);
  if(!force&&cached&&cached.exp>Date.now())return cached.value;
  const rows=await getSheetValues(env,branch.sheetId,'Stocks!A:C');
  const value=rows.map((r,i)=>({row:i+1,item:String(r[0]||'').trim(),sku:bartItemSku(r[1]),uom:String(r[2]||'').trim()})).filter(x=>x.sku&&x.item);
  BART_ITEMS_CACHE.set(key,{value,exp:Date.now()+90*1000});return value;
}
async function bartItemsSheetId(env,branch) {
  const key=`sheetgid:${branch.code}`,cached=BART_ITEMS_CACHE.get(key);
  if(cached&&cached.exp>Date.now())return cached.value;
  const url=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(branch.sheetId)}?fields=sheets.properties(sheetId,title)`;
  const res=await googleRequest(env,token=>fetch(url,{headers:{Authorization:`Bearer ${token}`}}));
  const json=await res.json();const id=json.sheets?.find(x=>x.properties?.title==='Stocks')?.properties?.sheetId;
  if(!Number.isInteger(id))throw Error(`Stocks tab missing for ${branch.code}.`);
  BART_ITEMS_CACHE.set(key,{value:id,exp:Date.now()+60*60*1000});return id;
}
async function bartItemsMutate(env,branch,operations) {
  const gid=await bartItemsSheetId(env,branch);
  const requests=[];
  for(const op of operations){
    if(op.type==='insert'){
      requests.push({insertDimension:{range:{sheetId:gid,dimension:'ROWS',startIndex:79,endIndex:80},inheritFromBefore:true}});
      requests.push({updateCells:{start:{sheetId:gid,rowIndex:79,columnIndex:0},rows:[{values:[op.item,op.sku,op.uom].map(x=>({userEnteredValue:{stringValue:x}}))}],fields:'userEnteredValue'}});
    } else {
      for(const [field,col] of [['item',0],['sku',1],['uom',2]])if(Object.prototype.hasOwnProperty.call(op.changes,field)){
        requests.push({updateCells:{start:{sheetId:gid,rowIndex:op.row-1,columnIndex:col},rows:[{values:[{userEnteredValue:{stringValue:op.changes[field]}}]}],fields:'userEnteredValue'}});
      }
    }
  }
  if(!requests.length)return;
  const url=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(branch.sheetId)}:batchUpdate`;
  const res=await googleRequest(env,token=>fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requests})}));
  if(!res.ok)throw Error(`Google Sheets update failed: ${res.status}`);
  BART_ITEMS_CACHE.delete(`rows:${branch.code}`);
  invalidateBartStockMemory([branch.code]);
}
async function bartItemsApi(request,env,url) {
  try {
    const path=url.pathname.split('/').pop();
    if(path==='admin-login'&&request.method==='POST'){
      const body=await request.json();const secret=String(env.BART_ALTER_ITEMS_PASSWORD||'');
      if(!secret)return jsonResponse({success:false,message:'BART_ALTER_ITEMS_PASSWORD secret is not configured.'},503);
      const supplied=String(body.password||'');let diff=secret.length^supplied.length;
      for(let i=0;i<Math.max(secret.length,supplied.length);i++)diff|=(secret.charCodeAt(i)||0)^(supplied.charCodeAt(i)||0);
      if(diff)return jsonResponse({success:false,message:'Incorrect admin password.'},401);
      return jsonResponse({success:true,token:await bartItemToken(env,{role:'admin'})});
    }
    const claims=await bartItemClaims(request,env);
    if(!claims||!['staff','admin'].includes(claims.role))return jsonResponse({success:false,message:'Session expired. Please sign in again.'},401);
    if(path==='branches'&&request.method==='GET')return jsonResponse({success:true,branches:(await bartItemsBranches(env)).map(b=>({code:b.code,name:b.name}))});
    if(path==='branch'&&request.method==='GET'){
      const code=bartItemSku(url.searchParams.get('code'));
      const branch=await bartItemsBranch(env,code);
      return jsonResponse({success:true,code,items:await bartItemsRows(env,branch,true)});
    }
    if(path==='apply'&&request.method==='POST'){
      const body=await request.json();const code=bartItemSku(body.code),branch=await bartItemsBranch(env,code);
      if(body.mode==='alter'&&claims.role!=='admin')return jsonResponse({success:false,message:'Admin authorization required.'},403);
      if(body.mode==='add'&&claims.role==='staff'&&!claims.branch)return jsonResponse({success:false,message:'Staff session required.'},403);
      const rows=await bartItemsRows(env,branch,true);
      if(body.mode==='add'){
        const item=bartItemValidate(body.item||{});
        if(rows.some(x=>x.sku===item.sku||bartItemNorm(x.item)===bartItemNorm(item.item)))return jsonResponse({success:false,code,duplicate:true,message:`Item already added in ${code}.`},409);
        await bartItemsMutate(env,branch,[{type:'insert',...item}]);
        return jsonResponse({success:true,code,status:'inserted'});
      }
      if(body.mode==='alter'){
        const originalSku=bartItemSku(body.originalSku),changes=body.changes||{};
        if(!originalSku)return jsonResponse({success:false,message:'Original SKU is required.'},400);
        const fields=Object.keys(changes);
        if(!fields.length||fields.some(f=>!['item','sku','uom'].includes(f)))return jsonResponse({success:false,message:'Invalid changes.'},400);
        const original=body.original||{};
        const target=bartItemValidate({item:changes.item??original.item,sku:changes.sku??originalSku,uom:changes.uom??original.uom});
        const match=rows.find(x=>x.sku===originalSku);
        if(rows.some(x=>x.sku===target.sku&&x.sku!==originalSku))return jsonResponse({success:false,duplicate:true,code,message:`SKU ${target.sku} already exists in ${code}.`},409);
        if(rows.some(x=>bartItemNorm(x.item)===bartItemNorm(target.item)&&x.sku!==originalSku))return jsonResponse({success:false,duplicate:true,code,message:`Item name already exists in ${code}.`},409);
        if(match){
          // Avoid overwriting divergent branch-specific data. Report conflicts instead.
          if(Object.keys(original).some(k=>['item','uom'].includes(k)&&bartItemNorm(match[k])!==bartItemNorm(original[k])))return jsonResponse({success:false,code,message:`${code} has a different existing item; review manually.`},409);
          const delta={};for(const field of fields)if(match[field]!==target[field])delta[field]=target[field];
          await bartItemsMutate(env,branch,[{type:'update',row:match.row,changes:delta}]);
          return jsonResponse({success:true,code,status:'updated'});
        }
        await bartItemsMutate(env,branch,[{type:'insert',...target}]);
        return jsonResponse({success:true,code,status:'inserted-missing'});
      }
      return jsonResponse({success:false,message:'Invalid mode.'},400);
    }
    return jsonResponse({success:false,message:'Not found.'},404);
  }catch(e){console.error('BART item management:',e);return jsonResponse({success:false,message:e.message||'Item operation failed.'},500);}
}

/* GLOR / MOOMA ITEM MANAGEMENT: Google Sheets only, no D1/R2/KV. Each branch operation
   is a separate HTTP invocation to stay under Worker subrequest limits. */
const BRAND_ITEM_UOMS = new Set(['PCS','Gram','ML']);
const brandItemNorm = v => String(v ?? '').trim().replace(/\s+/g,' ').toUpperCase();
const brandItemName = v => String(v ?? '').trim().replace(/\s+/g,' ').replace(/\b\p{L}/gu,c=>c.toUpperCase());
const brandItemSku = v => brandItemNorm(v);
function brandItemValidate(item) {
  const name=brandItemName(item.item), sku=brandItemSku(item.sku), uom=String(item.uom||'').trim();
  if (!name || name.length>180 || !sku || sku.length>60 || !/^[A-Z0-9][A-Z0-9._/-]*$/.test(sku) || !BRAND_ITEM_UOMS.has(uom)) throw Error('Valid item name, SKU and UOM (PCS, Gram, ML) are required.');
  return {item:name,sku,uom};
}
function brandItemBase64(bytes) { return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
async function brandItemSign(env, payload, brand) {
  const secret=String(env[`${brand.toUpperCase()}_ALTER_ITEMS_PASSWORD`]||'');
  if (!secret) throw Error('Configure the brand ALTER_ITEMS_PASSWORD in Cloudflare.');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return brandItemBase64(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload))));
}
async function brandItemToken(env, claims, brand) {
  const payload=brandItemBase64(new TextEncoder().encode(JSON.stringify({...claims,brand,exp:Date.now()+30*60*1000})));
  return `${payload}.${await brandItemSign(env,payload,brand)}`;
}
async function brandItemClaims(request,env,brand) {
  const token=String(request.headers.get('X-Brand-Items-Token')||'');
  const [payload,sig,...extra]=token.split('.');
  if (!payload||!sig||extra.length) return null;
  const expected=await brandItemSign(env,payload,brand);
  if (expected.length!==sig.length) return null;
  let diff=0;for(let i=0;i<sig.length;i++)diff|=expected.charCodeAt(i)^sig.charCodeAt(i);
  if(diff)return null;
  try { const raw=payload.replace(/-/g,'+').replace(/_/g,'/');const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw+'='.repeat((4-raw.length%4)%4)),x=>x.charCodeAt(0))));return data.exp>Date.now()&&data.brand===brand?data:null; }catch{return null;}
}
const BRAND_ITEMS_CACHE=new Map();
async function brandItemsBranches(env,brand) {
  const cached=BRAND_ITEMS_CACHE.get(`branches:${brand}`);if(cached&&cached.exp>Date.now())return cached.value;
  const value=(await extraBranchDirectory(dnGoogleEnv(env,brand),brand,true)).map(x=>({...x,sheetId:x.sheet_id})); if(!value.length)throw Error("No branch sheets configured.");
  BRAND_ITEMS_CACHE.set(`branches:${brand}`,{value,exp:Date.now()+5*60*1000});return value;
}
async function brandItemsBranch(env,code,brand) {
  const branch=(await brandItemsBranches(env,brand)).find(x=>x.code===code);
  if(!branch)throw Error(`Unknown brand branch ${code}.`);
  return branch;
}
async function brandItemsRows(env,branch,force=false) {
  const key=`rows:${branch.sheetId}`,cached=BRAND_ITEMS_CACHE.get(key);
  if(!force&&cached&&cached.exp>Date.now())return cached.value;
  const rows=await getSheetValues(env,branch.sheetId,'Stocks!A:C');
  const value=rows.map((r,i)=>({row:i+1,item:String(r[0]||'').trim(),sku:brandItemSku(r[1]),uom:String(r[2]||'').trim()})).filter(x=>x.sku&&x.sku!=="-"&&x.item&&!/^(ITEM|DAILY ITEM|WEEKLY ITEM|TOTAL)$/i.test(x.item));
  BRAND_ITEMS_CACHE.set(key,{value,exp:Date.now()+90*1000});return value;
}
async function brandItemsSheetId(env,branch) {
  const key=`sheetgid:${branch.sheetId}`,cached=BRAND_ITEMS_CACHE.get(key);
  if(cached&&cached.exp>Date.now())return cached.value;
  const url=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(branch.sheetId)}?fields=sheets.properties(sheetId,title)`;
  const res=await googleRequest(env,token=>fetch(url,{headers:{Authorization:`Bearer ${token}`}}));
  const json=await res.json();const id=json.sheets?.find(x=>x.properties?.title==='Stocks')?.properties?.sheetId;
  if(!Number.isInteger(id))throw Error(`Stocks tab missing for ${branch.code}.`);
  BRAND_ITEMS_CACHE.set(key,{value:id,exp:Date.now()+60*60*1000});return id;
}
async function brandItemsMutate(env,branch,operations) {
  const gid=await brandItemsSheetId(env,branch);
  const requests=[];
  for(const op of operations){
    if(op.type==='insert'){
      requests.push({insertDimension:{range:{sheetId:gid,dimension:'ROWS',startIndex:79,endIndex:80},inheritFromBefore:true}});
      requests.push({updateCells:{start:{sheetId:gid,rowIndex:79,columnIndex:0},rows:[{values:[op.item,op.sku,op.uom].map(x=>({userEnteredValue:{stringValue:x}}))}],fields:'userEnteredValue'}});
    } else {
      for(const [field,col] of [['item',0],['sku',1],['uom',2]])if(Object.prototype.hasOwnProperty.call(op.changes,field)){
        requests.push({updateCells:{start:{sheetId:gid,rowIndex:op.row-1,columnIndex:col},rows:[{values:[{userEnteredValue:{stringValue:op.changes[field]}}]}],fields:'userEnteredValue'}});
      }
    }
  }
  if(!requests.length)return;
  const url=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(branch.sheetId)}:batchUpdate`;
  const token=await getGoogleAccessToken(getGoogleAccounts(env)[0]);
  const res=await fetch(url,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({requests})});
  if(!res.ok)throw Error(`Google Sheets update failed: ${res.status}`);
  BRAND_ITEMS_CACHE.delete(`rows:${branch.sheetId}`);
  for(const key of ADMIN_CACHE.keys())if(key.startsWith(`streamlit:${branch.code.startsWith("G")?"glor":"mooma"}:stocks:${branch.code}`))ADMIN_CACHE.delete(key);
}
async function brandItemsApi(request,env,url,brand) {
  try {
    const path=url.pathname.split('/').pop();
    if(path==='admin-login'&&request.method==='POST'){
      const staff=await brandItemClaims(request,env,brand); if(!staff||staff.role!=='staff')return jsonResponse({success:false,message:'Staff login required.'},401);
      const body=await request.json();const secret=String(env[`${brand.toUpperCase()}_ALTER_ITEMS_PASSWORD`]||'');
      if(!secret)return jsonResponse({success:false,message:'Brand ALTER_ITEMS_PASSWORD secret is not configured.'},503);
      const supplied=String(body.password||'');let diff=secret.length^supplied.length;
      for(let i=0;i<Math.max(secret.length,supplied.length);i++)diff|=(secret.charCodeAt(i)||0)^(supplied.charCodeAt(i)||0);
      if(diff)return jsonResponse({success:false,message:'Incorrect admin password.'},401);
      return jsonResponse({success:true,token:await brandItemToken(env,{role:'admin'},brand)});
    }
    const claims=await brandItemClaims(request,env,brand);
    if(!claims||!['staff','admin'].includes(claims.role))return jsonResponse({success:false,message:'Session expired. Please sign in again.'},401);
    if(path==='branches'&&request.method==='GET')return jsonResponse({success:true,branches:(await brandItemsBranches(env,brand)).map(b=>({code:b.code,name:b.name}))});
    if(path==='branch'&&request.method==='GET'){
      const code=brandItemSku(url.searchParams.get('code'));
      const branch=await brandItemsBranch(env,code,brand);
      return jsonResponse({success:true,code,items:await brandItemsRows(dnGoogleEnv(env,brand),branch,true)});
    }
    if(path==='apply'&&request.method==='POST'){
      const body=await request.json();const code=brandItemSku(body.code),branch=await brandItemsBranch(env,code,brand);
      if(body.mode==='alter'&&claims.role!=='admin')return jsonResponse({success:false,message:'Admin authorization required.'},403);
      if(body.mode==='add'&&claims.role==='staff'&&!claims.branch)return jsonResponse({success:false,message:'Staff session required.'},403);
      const rows=await brandItemsRows(dnGoogleEnv(env,brand),branch,true);
      if(body.mode==='add'){
        const item=brandItemValidate(body.item||{});
        if(rows.some(x=>x.sku===item.sku||brandItemNorm(x.item)===brandItemNorm(item.item)))return jsonResponse({success:false,code,duplicate:true,message:`Item already added in ${code}.`},409);
        await brandItemsMutate(dnGoogleEnv(env,brand),branch,[{type:'insert',...item}]);
        return jsonResponse({success:true,code,status:'inserted'});
      }
      if(body.mode==='alter'){
        const originalSku=brandItemSku(body.originalSku),changes=body.changes||{};
        if(!originalSku)return jsonResponse({success:false,message:'Original SKU is required.'},400);
        const fields=Object.keys(changes);
        if(!fields.length||fields.some(f=>!['item','sku','uom'].includes(f)))return jsonResponse({success:false,message:'Invalid changes.'},400);
        const original=body.original||{};
        const target=brandItemValidate({item:changes.item??original.item,sku:changes.sku??originalSku,uom:changes.uom??original.uom});
        const matching=rows.filter(x=>x.sku===originalSku); if(matching.length>1)throw Error('Duplicate original SKU; review branch manually.'); const match=matching[0];
        if(rows.some(x=>x.sku===target.sku&&x.sku!==originalSku))return jsonResponse({success:false,duplicate:true,code,message:`SKU ${target.sku} already exists in ${code}.`},409);
        if(rows.some(x=>brandItemNorm(x.item)===brandItemNorm(target.item)&&x.sku!==originalSku))return jsonResponse({success:false,duplicate:true,code,message:`Item name already exists in ${code}.`},409);
        if(match){
          // Avoid overwriting divergent branch-specific data. Report conflicts instead.
          if(fields.some(k=>['item','uom'].includes(k)&&brandItemNorm(match[k])!==brandItemNorm(original[k])&&brandItemNorm(match[k])!==brandItemNorm(target[k])))return jsonResponse({success:false,code,message:`${code} has a different existing item; review manually.`},409);
          const delta={};for(const field of fields)if(match[field]!==target[field])delta[field]=target[field];
          await brandItemsMutate(dnGoogleEnv(env,brand),branch,[{type:'update',row:match.row,changes:delta}]);
          return jsonResponse({success:true,code,status:'updated'});
        }
        await brandItemsMutate(dnGoogleEnv(env,brand),branch,[{type:'insert',...target}]);
        return jsonResponse({success:true,code,status:'inserted-missing'});
      }
      return jsonResponse({success:false,message:'Invalid mode.'},400);
    }
    return jsonResponse({success:false,message:'Not found.'},404);
  }catch(e){console.error('Brand item management:',e);return jsonResponse({success:false,message:e.message||'Item operation failed.'},500);}
}

// Area Manager configuration: Google Sheets only; atomic revision guard across Workers.
const AM_HEADERS = ['Manager ID','Manager Name','Passcode','Assigned Branches','Status','Created At','Updated At','Credential Format'];
const AM_TAB = 'Area Managers';
async function amGoogle(env, suffix='', body) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(env.MASTER_SHEET_ID)}${suffix}`;
  const res = await googleRequest(env, token => fetch(url,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));
  if (!res.ok) throw new Error('Area Manager sheet operation failed. Refresh and retry.');
  return res.json();
}
async function amRead(env) {
  const metadata = () => amGoogle(env,'?fields=sheets.properties(sheetId,title),namedRanges(namedRangeId,name)');
  let meta = await metadata();
  let sheet = meta.sheets.find(s=>s.properties.title===AM_TAB);
  if (!sheet) {
    const sheetId = 184726501;
    try { await amGoogle(env,':batchUpdate',{requests:[{addSheet:{properties:{sheetId,title:AM_TAB,gridProperties:{frozenRowCount:1}}}},{updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:[{values:AM_HEADERS.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}},{addNamedRange:{namedRange:{namedRangeId:crypto.randomUUID(),name:'AM_CONFIG_REVISION',range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}}]}); } catch(e) { /* concurrent creation may have succeeded */ }
    meta=await metadata(); sheet=meta.sheets.find(s=>s.properties.title===AM_TAB);
  }
  const revision=meta.namedRanges?.find(r=>r.name==='AM_CONFIG_REVISION');
  if (!sheet || !revision) throw new Error('Area Managers tab or revision guard missing. Contact admin.');
  const rows=await getSheetValues(env,env.MASTER_SHEET_ID,"'Area Managers'!A:H");
  if (AM_HEADERS.slice(0,7).some((h,i)=>rows[0]?.[i]!==h && !(i===2 && rows[0]?.[i]==='Passcode Hash')) || (rows[0]?.[7] && rows[0][7]!==AM_HEADERS[7])) throw new Error('Area Managers headers do not match.');
  return {sheetId:sheet.properties.sheetId,revision:revision.namedRangeId,rows:rows.slice(1).map((r,i)=>({id:r[0],name:r[1],credential:String(r[2]??''),format:r[7]||'legacy',codes:String(r[3]||'').split(',').filter(Boolean),status:r[4],created:r[5],updated:r[6],index:i+1})).filter(r=>r.id)};
}
async function amHash(env, passcode) {
  return adminSign('area-manager-passcode:'+passcode,env.AM_LEGACY_HASH_SECRET || adminLoginSecret(env));
}
async function amSave(env, state, row, existing) {
  const values=[row.id,row.name,row.credential,row.codes.join(','),row.status,row.created,row.updated,'plain'].map(stringValue=>({userEnteredValue:{stringValue}}));
  await amGoogle(env,':batchUpdate',{requests:[{updateCells:{start:{sheetId:state.sheetId,rowIndex:0,columnIndex:0},rows:[{values:AM_HEADERS.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}},{deleteNamedRange:{namedRangeId:state.revision}},{addNamedRange:{namedRange:{namedRangeId:crypto.randomUUID(),name:'AM_CONFIG_REVISION',range:{sheetId:state.sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}},existing?{updateCells:{start:{sheetId:state.sheetId,rowIndex:existing.index,columnIndex:0},rows:[{values}],fields:'userEnteredValue'}}:{appendCells:{sheetId:state.sheetId,rows:[{values}],fields:'userEnteredValue'}}]});
}
const amAttempts=new Map();
async function amApi(request,env,url,brand="bart") {
  if(brand!=="bart")env=Object.assign(Object.create(dnGoogleEnv(env,brand)),{MASTER_SHEET_ID:env[brand.toUpperCase()+"_MASTER_SHEET_ID"]});
  const reply=(data,status=200)=>{const r=jsonResponse(data,status);r.headers.set('Cache-Control','no-store');return r;};
  const action=url.pathname.split('/').pop();
  if (!['directory','login','register','reset','edit','inventory','history'].includes(action)) return reply({success:false,message:'Not found.'},404);
  if(request.method!=='POST') return reply({success:false,message:'POST required.'},405);
  const body=await request.json().catch(()=>({}));
  const state=await amRead(env);
  const branches=brand==="bart"?await adminReadBartMaster(env):(await extraBranchDirectory(env,brand)).map(b=>({...b,sheetId:b.sheet_id}));
  const pass=String(body.passcode||'');
  const hash=pass?await amHash(env,pass):'';
  const matches=r=>!!pass && (r.format==='plain'?r.credential===pass:r.credential===hash);
  const manager=state.rows.find(r=>matches(r)&&r.status==='Active');
  const publicProfile=r=>({id:r.id,name:r.name,codes:r.codes});
  const directory=()=>branches.map(b=>({code:b.code,name:b.name,taken:state.rows.some(r=>r.id!==manager?.id&&r.codes.includes(b.code))}));
  if(action==='reset'||action==='login'||action==='register'||(action!=='directory'&&!manager)||(action==='directory'&&pass&&!manager)) {
    const key=request.headers.get('CF-Connecting-IP')||'unknown'; const now=Date.now();
    const old=amAttempts.get(key); const entry=old&&old.until>now?old:{count:0,until:now+600000};
    if(entry.count>=10) return reply({success:false,message:'Too many attempts. Retry in 10 minutes.'},429);
    entry.count++; if(amAttempts.size>5000) amAttempts.clear(); amAttempts.set(key,entry);
  }
  if(action==='directory') return reply({success:true,branches:directory(),managers:state.rows.filter(r=>r.status==='Active').map(r=>({id:r.id,name:r.name,count:r.codes.length}))});
  if(action==='reset') {
    const expected=String(env.ADMIN_PORTAL_PASSWORD||'');
    if(!expected) return reply({success:false,message:'Admin reset password is not configured.'},503);
    if(typeof body.adminPassword!=='string'||body.adminPassword!==expected) return reply({success:false,message:'Invalid Admin password.'},401);
    const target=state.rows.find(r=>r.id===body.managerId&&r.status==='Active');
    if(!target) return reply({success:false,message:'Manager not found.'},404);
    if(!pass.length||state.rows.some(r=>r.id!==target.id&&matches(r))) return reply({success:false,message:'Use a unique non-empty passcode.'},400);
    await amSave(env,state,{...target,credential:pass,updated:new Date().toISOString()},target);
    return reply({success:true});
  }
  if(action==='register'||action==='edit') {
    if(action==='edit'&&!manager) return reply({success:false,message:'Invalid passcode.'},401);
    if(action==='register'&&(!pass.length||state.rows.some(matches))) return reply({success:false,message:'Use a unique non-empty passcode.'},400);
    const name=action==='edit'?manager.name:String(body.name||'').trim();
    if(!name||name.length>100) return reply({success:false,message:'Enter a valid name.'},400);
    const codes=Array.isArray(body.codes)?[...new Set(body.codes)]:[];
    if(!codes.length||codes.some(c=>!directory().some(b=>b.code===c&&!b.taken))) return reply({success:false,message:'Select available branches only. Refresh if assignments changed.'},409);
    const now=new Date().toISOString(); const row={id:manager?.id||crypto.randomUUID(),name,credential:pass,codes,status:'Active',created:manager?.created||now,updated:now};
    await amSave(env,state,row,action==='edit'?manager:null);
    return reply({success:true,manager:publicProfile(row)});
  }
  if(!manager) return reply({success:false,message:'Invalid passcode.'},401);
  if(action==='login' && body.managerId && body.managerId!==manager.id) return reply({success:false,message:'Invalid passcode for this profile.'},401);
  if(action==='login') { if(manager.format!=='plain') await amSave(env,state,{...manager,credential:pass,updated:new Date().toISOString()},manager); return reply({success:true,manager:publicProfile(manager),branches:directory()}); }
  const selected=branches.filter(b=>manager.codes.includes(b.code));
  const results=await adminMapLimit(selected,6,async branch=>{try{return {...(brand==="bart"?await adminReadBranchStock(env,branch,false):{branch,rows:await getSheetValues(env,branch.sheetId,"Stocks")}),ok:true};}catch(e){return {branch,ok:false,error:'Load failed'};}});
  const names=selected.map(b=>b.name); const base={success:true,branches:selected.map(({code,name})=>({code,name})),failedBranches:results.filter(r=>!r.ok).map(r=>({code:r.branch.code,name:r.branch.name,error:r.error}))};
  if(action==='inventory') {const date=String(body.date||getJeddahYesterdayISO()); adminDateList(date,date);return reply({...base,date,...adminProcessStock(results,date,names)});}
  const startDate=String(body.start||''),endDate=String(body.end||''); const dates=adminDateList(startDate,endDate);
  return reply({...base,startDate,endDate,dates,byDate:Object.fromEntries(dates.map(d=>[d,adminProcessStock(results,d,names)]))});
}

async function productAdminApi(request,env,url,brand,action){
  if(!await verifyAdminSession(request,env))return jsonResponse({success:false,message:'Admin sign-in required.'},401);
  try{
    const scoped=dnGoogleEnv(env,brand);
    const masterKey=brand==='bart'?'admin:master:bart':`streamlit:${brand}:master`;
    const rawDirectory=adminCacheGet(masterKey) ?? (ADMIN_INFLIGHT.has(masterKey)?await ADMIN_INFLIGHT.get(masterKey):null);
    if(!rawDirectory)throw Error('Stock directory not cached. Open Streamlit Report and refresh if needed.');
    const directory=rawDirectory.map(b=>({...b,sheetId:b.sheetId||b.sheet_id}));
    if(!directory.length||directory.some(b=>!b.sheetId)||new Set(directory.map(b=>b.code)).size!==directory.length||new Set(directory.map(b=>b.sheetId)).size!==directory.length)throw Error('Invalid or duplicate branch directory.');
    if(action==='branches'&&request.method==='GET')return jsonResponse({success:true,branches:directory.map(({code,name})=>({code,name}))});
    if(action==='catalog'&&request.method==='GET'){
      const entries=await Promise.all(directory.map(async b=>{
        const key=brand==='bart'?`admin:stock:${b.code}`:`streamlit:${brand}:stocks:${b.code}`;
        const rows=adminCacheGet(key) ?? (ADMIN_INFLIGHT.has(key)?await ADMIN_INFLIGHT.get(key).catch(()=>null):null);
        const archived=adminCacheGet(`products:archive:${brand}:${b.code}`);
        return {code:b.code,name:b.name,available:!!rows,active:productRows(rows||[]),archived:productRows(archived||[],true),archiveAvailable:archived!==null};
      }));
      return jsonResponse({success:true,entries});
    }
    const body=request.method==='POST'?await request.json():{};
    const branch=directory.find(b=>b.code===(body.code||url.searchParams.get('code')));if(!branch)throw Error('Unknown branch.');
    const stockKey=brand==='bart'?`admin:stock:${branch.code}`:`streamlit:${brand}:stocks:${branch.code}`;
    const archiveKey=`products:archive:${brand}:${branch.code}`;
    if(action==='branch'&&request.method==='GET'){
      const rows=adminCacheGet(stockKey) ?? (ADMIN_INFLIGHT.has(stockKey)?await ADMIN_INFLIGHT.get(stockKey):null);
      if(!rows)throw Error('Stock snapshot unavailable. Refresh Streamlit Report.');
      return jsonResponse({success:true,active:productRows(rows),archived:productRows(adminCacheGet(archiveKey)||[],true)});
    }
    if(action==='archive'&&request.method==='GET'&&url.searchParams.get('force')!=='1'){
      const cached=adminCacheGet(archiveKey);if(cached!==null)return jsonResponse({success:true,archived:productRows(cached,true)});
    }
    const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(branch.sheetId);
    const account=brand==='bart'?getAdminGoogleAccounts(env)[0]:getGoogleAccounts(scoped)[0];
    const token=await getGoogleAccessToken(account);
    async function google(suffix, payload){const res=await fetch(base+suffix,{method:payload?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{})});const d=await res.json();if(!res.ok)throw Error(d.error?.message||'Google Sheets request failed');return d;}
    const meta=await google('?fields=sheets.properties(sheetId,title,gridProperties),namedRanges(namedRangeId,name)');
    const st=meta.sheets.find(x=>x.properties.title==='Stocks')?.properties, ar=meta.sheets.find(x=>x.properties.title==='Deleted products')?.properties;
    if(!st)throw Error('Stocks tab missing.');
    if(action==='archive'&&request.method==='GET'){
      const archive=ar?(await google('/values/'+encodeURIComponent("'Deleted products'")+'?valueRenderOption=UNFORMATTED_VALUE')).values||[]:[];
      if(archive.length&&archive[0]?.[0]!=='DAM PRODUCT ARCHIVE v1')throw Error('Unknown archive layout.');
      adminCacheSet(archiveKey,archive,ADMIN_TTL.STOCK_SHEET);
      return jsonResponse({success:true,archived:productRows(archive,true)});
    }
    const ranges=['Stocks',...(ar?["'Deleted products'"]:[])];
    const values=await google('/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&'+ranges.map(r=>'ranges='+encodeURIComponent(r)).join('&'));
    const stock=values.valueRanges[0].values||[],archive=values.valueRanges[1]?.values||[];
    if(archive.length&&archive[0]?.[0]!=='DAM PRODUCT ARCHIVE v1')throw Error('Existing Deleted products tab has an unknown layout; review manually.');
    if(action==='branch'&&request.method==='GET')return jsonResponse({success:true,active:productRows(stock),archived:productRows(archive,true)});
    if(action!=='apply'||request.method!=='POST')throw Error('Invalid operation.');
    const mode=body.mode,skus=Array.isArray(body.skus)?[...new Set(body.skus.map(brandItemSku))]:[];
    if(mode!=='add'&&(!skus.length||skus.length>500))throw Error('Select 1–500 products.');
    const item=mode==='add'?{...brandItemValidate(body.item||{}),section:body.item.section}:null;
    if(item&&!['DAILY ITEM','WEEKLY ITEM','BAKERY ITEM'].includes(item.section))throw Error('Select a stock section.');
    const plan=planProducts({stock,archive,stockId:st.sheetId,archiveId:ar?.sheetId??null,stockGrid:st.gridProperties,archiveGrid:ar?.gridProperties,mode,skus,item});
    if(plan.requests.length){
      // Revision guard prevents two product operations from committing the same snapshot.
      const guard=meta.namedRanges?.find(r=>r.name==='DAM_PRODUCT_REVISION');
      const revision={addNamedRange:{namedRange:{namedRangeId:crypto.randomUUID(),name:'DAM_PRODUCT_REVISION',range:{sheetId:st.sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}};
      await google(':batchUpdate',{requests:[...(guard?[{deleteNamedRange:{namedRangeId:guard.namedRangeId}}]:[]),revision,...plan.requests]});
      // Replay committed row changes locally; preserve the formatted date headings used by reports.
      const decode=r=>r.values.map(c=>{const v=c.userEnteredValue||{};return v.stringValue??v.numberValue??v.boolValue??'';});
      const nextStock=stock.map(r=>r.slice()),nextArchive=archive.map(r=>r.slice());
      for(const req of plan.requests){
        if(req.deleteDimension){const r=req.deleteDimension.range;(r.sheetId===st.sheetId?nextStock:nextArchive).splice(r.startIndex,r.endIndex-r.startIndex);}
        if(req.insertDimension){const r=req.insertDimension.range;nextStock.splice(r.startIndex,0,[]);}
        if(req.updateCells){const r=req.updateCells;nextStock[r.start.rowIndex]=decode(r.rows[0]);}
        if(req.appendCells)nextArchive.push(...req.appendCells.rows.map(decode));
      }
      // Sheets returns unformatted date serials for writes; reports expect ISO dates.
      nextStock[0]=nextStock[0].map((v,i)=>i>=3&&typeof v==='number'?new Date(Date.UTC(1899,11,30)+v*86400000).toISOString().slice(0,10):v);
      adminCacheSet(stockKey,nextStock,ADMIN_TTL.STOCK_SHEET);
      adminCacheSet(archiveKey,nextArchive,ADMIN_TTL.STOCK_SHEET);
      for(const key of ADMIN_CACHE.keys())if(brand==='bart'?key.startsWith('admin:inventory:'):key.startsWith(`streamlit:${brand}:inventory:`)||key.startsWith(`streamlit:${brand}:history:`))ADMIN_CACHE.delete(key);
      BRAND_ITEMS_CACHE.delete('rows:'+branch.sheetId); BART_ITEMS_CACHE.delete('rows:'+branch.code);
      smartCacheDelete(`stock-sheet:${branch.code}`);smartCacheDelete(`stock-view:${branch.code}`);smartCacheDeletePrefix(`stock-record:${branch.code}:`);smartCacheDeletePrefix(`transfer-init:${branch.code}:`);
    }
    return jsonResponse({success:true,count:plan.count,status:plan.count?'Updated':'No changes needed',active:productRows(adminCacheGet(stockKey)||stock),archived:productRows(adminCacheGet(archiveKey)||archive,true)});
  }catch(e){return jsonResponse({success:false,message:e.message},409);}
}

export default {

  async fetch(
    request,
    env
  ) {

    const url =
      new URL(
        request.url
      );

    const productRoute=url.pathname.match(/^\/api\/admin\/(bart|glor|mooma)\/products\/(branches|branch|catalog|archive|apply)$/);
    if(productRoute)return productAdminApi(request,env,url,productRoute[1],productRoute[2]);
    if (url.pathname.startsWith('/api/admin/top-management/')) {
      return handleTopManagement(request, env, {
        authorized: verifyAdminSession,
        schedule: async (e,brand)=>{const id=e[brand==='bart'?'MASTER_SHEET_ID':brand.toUpperCase()+'_MASTER_SHEET_ID'];if(!id)throw Error('Master sheet not configured');try{return await getSheetValues(dnStaffGoogleEnv(e,brand),id,"'Delivery Schedule'");}catch(err){if(/Unable to parse range/i.test(err.message))return [];throw err;}},
        branches: async (e, brand) => brand === 'bart' ? (await adminReadBartMaster(e)).map(b=>({code:b.code,name:b.name,sheetId:b.sheetId})) : (await extraBranchDirectory(dnGoogleEnv(e,brand),brand)).map(b=>({code:b.code,name:b.name,sheetId:b.sheet_id})),
        read: (e, sheetId, range, brand) => getSheetValues(brand!=="bart"?dnGoogleEnv(e,brand):Object.assign(Object.create(e), {
          GOOGLE_CLIENT_EMAIL: e.TOP_MANAGEMENT_GOOGLE_CLIENT_EMAIL,
          GOOGLE_PRIVATE_KEY: e.TOP_MANAGEMENT_GOOGLE_PRIVATE_KEY,
          GOOGLE_CLIENT_EMAIL_2: undefined,
          GOOGLE_PRIVATE_KEY_2: undefined,
        }), sheetId, range),
      });
    }
    if (url.pathname.startsWith('/api/staff/bart/items/')) {
      return bartItemsApi(request, env, url);
    }
    const brandItemsRoute=url.pathname.match(/^\/api\/staff\/(glor|mooma)\/items\//);
    if(brandItemsRoute) return brandItemsApi(request,env,url,brandItemsRoute[1]);
    const brandLogin=url.pathname.match(/^\/api\/(glor|mooma)\/login$/);
    if(brandLogin && request.method==='POST') {
      const brand=brandLogin[1];
      const response=await (brand==='glor'?handleGlorRequest:handleMoomaRequest)(request,env);
      if(!response.ok)return response;
      const data=await response.clone().json();
      if(!data.success||!data.branch?.code)return response;
      if(env[`${brand.toUpperCase()}_ALTER_ITEMS_PASSWORD`]) data.branch.staffToken=await brandItemToken(env,{role:'staff',branch:data.branch.code},brand);
      try { data.branch.deliveryToken=await dnStaffToken(env,brand,data.branch.code); } catch(e) { console.error('Delivery session configuration unavailable',brand); }
      return jsonResponse(data);
    }
    // 👇 PASTE IT HERE

    if (url.pathname.startsWith("/api/mooma/")) {
      return handleMoomaRequest(request, env);
    }
    if (url.pathname.startsWith("/api/glor/")) {
      return handleGlorRequest(request, env);
    }




     

    if (
      request.method ===
      "OPTIONS"
    ) {

      return new Response(
        null,
        {

          status:
            204,

          headers:
            corsHeaders(),
        }
      );
    }


    try {

      const brandAdminMatch = url.pathname.match(/^\/api\/admin\/(glor|mooma)\/(overview|inventory|date-range|manager-mapping)$/);
      if (brandAdminMatch) {
        if (request.method !== 'GET') return jsonResponse({success:false,message:'Method not allowed.'},405);
        if (!(await adminApiAuthorized(request,env))) return jsonResponse({success:false,message:'Admin login required.'},401);
        const [,brand,action] = brandAdminMatch;
        if(action==='manager-mapping'){const scoped=Object.assign(Object.create(dnGoogleEnv(env,brand)),{MASTER_SHEET_ID:env[brand.toUpperCase()+'_MASTER_SHEET_ID']});const state=await amRead(scoped);const directory=await extraBranchDirectory(scoped,brand);const managers=state.rows.filter(r=>r.status==='Active').map(r=>({name:r.name,branches:r.codes.map(c=>directory.find(b=>b.code===c)?.name).filter(Boolean)}));return jsonResponse({success:true,managers,rows:managers.flatMap(m=>m.branches.map(branchName=>({areaManager:m.name,branchName})))});}
        if (action === 'overview') return jsonResponse(await extraAdminOverview(dnGoogleEnv(env,brand),brand));
        const force = url.searchParams.get('force') === '1';
        if (action === 'inventory') return jsonResponse(await extraAdminInventory(env,brand,url.searchParams.get('date'),force));
        const start = url.searchParams.get('start') || '';
        const end = url.searchParams.get('end') || '';
        if (!start || !end) return jsonResponse({success:false,message:'start and end dates are required.'},400);
        return jsonResponse(await extraAdminDateRange(env,brand,start,end,force));
      }

      const extraDeliveryPath = /^\/api\/staff\/(glor|mooma)\/delivery-notes\//.test(url.pathname);
      const googleOnlyBartPath = extraDeliveryPath || /^\/api\/admin\/(glor|mooma)\/area-managers\//.test(url.pathname) ||
        url.pathname.startsWith("/api/admin/bart/") ||
        url.pathname.startsWith("/api/staff/bart/delivery-notes/") ||
        url.pathname === "/api/staff/bart/stock-view" ||
        url.pathname.startsWith("/api/staff/bart/stock-record/") ||
        url.pathname.startsWith("/api/staff/bart/stock-transfer/") ||
        url.pathname === "/api/staff/bart/pending-transfers" ||
        url.pathname === "/api/staff/bart/transfer/respond" ||
        url.pathname.startsWith("/api/staff/bart/schedule/");

      /*
        IMPORTANT:
        Stock Record, Stock View, Stock Transfer and Staff Schedule
        must continue even when the D1 free-tier limit is exhausted.
      */
      if (!googleOnlyBartPath) {
        await ensureDatabase(env);
      }


      const deliveryRouteMatch = url.pathname.match(/^\/api\/staff\/(bart|glor|mooma)\/delivery-notes\/(stock-master|reparse|preflight|scan-status|scan|submit|history|edit|delivery-schedule)$/);
      const deliveryBrand = deliveryRouteMatch?.[1] || null;
      const deliveryRoute = deliveryRouteMatch?.[2] || null;
      if(deliveryRouteMatch && deliveryBrand !== 'bart') {
        const body=request.method==='POST'?await request.clone().json().catch(()=>({})):{};
        const code=String(body.branch||url.searchParams.get('branch')||'').trim().toUpperCase();
        const claims=await dnStaffClaims(request,env,deliveryBrand);
        if(!claims||claims.branch!==code||!code.startsWith(deliveryBrand==='glor'?'G':'M'))return jsonResponse({success:false,message:'Session expired or branch access denied. Sign in again.'},403);
      }
      const deliveryEnv = deliveryRouteMatch ? dnStaffGoogleEnv(env, deliveryBrand) : env;
      /* ======================================================
         BART DELIVERY NOTES — AZURE AI VISION
      ====================================================== */

      if(deliveryRoute==='delivery-schedule' && ['GET','POST'].includes(request.method)) {
        const body=request.method==='POST'?await request.json().catch(()=>({})):{};
        const code=String(body.branch||url.searchParams.get('branch')||'').trim().toUpperCase();
        const claims=deliveryBrand==='bart'?await bartItemClaims(request,env):null;
        if(deliveryBrand==='bart'&&(!claims||claims.role!=='staff'||String(claims.branch).toUpperCase()!==code))return jsonResponse({success:false,message:'Session expired or branch access denied. Sign in again.'},403);
        const selection=request.method==='POST'?body.selection:null;
        if(request.method==='POST'&&(!Array.isArray(selection)||selection.some(t=>!DN_SCHEDULE_TYPES.includes(t))))return jsonResponse({success:false,message:'Invalid delivery selection.'},400);
        const saved=await dnSchedule(deliveryEnv,deliveryBrand,code,selection,body.date);
        if(request.method==='POST'&&saved.success)await invalidateDelivery(env,deliveryBrand,code,'schedule');
        return jsonResponse(saved);
      }
      if (deliveryRoute === "edit" && request.method === "POST") {
        const body=await request.json().catch(()=>({}));
        const code=String(body.branch||"").trim().toUpperCase();
        const claims=deliveryBrand==="bart"?await bartItemClaims(request,env):null;
        if(deliveryBrand==="bart"&&(!claims||claims.role!=="staff"||String(claims.branch).toUpperCase()!==code))return jsonResponse({success:false,message:"Session expired or branch access denied. Sign in again."},403);
        const branch=await dnBrandBranch(deliveryEnv,deliveryBrand,code);
        if(!branch)return jsonResponse({success:false,message:"Branch not found."},404);
        const rows=await getSheetValues(deliveryEnv,branch.sheet_id,"'Delivery Note'!A2:P");
        const matches=rows.map((r,i)=>({r,i})).filter(x=>x.r[1]===body.transactionId);
        if(matches.length!==1)return jsonResponse({success:false,message:"Delivery note not uniquely found."},409);
        const {r,i}=matches[0];
        const keys=["date","transactionId","branch","deliveryNoteNo","deliveryDate","supplier","pageCount","itemCount","items","submittedBy","ocr","orderType"];
        if(keys.some((k,j)=>String(body.original?.[k]??"")!==String(r[j]??"")))return jsonResponse({success:false,message:"Record changed. Refresh history before editing."},409);
        const c=body.changes||{}; const no=String(c.deliveryNoteNo||"").trim(), date=String(c.deliveryDate||"").trim(), staff=String(c.submittedBy||"").trim(), supplier=String(c.supplier||"").trim(), order=String(c.orderType||"");
        const m=date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);const iso=m?`${m[3]}-${m[2]}-${m[1]}`:"";const dt=new Date(iso+"T00:00:00Z");
        if(!no||no.length>120||!staff||staff.length>120||supplier.length>250||!m||!Number.isFinite(dt.getTime())||dt.toISOString().slice(0,10)!==iso||!["Dry Order","Food Order","Bakery Order"].includes(order))return jsonResponse({success:false,message:"Check note number, staff name, order type and delivery date."},400);
        if(rows.some((x,j)=>j!==i&&dnNormalize(x[3])===dnNormalize(no)))return jsonResponse({success:false,message:"Delivery note number already exists."},409);
        const lines=String(r[8]||"").split(/\r?\n/).filter(x=>x.trim());
        if(!Array.isArray(c.items)||c.items.length!==lines.length)return jsonResponse({success:false,message:"Product rows cannot be changed."},400);
        let updated;
        try { updated=lines.map((line,j)=>line.split(/(\s+\|\s+)/).map(part=>{const match=part.match(/^(ORDERED|DELIVERED|QTY):\s*(.*)$/);if(!match)return part;const key=match[1].toLowerCase();const v=String(c.items[j]?.[key]??"").trim();if(v!==match[2].trim()&&!/^\d+(?:[.,]\d+)?$/.test(v))throw Error("Enter valid non-negative quantities.");return v===match[2].trim()?part:`${match[1]}: ${v}`;}).join("")).join("\n"); }catch(e){return jsonResponse({success:false,message:e.message},400);}
        const previousTime=String(r[15]||'');
        const receivedTime=order==='Bakery Order'?String(c.receivedTime??previousTime).trim():'';
        if(order==='Bakery Order'&&(receivedTime||previousTime||r[11]!=='Bakery Order')&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(receivedTime))return jsonResponse({success:false,message:'Enter a valid Bakery received time.'},400);
        if(String(body.original?.receivedTime??'')!==previousTime)return jsonResponse({success:false,message:'Record changed. Refresh history before editing.'},409);
        const next=keys.map((k,j)=>r[j]??"");next[3]=no;next[4]=date;next[5]=supplier;next[8]=updated;next[9]=staff;next[11]=order;
        const range=`'Delivery Note'!D${i+2}:L${i+2}`;
        const data=[{range,values:[next.slice(3)]}];
        if(receivedTime!==previousTime){
          await dnEnsureDeliverySheet(deliveryEnv,branch.sheet_id);
          data.push({range:`'Delivery Note'!P${i+2}`,values:[[receivedTime]]});
        }
        const batchEndpoint=`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(branch.sheet_id)}/values:batchUpdate`;
        const result=await googleRequest(deliveryEnv,token=>fetch(batchEndpoint,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({valueInputOption:'RAW',data})}));
        if(!result.ok)throw Error("Google Sheets update failed.");
        await invalidateDelivery(env,deliveryBrand,code);
        return jsonResponse({success:true,note:{...Object.fromEntries(keys.map((k,j)=>[k,next[j]])),receivedTime}});
      }
      if (deliveryRoute === "history" && request.method === "GET") {
        const code=String(url.searchParams.get("branch")||"").trim().toUpperCase();
        const branch=await dnBrandBranch(deliveryEnv,deliveryBrand,code);
        if(!branch)return jsonResponse({success:false,message:"Branch not found."},404);
        let rows;
        try { rows=await getSheetValues(deliveryEnv,branch.sheet_id,"'Delivery Note'!A2:P"); } catch(e) { if(/unable to parse range/i.test(String(e.message))) rows=[]; else throw e; }
        return jsonResponse({success:true,history:rows.filter(r=>r[1]).reverse().map(r=>({date:r[0],transactionId:r[1],branch:r[2],deliveryNoteNo:r[3],deliveryDate:r[4],supplier:r[5],pageCount:r[6],itemCount:r[7],items:r[8],submittedBy:r[9],ocr:r[10],orderType:r[11],receivedTime:String(r[15]||'')}))});
      }
      if (deliveryRoute === "stock-master" && request.method === "GET") {
        const branchCode = String(url.searchParams.get("branch") || "").trim().toUpperCase();
        if (!branchCode) return jsonResponse({success:false,message:"Branch is required."},400);
        const branch = await dnBrandBranch(deliveryEnv, deliveryBrand, branchCode);
        if (!branch) return jsonResponse({success:false,message:"Branch not found."},404);
        const stock = await getBartStockSheetSmart(deliveryEnv, branch, false);
        const master = dnCatalogMaster(deliveryBrand.toUpperCase(), stock.rows);
        return jsonResponse({success:true, items:master.map(x => ({sku:x.sku,item:x.item,uom:x.stockUom || ""}))});
      }

      if (deliveryRoute === "reparse" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const branchCode = String(body.branch || '').trim().toUpperCase();
        const correctedText = String(body.ocrText || '');
        if (!branchCode || !correctedText.trim()) return jsonResponse({success:false,message:'Branch and corrected OCR text are required.'},400);
        if (correctedText.length > 120000) return jsonResponse({success:false,message:'OCR text is too long.'},413);
        const branch = await dnBrandBranch(deliveryEnv, deliveryBrand, branchCode);
        if (!branch) return jsonResponse({success:false,message:'Branch not found.'},404);
        const stock = await getBartStockSheetSmart(deliveryEnv, branch, false);
        const master = dnCatalogMaster(deliveryBrand.toUpperCase(), stock.rows);
        const documentType = body.documentType === 'STOCK_DOCUMENT' ? 'STOCK_DOCUMENT' : 'DELIVERY_NOTE';
        const items = dnV2MatchRows(dnReparseCorrectedText(correctedText, master, documentType), master, documentType);
        return jsonResponse({success:true,items,documentType,meta:dnMetaFromText(correctedText)});
      }

      if (deliveryRoute === "preflight" && request.method === "GET") {
        const branchCode=String(url.searchParams.get('branch')||'').trim().toUpperCase();
        const note=String(url.searchParams.get('note')||'').trim();
        if(!branchCode||!note||note.length>120)return jsonResponse({success:false,message:'Branch and delivery note number required.'},400);
        const branch=await dnBrandBranch(deliveryEnv, deliveryBrand,branchCode);
        if(!branch)return jsonResponse({success:false,message:'Branch not found.'},404);
        const duplicate=await dnDuplicateExists(deliveryEnv,branch.sheet_id,note);
        return jsonResponse({success:true,duplicate});
      }

      if (deliveryRoute === "scan-status" && request.method === "GET") {
        const branchCode = String(url.searchParams.get('branch') || '').trim().toUpperCase();
        if (!branchCode) return jsonResponse({success:false,message:'Branch is required.'},400);
        const branch = await dnBrandBranch(deliveryEnv, deliveryBrand, branchCode);
        if (!branch) return jsonResponse({success:false,message:'Branch not found.'},404);
        const usage = await dnGetScanUsage(deliveryEnv, branch.sheet_id);
        return jsonResponse({success:true,...usage});
      }

      if (deliveryRoute === "scan" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const branchCode = String(body.branch || '').trim().toUpperCase();
        const imageBase64 = String(body.imageBase64 || '').replace(/^data:image\/[^;]+;base64,/, '');
        if (!branchCode || !imageBase64) return jsonResponse({success:false,message:'Branch and image are required.'},400);
        if (imageBase64.length > 14_000_000) return jsonResponse({success:false,message:'Image payload is too large.'},413);
        const branch = await dnBrandBranch(deliveryEnv, deliveryBrand, branchCode);
        if (!branch) return jsonResponse({success:false,message:'Branch not found.'},404);
        const stock = await getBartStockSheetSmart(deliveryEnv, branch, false);
        const master = dnCatalogMaster(deliveryBrand.toUpperCase(), stock.rows);
        if (!master.length) return jsonResponse({success:false,message:'No items found in the delivery note catalog or branch Stocks tab.'},409);

        // Daily OCR allowance is stored in the SAME Delivery Note tab (M:N).
        // This is server-side, so refresh/device changes cannot reset the limit.
        const scanUsage = await dnConsumeScan(deliveryEnv, branch.sheet_id);
        if (!scanUsage.allowed) {
          return jsonResponse({
            success:false,
            code:'DAILY_SCAN_LIMIT',
            message:'Daily scan limit reached. You have used all 3 Delivery Note scans for today. Contact the IT Team for more queries.',
            scanUsage
          },429);
        }

        const annotation = await dnVisionScan(deliveryEnv, imageBase64);
        const allLines = dnClusterLines(dnVisionWords(annotation));
        const stockLayout = allLines.some(l => /SHELF/i.test(l.text)) &&
          allLines.some(l => /STOCK\\s*LOCATION|EXPIRE\\s*DATE/i.test(l.text));
        const documentType = stockLayout ? "STOCK_DOCUMENT" : "DELIVERY_NOTE";
        const geometryRows = stockLayout ? [] : dnBuildItems(annotation, master, body.imageGrid);
        let items = stockLayout ? dnBuildStockDocumentItems(annotation, master) : dnV8Extract(annotation, master, geometryRows);
        let ai = {state:stockLayout?'SKIPPED_STOCK_DOCUMENT':'NOT_CONFIGURED',warnings:[]};
        if (!stockLayout) {
          try {
            ai = await dnGeminiInterpret(deliveryEnv, annotation, master, items);
            items = ai.items;
          } catch (err) {
            console.error('Gemini interpretation unavailable:', String(err));
            ai = {state:'FALLBACK_OCR',warnings:['AI interpretation unavailable. Review OCR-based rows manually.']};
          }
        }
        if (!stockLayout) items = dnV2PreserveGeometryRows(items, geometryRows);
        items = dnV2MatchRows(items, master, documentType);
        const learned = await dnLearningSuggestions(deliveryEnv, branch.sheet_id).catch(()=>[]);
        dnApplyLearningSuggestions(items, learned, documentType);
        return jsonResponse({
          success: true,
          scanUsage,
          branch: { code: branch.code, name: branch.name },
          masterCount: master.length,
          items,
          ai: {state:ai.state,warnings:ai.warnings || []},
          detection: items.detection || {method:"STOCK_SKU",detectedRules:0,physicalRows:items.length,wordCount:dnVisionWords(annotation).length},
          documentType,
          meta: dnMetaFromText(annotation.text),
          ocrText: annotation.text || '',
          ocrPageDimensions: {
            width:Number(annotation.azureResult?.analyzeResult?.readResults?.[0]?.width)||0,
            height:Number(annotation.azureResult?.analyzeResult?.readResults?.[0]?.height)||0,
          },
          // Preserve original Azure reading order and word confidence for the full OCR review.
          // Never discard unmatched lines just because they are not stock items.
          ocrLines: (annotation.azureResult?.analyzeResult?.readResults || []).flatMap(page =>
            (page.lines || []).map((line, li) => ({
              id: `P${(annotation.azureResult?.analyzeResult?.readResults || []).indexOf(page) + 1}-L${li + 1}`,
              text: String(line.text || ''),
              confidence: line.words?.length ? line.words.reduce((sum,w) => sum + (Number(w.confidence) || 0), 0) / line.words.length : null,
              boundingBox: line.boundingBox || [],
            }))
          ),
          ocrDiagnostics: {
            wordCount: dnVisionWords(annotation).length,
            reconstructedLineCount: dnClusterLines(dnVisionWords(annotation)).length,
            detectedItemCount: items.length,
          },
        });
      }

      if (deliveryRoute === "submit" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const branchCode = String(body.branch || '').trim().toUpperCase();
        const branch = await dnBrandBranch(deliveryEnv, deliveryBrand, branchCode);
        if (!branch) return jsonResponse({success:false,message:'Branch not found.'},404);

        const items = Array.isArray(body.items) ? body.items : [];
        if (!items.length) return jsonResponse({success:false,message:'No delivery items supplied.'},400);
        const invalid = items.find(x =>
          !String(x.item || '').trim() ||
          (body.documentType === "STOCK_DOCUMENT" && !String(x.quantity || '').trim()) ||
          String(x.status || '').toUpperCase() !== 'CONFIRMED'
        );
        if (invalid) return jsonResponse({success:false,message:'Every item must have a product name and be explicitly confirmed before submission.'},400);

        // V3.2: numbered pages are optional; only uploaded pages are submitted.
        const orderType = String(body.orderType || '').trim();
        if (!['Dry Order','Food Order','Bakery Order'].includes(orderType)) return jsonResponse({success:false,message:'Select an order type: Dry Order, Food Order or Bakery Order.'},400);
        const submittedBy = String(body.submittedBy || '').trim();
        if (!submittedBy) return jsonResponse({success:false,message:'Your name must be entered before submitting this delivery note.'},400);
        if (submittedBy.length > 120) return jsonResponse({success:false,message:'Staff name is too long.'},400);
        const deliveryNoteNo = String(body.deliveryNoteNo || '').trim();
        if (!deliveryNoteNo) return jsonResponse({success:false,message:'Delivery Note No is required before submission.'},400);

        const deliveryDate = String(body.deliveryDate || '').trim();
        const dateMatch = deliveryDate.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        const dateISO = dateMatch ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}` : '';
        const parsedDeliveryDate = new Date(dateISO + 'T00:00:00Z');
        if (!dateMatch || dateMatch[3] === '0000' || !Number.isFinite(parsedDeliveryDate.getTime()) || parsedDeliveryDate.toISOString().slice(0,10) !== dateISO) {
          return jsonResponse({success:false,message:'Select a valid delivery date (DD/MM/YYYY) before submission.'},400);
        }

        const receivedTime=orderType==='Bakery Order'?String(body.receivedTime||'').trim():'';
        if(orderType==='Bakery Order'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(receivedTime))return jsonResponse({success:false,message:'Confirm the actual Bakery received date and time (Saudi time).'},400);
        // Bakery is reported by actual receipt date, not the printed document date.
        if (orderType!=='Bakery Order' && body.documentType !== 'STOCK_DOCUMENT' && (Number(body.pageCount)>0 || (Array.isArray(body.ocrPages)&&body.ocrPages.length))) {
          const originals=Array.isArray(body.originalOcrPages)?body.originalOcrPages:[];
          const validationPages=originals.length?originals.map((t,i)=>t||body.ocrPages?.[i]||''):Array.isArray(body.ocrPages)?body.ocrPages:[];
          const warning=deliveryDateWarning(validationPages,dateISO,body.referenceDeliveryDate);
          if(warning) return jsonResponse({success:false,code:'DELIVERY_DATE_VALIDATION',message:warning},400);
        }

        // Validate against the current branch Stocks master, not the JSON catalog.
        const currentStock = await getBartStockSheetSmart(deliveryEnv, branch, false);
        const currentMaster = dnCatalogMaster(deliveryBrand.toUpperCase(), currentStock.rows);
        const currentBySku = new Map(currentMaster.map(x => [x.sku.toUpperCase(), x]));
        for (const entry of items) {
          const submittedSku = String(entry.stockSku || entry.sku || '').trim().toUpperCase();
          const matched = currentBySku.get(submittedSku);
          if (!matched || dnNormalize(matched.item) !== dnNormalize(entry.item)) {
            return jsonResponse({success:false,message:`SKU / item not found in this branch's Stocks sheet: ${String(entry.item || submittedSku)}. Sync and select the correct stock item before submitting.`},409);
          }
        }

        const { sheetId } = await dnEnsureDeliverySheet(deliveryEnv, branch.sheet_id);
        if (await dnDuplicateExists(deliveryEnv, branch.sheet_id, deliveryNoteNo)) {
          return jsonResponse({success:false,message:`Delivery Note ${deliveryNoteNo} was already submitted for this branch.`},409);
        }

        const transactionId = dnTransactionId(branchCode);
        const safeItems = items.map(x => ({
          sku:String(x.stockSku || x.sku || ''),
          item:String(x.item || ''),
          uom:String(x.uom || ''),
          deliverySku:String(x.deliverySku || ''),
          ordered:String(x.ordered || ''),
          delivered:String(x.delivered || ''),
          detailedQty:String(x.detailedQty || ""),
          expireDate:String(x.expireDate || ""),
          quantity:String(x.quantity || ""),
          match:String(x.match || 'MANUAL'),
          score:Number(x.score || 0),
          ocrText:String(x.ocrText || '')
        }));
        const pageCount = Math.max(0, Number(body.pageCount ?? 0));
        const itemsData = dnItemsCell(safeItems);
        const ocrRaw = Array.isArray(body.ocrPages) ? body.ocrPages.map((t,i)=>`PAGE ${i+1}\n${String(t||'')}`).join('\n\n') : '';

        const originalOcr = Array.isArray(body.originalOcrPages) ? body.originalOcrPages.map((t,i)=>String(t??'').trim()?`PAGE ${i+1}\n${String(t)}`:'').filter(Boolean).join('\n\n') : '';
        if(originalOcr.length>50000)return jsonResponse({success:false,message:'Original OCR exceeds the Google Sheets cell limit. Submit fewer scanned pages at a time.'},400);
        const appendResult = await appendSheetRow(deliveryEnv, branch.sheet_id, "'Delivery Note'!A:P", [
          formatJeddahTimestamp(), transactionId, `${branch.code} - ${branch.name}`, deliveryNoteNo,
          deliveryDate, String(body.supplier || ''), pageCount, safeItems.length,
          itemsData, submittedBy, ocrRaw, orderType, null, null, originalOcr, receivedTime
        ], "RAW");
        await invalidateDelivery(env,deliveryBrand,branchCode);
        const updatedRange = String(appendResult?.updates?.updatedRange || '');
        const rowMatch = updatedRange.match(/![A-Z]+(\d+):/i) || updatedRange.match(/![A-Z]+(\d+)/i);
        const rowNumber = rowMatch ? Number(rowMatch[1]) : null;
        await dnFormatAppendedRow(deliveryEnv, branch.sheet_id, sheetId, rowNumber, safeItems.length);

        // Store only corrections from confirmed, successfully submitted documents.
        // Never fail a successful delivery-note submission due to learning storage.
        let learnedCount=0;
        try {
          const feedback=Array.isArray(body.feedback)?body.feedback.slice(0,150):[];
          const allowed=new Set(['sku','ordered','delivered','quantity','item','detailedQty','expireDate']);
          const valid=feedback.filter(f=>allowed.has(f.field)&&String(f.before||'').trim()&&String(f.after||'').trim()&&String(f.before).trim()!==String(f.after).trim());
          if(valid.length) {
            await dnEnsureLearningSheet(deliveryEnv, branch.sheet_id);
            for(const f of valid) {
              await appendSheetRow(deliveryEnv,branch.sheet_id,"'OCR Learning'!A:H",[
                formatJeddahTimestamp(),transactionId,branch.code,String(body.documentType||'DELIVERY_NOTE'),
                String(f.sku||'').slice(0,30),String(f.field),String(f.before).slice(0,250),String(f.after).slice(0,250)
              ]);
              learnedCount++;
            }
          }
        }catch(err){console.error('OCR feedback save failed',String(err));}
        return jsonResponse({success:true,transactionId,totalItems:safeItems.length,pageCount,learnedCount});
      }

      /* ======================================================
         BART ADMIN — GOOGLE ONLY / DEDICATED ADMIN ACCOUNT
      ====================================================== */

      const amRoute=url.pathname.match(/^\/api\/admin\/(bart|glor|mooma)\/area-managers\//);
      if (amRoute) {
        try { return await amApi(request,env,url,amRoute[1]); } catch(e) { console.error('Area Manager operation failed',e.message); return jsonResponse({success:false,message:'Area Manager operation failed. Refresh and retry; contact admin if it persists.'},409); }
      }
      if (url.pathname.startsWith("/api/admin/bart/")) {
        if (url.pathname === "/api/admin/bart/login" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const expected = adminLoginSecret(env);
          const supplied = String(body.password || "");
          if (!expected) {
            return jsonResponse({ success: false, message: "Admin portal password is not configured." }, 503);
          }
          if (!supplied || supplied !== expected) {
            return jsonResponse({ success: false, message: "Invalid Admin password." }, 401);
          }
          const token = await createAdminSession(env);
          const response = jsonResponse({ success: true, message: "Admin session established." });
          response.headers.append("Set-Cookie", `${ADMIN_SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${ADMIN_SESSION_SECONDS}`);
          return response;
        }

        if (url.pathname === "/api/admin/bart/logout" && request.method === "POST") {
          const response = jsonResponse({ success: true });
          response.headers.append("Set-Cookie", `${ADMIN_SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
          return response;
        }

        if (url.pathname === "/api/admin/bart/session" && request.method === "GET") {
          return jsonResponse({ success: true, authenticated: await verifyAdminSession(request, env) });
        }

        if (!(await adminApiAuthorized(request, env))) {
          return jsonResponse({ success: false, message: "Unauthorized admin request." }, 401);
        }

        if (url.pathname === "/api/admin/bart/init" && request.method === "GET") {
          const force = url.searchParams.get("force") === "1";
          const [branches, managers] = await Promise.all([
            adminReadBartMaster(env, force),
            adminManagerMapping(env, force),
          ]);
          return jsonResponse({
            success: true,
            brand: "BART",
            defaultDate: getJeddahYesterdayISO(),
            branchCount: branches.length,
            branches: branches.map((b) => ({ code: b.code, name: b.name })),
            managers: managers.managers,
            serviceAccountMode: getAdminGoogleAccounts(env).length > 1 ? "ADMIN-DUAL" : "ADMIN-SINGLE",
          });
        }

        if (url.pathname === "/api/admin/bart/inventory" && request.method === "GET") {
          const date = String(url.searchParams.get("date") || getJeddahYesterdayISO()).trim();
          const force = url.searchParams.get("force") === "1";
          return jsonResponse(await adminInventory(env, date, force));
        }

        if (url.pathname === "/api/admin/bart/manager-mapping" && request.method === "GET") {
          const force = url.searchParams.get("force") === "1";
          return jsonResponse(await adminManagerMapping(env, force));
        }

        if (url.pathname === "/api/admin/bart/date-range" && request.method === "GET") {
          const startDate = String(url.searchParams.get("start") || "").trim();
          const endDate = String(url.searchParams.get("end") || "").trim();
          if (!startDate || !endDate) {
            return jsonResponse({ success: false, message: "start and end dates are required." }, 400);
          }
          const force = url.searchParams.get("force") === "1";
          return jsonResponse(await adminDateRange(env, startDate, endDate, force));
        }

        if (url.pathname === "/api/admin/bart/refresh" && request.method === "POST") {
          clearAdminCache();
          const body = await request.json().catch(() => ({}));
          const date = String(body.date || getJeddahYesterdayISO()).trim();
          return jsonResponse(await adminInventory(env, date, true));
        }

        return jsonResponse({ success: false, message: "Admin route not found." }, 404);
      }

      /* ======================================================
         TEST
      ====================================================== */

      if (
        url.pathname ===
        "/api/test"
      ) {

        return jsonResponse({

          success:
            true,

          version:
            "BART-STAFF-SCHEDULE-V8",

          message:
            "DAM BART Worker active",

          features: {

            d1Branches:
              true,

            d1Login:
              true,

            liveTransfers:
              true,

            stockModulesGoogleOnly:
              true,

            stockView:
              true,

            stockRecord:
              true,

            stockTransfer:
              true,

            staffSchedule:
              true,

            employeeMovement:
              true,

            employeeVacation:
              true,
          },

          envCheck: {

            GOOGLE_CLIENT_EMAIL:
              Boolean(
                env.GOOGLE_CLIENT_EMAIL
              ),

            GOOGLE_PRIVATE_KEY:
              Boolean(
                env.GOOGLE_PRIVATE_KEY
              ),

            GOOGLE_CLIENT_EMAIL_2:
              Boolean(
                env.GOOGLE_CLIENT_EMAIL_2
              ),

            GOOGLE_PRIVATE_KEY_2:
              Boolean(
                env.GOOGLE_PRIVATE_KEY_2
              ),

            MASTER_SHEET_ID:
              Boolean(
                env.MASTER_SHEET_ID
              ),

            STAFF_SCHEDULE_SHEET_ID:
              Boolean(
                env.STAFF_SCHEDULE_SHEET_ID ||
                STAFF_SCHEDULE_FALLBACK_ID
              ),

            ADMIN_SYNC_KEY:
              Boolean(
                env.ADMIN_SYNC_KEY
              ),

            D1_DATABASE:
              Boolean(
                env.DB
              ),
          },
        });
      }


      /* ======================================================
         DATABASE STATUS
      ====================================================== */

      if (
        url.pathname ===
        "/api/admin/database-status" &&
        request.method ===
        "GET"
      ) {

        return await databaseStatus(
          env
        );
      }


      /* ======================================================
         MANUAL DATABASE SYNC
      ====================================================== */

      if (
        url.pathname ===
        "/api/admin/sync-bart" &&
        request.method ===
        "POST"
      ) {

        return await syncBartDatabase(
          request,
          env
        );
      }


      /* ======================================================
         BRANCH LIST
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/branches" &&
        request.method ===
        "GET"
      ) {

        const rows =
          await env.DB.prepare(`
            SELECT
              code,
              name

            FROM branches

            WHERE brand = 'bart'

            ORDER BY code
          `).all();


        return jsonResponse({

          success:
            true,

          source:
            "D1",

          googleCalled:
            false,

          count:
            rows.results?.length ||
            0,

          branches:
            rows.results ||
            [],
        });
      }


      /* ======================================================
         LOGIN
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/login" &&
        request.method ===
        "POST"
      ) {

        return await bartLogin(
          request,
          env
        );
      }


      /* ======================================================
         PENDING TRANSFERS
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/pending-transfers" &&
        request.method ===
        "GET"
      ) {

        const branch =
          String(
            url.searchParams.get(
              "branch"
            ) ||
            ""
          )
            .trim()
            .toUpperCase();


        const result =
          await getPendingTransfers(
            env,
            branch
          );


        return jsonResponse({

          success:
            true,

          count:
            result.transfers.length,

          transfers:
            result.transfers,

          transferFreshness:
            result.freshness,
        });
      }


      /* ======================================================
         TRANSFER RESPONSE
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/transfer/respond" &&
        request.method ===
        "POST"
      ) {

        return await respondTransfer(
          request,
          env
        );
      }


      /* ======================================================
         STOCK VIEW
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/stock-view" &&
        request.method ===
        "GET"
      ) {

        const branch =
          String(
            url.searchParams.get(
              "branch"
            ) ||
            ""
          )
            .trim()
            .toUpperCase();


        const force =
          url.searchParams.get(
            "refresh"
          ) ===
          "1";


        const result =
          await getStockView(
            env,
            branch,
            force
          );


        return jsonResponse({

          success:
            true,

          branch,

          source:
            result.source,

          syncedAt:
            result.syncedAt,

          stock:
            result.data,
        });
      }


      /* ======================================================
         STOCK RECORD INIT
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/stock-record/init" &&
        request.method ===
        "GET"
      ) {

        const branch =
          String(
            url.searchParams.get(
              "branch"
            ) ||
            ""
          )
            .trim()
            .toUpperCase();


        const date =
          String(
            url.searchParams.get(
              "date"
            ) ||
            ""
          );


        return jsonResponse(
          await stockRecordInit(
            env,
            branch,
            date
          )
        );
      }


      /* ======================================================
         SAVE DRAFT
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/stock-record/draft" &&
        request.method ===
        "POST"
      ) {

        return jsonResponse(
          await saveStockDraft(
            env,
            await request.json()
          )
        );
      }


      /* ======================================================
         DELETE DRAFT
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/stock-record/draft" &&
        request.method ===
        "DELETE"
      ) {

        const body =
          await request.json();


        return jsonResponse(
          await deleteStockDraft(

            env,

            String(
              body.branchCode ||
              ""
            )
              .trim()
              .toUpperCase(),

            String(
              body.date ||
              ""
            ),

            String(
              body.mode ||
              ""
            )
              .trim()
              .toLowerCase()
          )
        );
      }


      /* ======================================================
         STOCK RECORD SUBMIT
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/stock-record/submit" &&
        request.method ===
        "POST"
      ) {

        const result =
          await submitStockRecord(
            env,
            await request.json()
          );


        return jsonResponse(

          result,

          result.success
            ? 200
            : 409
        );
      }


      /* ======================================================
         STOCK TRANSFER INIT
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/stock-transfer/init" &&
        request.method ===
        "GET"
      ) {

        const branch =
          String(
            url.searchParams.get(
              "branch"
            ) ||
            ""
          )
            .trim()
            .toUpperCase();


        return jsonResponse(
          await stockTransferInit(
            env,
            branch
          )
        );
      }


      /* ======================================================
         STOCK TRANSFER HISTORY
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/stock-transfer/history" &&
        request.method ===
        "GET"
      ) {

        const branch =
          String(
            url.searchParams.get(
              "branch"
            ) ||
            ""
          )
            .trim()
            .toUpperCase();


        const limit =
          Math.min(
            Math.max(
              Number(
                url.searchParams.get(
                  "limit"
                ) ||
                3
              ),
              1
            ),
            50
          );


        const offset =
          Math.max(
            Number(
              url.searchParams.get(
                "offset"
              ) ||
              0
            ),
            0
          );


        return jsonResponse(
          await getTransferHistory(

            env,

            branch,

            limit,

            offset
          )
        );
      }


      /* ======================================================
         CREATE STOCK TRANSFER
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/stock-transfer/create" &&
        request.method ===
        "POST"
      ) {

        const result =
          await createStockTransfer(
            env,
            await request.json()
          );


        return jsonResponse(

          result,

          result.success
            ? 200
            : 409
        );
      }


      /* ======================================================
         STAFF SCHEDULE INIT
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/schedule/init" &&
        request.method ===
        "GET"
      ) {

        const branch =
          String(
            url.searchParams.get(
              "branch"
            ) ||
            ""
          )
            .trim()
            .toUpperCase();


        const date =
          String(
            url.searchParams.get(
              "date"
            ) ||
            ""
          ).trim();


        const force =
          url.searchParams.get(
            "refresh"
          ) ===
          "1";


        const result =
          await getStaffScheduleInit(
            env,
            branch,
            date,
            force
          );


        return jsonResponse(
          result,
          result.success
            ? 200
            : 400
        );
      }


      /* ======================================================
         STAFF SCHEDULE SUBMIT
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/schedule/submit" &&
        request.method ===
        "POST"
      ) {

        const result =
          await submitStaffSchedule(
            env,
            await request.json()
          );


        return jsonResponse(
          result,
          result.success
            ? 200
            : 409
        );
      }


      /* ======================================================
         STAFF ADD EMPLOYEE
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/schedule/employee/add" &&
        request.method ===
        "POST"
      ) {

        const result =
          await addStaffScheduleEmployee(
            env,
            await request.json()
          );


        return jsonResponse(
          result,
          result.success
            ? 200
            : 409
        );
      }


      /* ======================================================
         STAFF REMOVE / TRANSFER EMPLOYEE
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/schedule/employee/remove" &&
        request.method ===
        "POST"
      ) {

        const result =
          await removeStaffScheduleEmployee(
            env,
            await request.json()
          );


        return jsonResponse(
          result,
          result.success
            ? 200
            : 409
        );
      }


      /* ======================================================
         STAFF EMPLOYEE VACATION
      ====================================================== */

      if (
        url.pathname ===
        "/api/staff/bart/schedule/employee/vacation" &&
        request.method ===
        "POST"
      ) {

        const result =
          await setStaffEmployeeVacation(
            env,
            await request.json()
          );

        return jsonResponse(
          result,
          result.success
            ? 200
            : 409
        );
      }


      /* ======================================================
         FRONTEND
      ====================================================== */

      if (
        env.ASSETS
      ) {

        return env.ASSETS.fetch(
          request
        );
      }


      return jsonResponse(
        {

          success:
            false,

          message:
            "Route not found.",
        },

        404
      );

    } catch (error) {

      console.error(
        "DAM WORKER ERROR:",
        error
      );


      return jsonResponse(
        {

          success:
            false,

          message:
            error?.message ||
            "Internal server error.",
        },

        500
      );
    }
  },
};