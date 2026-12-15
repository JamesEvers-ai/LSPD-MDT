import { isLspdPermission } from "./lspd-permission-boundary.js";
import { db } from "./supabase.js";

const SESSION_HOURS = 8;
// Short-lived worker-local caches reduce repeated Supabase lookups for the
// same authenticated browser session without turning authorization into a
// long-lived client-side trust decision. Cloudflare Workers may reuse an
// isolate between requests; when they do, these caches save several DB calls
// per API request. A fresh isolate simply behaves exactly as before.
const SESSION_CACHE_TTL_MS = 5_000;
const PERMISSION_CACHE_TTL_MS = 15_000;
const DEPARTMENT_CACHE_TTL_MS = 15_000;
const DEPARTMENT_SCOPE_CACHE_TTL_MS = 15_000;
const MAX_AUTH_CACHE_ENTRIES = 500;
const sessionCache = new Map();
const permissionCache = new Map();
const rankCatalogueCache = new Map();
let authEpoch=0;
const departmentCache = new Map();
const departmentScopeCache = new Map();

function pruneCache(cache, maxAgeMs) {
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (!entry || entry.expiresAt <= now || now - entry.createdAt > maxAgeMs) cache.delete(key);
  }
  while (cache.size > MAX_AUTH_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
}

function cacheGet(cache, key) {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(cache, key, value, ttl) {
  cache.set(key, { value, createdAt: Date.now(), expiresAt: Date.now() + ttl });
  if (cache.size > MAX_AUTH_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  return value;
}

export function clearAuthCaches() {
  authEpoch++;
  sessionCache.clear();
  rankCatalogueCache.clear();
  permissionCache.clear();
  departmentCache.clear();
  departmentScopeCache.clear();
}
// Completed values only: never share an in-flight Cloudflare I/O promise between requests.
export async function allRows(env,table,query){
  const rows=[];const pageSize=200;
  for(let offset=0;offset<100000;offset+=pageSize){
    const page=await db(env,table,{query:{...query,limit:String(pageSize),offset:String(offset)}});
    if(!Array.isArray(page))throw new Error("Unvollständige Berechtigungsdaten.");
    rows.push(...page);
    if(page.length<pageSize)return rows;
  }
  throw new Error("Berechtigungsdaten überschreiten das Sicherheitslimit.");
}
export async function rankRows(env,{fresh=false}={}){
  const key=String(env.SUPABASE_URL||"");const cached=cacheGet(rankCatalogueCache,key);
  if(cached!==null&&!fresh)return cached;
  const epoch=authEpoch,rows=await allRows(env,"ranks",{select:"id,name,short_name,level,active",order:"level.desc,id.asc"});
  return epoch===authEpoch?cacheSet(rankCatalogueCache,key,rows,PERMISSION_CACHE_TTL_MS):rows;
}
const encoder = new TextEncoder();
const toHex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
export async function sha256(text) {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
}
export async function verifyPassword(password, salt, expected) {
  const actual = await sha256(String(salt || "") + String(password || ""));
  if (actual.length !== String(expected || "").length) return false;
  // Avoid an early-return comparison; hash values are fixed-length hexadecimal strings.
  let mismatch = 0;
  for (let i = 0; i < actual.length; i++) mismatch |= actual.charCodeAt(i) ^ String(expected).charCodeAt(i);
  return mismatch === 0;
}
export async function createSession(env, userId) {
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = toHex(tokenBytes);
  const tokenHash = await sha256(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_HOURS * 60 * 60 * 1000);
  await db(env, "fib_mdt_sessions", {
    method: "POST",
    query: { select: "id" },
    body: { token_hash: tokenHash, user_id: userId, created_at: now.toISOString(), expires_at: expires.toISOString() },
    prefer: "return=minimal"
  });
  return { token, expiresAt: expires.toISOString() };
}
export function bearer(request, payload = {}) {
  const header = request.headers.get("Authorization") || "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : String(payload.token || "").trim();
}
export async function requireSession(env, token, {fresh=false}={}) {
  if (!token || token.length < 32 || token.length > 256) return null;
  pruneCache(sessionCache, SESSION_CACHE_TTL_MS);
  // Hash the token before using it as a cache key so the worker-local cache
  // never needs to retain the raw session token as a Map key.
  const tokenHash = await sha256(token);
  const cacheKey = `${String(env.SUPABASE_URL || "")}\u0000${tokenHash}`;
  const cached = cacheGet(sessionCache, cacheKey);
  if (cached && !fresh) return cached;
  const sessions = await db(env, "fib_mdt_sessions", {
    query: { select: "id,user_id,created_at,expires_at", token_hash: `eq.${tokenHash}`, limit: "1" }
  });
  const session = Array.isArray(sessions) ? sessions[0] : null;
  if (!session || !session.expires_at || Date.parse(session.expires_at) <= Date.now()) {
    if (session?.id) await db(env, "fib_mdt_sessions", { method: "DELETE", query: { id: `eq.${session.id}` }, prefer: "return=minimal" });
    sessionCache.delete(cacheKey);
    return null;
  }
  const users = await db(env, "users", {
    query: { select: "id,username,name,rank,active,approved,master,profile_image", id: `eq.${session.user_id}`, limit: "1" }
  });
  const user = Array.isArray(users) ? users[0] : null;
  if (!user || user.active !== true || user.approved !== true) {
    await db(env, "fib_mdt_sessions", { method: "DELETE", query: { id: `eq.${session.id}` }, prefer: "return=minimal" });
    sessionCache.delete(cacheKey);
    return null;
  }
  const auth = { session, user };
  const remainingMs = Math.max(0, Date.parse(session.expires_at) - Date.now());
  return cacheSet(sessionCache, cacheKey, auth, Math.min(SESSION_CACHE_TTL_MS, remainingMs));
}
export async function publicUser(env, user) {
  let rankName = String(user?.rank || "").trim();
  const rankValue = String(user?.rank || "").trim();

  // Older accounts may store the rank UUID in users.rank. The UI should
  // never expose that internal identifier as the visible rank. Resolve it
  // at the auth boundary and cache the small display mapping briefly.
  if (rankValue) {
    try {
      const rows=await rankRows(env);
      const rank=rows.find(r=>String(r.name)===rankValue)||rows.find(r=>String(r.id)===rankValue);
      if(rank?.name)rankName=String(rank.name);
    } catch { /* Preserve existing display fallback. */ }
  }

  return {
    id: String(user?.id || ""),
    username: String(user?.username || ""),
    name: String(user?.name || ""),
    rank: rankName,
    rankId: rankValue,
    master: user?.master === true,
    profileImage: String(user?.profile_image || "")
  };
}
async function getUserDepartment(env, userId, {fresh=false}={}) {
  pruneCache(departmentCache, DEPARTMENT_CACHE_TTL_MS);
  const cacheKey = `${String(env.SUPABASE_URL || "")}\u0000${String(userId || "")}`;
  const cached = cacheGet(departmentCache, cacheKey);
  if (cached !== null && !fresh) return cached;
  const rows = await db(env, "personnel", {
    query: { select: "department", user_id: `eq.${String(userId || "")}`, limit: "1" }
  });
  const department = String(rows?.[0]?.department || "").trim();
  return cacheSet(departmentCache, cacheKey, department, DEPARTMENT_CACHE_TTL_MS);
}

async function getDepartmentPermissionScope(env, {fresh=false}={}) {
  pruneCache(departmentScopeCache, DEPARTMENT_SCOPE_CACHE_TTL_MS);
  const cacheKey = String(env.SUPABASE_URL || "");
  const cached = cacheGet(departmentScopeCache, cacheKey);
  if (cached && !fresh) return cached;
  const epoch=authEpoch;
  const [links, permissions] = await Promise.all([
    allRows(env,"department_permissions",{select:"department,permission_id",order:"department.asc,permission_id.asc"}),
    allRows(env,"permissions",{select:"id,key",order:"id.asc"})
  ]);
  const keyById = new Map((permissions || []).filter(isLspdPermission).map(p => [String(p.id), String(p.key || "")]).filter(([,key]) => key));
  const scoped = new Set();
  const byDepartment = new Map();
  for (const link of Array.isArray(links) ? links : []) {
    const key = keyById.get(String(link.permission_id || ""));
    const department = String(link.department || "").trim();
    if (!key || !department) continue;
    scoped.add(key);
    if (!byDepartment.has(department)) byDepartment.set(department, new Set());
    byDepartment.get(department).add(key);
  }
  const result = { permissions:permissions.filter(isLspdPermission), scopedPermissions: [...scoped], byDepartment: [...byDepartment.entries()].map(([department, values]) => [department, [...values]]) };
  return epoch===authEpoch?cacheSet(departmentScopeCache, cacheKey, result, DEPARTMENT_SCOPE_CACHE_TTL_MS):result;
}

export async function getPermissions(env, user, {fresh=false}={}) {
  if (user.master === true) return { master: true, permissions: ["*"], department: "", departmentPermissions: ["*"], departmentScopedPermissions: [] };
  pruneCache(permissionCache, PERMISSION_CACHE_TTL_MS);
  const cacheKey = `${String(env.SUPABASE_URL || "")}\u0000${String(user.id || "")}\u0000${String(user.rank || "")}`;
  const cached = cacheGet(permissionCache, cacheKey);
  if (cached && !fresh) return cached;

  const epoch=authEpoch;
  const [ranks,department,scope]=await Promise.all([rankRows(env,{fresh}),getUserDepartment(env,user.id,{fresh}),getDepartmentPermissionScope(env,{fresh})]);
  const rank=ranks.find(r=>String(r.name)===String(user.rank||""))||ranks.find(r=>String(r.id)===String(user.rank||""));
  const ids=new Set(rank?.id?(await allRows(env,"rank_permissions",{select:"permission_id",rank_id:`eq.${rank.id}`,order:"permission_id.asc"})).map(x=>String(x.permission_id)):[]);
  const permissions=scope.permissions.filter(p=>ids.has(String(p.id)));
  const byDepartment = new Map(scope.byDepartment || []);
  const departmentPermissions = department ? (byDepartment.get(department) || []) : [];
  const result={
    master: false,
    permissions: (Array.isArray(permissions) ? permissions : []).filter(isLspdPermission).map(p => String(p.key || "")).filter(Boolean),
    department,
    departmentPermissions,
    departmentScopedPermissions: scope.scopedPermissions || []
  };
  return epoch===authEpoch?cacheSet(permissionCache,cacheKey,result,PERMISSION_CACHE_TTL_MS):result;
}
