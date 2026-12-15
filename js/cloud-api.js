/* LSPD MDT Cloudflare adapter: page-template preload + central response cache. */
(() => {
  "use strict";
  const TOKEN_KEY = "fib_mdt_session";
  const pages = {
    Page_Dashboard:"dashboard.html", Page_CommandCenter:"command-center.html", Page_Agents:"agents.html", Page_System:"system.html",
    Page_Patrols:"patrols.html", Page_Records:"records.html", "Page_Records(2)":"records.html",
    Page_Announcements:"announcements.html", Page_Academy:"academy.html", Page_AcademyPass:"academy-pass.html", Page_AcademyDocuments:"academy-documents.html", Page_AcademyTests:"academy-tests.html", Page_AcademyResults:"academy-results.html", Page_Vacations:"vacations.html", Page_IFines:"ifines.html", Page_VehicleCatalog:"vehicle-catalog.html", Page_UniformCatalog:"uniform-catalog.html", Page_Armory:"armory.html",
    Page_Fines:"fines.html", Page_Lawyers:"lawyers.html", Page_Warrants:"warrants.html",
    Page_DutyHistory:"duty-history.html", Page_Workspace:"workspace.html", Page_Applications:"applications.html", Page_Regulations:"regulations.html", Page_Organization:"organization.html", Page_Wanted:"wanted.html", Page_Calendar:"calendar.html", Page_Gangs:"gangs.html", Page_Bonuses:"bonuses.html", Page_Logs:"logs.html"
  };
  const templateCache = new Map();
  const templateInflight = new Map();
  const dataCache = new Map();
  const DATA_TTL_MS = 8_000;
  const PREFETCH_DATA_TTL_MS = 2 * 60 * 1000;
  const PREFETCHABLE_SHEET_READS = new Set(["getFines", "getLawyers", "getWarrants"]);
  let cacheEpoch = 0;
  const inflightReads = new Map();
  const LIVE_OR_AUTH_READS = new Set([
    "getDispatchStaffing", "getDispatchStaffingOptions", "getGlobalSearch", "getDocumentDistributionOptions", "getDocumentAcknowledgements", "getWorkspaceLeadership", "getWorkspaceDevelopment", "getCommandCenter", "getApiDiagnostics", "getCurrentUser", "getSessionInfo", "getMyPermissions", "getPatrols", "getPatrolRevision", "getOwnDuty", "getPatrolSync",
    "getDashboardStats", "getDashboardStatistics", "getActivePatrols",
    "getLivePatrols", "getCurrentSession", "getNotifications", "getDutyHistory", "getWorkspace", "getApplications", "getApplicationTypes", "getRegulations", "getRegulation", "getRegulationHistory", "getRegulationVersion",
    "getWarrantStatistics", "getRecords", "getRecord", "getRecordShares", "getEquipmentCatalog", "getEquipmentSpecialAccess", "getVacationRequests", "getFinanceAccess", "getBonusData", "getAccountingData", "getPersonnelFileBundle", "getPersonnelHistory", "getPersonnelBadgeData", "getPersonnelAssistant"
  ]);
  let lastToken = null;
  const publicMethods = new Set(["login","requestAccount","getExternalRecord"]);
  function sessionError(){return err({message:"Deine Sitzung ist abgelaufen. Bitte erneut anmelden.",code:"SESSION_INVALID"},401);}
  function isSessionError(error){return error?.status===401&&(error.code==="SESSION_INVALID"||(!error.code&&/^(Deine )?Sitzung (ist )?abgelaufen/i.test(error.message||"")));}
  function invalidateSession(token){
    if(!token||getToken()!==token)return;
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem("lspd_mdt_session");
    clearDataCache();inflightReads.clear();lastToken=null;
    window.dispatchEvent(new CustomEvent("fib-mdt:session-invalid",{detail:{message:"Deine Sitzung ist abgelaufen. Bitte erneut anmelden."}}));
  }
  window.addEventListener("fib-mdt:session-cleared",()=>{clearDataCache();inflightReads.clear();lastToken=null;});

  function err(payload,status){ const e=new Error(payload?.message||payload?.error||`API-Fehler (HTTP ${status})`); e.status=status; e.code=payload?.code; e.requestId=payload?.requestId; return e; }
  function getToken(){ return sessionStorage.getItem(TOKEN_KEY)||""; }
  function clearDataCache(){ dataCache.clear(); inflightReads.clear(); cacheEpoch++; }
  function isCacheableRead(method){
    if (LIVE_OR_AUTH_READS.has(method)) return false;
    return /^(get|list|load|systemGet|dashboardGet|fetch)[A-Z_]/.test(method);
  }
  function stableKey(method,args,token){
    let encoded;
    try { encoded=JSON.stringify(args); } catch { encoded=String(args); }
    return `${token}\u0000${method}\u0000${encoded}`;
  }
  async function fetchTemplate(filename){
    if(templateCache.has(filename)) return templateCache.get(filename);
    if(templateInflight.has(filename)) return templateInflight.get(filename);
    const task=(async()=>{
      const response=await fetch(`/pages/${filename}?v=89`,{credentials:"same-origin",cache:"no-cache",headers:{Accept:"text/html"}});
      const body=await response.text();
      if(!response.ok) throw err({message:body||`Seite ${filename} konnte nicht geladen werden.`},response.status);
      if(!body.trim()) throw new Error(`Die Seitendatei ${filename} ist leer.`);
      templateCache.set(filename,body);
      return body;
    })();
    templateInflight.set(filename,task);
    try { return await task; } finally { templateInflight.delete(filename); }
  }
  async function preloadPages(){
    const filenames=[...new Set(Object.values(pages))].filter(name=>name!=="regulations.html");
    const results=await Promise.allSettled(filenames.map(fetchTemplate));
    const failed=results.filter(x=>x.status==="rejected");
    if(failed.length) console.warn(`[LSPD MDT] ${failed.length} Seitentemplate(s) konnten nicht vorab geladen werden. Sie werden beim Öffnen erneut versucht.`,failed.map(x=>x.reason));
    return {loaded:results.length-failed.length,total:results.length,failed:failed.length};
  }
  async function invoke(method,args){
    if(method === "include") {
      const key=String(args[0]||"").replace(/\.html$/i,"");
      const filename=pages[key];
      if(!filename) throw new Error(`Seite nicht freigegeben: ${key}`);
      return fetchTemplate(filename);
    }

    const token=getToken();
    const protectedCall=!publicMethods.has(method);
    if(protectedCall&&!token)throw sessionError();
    if(lastToken!==null && token!==lastToken) clearDataCache();
    lastToken=token;
    const authRoutes={login:"login",requestAccount:"register",getCurrentUser:"session",getSessionInfo:"session-info",getMyPermissions:"permissions",logout:"logout",changeOwnPassword:"password",uploadOwnProfileImage:"profile-image",removeOwnProfileImage:"profile-image/remove"};
    const cacheable=isCacheableRead(method) && token && !authRoutes[method] && !(method==="getModuleItems"&&["dispatchbriefing","gangs","announcements"].includes(args[1])) && !["systemGetRankPermissions","systemGetDepartmentPermissions","systemGetPermissions","systemGetUsers","systemGetAllRanks"].includes(method);
    const key=cacheable?stableKey(method,args,token):null;
    if(key){
      const entry=dataCache.get(key);
      if(entry && entry.expiresAt>Date.now()) return entry.value;
      if(entry) dataCache.delete(key);
      if(inflightReads.has(key)) return inflightReads.get(key);
    }
    const requestCacheEpoch = cacheEpoch;
    const route=authRoutes[method]?`/api/auth/${authRoutes[method]}`:(/^academy/.test(method)?`/api/academy`:`/api/legacy/${encodeURIComponent(method)}`);
    const requestTask=(async()=>{
      const response=await fetch(route,{
        method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json",Accept:"application/json"},
        body:JSON.stringify(/^academy/.test(method)?{method,args,token}:{args,token})
      });
      let payload={}; try{payload=await response.json()}catch{}
      if(!response.ok){const error=err(payload,response.status);error.method=method;error.route=route;if(response.status>=500)console.error("[LSPD MDT] API-Serverfehler",{method,route,status:response.status,code:error.code||null,requestId:error.requestId||null});if(protectedCall&&isSessionError(error))invalidateSession(token);throw error;}
      if(protectedCall&&getToken()!==token)throw sessionError();
      return payload;
    })();
    if(key) inflightReads.set(key,requestTask);
    let payload;
    try { payload=await requestTask; }
    finally { if(key && inflightReads.get(key)===requestTask) inflightReads.delete(key); }
    // Any successful write invalidates the shared data cache so subsequent reads
    // reflect changes made by this user. Live/patrol data is never cached above.
    const isRead=/^academyGet/.test(method)||["academyPassList","academyPassDetail","academyPassOptions","aiGetSources","aiGetUsage","aiAsk"].includes(method)||/^(get|list|load|systemGet|dashboardGet|fetch)[A-Z_]/.test(method) || ["getCurrentUser","getSessionInfo","getMyPermissions"].includes(method);
    if(!isRead){
      clearDataCache();
      window.dispatchEvent(new CustomEvent("fib-mdt:data-changed", {detail:{method, at:Date.now()}}));
    }
    else if(key && requestCacheEpoch === cacheEpoch){
      const ttl = PREFETCHABLE_SHEET_READS.has(method) ? PREFETCH_DATA_TTL_MS : DATA_TTL_MS;
      dataCache.set(key,{value:payload,expiresAt:Date.now()+ttl});
      if(dataCache.size>100) dataCache.delete(dataCache.keys().next().value);
    }
    if(method==="logout") { clearDataCache(); lastToken=null; }
    return payload;
  }
  function makeRunner(){let success=null,failure=null,used=false;const proxy=new Proxy({}, {get(_t,p){
    if(p==="withSuccessHandler") return fn=>{success=fn;return proxy};
    if(p==="withFailureHandler") return fn=>{failure=fn;return proxy};
    if(p==="then") return undefined;
    return (...args)=>{used=true;const method=String(p),t=getToken(),isPublic=publicMethods.has(method)||method==="include";invoke(method,args).then(v=>{if((isPublic||t===getToken())&&typeof success==="function")success(v)}).catch(e=>{if(!isPublic&&t!==getToken())return;if(typeof failure==="function")failure(e);else if(!isSessionError(e)){console.error("LSPD MDT API",e);window.FIB_MDT_NOTIFICATIONS?.error("MDT-Anfrage fehlgeschlagen",e.message||"Bitte erneut versuchen.")}});};
  }});return proxy;}
  const api={};
  Object.defineProperty(api,"run",{get:makeRunner});
  window.CloudApi=api;
  window.runServer=(method,...args)=>invoke(method,args);
  // Signal readiness for inline bootstrap code that runs before deferred scripts.
  // This avoids race conditions where page-level initialization calls runServer
  // while cloud-api.js is still waiting for the parser to finish.
  window.__fibCloudApiReady = true;
  window.dispatchEvent(new CustomEvent("fib-mdt:cloud-api-ready"));
  window.FIBMDTCache={
    preloadPages,
    clear:clearDataCache,
    clearPageTemplates:()=>{templateCache.clear();},
    getPageTemplateStatus:()=>({loaded:templateCache.size,total:new Set(Object.values(pages)).size}),
    refresh:async method=>{ if(method){for(const key of dataCache.keys()) if(key.includes(`\u0000${method}\u0000`)) dataCache.delete(key);} else clearDataCache(); }
  };
  // Templates are loaded on demand, then cached for the session.
})();
