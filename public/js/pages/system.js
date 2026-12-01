(function () {

  "use strict";


  /* =========================================================
     PERSISTENTER SEITEN-STATE
     ========================================================= */

  const state =
    window.__FIB_MDT_SYSTEM_PAGE__ || {

      systemUsers: [],
      systemUsersLoaded: false,
      systemUsersPromise: null,

      systemRanks: [],
      systemRanksLoaded: false,
      systemRanksPromise: null,

      systemPermissions: [],
      systemPermissionsLoaded: false,
      systemPermissionsPromise: null,

      rankPermissions: Object.create(null),
      rankPermissionPromises: Object.create(null),

      departmentPermissions: null,
      departmentPermissionsLoaded: false,

      selectedRankId: "",
      activeTab: "users",
      currentSessionToken: "",

      systemModalResolve: null,
      systemModalBusy: false,

      documentEventsBound: false,
      systemGlobalEvents: null,

      instanceId: "",
      mounted: false,
      previousDeactivate: null

    };


  window.__FIB_MDT_SYSTEM_PAGE__ =
    state;


  /* =========================================================
     NOTIFICATIONS
     ========================================================= */

  function systemNotify(
    type,
    title,
    message,
    options = {}
  ) {

    if (
      window.MDT &&
      MDT.notify &&
      typeof MDT.notify[type] ===
        "function"
    ) {

      return MDT.notify[type](
        title,
        message,
        options
      );

    }

    return null;

  }


  function showSystemError(
    message
  ) {

    return systemNotify(
      "error",
      "Fehler",
      message ||
        "Die Aktion konnte nicht ausgeführt werden."
    );

  }


  function showSystemSuccess(
    message
  ) {

    return systemNotify(
      "success",
      "Erfolgreich",
      message ||
        "Die Aktion wurde erfolgreich ausgeführt."
    );

  }


  function hasSystemPermission(permission) {

    if (
      typeof isMaster !== "undefined" &&
      isMaster === true
    ) {

      return true;

    }


    if (!permission) {
      return false;
    }


    let permissions = [];


    try {

      if (
        typeof myPermissions !== "undefined" &&
        Array.isArray(myPermissions)
      ) {

        permissions = myPermissions;

      } else if (
        Array.isArray(window.myPermissions)
      ) {

        permissions = window.myPermissions;

      }

    } catch (error) {

      permissions = [];

    }


    return permissions.some(
      value =>
        String(value) ===
        String(permission)
    );

  }


  function canViewSystemUsers() {

    return (
      hasSystemPermission("system.users.view") ||
      hasSystemPermission("system.users.manage")
    );

  }


  function canManageSystemUsers() {

    return hasSystemPermission(
      "system.users.manage"
    );

  }


  function canManageSystemMaster() {

    return (
      typeof isMaster !== "undefined" &&
      isMaster === true
    );

  }


  function ensureSessionState() {

    const token =
      getSystemSessionToken();


    if (
      state.currentSessionToken === token
    ) {

      return;

    }


    state.currentSessionToken = token;


    state.systemUsers = [];
    state.systemUsersLoaded = false;
    state.systemUsersPromise = null;

    state.systemRanks = [];
    state.systemRanksLoaded = false;
    state.systemRanksPromise = null;

    state.systemPermissions = [];
    state.systemPermissionsLoaded = false;
    state.systemPermissionsPromise = null;

    state.rankPermissions = Object.create(null);
    state.rankPermissionPromises = Object.create(null);

  }


  function systemRunServer(
    method,
    ...args
  ) {

    if (
      typeof window.runServer ===
      "function"
    ) {

      return Promise.resolve(
        window.runServer(
          method,
          ...args
        )
      );

    }


    return new Promise(
      (resolve, reject) => {

        try {

          if (
            typeof CloudApi === "undefined" || !CloudApi.run
          ) {

            reject(
              new Error(
                "Die Server-Schnittstelle des MDT ist nicht verfügbar."
              )
            );

            return;

          }


          let runner =
            CloudApi.run
              .withSuccessHandler(resolve)
              .withFailureHandler(reject);


          if (
            typeof runner[method] !==
            "function"
          ) {

            reject(
              new Error(
                "Serverfunktion nicht gefunden: " +
                method
              )
            );

            return;

          }


          runner[method](
            ...args
          );

        } catch (error) {

          reject(error);

        }

      }
    );

  }


  function normalizeUser(user) {

    if (!user) {
      return null;
    }


    return {

      ...user,

      id:
        String(
          user.ID ??
          user.id ??
          ""
        ).trim(),

      username:
        String(
          user.Username ??
          user.username ??
          ""
        ).trim(),

      name:
        String(
          user.Name ??
          user.name ??
          ""
        ).trim(),

      rank:
        String(
          user.RankID ??
          user.rankId ??
          user.Rank ??
          user.rank ??
          ""
        ).trim(),

      approved:
        user.Approved === true ||
        String(user.Approved ?? user.approved ?? "")
          .trim()
          .toUpperCase() === "TRUE",

      active:
        user.Active === true ||
        String(user.Active ?? user.active ?? "")
          .trim()
          .toUpperCase() === "TRUE",

      master:
        user.Master === true ||
        String(user.Master ?? user.master ?? "")
          .trim()
          .toUpperCase() === "TRUE"

    };

  }


  function normalizeRank(rank) {

    if (!rank) {
      return null;
    }


    return {

      ...rank,

      id: getRankId(rank),
      name: getRankName(rank),
      shortName: getRankShortName(rank),
      level: getRankLevel(rank),
      active: getRankActive(rank)

    };

  }


  function normalizePermission(permission) {

    if (!permission) {
      return null;
    }


    return {

      ...permission,

      id:
        String(
          permission.ID ??
          permission.id ??
          ""
        ).trim(),

      name:
        String(
          permission.Name ??
          permission.name ??
          ""
        ).trim(),

      key:
        String(
          permission.Key ??
          permission.key ??
          ""
        ).trim(),

      category:
        String(
          permission.Category ??
          permission.category ??
          "Allgemein"
        ).trim() || "Allgemein"

    };

  }


  function getUserById(id) {

    const normalizedId =
      String(id || "").trim();


    return (
      state.systemUsers.find(
        user =>
          String(user.id || "").trim() ===
          normalizedId
      ) ||
      null
    );

  }


  function getRankById(id) {

    const normalizedId =
      String(id || "").trim();


    return (
      state.systemRanks.find(
        rank =>
          getRankId(rank) === normalizedId
      ) ||
      null
    );

  }


  function getPermissionById(id) {

    const normalizedId =
      String(id || "").trim();


    return (
      state.systemPermissions.find(
        permission =>
          String(permission.id || "").trim() ===
          normalizedId
      ) ||
      null
    );

  }


  const instanceId =
    String(Date.now()) +
    "_" +
    Math.random().toString(36).slice(2);


  const previousDeactivate =
    state.previousDeactivate;


  if (
    typeof previousDeactivate ===
    "function"
  ) {

    try {
      previousDeactivate();
    } catch (error) {}

  }


  state.instanceId =
    instanceId;

  state.mounted =
    true;


  function isCurrentInstance() {

    return (
      state.mounted === true &&
      state.instanceId === instanceId
    );

  }


  state.previousDeactivate =
    function() {

      if (
        state.instanceId === instanceId
      ) {

        state.mounted =
          false;

      }

    };


  /* =========================================================
     TAB NAVIGATION
     ========================================================= */

  function openSystemTab(
    tab
  ) {

    document
      .querySelectorAll(
        ".system-tab"
      )
      .forEach(
        button => {

          button.classList.toggle(
            "active",
            button.dataset.systemTab ===
              tab
          );

        }
      );


    document
      .querySelectorAll(
        ".system-section"
      )
      .forEach(
        section => {

          section.classList.remove(
            "active"
          );

        }
      );


    const sectionMap = {

      users:
        "systemSectionUsers",

      ranks:
        "systemSectionRanks",

      permissions:
        "systemSectionPermissions",

      rankPermissions:
        "systemSectionRankPermissions",

      departmentPermissions:
        "systemSectionDepartmentPermissions"

    };


    const section =
      document.getElementById(
        sectionMap[tab]
      );


    if (section) {

      section.classList.add(
        "active"
      );

    }


    if (tab === "users") {

      loadSystemUsers();

    }


    if (tab === "ranks") {

      loadSystemRanks();

    }


    if (tab === "permissions") {

      loadSystemPermissions();

    }


    if (
      tab === "rankPermissions"
    ) {

      loadRankPermissionData();

    }

    if (tab === "departmentPermissions") {
      loadDepartmentPermissionData();
    }

  }


  // Shared permission editor. Drafts are keyed by target; filtering never changes checked values.
  const perm65={rank:new Map(),department:new Map(),requests:{rank:0,department:0}};
  const perm65Api=(method,...args)=>window.runServer(method,getSystemSessionToken(),...args);
  const perm65Select=kind=>document.getElementById(kind==='rank'?'permissionRankSelect':'departmentPermissionSelect');
  const perm65Editor=kind=>document.getElementById(kind==='rank'?'rankPermissionEditor':'departmentPermissionEditor');
  const perm65Pid=p=>String(p.id??p.ID??'');
  const perm65Key=p=>String(p.key??p.Key??'');
  const perm65Equal=(a,b)=>a.size===b.size&&[...a].every(x=>b.has(x));
  const perm65Names={dashboard:'Dashboard',patrols:'Leitstelle',dispatch:'Leitstelle',officers:'Personalakte',records:'Akten & Berichte',gangs:'Beweise gegen Gangs',wanted:'BOLO',warrants:'Haftbefehle',fines:'Bußgeldkatalog',ifines:'Interner Bußgeldkatalog',armory:'Waffenkammer',vehicles:'Fahrzeugkatalog',academy:'Police Academy',announcements:'Bekanntmachungen',vacations:'Urlaub',calendar:'Kalender',bonuses:'Bonusauszahlungen',accounting:'Buchhaltung',regulations:'Dienstvorschriften',workspace:'Abteilungsbereich',applications:'Antragszentrum',duty:'Dienstzeiten',system:'Systemverwaltung',logs:'Logs',uniforms:'Dienstkleidung',lawyers:'Anwaltskammer'};
  function perm65Group(p){return perm65Names[perm65Key(p).split('.')[0]]||p.category||'Sonstige';}
  function perm65Options(select,options){const old=select.value;select.innerHTML=options.map(([id,label])=>`<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join('');if(options.some(x=>x[0]===old))select.value=old;}
  async function perm65Load(kind){const select=perm65Select(kind),editor=perm65Editor(kind);if(!select||!editor)return;const request=++perm65.requests[kind];select.disabled=true;editor.textContent='Berechtigungen werden geladen …';try{
    const [data,ranks,permissions]=await Promise.all([perm65Api('systemGetDepartmentPermissions'),kind==='rank'?perm65Api('systemGetAllRanks'):null,kind==='rank'?perm65Api('systemGetPermissions'):null]);
    if(!editor.isConnected||request!==perm65.requests[kind])return;state.departmentPermissions=data;state.departmentPermissionsLoaded=true;
    if(kind==='rank'){state.systemPermissions=permissions||[];state.systemPermissionsLoaded=true;perm65Options(select,(ranks||[]).map(r=>[String(r.id),r.name+(r.active===false?' (inaktiv)':'')]));}else perm65Options(select,(data.departments||[]).map(d=>[d,d]));
    select.onchange=()=>perm65Open(kind);await perm65Open(kind);
  }catch(e){if(editor.isConnected&&request===perm65.requests[kind])editor.textContent=e.message||'Laden fehlgeschlagen.';}finally{if(editor.isConnected&&request===perm65.requests[kind])select.disabled=false;}}
  function loadDepartmentPermissionData(){return perm65Load('department');}
  async function perm65Open(kind){const select=perm65Select(kind),editor=perm65Editor(kind),id=select?.value;if(!id||!editor)return;let draft=perm65[kind].get(id);const request=++perm65.requests[kind];select.disabled=true;editor.textContent='Berechtigungen werden geladen …';try{
    if(!draft||perm65Equal(draft.original,draft.selected)){const values=kind==='rank'?await perm65Api('systemGetRankPermissions',id):(state.departmentPermissions?.links||[]).filter(l=>l.department===id).map(l=>l.permission_id);if(!editor.isConnected||request!==perm65.requests[kind]||select.value!==id)return;const original=new Set((values||[]).map(String));draft={original,selected:new Set(original),search:'',filter:'all',saving:false};perm65[kind].set(id,draft);}
    if(editor.isConnected&&request===perm65.requests[kind]&&select.value===id)perm65Render(kind,id,draft);
  }catch(e){if(editor.isConnected&&request===perm65.requests[kind])editor.textContent=e.message||'Laden fehlgeschlagen.';}finally{if(editor.isConnected&&request===perm65.requests[kind])select.disabled=false;}}
  function perm65Render(kind,id,draft){const editor=perm65Editor(kind),select=perm65Select(kind),permissions=kind==='rank'?state.systemPermissions:(state.departmentPermissions?.permissions||[]),links=state.departmentPermissions?.links||[];const scope=new Map();for(const link of links){const k=String(link.permission_id);if(!scope.has(k))scope.set(k,new Set());scope.get(k).add(link.department);}
    const title=select.selectedOptions[0]?.textContent||id;editor.innerHTML=`<div class="perm65-head"><div><div class="perm65-kicker">${kind==='rank'?'RANGBERECHTIGUNGEN':'ABTEILUNGSBERECHTIGUNGEN'}</div><h2>${escapeHtml(title)}</h2><p id="perm65Summary-${kind}" role="status"></p></div><button type="button" class="system-button primary" data-save65>Änderungen speichern</button></div><div class="perm65-tools"><label>Suche<input type="search" data-search65 placeholder="Name, Modul oder Schlüssel …" value="${escapeHtml(draft.search)}"></label><label>Anzeige<select data-filter65 data-fib-select-native-only><option value="all">Alle Berechtigungen</option><option value="on">Zugewiesen</option><option value="off">Nicht zugewiesen</option><option value="changed">Geändert</option></select></label><button type="button" class="system-button" data-reset65>Verwerfen</button></div><div class="perm65-note" data-note65></div><div class="perm65-groups" data-groups65></div><div class="perm65-bottom"><button type="button" class="system-button primary" data-save65>Änderungen speichern</button></div>`;
    const $=q=>editor.querySelector(q),f=$('[data-filter65]');f.value=draft.filter;
    const difference=()=>permissions.filter(p=>draft.selected.has(perm65Pid(p))!==draft.original.has(perm65Pid(p)));
    function scopeChanges(){return difference().filter(p=>{const others=[...(scope.get(perm65Pid(p))||[])].filter(x=>x!==id);return kind==='department'&&!others.length;});}
    function redraw(){const q=draft.search.toLowerCase().trim(),filtered=permissions.filter(p=>{const pid=perm65Pid(p),checked=draft.selected.has(pid),changed=checked!==draft.original.has(pid);return [p.name,p.label,perm65Key(p),p.description,perm65Group(p),p.category].join(' ').toLowerCase().includes(q)&&(draft.filter==='all'||draft.filter==='on'&&checked||draft.filter==='off'&&!checked||draft.filter==='changed'&&changed);});const groups=new Map();for(const p of filtered){const k=perm65Group(p);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p);}const diff=difference(),dirty=diff.length>0;
      $('#perm65Summary-'+kind).textContent=`${draft.selected.size} von ${permissions.length} zugewiesen · ${diff.length} Änderung${diff.length===1?'':'en'} · ${filtered.length} sichtbar`;editor.querySelectorAll('[data-save65]').forEach(b=>b.disabled=!dirty||draft.saving);$('[data-reset65]').disabled=!dirty||draft.saving;
      const changes=scopeChanges();$('[data-note65]').hidden=!changes.length;$('[data-note65]').textContent=changes.length?'Achtung: Bei '+changes.length+' Permission(s) wird die erste oder letzte Abteilungszuordnung geändert. Das kann den Zugriff anderer Abteilungen verändern.':'';
      $('[data-groups65]').innerHTML=[...groups].sort(([a],[b])=>a.localeCompare(b,'de')).map(([name,items],i)=>`<section class="perm65-group"><header><strong>${escapeHtml(name)}</strong><span>${items.filter(p=>draft.selected.has(perm65Pid(p))).length}/${items.length}</span></header>${items.map(p=>{const pid=perm65Pid(p),key=perm65Key(p),checked=draft.selected.has(pid),changed=checked!==draft.original.has(pid),departments=[...(scope.get(pid)||[])];return `<label class="perm65-row ${changed?'is-changed':''}"><input type="checkbox" class="${kind==='rank'?'rank-permission-checkbox':'department-permission-checkbox'}" value="${escapeHtml(pid)}" ${checked?'checked':''} ${draft.saving?'disabled':''}><span><strong>${escapeHtml(p.label||p.name||key)}</strong><code>${escapeHtml(key)}</code>${p.description?`<small>${escapeHtml(p.description)}</small>`:''}</span><span class="perm65-scope" title="${escapeHtml(departments.join(', '))}">${departments.length?`Abteilung · ${departments.length}`:(key.startsWith('gangs.evidence.')||key==='academy.manage')?'Abteilung erforderlich':'Rangrecht'}${changed?'<small>Geändert</small>':''}</span></label>`;}).join('')}</section>`).join('')||'<div class="perm65-empty">Keine passenden Berechtigungen.</div>';
    }
    $('[data-search65]').oninput=e=>{draft.search=e.target.value;redraw();};f.onchange=e=>{draft.filter=e.target.value;redraw();};$('[data-groups65]').onchange=e=>{if(e.target.type!=='checkbox'||draft.saving)return;const pid=e.target.value; e.target.checked?draft.selected.add(pid):draft.selected.delete(pid);const focusId=pid;redraw();[...editor.querySelectorAll('input[type=checkbox]')].find(x=>x.value===focusId)?.focus({preventScroll:true});};$('[data-reset65]').onclick=()=>{draft.selected=new Set(draft.original);redraw();};
    async function save(){if(draft.saving||perm65Equal(draft.original,draft.selected))return;const changes=scopeChanges();if(changes.length&&!await FIB_MDT_MODAL.confirm({title:'Abteilungsbeschränkung ändern',message:'Erste oder letzte Abteilungszuordnung wird geändert: '+changes.map(perm65Key).join(', ')+'. Das kann den Zugriff anderer Abteilungen verändern. Fortfahren?',confirmText:'Änderungen speichern',danger:false}))return;if(!editor.isConnected||select.value!==id)return;draft.saving=true;select.disabled=true;redraw();try{await perm65Api(kind==='rank'?'systemSetRankPermissions':'systemSetDepartmentPermissions',id,[...draft.selected],[...draft.original]);draft.original=new Set(draft.selected);showSystemSuccess('Berechtigungen gespeichert.');if(kind==='department'){state.departmentPermissions.links=links.filter(l=>l.department!==id).concat([...draft.selected].map(permission_id=>({department:id,permission_id})));}draft.saving=false;if(editor.isConnected&&select.value===id){perm65Render(kind,id,draft);}}catch(e){showSystemError(e.message||'Speichern fehlgeschlagen.');}finally{draft.saving=false;if(editor.isConnected&&select.value===id){select.disabled=false;if(!perm65Equal(draft.original,draft.selected))redraw();}}}
    editor.querySelectorAll('[data-save65]').forEach(b=>b.onclick=save);redraw();
  }
  function loadRankPermissionData(){return perm65Load('rank');}
  function loadRankPermissionEditor(){return perm65Open('rank');}
  function saveRankPermissions(){perm65Editor('rank')?.querySelector('[data-save65]')?.click();}
  function perm65CatalogRender(){const search=document.getElementById('perm65CatalogSearch'),usage=document.getElementById('perm65CatalogUsage'),count=document.getElementById('perm65CatalogCount');if(!search||!usage||!count)return;const q=search.value.toLowerCase().trim(),all=state.systemPermissions||[],filtered=all.filter(p=>[p.name,p.label,p.key,p.category,p.description].join(' ').toLowerCase().includes(q)&&(!usage.value||(usage.value==='used')===(p.used===true)));count.textContent=`${filtered.length} von ${all.length} Berechtigungen`;renderSystemPermissions(filtered);}
  /* =========================================================
     SESSION
     ========================================================= */

  function getSystemSessionToken() {

    if (
      typeof sessionToken !==
        "undefined" &&
      sessionToken
    ) {

      return sessionToken;

    }


    if (
      window.sessionToken
    ) {

      return window.sessionToken;

    }


    try {

      const storedToken =
        sessionStorage.getItem(
          "fib_mdt_session"
        );


      if (storedToken) {

        return storedToken;

      }

    } catch (error) {

      console.warn(
        "SessionStorage konnte nicht gelesen werden:",
        error
      );

    }


    return "";

  }


  /* =========================================================
     HTML ESCAPE
     ========================================================= */

  function escapeHtml(
    value
  ) {

    if (
      value === null ||
      value === undefined
    ) {

      return "";

    }


    return String(value)

      .replace(
        /&/g,
        "&amp;"
      )

      .replace(
        /</g,
        "&lt;"
      )

      .replace(
        />/g,
        "&gt;"
      )

      .replace(
        /"/g,
        "&quot;"
      )

      .replace(
        /'/g,
        "&#039;"
      );

  }


  /* =========================================================
     RANK HELPERS
     ========================================================= */

  function getRankId(
    rank
  ) {

    return String(

      rank?.ID ??
      rank?.id ??
      rank?.RankID ??
      rank?.rankId ??
      ""

    ).trim();

  }


  function getRankName(
    rank
  ) {

    return String(

      rank?.Name ??
      rank?.name ??
      rank?.Rank ??
      rank?.rank ??
      "Unbenannter Rang"

    ).trim();

  }


  function getRankShortName(
    rank
  ) {

    return String(

      rank?.ShortName ??
      rank?.shortName ??
      rank?.Shortname ??
      rank?.shortname ??
      ""

    ).trim();

  }


  function getRankLevel(
    rank
  ) {

    return String(

      rank?.Level ??
      rank?.level ??
      ""

    ).trim();

  }


  function getRankPriority(
    rank
  ) {

    return getRankLevel(
      rank
    );

  }


  function getRankActive(
    rank
  ) {

    if (
      rank?.Active !== undefined &&
      rank?.Active !== null
    ) {

      return (
        rank.Active === true ||
        String(rank.Active)
          .trim()
          .toUpperCase() ===
          "TRUE"
      );

    }


    if (
      rank?.active !== undefined &&
      rank?.active !== null
    ) {

      return (
        rank.active === true ||
        String(rank.active)
          .trim()
          .toUpperCase() ===
          "TRUE"
      );

    }


    return true;

  }


  function getUserRankId(
    user
  ) {

    return String(

      user?.RankID ??
      user?.rankId ??
      user?.RankId ??
      user?.Rank ??
      user?.rank ??
      ""

    ).trim();

  }


  function normalizeRankLookupValue(value) {

    if (
      value === null ||
      value === undefined
    ) {

      return "";

    }


    if (
      typeof value === "object"
    ) {

      return String(
        value.id ??
        value.ID ??
        value.rank_id ??
        value.RankID ??
        value.rankId ??
        ""
      ).trim().toLowerCase();

    }


    return String(value)
      .trim()
      .toLowerCase();

  }


  function findSystemRankByAnyValue(value) {

    const normalized =
      normalizeRankLookupValue(value);


    if (
      !normalized ||
      !Array.isArray(state.systemRanks)
    ) {

      return null;

    }


    return (
      state.systemRanks.find(
        rank => {

          const id =
            normalizeRankLookupValue(
              getRankId(rank)
            );

          const name =
            normalizeRankLookupValue(
              getRankName(rank)
            );

          const shortName =
            normalizeRankLookupValue(
              getRankShortName(rank)
            );


          return (
            normalized === id ||
            normalized === name ||
            (shortName && normalized === shortName)
          );

        }
      ) ||
      null
    );

  }


  function getUserRankName(user) {

    if (!user) {
      return "Kein Rang";
    }


    /*
     * Manche Backend-Versionen liefern bereits einen
     * separaten RankName. Diesen bevorzugen wir nur dann,
     * wenn er tatsächlich nicht wie eine Rang-ID aussieht.
     */
    const directName =
      user.RankName ??
      user.rankName ??
      user.rank_name;


    if (
      directName !== null &&
      directName !== undefined &&
      String(directName).trim() !== ""
    ) {

      const directNameString =
        String(directName).trim();


      const nameMatch =
        findSystemRankByAnyValue(
          directNameString
        );


      if (nameMatch) {
        return getRankName(nameMatch);
      }


      /*
       * Nur einen bereits lesbaren Namen zurückgeben.
       * Reine Rang-IDs werden nicht als Rangname angezeigt.
       */
      const directLooksLikeId =
        /^R[A-Z0-9]{6,}$/i.test(
          directNameString
        );


      if (!directLooksLikeId) {
        return directNameString;
      }

    }


    /*
     * Primär ist USERS.rank die Rang-ID.
     */
    const rankId =
      getUserRankId(user);


    if (rankId) {

      const matchingRank =
        findSystemRankByAnyValue(rankId);


      if (matchingRank) {
        return getRankName(matchingRank);
      }

    }


    /*
     * Fallback für ältere Datensätze, bei denen direkt
     * ein Rangname gespeichert worden sein könnte.
     */
    const directRank =
      user.Rank ??
      user.rank ??
      user.rankName ??
      user.RankName;


    if (
      directRank &&
      typeof directRank === "object"
    ) {

      const nestedRank =
        getRankName(directRank);

      if (
        nestedRank &&
        nestedRank !== "Unbenannter Rang"
      ) {
        return nestedRank;
      }

    }


    if (
      directRank !== null &&
      directRank !== undefined
    ) {

      const directRankString =
        String(directRank).trim();


      if (directRankString) {

        const matchingRank =
          findSystemRankByAnyValue(
            directRankString
          );


        if (matchingRank) {
          return getRankName(matchingRank);
        }


        if (
          !/^R[A-Z0-9]{6,}$/i.test(
            directRankString
          )
        ) {

          return directRankString;

        }

      }

    }


    return "Kein Rang";

  }


  /* =========================================================
     MODAL HELPERS
     ========================================================= */

  function setSystemModalBusy(busy) {
    state.systemModalBusy = !!busy;
    const manager = window.FIB_MDT_MODAL;
    const button = manager && manager.getSaveButton ? manager.getSaveButton() : document.getElementById("systemModalConfirm");
    if (!button) return;
    if (busy) {
      if (!button.dataset.originalText) button.dataset.originalText = button.textContent;
      button.disabled = true;
      button.textContent = "Speichern …";
    } else {
      button.disabled = false;
      button.textContent = button.dataset.originalText || "Speichern";
      delete button.dataset.originalText;
    }
  }


  function resetSystemModalAfterFailure() {

    setSystemModalBusy(
      false
    );

  }


  function openSystemModal(title, description, bodyHtml, confirmText = "Speichern", onConfirm = null) {
    state.systemModalResolve = typeof onConfirm === "function" ? onConfirm : null;
    setSystemModalBusy(false);
    const manager = window.FIB_MDT_MODAL;
    if (!manager || typeof manager.open !== "function") {
      console.error("Das zentrale LSPD-MDT-Modal ist nicht verfügbar.");
      return;
    }
    manager.open({
      title: title || "Systemverwaltung",
      subtitle: description || "",
      body: bodyHtml || "",
      saveVisible: true,
      saveText: confirmText || "Speichern",
      cancelText: "Abbrechen",
      onSave: function () { confirmSystemModal(); },
      onClose: function () { state.systemModalResolve = null; state.systemModalBusy = false; }
    });
  }


  /*
   * WICHTIG:
   *
   * closeSystemModal() führt NIEMALS mehr
   * einen gespeicherten Callback aus.
   *
   * Dadurch können:
   * - X
   * - Escape
   * - Klick auf den Overlay-Hintergrund
   *
   * nicht versehentlich einen Speichervorgang
   * auslösen.
   */
  function closeSystemModal() {
    const manager = window.FIB_MDT_MODAL;
    if (manager && typeof manager.close === "function") manager.close();
    const legacyOverlay = document.getElementById("systemModalOverlay");
    if (legacyOverlay) legacyOverlay.classList.remove("active");
    state.systemModalResolve = null;
    setSystemModalBusy(false);
  }


  /*
   * Der Confirm-Callback bleibt solange erhalten,
   * bis der Server-Aufruf erfolgreich war.
   *
   * Bei einem Fehler kann derselbe Dialog daher
   * erneut gespeichert werden.
   */
  function confirmSystemModal() {

    if (
      state.systemModalBusy
    ) {

      return;

    }


    const callback =
      state.systemModalResolve;


    if (
      typeof callback !==
        "function"
    ) {

      closeSystemModal();

      return;

    }


    setSystemModalBusy(
      true
    );


    try {
      const result = callback(true);
      if (result && typeof result.then === "function") {
        result.then(function (value) {
          if (value === false) resetSystemModalAfterFailure();
          else setSystemModalBusy(false);
        }).catch(function (error) {
          console.error("System-Modal Callback-Fehler:", error);
          resetSystemModalAfterFailure();
          showSystemError(error?.message || "Die Aktion konnte nicht ausgeführt werden.");
        });
        return;
      }

      /*
       * false bedeutet:
       * Validierung fehlgeschlagen.
       *
       * Der Dialog bleibt offen und
       * der Callback bleibt erhalten.
       */
      if (
        result === false
      ) {

        resetSystemModalAfterFailure();

      }

    } catch (error) {

      console.error(
        "System-Modal Callback-Fehler:",
        error
      );


      resetSystemModalAfterFailure();


      showSystemError(
        error?.message ||
          "Die Aktion konnte nicht ausgeführt werden."
      );

    }

  }


  /* =========================================================
     RANK CACHE
     ========================================================= */

  function ensureSystemRanksLoaded() {

    ensureSessionState();


    if (
      state.systemRanksLoaded
    ) {

      return Promise.resolve(
        state.systemRanks
      );

    }


    if (
      state.systemRanksPromise
    ) {

      return state.systemRanksPromise;

    }


    const token =
      getSystemSessionToken();


    if (!token) {

      const error =
        new Error("Keine aktive Sitzung.");

      showSystemError(
        error.message
      );

      return Promise.reject(error);

    }


    state.systemRanksPromise =
      systemRunServer(
        "systemGetUserRanks",
        token
      )
        .then(
          result => {

            const rows =
              Array.isArray(result)
                ? result
                : Array.isArray(result?.ranks)
                  ? result.ranks
                  : [];


            const normalizedRanks =
              rows
                .map(normalizeRank)
                .filter(Boolean);


            /*
             * Einige ältere System-Endpunkte liefern zwar die
             * Rang-ID, aber nicht den Namen. In diesem Fall
             * wird der Rang zusätzlich über den normalen
             * Rang-Lookup aufgelöst. Bereits vollständige
             * Datensätze werden nicht erneut angefragt.
             */
            const unresolvedIds =
              normalizedRanks
                .filter(
                  rank => {

                    const id =
                      getRankId(rank);

                    const name =
                      getRankName(rank);

                    return (
                      !!id &&
                      (
                        !name ||
                        name === "Unbenannter Rang" ||
                        normalizeRankLookupValue(name) ===
                          normalizeRankLookupValue(id)
                      )
                    );

                  }
                )
                .map(
                  rank => getRankId(rank)
                )
                .filter(Boolean);

            if (unresolvedIds.length) {

              return systemRunServer(
                "systemGetAllRanks",
                token
              ).then(
                freshRows => {

                  const freshRanks =
                    (Array.isArray(freshRows)
                      ? freshRows
                      : Array.isArray(freshRows?.ranks)
                        ? freshRows.ranks
                        : []
                    )
                      .map(normalizeRank)
                      .filter(Boolean);

                  state.systemRanks =
                    freshRanks.length
                      ? freshRanks
                      : normalizedRanks;

                  state.systemRanksLoaded =
                    true;

                  return state.systemRanks;

                }
              );

            }


            state.systemRanks =
              normalizedRanks;


            state.systemRanksLoaded =
              true;


            return state.systemRanks;

          }
        )
        .catch(
          error => {

            state.systemRanksLoaded =
              false;

            throw error;

          }
        )
        .finally(
          () => {

            state.systemRanksPromise =
              null;

          }
        );


    return state.systemRanksPromise;

  }


  function getSystemRankOptions(
    selectedId = ""
  ) {

    return state.systemRanks

      .map(
        rank => {

          const id =
            getRankId(
              rank
            );


          const name =
            getRankName(
              rank
            );


          const shortName =
            getRankShortName(
              rank
            );


          const level =
            getRankLevel(
              rank
            );


          const labelParts =
            [
              name,
              shortName
                ? `(${shortName})`
                : "",
              level !== ""
                ? `· Level ${level}`
                : ""
            ]
              .filter(Boolean)
              .join(" ");


          return {

            id,

            name,

            shortName,

            level,

            label:
              labelParts ||
              name,

            selected:
              String(id) ===
              String(selectedId)

          };

        }
      )

      .filter(
        option =>
          option.id !== ""
      );

  }


  /* =========================================================
     RANK DROPDOWN
     RANGBERECHTIGUNGEN
     ========================================================= */

  function toggleSystemRankDropdown(
    event
  ) {

    if (event) {

      event.stopPropagation();

    }


    const wrapper =
      document.getElementById(
        "permissionRankCustomSelect"
      );


    if (!wrapper) {

      return;

    }


    const isOpen =
      wrapper.classList.contains(
        "open"
      );


    closeAllSystemDropdowns();


    if (!isOpen) {

      wrapper.classList.add(
        "open"
      );

    }

  }


  function selectSystemRankDropdown(
    rankId,
    rankLabel
  ) {

    const nativeSelect =
      document.getElementById(
        "permissionRankSelect"
      );


    const label =
      document.getElementById(
        "permissionRankSelectedLabel"
      );


    const wrapper =
      document.getElementById(
        "permissionRankCustomSelect"
      );


    const menu =
      document.getElementById(
        "permissionRankDropdown"
      );


    if (
      !nativeSelect ||
      !label
    ) {

      return;

    }


    nativeSelect.value =
      String(rankId);


    label.textContent =
      rankLabel;


    if (menu) {

      menu
        .querySelectorAll(
          ".system-custom-select-option"
        )
        .forEach(
          option => {

            option.classList.toggle(
              "selected",
              option.dataset.rankId ===
                String(rankId)
            );

          }
        );

    }


    if (wrapper) {

      wrapper.classList.remove(
        "open"
      );

    }


    loadRankPermissionEditor();

  }


  function populatePermissionRankDropdown(
    selectedRankId = ""
  ) {

    const nativeSelect =
      document.getElementById(
        "permissionRankSelect"
      );


    const menu =
      document.getElementById(
        "permissionRankDropdown"
      );


    const label =
      document.getElementById(
        "permissionRankSelectedLabel"
      );


    if (
      !nativeSelect ||
      !menu ||
      !label
    ) {

      return;

    }


    nativeSelect.innerHTML =
      "";

    menu.innerHTML =
      "";


    const options =
      getSystemRankOptions(
        selectedRankId
      );


    if (!options.length) {

      label.textContent =
        "Keine Ränge verfügbar";


      menu.innerHTML = `
        <div class="system-custom-select-empty">
          Keine Ränge verfügbar
        </div>
      `;


      return;

    }


    let selected =
      null;


    options.forEach(
      optionData => {

        const option =
          document.createElement(
            "option"
          );


        option.value =
          optionData.id;


        option.textContent =
          optionData.label;


        if (
          optionData.selected
        ) {

          option.selected =
            true;


          selected =
            optionData;

        }


        nativeSelect.appendChild(
          option
        );


        const item =
          document.createElement(
            "button"
          );


        item.type =
          "button";


        item.className =
          "system-custom-select-option";


        item.dataset.rankId =
          optionData.id;


        item.textContent =
          optionData.label;


        if (
          optionData.selected
        ) {

          item.classList.add(
            "selected"
          );

        }


        item.onclick =
          function (
            event
          ) {

            event.stopPropagation();


            selectSystemRankDropdown(
              optionData.id,
              optionData.label
            );

          };


        menu.appendChild(
          item
        );

      }
    );


    if (selected) {

      label.textContent =
        selected.label;

    } else {

      label.textContent =
        "Rang auswählen...";

    }

  }


  /* =========================================================
     RANK DROPDOWN
     BENUTZER ERSTELLEN
     ========================================================= */

  function toggleCreateUserRankDropdown(
    event
  ) {

    if (event) {

      event.stopPropagation();

    }


    const wrapper =
      document.getElementById(
        "createUserRankCustomSelect"
      );


    if (!wrapper) {

      return;

    }


    const isOpen =
      wrapper.classList.contains(
        "open"
      );


    closeAllSystemDropdowns();


    if (!isOpen) {

      wrapper.classList.add(
        "open"
      );

    }

  }


  function selectCreateUserRank(
    rankId,
    rankLabel
  ) {

    const nativeSelect =
      document.getElementById(
        "createUserRank"
      );


    const label =
      document.getElementById(
        "createUserRankSelectedLabel"
      );


    const wrapper =
      document.getElementById(
        "createUserRankCustomSelect"
      );


    const menu =
      document.getElementById(
        "createUserRankDropdown"
      );


    if (
      !nativeSelect ||
      !label
    ) {

      return;

    }


    nativeSelect.value =
      String(rankId);


    label.textContent =
      rankLabel;


    if (menu) {

      menu
        .querySelectorAll(
          ".system-custom-select-option"
        )
        .forEach(
          option => {

            option.classList.toggle(
              "selected",
              option.dataset.rankId ===
                String(rankId)
            );

          }
        );

    }


    if (wrapper) {

      wrapper.classList.remove(
        "open"
      );

    }

  }


  function populateCreateUserRankDropdown(
    selectedRankId = ""
  ) {

    const nativeSelect =
      document.getElementById(
        "createUserRank"
      );


    const menu =
      document.getElementById(
        "createUserRankDropdown"
      );


    const label =
      document.getElementById(
        "createUserRankSelectedLabel"
      );


    if (
      !nativeSelect ||
      !menu ||
      !label
    ) {

      return;

    }


    nativeSelect.innerHTML =
      "";

    menu.innerHTML =
      "";


    const options =
      getSystemRankOptions(
        selectedRankId
      );


    if (!options.length) {

      label.textContent =
        "Keine Ränge verfügbar";


      menu.innerHTML = `
        <div class="system-custom-select-empty">
          Keine Ränge verfügbar
        </div>
      `;


      return;

    }


    let selected =
      null;


    options.forEach(
      optionData => {

        const option =
          document.createElement(
            "option"
          );


        option.value =
          optionData.id;


        option.textContent =
          optionData.label;


        if (
          optionData.selected
        ) {

          option.selected =
            true;


          selected =
            optionData;

        }


        nativeSelect.appendChild(
          option
        );


        const item =
          document.createElement(
            "button"
          );


        item.type =
          "button";


        item.className =
          "system-custom-select-option";


        item.dataset.rankId =
          optionData.id;


        item.textContent =
          optionData.label;


        if (
          optionData.selected
        ) {

          item.classList.add(
            "selected"
          );

        }


        item.onclick =
          function (
            event
          ) {

            event.stopPropagation();


            selectCreateUserRank(
              optionData.id,
              optionData.label
            );

          };


        menu.appendChild(
          item
        );

      }
    );


    if (selected) {

      label.textContent =
        selected.label;

    } else {

      label.textContent =
        "Rang auswählen...";

    }

  }


  /* =========================================================
     RANK DROPDOWN
     BENUTZER BEARBEITEN
     ========================================================= */

  function toggleEditUserRankDropdown(
    event
  ) {

    if (event) {

      event.stopPropagation();

    }


    const wrapper =
      document.getElementById(
        "editUserRankCustomSelect"
      );


    if (!wrapper) {

      return;

    }


    const isOpen =
      wrapper.classList.contains(
        "open"
      );


    closeAllSystemDropdowns();


    if (!isOpen) {

      wrapper.classList.add(
        "open"
      );

    }

  }


  function selectEditUserRank(
    rankId,
    rankLabel
  ) {

    const nativeSelect =
      document.getElementById(
        "editUserRank"
      );


    const label =
      document.getElementById(
        "editUserRankSelectedLabel"
      );


    const wrapper =
      document.getElementById(
        "editUserRankCustomSelect"
      );


    const menu =
      document.getElementById(
        "editUserRankDropdown"
      );


    if (
      !nativeSelect ||
      !label
    ) {

      return;

    }


    nativeSelect.value =
      String(rankId);


    label.textContent =
      rankLabel;


    if (menu) {

      menu
        .querySelectorAll(
          ".system-custom-select-option"
        )
        .forEach(
          option => {

            option.classList.toggle(
              "selected",
              option.dataset.rankId ===
                String(rankId)
            );

          }
        );

    }


    if (wrapper) {

      wrapper.classList.remove(
        "open"
      );

    }

  }


  function populateEditUserRankDropdown(
    selectedRankId = ""
  ) {

    const nativeSelect =
      document.getElementById(
        "editUserRank"
      );


    const menu =
      document.getElementById(
        "editUserRankDropdown"
      );


    const label =
      document.getElementById(
        "editUserRankSelectedLabel"
      );


    if (
      !nativeSelect ||
      !menu ||
      !label
    ) {

      return;

    }


    nativeSelect.innerHTML =
      "";

    menu.innerHTML =
      "";


    const options =
      getSystemRankOptions(
        selectedRankId
      );


    if (!options.length) {

      label.textContent =
        "Keine Ränge verfügbar";


      menu.innerHTML = `
        <div class="system-custom-select-empty">
          Keine Ränge verfügbar
        </div>
      `;


      return;

    }


    let selected =
      null;


    options.forEach(
      optionData => {

        const option =
          document.createElement(
            "option"
          );


        option.value =
          optionData.id;


        option.textContent =
          optionData.label;


        if (
          optionData.selected
        ) {

          option.selected =
            true;


          selected =
            optionData;

        }


        nativeSelect.appendChild(
          option
        );


        const item =
          document.createElement(
            "button"
          );


        item.type =
          "button";


        item.className =
          "system-custom-select-option";


        item.dataset.rankId =
          optionData.id;


        item.textContent =
          optionData.label;


        if (
          optionData.selected
        ) {

          item.classList.add(
            "selected"
          );

        }


        item.onclick =
          function (
            event
          ) {

            event.stopPropagation();


            selectEditUserRank(
              optionData.id,
              optionData.label
            );

          };


        menu.appendChild(
          item
        );

      }
    );


    if (selected) {

      label.textContent =
        selected.label;

    } else {

      label.textContent =
        "Rang auswählen...";

    }

  }


  /* =========================================================
     CLOSE DROPDOWNS
     ========================================================= */

  function closeAllSystemDropdowns() {

    document
      .querySelectorAll(
        ".system-custom-select.open"
      )
      .forEach(
        element => {

          element.classList.remove(
            "open"
          );

        }
      );

  }


  function updateSystemCreateUserButton() {

    const button =
      document.getElementById(
        "systemCreateUserButton"
      );


    if (!button) {
      return;
    }


    const allowed =
      canManageSystemUsers();


    button.style.display =
      allowed ? "" : "none";

  }


  function renderTableMessage(
    table,
    colspan,
    message
  ) {

    if (!table) {
      return;
    }


    table.innerHTML = `
      <tr>
        <td
          colspan="${Number(colspan) || 1}"
          class="system-empty"
        >
          ${escapeHtml(message || "")}
        </td>
      </tr>
    `;

  }


  function toggleDropdown(
    wrapperId,
    event
  ) {

    if (event) {
      event.stopPropagation();
    }


    const wrapper =
      document.getElementById(wrapperId);


    if (!wrapper) {
      return;
    }


    const wasOpen =
      wrapper.classList.contains("open");


    closeAllSystemDropdowns();


    if (!wasOpen) {
      wrapper.classList.add("open");
    }

  }


  function selectRankDropdownValue(
    config,
    rankId,
    rankLabel
  ) {

    const nativeSelect =
      document.getElementById(
        config?.selectId
      );

    const label =
      document.getElementById(
        config?.labelId
      );

    const wrapper =
      document.getElementById(
        config?.wrapperId
      );

    const menu =
      document.getElementById(
        config?.menuId
      );


    if (!nativeSelect || !label) {
      return;
    }


    nativeSelect.value =
      String(rankId || "");

    label.textContent =
      rankLabel || "Rang auswählen...";


    if (menu) {

      menu
        .querySelectorAll(
          ".system-custom-select-option"
        )
        .forEach(
          option => {

            option.classList.toggle(
              "selected",
              option.dataset.rankId ===
                String(rankId)
            );

          }
        );

    }


    if (wrapper) {
      wrapper.classList.remove("open");
    }

  }


  function populateRankDropdown(
    config
  ) {

    const nativeSelect =
      document.getElementById(
        config?.selectId
      );

    const menu =
      document.getElementById(
        config?.menuId
      );

    const label =
      document.getElementById(
        config?.labelId
      );


    if (!nativeSelect || !menu || !label) {
      return;
    }


    nativeSelect.innerHTML = "";
    menu.innerHTML = "";


    let options =
      Array.isArray(state.systemRanks)
        ? state.systemRanks.slice()
        : [];


    if (config?.onlyActive === true) {

      options =
        options.filter(
          rank => getRankActive(rank)
        );

    }


    options =
      options
        .map(
          rank => {

            const id =
              getRankId(rank);

            const name =
              getRankName(rank);

            const shortName =
              getRankShortName(rank);

            const level =
              getRankLevel(rank);

            const labelParts =
              [
                name,
                shortName
                  ? `(${shortName})`
                  : "",
                level !== ""
                  ? `· Level ${level}`
                  : ""
              ]
                .filter(Boolean)
                .join(" ");

            return {
              id,
              label:
                labelParts || name
            };

          }
        )
        .filter(
          option =>
            option.id !== ""
        );


    const selectedId =
      String(config?.selectedRankId || "");

    const selected =
      options.find(
        option =>
          String(option.id) ===
          selectedId
      );


    options.forEach(
      optionData => {

        const nativeOption =
          document.createElement("option");

        nativeOption.value =
          optionData.id;

        nativeOption.textContent =
          optionData.label;

        nativeSelect.appendChild(
          nativeOption
        );


        const item =
          document.createElement("button");

        item.type = "button";
        item.className =
          "system-custom-select-option";
        item.dataset.rankId =
          optionData.id;
        item.textContent =
          optionData.label;

        if (
          String(optionData.id) ===
          selectedId
        ) {
          item.classList.add("selected");
        }


        item.onclick =
          function(event) {

            event.preventDefault();
            event.stopPropagation();

            if (
              typeof config?.onSelect ===
              "function"
            ) {

              config.onSelect(
                optionData.id,
                optionData.label
              );

            } else {

              selectRankDropdownValue(
                config,
                optionData.id,
                optionData.label
              );

            }

          };


        menu.appendChild(item);

      }
    );


    if (selected) {

      nativeSelect.value =
        selected.id;

      label.textContent =
        selected.label;

    } else {

      label.textContent =
        "Rang auswählen...";

      nativeSelect.value =
        "";

    }

  }


  /* =========================================================
     USERS
     ========================================================= */

  async function loadSystemUsers(
    options = {}
  ) {

    const table =
      document.getElementById(
        "usersTable"
      );


    if (!table) {
      return;
    }


    ensureSessionState();


    if (!canViewSystemUsers()) {

      renderTableMessage(
        table,
        6,
        "Keine Berechtigung zum Einsehen der Benutzerverwaltung."
      );

      updateSystemCreateUserButton();
      return;

    }


    if (
      state.systemUsersLoaded &&
      options.force !== true
    ) {

      renderSystemUsers(
        state.systemUsers
      );

      updateSystemCreateUserButton();
      return;

    }


    renderTableMessage(
      table,
      6,
      "Benutzer werden geladen..."
    );


    const token =
      getSystemSessionToken();


    if (!token) {

      renderTableMessage(
        table,
        6,
        "Keine aktive Sitzung."
      );

      showSystemError(
        "Keine aktive Sitzung."
      );
      return;

    }


    try {

      await ensureSystemRanksLoaded();


      if (
        state.systemUsersPromise &&
        options.force !== true
      ) {

        await state.systemUsersPromise;

      } else {

        state.systemUsersPromise =
          systemRunServer(
            "systemGetUsers",
            token
          )
            .then(
              result => {

                const rows =
                  Array.isArray(result)
                    ? result
                    : Array.isArray(result?.users)
                      ? result.users
                      : [];


                state.systemUsers =
                  rows
                    .map(normalizeUser)
                    .filter(Boolean);


                state.systemUsersLoaded =
                  true;


                return state.systemUsers;

              }
            )
            .finally(
              () => {
                state.systemUsersPromise = null;
              }
            );


        await state.systemUsersPromise;

      }


      if (
        !isCurrentInstance()
      ) {
        return;
      }


      renderSystemUsers(
        state.systemUsers
      );

      updateSystemCreateUserButton();

    } catch (error) {

      state.systemUsersLoaded =
        false;

      renderTableMessage(
        table,
        6,
        "Benutzer konnten nicht geladen werden."
      );

      showSystemError(
        error?.message ||
          "Die Benutzer konnten nicht geladen werden."
      );

    }

  }


  function renderSystemUsers(
    users
  ) {

    const table =
      document.getElementById(
        "usersTable"
      );


    if (!table) {
      return;
    }


    if (!canViewSystemUsers()) {

      renderTableMessage(
        table,
        6,
        "Keine Berechtigung zum Einsehen der Benutzerverwaltung."
      );

      return;

    }


    const allUsers=Array.isArray(users)?users:[],userSearch=(document.getElementById('perm65-users-search')?.value||'').trim().toLowerCase(),userStatus=document.getElementById('perm65-users-status')?.value||'';
    users=allUsers.filter(raw=>{const u=normalizeUser(raw)||{},status=!u.approved?'pending':u.active?'active':'inactive';return (!userStatus||status===userStatus)&&[u.name,u.username,getUserRankName(u)].join(' ').toLowerCase().includes(userSearch);});
    const userCount=document.getElementById('perm65-users-count');if(userCount)userCount.textContent=`${users.length} von ${allUsers.length} · ${allUsers.filter(x=>!normalizeUser(x)?.approved).length} ausstehend`;

    if (
      !Array.isArray(users) ||
      !users.length
    ) {

      renderTableMessage(
        table,
        6,
        "Keine Benutzer vorhanden."
      );

      return;

    }


    const canManage =
      canManageSystemUsers();


    table.innerHTML =
      users
        .map(
          rawUser => {

            const user =
              normalizeUser(rawUser) || {};

            const username =
              user.username || "";

            const name =
              user.name || "";

            const rank =
              getUserRankName(user);

            let statusClass =
              "inactive";

            let statusText =
              "Inaktiv";


            if (!user.approved) {

              statusClass =
                "pending";

              statusText =
                "Ausstehend";

            } else if (user.active) {

              statusClass =
                "active";

              statusText =
                "Aktiv";

            }


            const accountActions =
              canManage &&
              !user.approved
                ? `
                    <button
                      type="button"
                      class="system-button system-action-button"
                      data-system-action="approve-user"
                      data-user-id="${escapeHtml(user.id)}"
                    >
                      Freigeben
                    </button>
                  `
                : "";


            const editAction =
              canManage
                ? `
                    <button
                      type="button"
                      class="system-button system-action-button"
                      data-system-action="edit-user"
                      data-user-id="${escapeHtml(user.id)}"
                    >
                      Bearbeiten
                    </button>
                  `
                : `
                    <span class="system-normal">
                      Nur-Lesezugriff
                    </span>
                  `;


            return `
              <tr>
                <td>${escapeHtml(username)}</td>
                <td>${escapeHtml(name)}${user.player_id?`<div style="font-size:12px;color:#526579">Spieler-ID: ${escapeHtml(user.player_id)}</div>`:""}</td>
                <td>${escapeHtml(rank)}</td>
                <td>
                  <span class="system-status ${statusClass}">
                    ${statusText}
                  </span>
                </td>
                <td>
                  ${
                    user.master
                      ? `<span class="system-master">Master</span>`
                      : `<span class="system-normal">Standard</span>`
                  }
                </td>
                <td>
                  <div class="system-user-actions">
                    ${accountActions}
                    ${editAction}
                  </div>
                </td>
              </tr>
            `;

          }
        )
        .join("");


    bindUsersTableEvents(table);

  }


  function bindUsersTableEvents(table) {

    if (!table) {
      return;
    }


    if (
      table.dataset.eventsBound ===
      "true"
    ) {
      return;
    }


    table.dataset.eventsBound =
      "true";


    table.addEventListener(
      "click",
      event => {

        const button =
          event.target.closest(
            "[data-system-action]"
          );


        if (!button) {
          return;
        }


        const action =
          button.dataset.systemAction;

        const userId =
          button.dataset.userId;


        if (
          action === "edit-user"
        ) {

          openEditUserModalById(
            userId
          );

          return;

        }


        if (
          action === "approve-user"
        ) {

          openApproveUserModalById(
            userId
          );

        }

      }
    );

  }


  function openCreateUserModal() {

    if (!canManageSystemUsers()) {

      showSystemError(
        "Du besitzt keine Berechtigung zum Erstellen von Benutzern."
      );

      return;

    }


    ensureSystemRanksLoaded()
      .then(
        () => {

          if (!isCurrentInstance()) {
            return;
          }


          openSystemModal(

            "Benutzer erstellen",

            "Erstelle einen neuen Benutzer für das MDT.",

            `
              <div class="system-form">

                <div class="system-form-grid">

                  <div class="system-form-group">
                    <label class="system-form-label">Benutzername</label>
                    <input
                      id="createUserUsername"
                      class="system-form-input"
                      type="text"
                      autocomplete="off"
                      placeholder="z. B. james.evers"
                    >
                  </div>

                  <div class="system-form-group">
                    <label class="system-form-label">Name</label>
                    <input
                      id="createUserName"
                      class="system-form-input"
                      type="text"
                      autocomplete="off"
                      placeholder="Vor- und Nachname"
                    >
                  </div>

                  <div class="system-form-group">
                    <label class="system-form-label">Passwort</label>
                    <input
                      id="createUserPassword"
                      class="system-form-input"
                      type="password"
                      autocomplete="new-password"
                      placeholder="Passwort"
                    >
                  </div>

                  <div class="system-form-group">
                    <label class="system-form-label">Rang</label>

                    <div
                      class="system-custom-select"
                      id="createUserRankCustomSelect"
                    >
                      <button
                        type="button"
                        class="system-custom-select-trigger"
                        onclick="toggleCreateUserRankDropdown(event)"
                      >
                        <span id="createUserRankSelectedLabel">
                          Rang auswählen...
                        </span>
                        <span class="system-custom-select-chevron">⌄</span>
                      </button>

                      <div
                        class="system-custom-select-menu"
                        id="createUserRankDropdown"
                      ></div>
                    </div>

                    <select
                      id="createUserRank"
                      class="system-select-hidden" data-fib-select-native-only
                      aria-hidden="true"
                      tabindex="-1"
                    ></select>
                  </div>

                </div>

                <label class="system-form-checkbox">
                  <input id="createUserActive" type="checkbox" checked>
                  <span>Benutzer aktivieren</span>
                </label>

                <label class="system-form-checkbox">
                  <input
                    id="createUserMaster"
                    type="checkbox"
                    ${canManageSystemMaster() ? "" : "disabled"}
                  >
                  <span>Master-Berechtigung vergeben</span>
                </label>

              </div>
            `,

            "Benutzer erstellen",

            createUserFromModal

          );


          populateCreateUserRankDropdown();

        }
      )
      .catch(
        error => {

          showSystemError(
            error?.message ||
              "Die Ränge konnten nicht geladen werden."
          );

        }
      );

  }


  async function createUserFromModal() {

    if (!canManageSystemUsers()) {

      showSystemError(
        "Du besitzt keine Berechtigung zum Erstellen von Benutzern."
      );

      return false;

    }


    const username =
      document.getElementById("createUserUsername")?.value.trim() || "";

    const name =
      document.getElementById("createUserName")?.value.trim() || "";

    const password =
      document.getElementById("createUserPassword")?.value || "";

    const rank =
      document.getElementById("createUserRank")?.value || "";

    const active =
      document.getElementById("createUserActive")?.checked === true;

    const master =
      canManageSystemMaster() &&
      document.getElementById("createUserMaster")?.checked === true;


    if (!username) {
      showSystemError("Bitte einen Benutzernamen eingeben.");
      return false;
    }

    if (!name) {
      showSystemError("Bitte einen Namen eingeben.");
      return false;
    }

    if (!password) {
      showSystemError("Bitte ein Passwort eingeben.");
      return false;
    }

    if (!rank) {
      showSystemError("Bitte einen Rang auswählen.");
      return false;
    }


    const token =
      getSystemSessionToken();


    if (!token) {
      showSystemError("Keine aktive Sitzung vorhanden.");
      return false;
    }


    try {

      const result =
        await systemRunServer(
          "systemCreateUser",
          token,
          {
            username,
            password,
            name,
            rank,
            active,
            master
          }
        );


      const normalized =
        result?.user
          ? normalizeUser(result.user)
          : null;


      if (normalized?.id) {

        state.systemUsers.unshift(
          normalized
        );

      } else {

        await loadSystemUsers({
          force: true
        });

      }


      state.systemUsersLoaded =
        true;


      closeSystemModal();

      renderSystemUsers(
        state.systemUsers
      );

      showSystemSuccess(
        result?.message ||
          "Der Benutzer wurde erfolgreich erstellt."
      );

      return true;

    } catch (error) {

      showSystemError(
        error?.message ||
          "Der Benutzer konnte nicht erstellt werden."
      );

      return false;

    }

  }


  function openEditUserModal(
    user
  ) {

    if (!canManageSystemUsers()) {

      showSystemError(
        "Du besitzt keine Berechtigung zum Bearbeiten von Benutzern."
      );

      return;

    }


    const normalized =
      normalizeUser(user);


    if (!normalized?.id) {

      showSystemError(
        "Der Benutzer konnte nicht gelesen werden."
      );

      return;

    }


    openEditUserModalData(
      normalized
    );

  }


  function openEditUserModalById(
    id
  ) {

    if (!canManageSystemUsers()) {

      showSystemError(
        "Du besitzt keine Berechtigung zum Bearbeiten von Benutzern."
      );

      return;

    }


    const user =
      getUserById(id);


    if (!user) {

      showSystemError(
        "Der Benutzer wurde nicht im lokalen Datensatz gefunden."
      );

      return;

    }


    openEditUserModalData(user);

  }


  function openEditUserModalData(
    user
  ) {

    ensureSystemRanksLoaded()
      .then(
        () => {

          if (!isCurrentInstance()) {
            return;
          }


          const rankId =
            getUserRankId(user);


          openSystemModal(

            "Benutzer bearbeiten",

            "Bearbeite die Zugangsdaten und Berechtigungen des Benutzers.",

            `
              <div class="system-form">
                <div class="system-form-grid">

                  <div class="system-form-group">
                    <label class="system-form-label">Benutzername</label>
                    <input
                      id="editUserUsername"
                      class="system-form-input"
                      type="text"
                      autocomplete="off"
                      value="${escapeHtml(user.username)}"
                    >
                  </div>

                  <div class="system-form-group">
                    <label class="system-form-label">Name</label>
                    <input
                      id="editUserName"
                      class="system-form-input"
                      type="text"
                      autocomplete="off"
                      value="${escapeHtml(user.name)}"
                    >
                  </div>

                  <div class="system-form-group">
                    <label class="system-form-label">Neues Passwort</label>
                    <input
                      id="editUserPassword"
                      class="system-form-input"
                      type="password"
                      autocomplete="new-password"
                      placeholder="Leer lassen = unverändert"
                    >
                  </div>

                  <div class="system-form-group">
                    <label class="system-form-label">Rang</label>

                    <div
                      class="system-custom-select"
                      id="editUserRankCustomSelect"
                    >
                      <button
                        type="button"
                        class="system-custom-select-trigger"
                        onclick="toggleEditUserRankDropdown(event)"
                      >
                        <span id="editUserRankSelectedLabel">Rang auswählen...</span>
                        <span class="system-custom-select-chevron">⌄</span>
                      </button>

                      <div
                        class="system-custom-select-menu"
                        id="editUserRankDropdown"
                      ></div>
                    </div>

                    <select
                      id="editUserRank"
                      class="system-select-hidden" data-fib-select-native-only
                      aria-hidden="true"
                      tabindex="-1"
                    ></select>
                  </div>

                </div>

                <label class="system-form-checkbox">
                  <input
                    id="editUserActive"
                    type="checkbox"
                    ${user.active ? "checked" : ""}
                  >
                  <span>Benutzer aktiv</span>
                </label>

                <label class="system-form-checkbox">
                  <input
                    id="editUserMaster"
                    type="checkbox"
                    ${user.master ? "checked" : ""}
                    ${canManageSystemMaster() ? "" : "disabled"}
                  >
                  <span>Master-Berechtigung</span>
                </label>

              </div>
            `,

            "Änderungen speichern",

            () =>
              updateUserFromModal(
                user.id
              )

          );


          populateEditUserRankDropdown(
            rankId
          );

        }
      )
      .catch(
        error => {

          showSystemError(
            error?.message ||
              "Die Ränge konnten nicht geladen werden."
          );

        }
      );

  }


  async function updateUserFromModal(
    id
  ) {

    if (!canManageSystemUsers()) {

      showSystemError(
        "Du besitzt keine Berechtigung zum Bearbeiten von Benutzern."
      );

      return false;

    }


    const normalizedId =
      String(id || "").trim();

    const username =
      document.getElementById("editUserUsername")?.value.trim() || "";

    const name =
      document.getElementById("editUserName")?.value.trim() || "";

    const password =
      document.getElementById("editUserPassword")?.value || "";

    const rank =
      document.getElementById("editUserRank")?.value || "";

    const active =
      document.getElementById("editUserActive")?.checked === true;

    const master =
      canManageSystemMaster() &&
      document.getElementById("editUserMaster")?.checked === true;


    if (!normalizedId) {
      showSystemError("Die Benutzer-ID konnte nicht ermittelt werden.");
      return false;
    }

    if (!username) {
      showSystemError("Bitte einen Benutzernamen eingeben.");
      return false;
    }

    if (!name) {
      showSystemError("Bitte einen Namen eingeben.");
      return false;
    }

    if (!rank) {
      showSystemError("Bitte einen Rang auswählen.");
      return false;
    }


    const token =
      getSystemSessionToken();


    if (!token) {
      showSystemError("Keine aktive Sitzung vorhanden.");
      return false;
    }


    const data = {
      username,
      name,
      rank,
      active,
      master
    };


    if (password) {
      data.password = password;
    }


    try {

      const result =
        await systemRunServer(
          "systemUpdateUser",
          token,
          normalizedId,
          data
        );


      const index =
        state.systemUsers.findIndex(
          user =>
            String(user.id) ===
            normalizedId
        );


      const updated =
        result?.user
          ? normalizeUser(result.user)
          : null;


      if (updated) {

        if (index >= 0) {
          state.systemUsers[index] = updated;
        } else {
          state.systemUsers.push(updated);
        }

      } else if (index >= 0) {

        state.systemUsers[index] = {
          ...state.systemUsers[index],
          username,
          name,
          rank,
          active,
          master
        };

      } else {

        await loadSystemUsers({
          force: true
        });

      }


      state.systemUsersLoaded =
        true;

      closeSystemModal();

      renderSystemUsers(
        state.systemUsers
      );

      showSystemSuccess(
        result?.message ||
          "Der Benutzer wurde erfolgreich aktualisiert."
      );

      return true;

    } catch (error) {

      showSystemError(
        error?.message ||
          "Der Benutzer konnte nicht aktualisiert werden."
      );

      return false;

    }

  }


  function openApproveUserModalById(
    userId
  ) {

    if (!canManageSystemUsers()) {

      showSystemError(
        "Du besitzt keine Berechtigung zum Freigeben von Benutzern."
      );

      return;

    }


    const user =
      getUserById(userId);


    if (!user) {
      showSystemError(
        "Der beantragte Benutzer wurde nicht gefunden."
      );
      return;
    }


    if (user.approved) {
      showSystemError(
        "Dieser Account wurde bereits freigegeben."
      );
      return;
    }


    ensureSystemRanksLoaded()
      .then(
        () => {

          if (!isCurrentInstance()) {
            return;
          }

          openApproveUserModal(
            user
          );

        }
      )
      .catch(
        error => {
          showSystemError(
            error?.message ||
              "Die Ränge konnten nicht geladen werden."
          );
        }
      );

  }


  function openApproveUserModal(
    user
  ) {

    if (!canManageSystemUsers()) {

      showSystemError(
        "Du besitzt keine Berechtigung zum Freigeben von Benutzern."
      );

      return;

    }


    openSystemModal(

      "Account freigeben",

      "Vergib einen Rang und schalte den beantragten Account frei.",

      `
        <div class="system-form">
          <div class="system-form-grid">

            <div class="system-form-group">
              <label class="system-form-label">Benutzername</label>
              <input
                class="system-form-input"
                type="text"
                value="${escapeHtml(user.username)}"
                disabled
              >
            </div>

            <div class="system-form-group">
              <label class="system-form-label">Name</label>
              <input
                class="system-form-input"
                type="text"
                value="${escapeHtml(user.name)}"
                disabled
              >
            </div>

            <div class="system-form-group full">
              <label class="system-form-label">Dienstgrad</label>

              <div
                class="system-custom-select"
                id="approveUserRankCustomSelect"
              >
                <button
                  type="button"
                  class="system-custom-select-trigger"
                  onclick="toggleApproveUserRankDropdown(event)"
                >
                  <span id="approveUserRankSelectedLabel">Rang auswählen...</span>
                  <span class="system-custom-select-chevron">⌄</span>
                </button>

                <div
                  class="system-custom-select-menu"
                  id="approveUserRankDropdown"
                ></div>
              </div>

              <select
                id="approveUserRank"
                class="system-select-hidden" data-fib-select-native-only
                aria-hidden="true"
                tabindex="-1"
              ></select>

              <div class="system-form-hint">
                Nach der Freigabe wird der Account aktiviert.
              </div>
            </div>

          </div>
        </div>
      `,

      "Account freigeben",

      () =>
        approveUserFromModal(
          user.id
        )

    );


    populateApproveUserRankDropdown();

  }


  function toggleApproveUserRankDropdown(
    event
  ) {

    toggleDropdown(
      "approveUserRankCustomSelect",
      event
    );

  }


  function populateApproveUserRankDropdown(
    selectedRankId = ""
  ) {

    populateRankDropdown({
      selectId: "approveUserRank",
      menuId: "approveUserRankDropdown",
      labelId: "approveUserRankSelectedLabel",
      wrapperId: "approveUserRankCustomSelect",
      selectedRankId,
      onlyActive: true,
      onSelect: function(rankId, label) {
        selectRankDropdownValue(
          {
            selectId: "approveUserRank",
            menuId: "approveUserRankDropdown",
            labelId: "approveUserRankSelectedLabel",
            wrapperId: "approveUserRankCustomSelect"
          },
          rankId,
          label
        );
      }
    });

  }


  function selectApproveUserRank(
    rankId,
    rankLabel
  ) {

    selectRankDropdownValue(
      {
        selectId: "approveUserRank",
        menuId: "approveUserRankDropdown",
        labelId: "approveUserRankSelectedLabel",
        wrapperId: "approveUserRankCustomSelect"
      },
      rankId,
      rankLabel
    );

  }


  async function approveUserFromModal(
    userId
  ) {

    if (!canManageSystemUsers()) {
      showSystemError(
        "Du besitzt keine Berechtigung zum Freigeben von Benutzern."
      );
      return false;
    }


    const rank =
      document.getElementById("approveUserRank")?.value || "";


    if (!rank) {
      showSystemError("Bitte einen Rang auswählen.");
      return false;
    }


    const token =
      getSystemSessionToken();


    if (!token) {
      showSystemError("Keine aktive Sitzung vorhanden.");
      return false;
    }


    try {

      const result =
        await systemRunServer(
          "systemApproveUser",
          token,
          String(userId),
          rank
        );


      const normalizedId =
        String(userId);

      const index =
        state.systemUsers.findIndex(
          user => String(user.id) === normalizedId
        );

      const approvedUser =
        result?.user
          ? normalizeUser(result.user)
          : null;


      if (approvedUser && index >= 0) {
        state.systemUsers[index] = approvedUser;

      } else if (index >= 0) {

        state.systemUsers[index] = {
          ...state.systemUsers[index],
          rank,
          approved: true,
          active: true
        };

      } else {

        await loadSystemUsers({
          force: true
        });

      }


      state.systemUsersLoaded =
        true;

      closeSystemModal();

      renderSystemUsers(
        state.systemUsers
      );

      showSystemSuccess(
        result?.message ||
          "Der Account wurde freigegeben und aktiviert."
      );

      return true;

    } catch (error) {

      showSystemError(
        error?.message ||
          "Der Account konnte nicht freigegeben werden."
      );

      return false;

    }

  }


  /* =========================================================
     RANKS
     ========================================================= */

  function loadSystemRanks() {

    const table =
      document.getElementById(
        "ranksTable"
      );


    if (!table) {

      return;

    }


    table.innerHTML = `
      <tr>
        <td
          colspan="5"
          class="system-empty"
        >
          Ränge werden geladen...
        </td>
      </tr>
    `;


    const token =
      getSystemSessionToken();


    if (!token) {

      table.innerHTML = `
        <tr>
          <td
            colspan="5"
            class="system-empty"
          >
            Keine aktive Sitzung.
          </td>
        </tr>
      `;


      showSystemError(
        "Keine aktive Sitzung."
      );

      return;

    }


    CloudApi.run

      .withSuccessHandler(
        ranks => {

          state.systemRanks =
            Array.isArray(
              ranks
            )
              ? ranks
              : [];


          state.systemRanksLoaded =
            true;


          renderSystemRanks(
            state.systemRanks
          );

        }
      )

      .withFailureHandler(
        error => {

          state.systemRanksLoaded =
            false;


          table.innerHTML = `
            <tr>
              <td
                colspan="5"
                class="system-empty"
              >
                Ränge konnten nicht geladen werden.
              </td>
            </tr>
          `;


          showSystemError(
            error?.message ||
              "Die Ränge konnten nicht geladen werden."
          );

        }
      )

      .systemGetAllRanks(
        token
      );

  }


  function renderSystemRanks(
    ranks
  ) {

    const table =
      document.getElementById(
        "ranksTable"
      );


    if (!table) {

      return;

    }


    const allRanks=Array.isArray(ranks)?ranks:[],rankSearch=(document.getElementById('perm65-ranks-search')?.value||'').trim().toLowerCase(),rankStatus=document.getElementById('perm65-ranks-status')?.value||'';
    ranks=allRanks.filter(r=>(!rankStatus||rankStatus===(getRankActive(r)?'active':'inactive'))&&[getRankName(r),getRankShortName(r),getRankLevel(r)].join(' ').toLowerCase().includes(rankSearch));
    const rankCount=document.getElementById('perm65-ranks-count');if(rankCount)rankCount.textContent=`${ranks.length} von ${allRanks.length} Rängen`;

    if (
      !Array.isArray(ranks) ||
      !ranks.length
    ) {

      table.innerHTML = `
        <tr>
          <td
            colspan="5"
            class="system-empty"
          >
            Keine Ränge vorhanden.
          </td>
        </tr>
      `;


      return;

    }


    table.innerHTML =
      ranks

        .map(
          rank => {

            const id =
              getRankId(
                rank
              );


            const name =
              getRankName(
                rank
              );


            const shortName =
              getRankShortName(
                rank
              );


            const level =
              getRankLevel(
                rank
              );


            const active =
              getRankActive(
                rank
              );


            /*
             * JSON wird URL-kodiert in das Attribut geschrieben.
             *
             * Dadurch sind Anführungszeichen und Sonderzeichen
             * innerhalb eines Rangs wesentlich robuster.
             */
            const encodedRank =
              encodeURIComponent(
                JSON.stringify(rank)
              );


            return `
              <tr>

                <td>
                  ${escapeHtml(name)}
                </td>


                <td>

                  ${
                    shortName

                      ? `
                        <span
                          class="system-rank-shortname"
                        >
                          ${escapeHtml(shortName)}
                        </span>
                      `

                      : `
                        <span class="system-table-muted">
                          —
                        </span>
                      `
                  }

                </td>


                <td>

                  ${
                    level !== ""

                      ? escapeHtml(level)

                      : `
                        <span class="system-table-muted">
                          —
                        </span>
                      `
                  }

                </td>


                <td>

                  <span
                    class="system-status ${
                      active
                        ? "active"
                        : "inactive"
                    }"
                  >

                    ${
                      active
                        ? "Aktiv"
                        : "Inaktiv"
                    }

                  </span>

                </td>


                <td>

                  <button
                    type="button"
                    class="system-button system-action-button"
                    data-rank="${encodedRank}"
                    onclick="openEditRankModal(JSON.parse(decodeURIComponent(this.dataset.rank)))"
                  >
                    Bearbeiten
                  </button>

                </td>

              </tr>
            `;

          }
        )

        .join("");

  }


  /* =========================================================
     CREATE RANK
     ========================================================= */

  function openCreateRankModal() {

    openSystemModal(

      "Rang erstellen",

      "Erstelle einen neuen Dienstgrad.",

      `
        <div class="system-form">

          <div class="system-form-grid">

            <div class="system-form-group">

              <label class="system-form-label">
                Rangname
              </label>

              <input
                id="createRankName"
                class="system-form-input"
                type="text"
                autocomplete="off"
                placeholder="z. B. Police Officer II"
              >

            </div>


            <div class="system-form-group">

              <label class="system-form-label">
                Kürzel
              </label>

              <input
                id="createRankShortName"
                class="system-form-input"
                type="text"
                autocomplete="off"
                maxlength="30"
                placeholder="z. B. SA"
              >

            </div>


            <div class="system-form-group">

              <label class="system-form-label">
                Level
              </label>

              <input
                id="createRankLevel"
                class="system-form-input"
                type="number"
                min="0"
                step="1"
                placeholder="z. B. 10"
              >

            </div>


            <div class="system-form-group">

              <label class="system-form-label">
                Status
              </label>

              <label class="system-form-checkbox">

                <input
                  id="createRankActive"
                  type="checkbox"
                  checked
                >

                <span>
                  Rang aktiv
                </span>

              </label>

            </div>

          </div>

        </div>
      `,

      "Rang erstellen",

      () =>
        createRankFromModal()

    );

  }


function createRankFromModal() {

  const nameInput =
    document.getElementById(
      "createRankName"
    );


  const shortNameInput =
    document.getElementById(
      "createRankShortName"
    );


  const levelInput =
    document.getElementById(
      "createRankLevel"
    );


  const activeInput =
    document.getElementById(
      "createRankActive"
    );


  if (!nameInput) {

    console.error(
      "[LSPD MDT] createRankName wurde nicht gefunden."
    );


    showSystemError(
      "Das Rangformular konnte nicht gelesen werden."
    );


    return false;

  }


  const name =
    String(
      nameInput.value || ""
    ).trim();


  const shortName =
    String(
      shortNameInput?.value || ""
    ).trim();


  const levelRaw =
    String(
      levelInput?.value || ""
    ).trim();


  const active =
    activeInput?.checked === true;


  if (!name) {

    showSystemError(
      "Bitte einen Rangnamen eingeben."
    );


    return false;

  }


  if (!shortName) {

    showSystemError(
      "Bitte ein Rangkürzel eingeben."
    );


    return false;

  }


  if (
    levelRaw === ""
  ) {

    showSystemError(
      "Bitte ein Level eingeben."
    );


    return false;

  }


  const level =
    Number(
      levelRaw
    );


  if (
    !Number.isInteger(level) ||
    level < 0
  ) {

    showSystemError(
      "Das Level muss eine ganze Zahl ab 0 sein."
    );


    return false;

  }


  const token =
    getSystemSessionToken();


  if (!token) {

    showSystemError(
      "Keine aktive Sitzung vorhanden."
    );


    return false;

  }


  const data = {

    Name:
      name,

    ShortName:
      shortName,

    Level:
      level,

    Active:
      active

  };


  console.log(
    "[LSPD MDT] CREATE RANK DATA:",
    data
  );


  CloudApi.run

    .withSuccessHandler(
      function(result) {

        console.log(
          "[LSPD MDT] CREATE RANK SUCCESS:",
          result
        );


        /*
         * Serverantwort sofort in den lokalen
         * State übernehmen.
         */
        if (
          result &&
          result.rank &&
          Array.isArray(
            state.systemRanks
          )
        ) {

          state.systemRanks.push(
            result.rank
          );


          renderSystemRanks(
            state.systemRanks
          );

        }


        /*
         * Cache ungültig machen.
         */
        state.systemRanksLoaded =
          false;


        /*
         * Modal schließen.
         */
        closeSystemModal();


        showSystemSuccess(
          result?.message ||
            "Der Rang wurde erfolgreich erstellt."
        );


        /*
         * Anschließend nochmals frisch
         * vom Server laden.
         */
        loadSystemRanks();

      }
    )

    .withFailureHandler(
      function(error) {

        console.error(
          "[LSPD MDT] CREATE RANK FEHLER:",
          error
        );


        console.error(
          "[LSPD MDT] Message:",
          error?.message
        );


        console.error(
          "[LSPD MDT] Details:",
          error?.details
        );


        console.error(
          "[LSPD MDT] Stack:",
          error?.stack
        );


        /*
         * Modal offen lassen und Button
         * wieder freigeben.
         */
        resetSystemModalAfterFailure();


        showSystemError(
          error?.message ||
            error?.details ||
            "Der Rang konnte nicht erstellt werden."
        );

      }
    )

    /*
     * NEUER, EINDEUTIGER SERVER-ENDPOINT
     */
    .systemCreateRank(
      token,
      data
    );


  return true;

}


  /* =========================================================
     EDIT RANK
     ========================================================= */

  function openEditRankModal(
    rank
  ) {

    const id =
      getRankId(
        rank
      );


    const name =
      getRankName(
        rank
      );


    const shortName =
      getRankShortName(
        rank
      );


    const level =
      getRankLevel(
        rank
      );


    const active =
      getRankActive(
        rank
      );


    if (!id) {

      showSystemError(
        "Die Rang-ID konnte nicht ermittelt werden."
      );

      return;

    }


    openSystemModal(

      "Rang bearbeiten",

      "Bearbeite die Eigenschaften des Dienstgrades.",

      `
        <div class="system-form">

          <div class="system-form-grid">

            <div class="system-form-group">

              <label class="system-form-label">
                Rangname
              </label>

              <input
                id="editRankName"
                class="system-form-input"
                type="text"
                autocomplete="off"
                value="${escapeHtml(name)}"
              >

            </div>


            <div class="system-form-group">

              <label class="system-form-label">
                Kürzel
              </label>

              <input
                id="editRankShortName"
                class="system-form-input"
                type="text"
                autocomplete="off"
                maxlength="30"
                value="${escapeHtml(shortName)}"
              >

            </div>


            <div class="system-form-group">

              <label class="system-form-label">
                Level
              </label>

              <input
                id="editRankLevel"
                class="system-form-input"
                type="number"
                min="0"
                step="1"
                value="${escapeHtml(level)}"
              >

            </div>


            <div class="system-form-group">

              <label class="system-form-label">
                Status
              </label>

              <label class="system-form-checkbox">

                <input
                  id="editRankActive"
                  type="checkbox"
                  ${active ? "checked" : ""}
                >

                <span>
                  Rang aktiv
                </span>

              </label>

            </div>

          </div>

        </div>
      `,

      "Änderungen speichern",

      () =>
        updateRankFromModal(
          id
        )

    );

  }


  /*
   * NEU:
   *
   * Diese Funktion besitzt keine Abhängigkeit vom
   * vorherigen Rang oder vom vorherigen Modal.
   */
  function updateRankFromModal(
    id
  ) {

    const normalizedId =
      String(
        id || ""
      ).trim();


    const nameInput =
      document.getElementById(
        "editRankName"
      );


    const shortNameInput =
      document.getElementById(
        "editRankShortName"
      );


    const levelInput =
      document.getElementById(
        "editRankLevel"
      );


    const activeInput =
      document.getElementById(
        "editRankActive"
      );


    console.log(
      "[LSPD MDT] updateRankFromModal aufgerufen:",
      {
        id:
          normalizedId
      }
    );


    if (!nameInput) {

      console.error(
        "[LSPD MDT] editRankName wurde nicht gefunden."
      );


      showSystemError(
        "Das Rangformular konnte nicht gelesen werden."
      );


      return false;

    }


    const name =
      String(
        nameInput.value || ""
      ).trim();


    const shortName =
      String(
        shortNameInput?.value || ""
      ).trim();


    const levelRaw =
      String(
        levelInput?.value || ""
      ).trim();


    const active =
      activeInput?.checked === true;


    if (!name) {

      showSystemError(
        "Bitte einen Rangnamen eingeben."
      );


      return false;

    }


    if (!shortName) {

      showSystemError(
        "Bitte ein Rangkürzel eingeben."
      );


      return false;

    }


    if (levelRaw === "") {

      showSystemError(
        "Bitte ein Level eingeben."
      );


      return false;

    }


    const level =
      Number(
        levelRaw
      );


    if (
      !Number.isInteger(level) ||
      level < 0
    ) {

      showSystemError(
        "Das Level muss eine ganze Zahl ab 0 sein."
      );


      return false;

    }


    if (!normalizedId) {

      console.error(
        "[LSPD MDT] Ungültige Rang-ID:",
        id
      );


      showSystemError(
        "Der Rang besitzt keine gültige ID."
      );


      return false;

    }


    const token =
      getSystemSessionToken();


    if (!token) {

      showSystemError(
        "Keine aktive Sitzung vorhanden."
      );


      return false;

    }


    /*
     * Nur die kanonischen Felder senden.
     */
    const data = {

      ID:
        normalizedId,

      Name:
        name,

      ShortName:
        shortName,

      Level:
        level,

      Active:
        active

    };


    console.group(
      "[LSPD MDT] UPDATE RANK"
    );


    console.log(
      "Rank ID:",
      normalizedId
    );


    console.log(
      "Token vorhanden:",
      !!token
    );


    console.log(
      "Daten:",
      data
    );


    console.groupEnd();


    CloudApi.run

      .withSuccessHandler(
        function(result) {

          console.log(
            "[LSPD MDT] Rang erfolgreich aktualisiert:",
            result
          );


          /*
           * Serverantwort direkt im lokalen Zustand übernehmen.
           */
          if (
            result &&
            result.rank &&
            Array.isArray(
              state.systemRanks
            )
          ) {

            const updatedRank =
              result.rank;


            const updatedId =
              getRankId(
                updatedRank
              );


            state.systemRanks =
              state.systemRanks.map(
                existingRank => {

                  if (
                    getRankId(
                      existingRank
                    ) ===
                    updatedId
                  ) {

                    return {

                      ...existingRank,

                      ID:
                        updatedRank.ID,

                      Name:
                        updatedRank.Name,

                      ShortName:
                        updatedRank.ShortName,

                      Level:
                        updatedRank.Level,

                      Active:
                        updatedRank.Active

                    };

                  }


                  return existingRank;

                }
              );


            renderSystemRanks(
              state.systemRanks
            );

          }


          /*
           * Danach Serverzustand erneut laden.
           */
          state.systemRanksLoaded =
            false;


          closeSystemModal();


          showSystemSuccess(
            result?.message ||
              "Der Rang wurde erfolgreich aktualisiert."
          );


          loadSystemRanks();

        }
      )

      .withFailureHandler(
        function(error) {

          console.error(
            "[LSPD MDT] UPDATE RANK FEHLER:"
          );


          console.error(
            "Error:",
            error
          );


          console.error(
            "Message:",
            error?.message
          );


          console.error(
            "Details:",
            error?.details
          );


          console.error(
            "Stack:",
            error?.stack
          );


          /*
           * Modal bleibt offen.
           *
           * Der gleiche Speichervorgang kann danach
           * erneut gestartet werden.
           */
          resetSystemModalAfterFailure();


          showSystemError(
            error?.message ||
              error?.details ||
              "Der Rang konnte nicht aktualisiert werden."
          );

        }
      )

      .systemUpdateRank(
        token,
        normalizedId,
        data
      );


    /*
     * true = Serveraktion wurde gestartet.
     */
    return true;

  }


  /* =========================================================
     PERMISSIONS
     ========================================================= */

  function loadSystemPermissions() {

    const table =
      document.getElementById(
        "permissionsTable"
      );


    if (!table) {

      return;

    }


    table.innerHTML = `
      <tr>
        <td
          colspan="5"
          class="system-empty"
        >
          Berechtigungen werden geladen...
        </td>
      </tr>
    `;


    const token =
      getSystemSessionToken();


    if (!token) {

      table.innerHTML = `
        <tr>
          <td
            colspan="5"
            class="system-empty"
          >
            Keine aktive Sitzung.
          </td>
        </tr>
      `;


      showSystemError(
        "Keine aktive Sitzung."
      );

      return;

    }


    CloudApi.run

      .withSuccessHandler(
        permissions => {

          state.systemPermissions =
            Array.isArray(
              permissions
            )
              ? permissions
              : [];


          state.systemPermissionsLoaded =
            true;


          perm65CatalogRender();

        }
      )

      .withFailureHandler(
        error => {

          state.systemPermissionsLoaded =
            false;


          table.innerHTML = `
            <tr>
              <td
                colspan="5"
                class="system-empty"
              >
                Berechtigungen konnten nicht geladen werden.
              </td>
            </tr>
          `;


          showSystemError(
            error?.message ||
              "Die Berechtigungen konnten nicht geladen werden."
          );

        }
      )

      .systemGetPermissions(
        token
      );

  }


  function renderSystemPermissions(
    permissions
  ) {

    const table =
      document.getElementById(
        "permissionsTable"
      );


    if (!table) {

      return;

    }


    if (
      !Array.isArray(permissions) ||
      !permissions.length
    ) {

      table.innerHTML = `
        <tr>
          <td
            colspan="5"
            class="system-empty"
          >
            Keine Berechtigungen vorhanden.
          </td>
        </tr>
      `;


      return;

    }


    table.innerHTML =
      permissions

        .map(
          (permission,index) => {

            const name =
              permission.Name ??
              permission.name ??
              "";


            const key =
              permission.Key ??
              permission.key ??
              permission.Permission ??
              permission.permission ??
              "";


            const category =
              permission.Category ??
              permission.category ??
              "Allgemein";


            return `
              <tr>

                <td>
                  ${escapeHtml(name)}
                </td>

                <td>
                  ${escapeHtml(key)}
                </td>

                <td>
                  ${escapeHtml(category)}
                </td>

                <td><span class="system-badge ${permission.used === true ? 'success' : 'warning'}">${permission.used === true ? 'Code-Referenz' : 'Kein statischer Treffer'}</span></td>

                <td>

                  <button
                    type="button"
                    class="system-button system-action-button"
                    data-perm65-edit="${index}"
                  >
                    Bearbeiten
                  </button>

                </td>

              </tr>
            `;

          }
        )

        .join("");
    table.querySelectorAll("[data-perm65-edit]").forEach(button=>button.onclick=()=>openEditPermissionModal(permissions[Number(button.dataset.perm65Edit)]));

  }


  /* =========================================================
     CREATE PERMISSION
     ========================================================= */

  function openCreatePermissionModal() {

    openSystemModal(

      "Berechtigung erstellen",

      "Erstelle einen neuen Berechtigungsschlüssel.",

      `
        <div class="system-form">

          <div class="system-form-grid">

            <div class="system-form-group">

              <label class="system-form-label">
                Name
              </label>

              <input
                id="createPermissionName"
                class="system-form-input"
                type="text"
                placeholder="z. B. Haftbefehle verwalten"
              >

            </div>


            <div class="system-form-group">

              <label class="system-form-label">
                Schlüssel
              </label>

              <input
                id="createPermissionKey"
                class="system-form-input"
                type="text"
                placeholder="z. B. warrants.manage"
              >

            </div>


            <div class="system-form-group full">

              <label class="system-form-label">
                Kategorie
              </label>

              <input
                id="createPermissionCategory"
                class="system-form-input"
                type="text"
                placeholder="z. B. Haftbefehle"
              >

            </div>

          </div>

        </div>
      `,

      "Berechtigung erstellen",

      () =>
        createPermissionFromModal()

    );

  }


  function createPermissionFromModal() {

    const name =
      document
        .getElementById(
          "createPermissionName"
        )
        ?.value
        .trim() ||
      "";


    const key =
      document
        .getElementById(
          "createPermissionKey"
        )
        ?.value
        .trim() ||
      "";


    const category =
      document
        .getElementById(
          "createPermissionCategory"
        )
        ?.value
        .trim() ||
      "";


    if (
      !name ||
      !key
    ) {

      showSystemError(
        "Name und Schlüssel müssen ausgefüllt werden."
      );


      return false;

    }


    const token =
      getSystemSessionToken();


    if (!token) {

      showSystemError(
        "Keine aktive Sitzung vorhanden."
      );


      return false;

    }


    CloudApi.run

      .withSuccessHandler(
        () => {

          closeSystemModal();


          state.systemPermissionsLoaded =
            false;


          showSystemSuccess(
            "Die Berechtigung wurde erfolgreich erstellt."
          );


          loadSystemPermissions();

        }
      )

      .withFailureHandler(
        error => {

          resetSystemModalAfterFailure();


          showSystemError(
            error?.message ||
              "Die Berechtigung konnte nicht erstellt werden."
          );

        }
      )

      .systemCreatePermission(

        token,

        {
          Name:
            name,

          Key:
            key,

          Category:
            category
        }

      );


    return true;

  }


  /* =========================================================
     EDIT PERMISSION
     ========================================================= */

  function openEditPermissionModal(
    permission
  ) {

    const id =
      permission.ID ??
      permission.id ??
      "";


    const name =
      permission.Name ??
      permission.name ??
      "";


    const key =
      permission.Key ??
      permission.key ??
      permission.Permission ??
      permission.permission ??
      "";


    const category =
      permission.Category ??
      permission.category ??
      "";


    openSystemModal(

      "Berechtigung bearbeiten",

      "Bearbeite den Berechtigungsschlüssel.",

      `
        <div class="system-form">

          <div class="system-form-grid">

            <div class="system-form-group">

              <label class="system-form-label">
                Name
              </label>

              <input
                id="editPermissionName"
                class="system-form-input"
                type="text"
                value="${escapeHtml(name)}"
              >

            </div>


            <div class="system-form-group">

              <label class="system-form-label">
                Schlüssel
              </label>

              <input
                id="editPermissionKey"
                ${permission.used === true ? "readonly title=\"Fest im MDT verwendeter Schlüssel\"" : ""}
                class="system-form-input"
                type="text"
                value="${escapeHtml(key)}"
              >

            </div>


            <div class="system-form-group full">

              <label class="system-form-label">
                Kategorie
              </label>

              <input
                id="editPermissionCategory"
                class="system-form-input"
                type="text"
                value="${escapeHtml(category)}"
              >

            </div>

          </div>

        </div>
      `,

      "Änderungen speichern",

      () =>
        updatePermissionFromModal(
          id
        )

    );

  }


  function updatePermissionFromModal(
    id
  ) {

    const name =
      document
        .getElementById(
          "editPermissionName"
        )
        ?.value
        .trim() ||
      "";


    const key =
      document
        .getElementById(
          "editPermissionKey"
        )
        ?.value
        .trim() ||
      "";


    const category =
      document
        .getElementById(
          "editPermissionCategory"
        )
        ?.value
        .trim() ||
      "";


    if (
      !name ||
      !key
    ) {

      showSystemError(
        "Name und Schlüssel müssen ausgefüllt werden."
      );


      return false;

    }


    const token =
      getSystemSessionToken();


    if (!token) {

      showSystemError(
        "Keine aktive Sitzung vorhanden."
      );


      return false;

    }


    if (
      typeof CloudApi === "undefined" || !CloudApi.run
    ) {

      showSystemError(
        "Die Serververbindung ist nicht verfügbar."
      );


      return false;

    }


    CloudApi.run

      .withSuccessHandler(
        () => {

          closeSystemModal();


          state.systemPermissionsLoaded =
            false;


          showSystemSuccess(
            "Die Berechtigung wurde erfolgreich aktualisiert."
          );


          loadSystemPermissions();

        }
      )

      .withFailureHandler(
        error => {

          resetSystemModalAfterFailure();


          showSystemError(
            error?.message ||
              "Die Berechtigung konnte nicht aktualisiert werden."
          );

        }
      )

      .systemUpdatePermission(

        token,

        id,

        {
          Name:
            name,

          Key:
            key,

          Category:
            category
        }

      );


    return true;

  }


  /* =========================================================
     RANK PERMISSIONS
     ========================================================= */

  function ensureSystemPermissionsLoaded() {

    if (
      state.systemPermissionsLoaded
    ) {

      return Promise.resolve(
        state.systemPermissions
      );

    }


    return new Promise(
      (
        resolve,
        reject
      ) => {

        const token =
          getSystemSessionToken();


        if (!token) {

          const error =
            new Error(
              "Keine aktive Sitzung."
            );


          showSystemError(
            error.message
          );


          reject(
            error
          );

          return;

        }


        CloudApi.run

          .withSuccessHandler(
            permissions => {

              state.systemPermissions =
                Array.isArray(
                  permissions
                )
                  ? permissions
                  : [];


              state.systemPermissionsLoaded =
                true;


              resolve(
                state.systemPermissions
              );

            }
          )

          .withFailureHandler(
            error => {

              state.systemPermissionsLoaded =
                false;


              showSystemError(
                error?.message ||
                  "Die Berechtigungen konnten nicht geladen werden."
              );


              reject(
                error
              );

            }
          )

          .systemGetPermissions(
            token
          );

      }
    );

  }


  /* =========================================================
     DOCUMENT EVENTS
     ========================================================= */

  if (
    !state.documentEventsBound
  ) {

    state.documentEventsBound =
      true;


    document.addEventListener(
      "click",
      function (
        event
      ) {

        if (
          !event.target.closest(
            ".system-custom-select"
          )
        ) {

          closeAllSystemDropdowns();

        }

      }
    );


    document.addEventListener(
      "keydown",
      function (
        event
      ) {

        if (
          event.key !==
          "Escape"
        ) {

          return;

        }


        closeAllSystemDropdowns();


        const overlay =
          document.getElementById(
            "systemModalOverlay"
          );


        if (
          overlay &&
          overlay.classList.contains(
            "active"
          )
        ) {

          closeSystemModal();

        }

      }
    );


    document.addEventListener(
      "click",
      function (
        event
      ) {

        const overlay =
          document.getElementById(
            "systemModalOverlay"
          );


        if (
          overlay &&
          event.target ===
            overlay
        ) {

          closeSystemModal();

        }

      }
    );

  }


  /* =========================================================
     GLOBALE FUNKTIONEN
     ========================================================= */

  window.openSystemTab =
    openSystemTab;

  window.toggleSystemRankDropdown =
    toggleSystemRankDropdown;

  window.toggleCreateUserRankDropdown =
    toggleCreateUserRankDropdown;

  window.toggleEditUserRankDropdown =
    toggleEditUserRankDropdown;

  window.openCreateUserModal =
    openCreateUserModal;

  window.openEditUserModal =
    openEditUserModal;

  window.openEditUserModalById =
    openEditUserModalById;

  window.openApproveUserModalById =
    openApproveUserModalById;

  window.openApproveUserModal =
    openApproveUserModal;

  window.toggleApproveUserRankDropdown =
    toggleApproveUserRankDropdown;

  window.selectApproveUserRank =
    selectApproveUserRank;

  window.openCreateRankModal =
    openCreateRankModal;

  window.openEditRankModal =
    openEditRankModal;

  window.openCreatePermissionModal =
    openCreatePermissionModal;

  window.openEditPermissionModal =
    openEditPermissionModal;

  window.closeSystemModal =
    closeSystemModal;

  window.confirmSystemModal =
    confirmSystemModal;

  window.saveRankPermissions =
    saveRankPermissions;


  /* =========================================================
     INITIALIZATION
     ========================================================= */

  window.__fibPageLifecycle.on(window,"fib-mdt:refresh-request", function () {
    const section = document.getElementById("systemSectionUsers");
    const modal = document.getElementById("fibGlobalModalOverlay");
    if (section && section.offsetParent !== null && !(modal && modal.classList.contains("open"))) loadSystemUsers();
  });
  window.__fibPageLifecycle.on(window,"fib-mdt:data-changed", function (event) {
    const section = document.getElementById("systemSectionUsers");
    const modal = document.getElementById("fibGlobalModalOverlay");
    if (section && section.offsetParent !== null && !(modal && modal.classList.contains("open")) && /User|Rank|Permission|System/i.test(String(event.detail && event.detail.method || ""))) loadSystemUsers();
  });

  for(const kind of ['users','ranks']){const redraw=()=>kind==='users'?renderSystemUsers(state.systemUsers):renderSystemRanks(state.systemRanks);document.getElementById('perm65-'+kind+'-search')?.addEventListener('input',redraw);document.getElementById('perm65-'+kind+'-status')?.addEventListener('change',redraw);document.getElementById('perm65-'+kind+'-reload')?.addEventListener('click',()=>kind==='users'?loadSystemUsers({force:true}):loadSystemRanks());}
  document.getElementById("perm65CatalogSearch")?.addEventListener("input",perm65CatalogRender);
  document.getElementById("perm65CatalogUsage")?.addEventListener("change",perm65CatalogRender);
  ensureSessionState();
  updateSystemCreateUserButton();


  if (
    typeof currentPage !==
      "undefined" &&
    currentPage === "system"
  ) {

    loadSystemUsers();

  }

})();
