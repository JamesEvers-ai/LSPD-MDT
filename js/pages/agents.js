

(function() {

    "use strict";

    const DEPARTMENTS = [
        "Internal Affairs Division", "Central Division", "Northern Division", "Patrol Division",
        "Investigative Division", "Metropolitan Division", "Support Division", "Internal Affairs",
        "Patrol Unit", "Detective Bureau", "Special Weapons and Tactics", "Gang Enforcement Detail",
        "Canine (K9)", "Police Academy", "Public Relations Office", "Air Support Division", "High Command"
    ];


    /* =====================================================
       STATE
    ====================================================== */

    const state =
        {

            agents: [],

            filteredAgents: [],

            selectedAgent: null,

            rankOptions: [],

            trainings: [],

            notes: [],

            sanctions: [],

            history: [],

            historyLoaded: false,

            sanctionsVisible: false,

            sanctionsLoaded: false,

            trainingsLoaded: false,

            notesLoaded: false,

            bundleLoaded: false,

            bundleLoading: false,

            modalTab: "personal",

            departmentFilter: "all",
            rankFilter:"all",

            viewMode: "active",

            terminatedRecords: [],

            terminatedLoaded: false,

            globalEventsBound: false

        };


    window.__FIB_MDT_AGENTS_PAGE__ = state;
    const pageRoot = document.getElementById("agentsPage");
    const mounted = () => !!pageRoot?.isConnected;
    const ownModal = () => mounted() && document.getElementById("fibGlobalModalOverlay")?.classList.contains("open") && document.getElementById("fibGlobalModalOverlay")?.classList.contains("fib-modal-agents-mode") && !!state.selectedAgent;
    let listRequest = null, fileEpoch = 0, sectionRequests = new Map(), sectionErrors = new Map(), searchFrame = 0;


    /* =====================================================
       TOKEN
    ====================================================== */

    function getAgentsSessionToken() {

        if (
            typeof sessionToken !==
            "undefined" &&
            sessionToken
        ) {

            return sessionToken;

        }


        try {

            return (
                sessionStorage.getItem(
                    "fib_mdt_session"
                ) ||
                sessionStorage.getItem(
                    "lspd_mdt_session"
                ) ||
                ""
            );

        } catch (error) {

            console.error(
                "LSPD MDT – Session konnte nicht gelesen werden:",
                error
            );

            return "";

        }

    }


    /* =====================================================
       HELPERS
    ====================================================== */

    function $(
        id
    ) {

        return document.getElementById(
            id
        );

    }


    function escapeHtml(
        value
    ) {

        return String(
            value ??
            ""
        )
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


    function getValue(
        object,
        keys,
        fallback = ""
    ) {

        if (!object) {
            return fallback;
        }


        for (
            const key of keys
        ) {

            if (
                Object.prototype.hasOwnProperty.call(
                    object,
                    key
                ) &&
                object[key] !==
                    null &&
                object[key] !==
                    undefined
            ) {

                return object[key];

            }

        }


        return fallback;

    }


    /* =====================================================
       PERMISSIONS
    ====================================================== */

    function hasAgentPermission(permission) {
        return typeof hasPermission === "function" ? hasPermission(permission) : false;
    }

    function canViewOfficers() {

        return hasAgentPermission(
            "officers.view"
        );

    }


    function canEditOfficers() {

        return hasAgentPermission(
            "officers.edit"
        );

    }


    function canViewSelectedDuty64() {
        const agent=state.selectedAgent;
        const uid=typeof currentUser!=="undefined"?String(currentUser?.id||currentUser?.userId||""):"";
        return !!agent&&(hasAgentPermission("duty.manage")||(uid!==""&&uid===String(agent.id||agent.userId||"")&&hasAgentPermission("duty.view")));
    }

    function canTerminateSelectedAgent() {
        const agent = state.selectedAgent;
        if (!agent || !hasAgentPermission("officers.terminate")) return false;
        const currentId = (typeof currentUser !== "undefined" && currentUser) ? (currentUser.id || currentUser.userId || currentUser.ID || "") : "";
        if (String(currentId) === String(agent.id || agent.userId || "")) return false;
        if (agent.active === false) return false;
        if (typeof isMaster !== "undefined" && isMaster === true) return true;
        const currentRankValue = (typeof currentUser !== "undefined" && currentUser) ? (currentUser.rank || "") : "";
        const actorRank = (state.rankOptions || []).find(r => String(r.id) === String(currentRankValue) || String(r.name) === String(currentRankValue));
        const targetRank = (state.rankOptions || []).find(r => String(r.id) === String(agent.rankId || agent.rank) || String(r.name) === String(agent.rankName || agent.rank));
        if (!actorRank || !targetRank) return false;
        return Number(targetRank.level || 0) <= Number(actorRank.level || 0);
    }


    /* =====================================================
       RANK SORTING
    ====================================================== */

    function getAgentRankId(agent) {

        return String(
            getValue(
                agent,
                [
                    "rankId",
                    "RankId",
                    "RankID"
                ],
                ""
            )
        );

    }


    function getAgentRankName(agent) {

        return String(
            getValue(
                agent,
                [
                    "rankName",
                    "rank",
                    "Rank"
                ],
                "Kein Rang"
            )
        );

    }


    function getRankLevel(rank) {

        if (!rank) {
            return Number.NEGATIVE_INFINITY;
        }

        const raw =
            getValue(
                rank,
                [
                    "level",
                    "Level",
                    "priority",
                    "Priority",
                    "order",
                    "Order"
                ],
                ""
            );

        const level = Number(raw);

        return Number.isFinite(level)
            ? level
            : Number.NEGATIVE_INFINITY;

    }


    function findAgentRankOption(agent) {

        const rankId =
            getAgentRankId(agent);

        if (rankId) {

            const byId =
                state.rankOptions.find(
                    rank =>
                        String(
                            getValue(
                                rank,
                                [
                                    "id",
                                    "ID",
                                    "rankId",
                                    "RankId"
                                ],
                                ""
                            )
                        ) ===
                        rankId
                );

            if (byId) {
                return byId;
            }

        }

        const rankName =
            getAgentRankName(agent)
                .trim()
                .toLowerCase();

        if (!rankName) {
            return null;
        }

        return (
            state.rankOptions.find(
                rank =>
                    String(
                        getValue(
                            rank,
                            [
                                "name",
                                "Name",
                                "rank",
                                "Rank"
                            ],
                            ""
                        )
                    )
                    .trim()
                    .toLowerCase() ===
                    rankName
            ) ||
            null
        );

    }


    function sortAgentsByRank() {

        state.agents.sort(
            (a, b) => {

                const aRank =
                    findAgentRankOption(a);

                const bRank =
                    findAgentRankOption(b);

                const aLevel =
                    Number(a.rankLevel ?? getRankLevel(aRank));

                const bLevel =
                    Number(b.rankLevel ?? getRankLevel(bRank));

                if (aLevel !== bLevel) {
                    return bLevel - aLevel;
                }

                const rankCompare =
                    getAgentRankName(a)
                        .localeCompare(
                            getAgentRankName(b),
                            "de-DE",
                            {
                                sensitivity: "base"
                            }
                        );

                if (rankCompare !== 0) {
                    return rankCompare;
                }

                return String(
                    getValue(
                        a,
                        [
                            "name",
                            "Name"
                        ],
                        ""
                    )
                ).localeCompare(
                    String(
                        getValue(
                            b,
                            [
                                "name",
                                "Name"
                            ],
                            ""
                        )
                    ),
                    "de-DE",
                    {
                        sensitivity: "base"
                    }
                );

            }
        );

    }



    function formatDate(
        value
    ) {

        if (
            !value
        ) {

            return "—";

        }


        const date =
            new Date(
                value
            );


        if (
            Number.isNaN(
                date.getTime()
            )
        ) {

            return String(
                value
            );

        }


        return date.toLocaleDateString(
            "de-DE"
        );

    }


    function toDateInputValue(
        value
    ) {

        if (!value) {
            return "";
        }


        const date =
            new Date(
                value
            );


        if (
            Number.isNaN(
                date.getTime()
            )
        ) {

            return "";

        }


        return (
            date.getFullYear() +
            "-" +
            String(
                date.getMonth() + 1
            ).padStart(
                2,
                "0"
            ) +
            "-" +
            String(
                date.getDate()
            ).padStart(
                2,
                "0"
            )
        );

    }


    /* =====================================================
       INITIALIZATION
    ====================================================== */

    function initializeAgentsPage() {

        const list =
            $("agentsList");


        if (!list) {
            return;
        }


        if (!canViewOfficers()) {

            renderAgentsError(
                "Du besitzt keine Berechtigung zum Einsehen der Personalakten."
            );

            updateAgentsCount();
            return;

        }


        bindAgentsSearch();
        bindDepartmentTabs();


        loadAgents();

    }


    /*
     * Die Page wird dynamisch in den DOM geladen.
     *
     * Deshalb einmalig leicht verzögert initialisieren.
     *
     * WICHTIG:
     * Dieser Aufruf darf in dieser Datei nur EINMAL
     * vorhanden sein.
     */

    window.__fibPageLifecycle.timeout(
        function() {

            initializeAgentsPage();

        },
        50
    );


    function syncPersonnelFilters(){
        const active=state.viewMode==="active",department=$("agentsDepartmentFilter88"),rank=$("agentsRankFilter88");
        if(department)department.disabled=!active;if(rank)rank.disabled=!active;
        document.querySelectorAll("[data-agent-view]").forEach(item=>{const selected=item.dataset.agentView===state.viewMode;item.classList.toggle("active",selected);item.setAttribute("aria-selected",String(selected));});
        if(department)department.value=state.departmentFilter;if(rank)rank.value=state.rankFilter;
    }
    function updatePersonnelFilterOptions(){
        const department=$("agentsDepartmentFilter88"),rank=$("agentsRankFilter88");
        if(department){const names=[...new Set([...DEPARTMENTS,...state.agents.map(a=>String(a.department||"")).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,"de"));department.innerHTML='<option value="all">Alle Abteilungen</option>'+names.map(n=>`<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");if(!names.includes(state.departmentFilter))state.departmentFilter="all";}
        if(rank){const names=[...new Set(state.agents.map(a=>String(a.rankName||a.rank||"")).filter(Boolean))];rank.innerHTML='<option value="all">Alle Dienstgrade</option>'+names.map(n=>`<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");if(!names.includes(state.rankFilter))state.rankFilter="all";}
        syncPersonnelFilters();
    }
    function bindDepartmentTabs() {
        const filter=()=>filterAgents($("agentsSearchInput")?.value||"");
        const department=$("agentsDepartmentFilter88"),rank=$("agentsRankFilter88");
        if(department)department.onchange=()=>{state.departmentFilter=department.value;filter();};
        if(rank)rank.onchange=()=>{state.rankFilter=rank.value;filter();};
        const reset=$("agentsResetFilters88");if(reset)reset.onclick=()=>{state.departmentFilter=state.rankFilter="all";$("agentsSearchInput").value="";syncPersonnelFilters();filter();};
        document.querySelectorAll("[data-agent-view]").forEach(button=>button.onclick=()=>{state.viewMode=button.dataset.agentView||"active";syncPersonnelFilters();if(state.viewMode==="terminated")loadTerminatedAgents();else{if(!state.agents.length)loadAgents();else filter();}});
        updatePersonnelFilterOptions();
    }

    /* =====================================================
       SEARCH
    ====================================================== */

    function bindAgentsSearch() {

        const input =
            $("agentsSearchInput");


        if (!input) {
            return;
        }


        input.oninput =
            function() {

                cancelAnimationFrame(searchFrame);const query=this.value;searchFrame=requestAnimationFrame(()=>{if(mounted())filterAgents(query);});

            };

    }


    function filterAgents(
        query
    ) {

        const value =
            String(
                query ||
                ""
            )
            .trim()
            .toLowerCase();


        if (state.viewMode === "terminated") {
            const records = Array.isArray(state.terminatedRecords) ? state.terminatedRecords : [];
            state.filteredAgents = records.filter(record => {
                const p = record.payload || {};
                const haystack = [p.recipient, p.previousRank, p.departmentUnit, p.documentNumber, p.terminationType, p.reason, record.createdByName].map(v => String(v ?? "").toLowerCase()).join(" ");
                return !value || haystack.includes(value);
            });
            renderTerminatedList();
            return;
        }

        const department = String(state.departmentFilter || "all");
        const source = state.agents.filter(agent => (department === "all" || String(agent.department || "") === department) && (state.rankFilter==="all"||String(agent.rankName||agent.rank||"")===state.rankFilter));

        if (!value) {

            state.filteredAgents = [...source];

        } else {

            state.filteredAgents =
                source.filter(
                    agent => {

                        const haystack = [

                            agent.name,

                            agent.username,

                            agent.rank,

                            agent.serviceNumber,

                            agent.phone,

                            agent.callSign,

                            agent.department,

                            agent.unit

                        ]
                        .map(
                            value =>
                                String(
                                    value ??
                                    ""
                                ).toLowerCase()
                        )
                        .join(" ");


                        return haystack.includes(
                            value
                        );

                    }
                );

        }


        updateAgentsCount();
        renderAgentsList();

    }


    /* =====================================================
       LOAD AGENTS
    ====================================================== */

    function loadAgents() {
        if (!mounted()) return Promise.resolve();
        if (!canViewOfficers()) {renderAgentsError("Du besitzt keine Berechtigung zum Einsehen der Personalakten.");return Promise.resolve();}
        if (state.viewMode === "terminated") return loadTerminatedAgents();
        if (listRequest) return listRequest;
        if (!state.agents.length) $("agentsList").innerHTML = `<div class="agents-state"><div class="agents-loading"><div class="agents-loading-spinner"></div>Beamte werden geladen …</div></div>`;
        listRequest = (async()=>{
            try {
                const response = await window.runServer("getPersonnelList",getAgentsSessionToken());
                if (!mounted()) return;
                const agents=Array.isArray(response)?response:response?.agents;
                if(!Array.isArray(agents))throw new Error("Der Server hat keine gültige Beamtenliste zurückgegeben.");
                state.agents=agents;sortAgentsByRank();updatePersonnelFilterOptions();
                if(state.viewMode==="active"){updateAgentsCount();filterAgents($("agentsSearchInput")?.value||"");}
            } catch(error) {if(mounted()&&state.viewMode==="active") {if(!state.agents.length)renderAgentsError(error.message||"Die Beamten konnten nicht geladen werden.");showAgentError(error.message||"Aktualisierung fehlgeschlagen.");}}
            finally {listRequest=null;}
        })();return listRequest;
    }

    function loadTerminatedAgents() {
        const list = $("agentsList");
        if (!list) return;
        if (state.terminatedLoaded) { filterAgents($("agentsSearchInput")?.value || ""); return; }
        if (state.terminatedLoading) return;
        state.terminatedLoading=true;
        list.innerHTML = `<div class="agents-state"><div class="agents-loading"><div class="agents-loading-spinner"></div>Gekündigte Personen werden geladen...</div></div>`;
        const token = getAgentsSessionToken();
        if (!token) { state.terminatedLoading=false;renderAgentsError("Keine aktive Sitzung."); return; }
        CloudApi.run.withSuccessHandler(rows => {
            state.terminatedLoading=false;if(!mounted())return;
            state.terminatedRecords = Array.isArray(rows) ? rows : [];
            state.terminatedLoaded = true;
            if(state.viewMode!=="terminated")return;
            filterAgents($("agentsSearchInput")?.value || "");
        }).withFailureHandler(error => {
            state.terminatedLoading=false;if(!mounted()||state.viewMode!=="terminated")return;
            console.error("LSPD MDT – Kündigungsarchiv:", error);
            renderAgentsError(error?.message || "Die gekündigten Personen konnten nicht geladen werden.");showAgentError(error?.message||"Kündigungsarchiv konnte nicht geladen werden.");
        }).getPersonnelTerminations(token);
    }

    function renderTerminatedList() {
        if($("agentsList"))$("agentsList").onclick=null;
        const list = $("agentsList");
        if (!list) return;
        const records = Array.isArray(state.filteredAgents) ? state.filteredAgents : [];
        const count = $("agentsPageCount");
        if (count) count.textContent = records.length === 1 ? "1 Kündigungsschreiben" : `${records.length} Kündigungsschreiben`;
        if (!records.length) {
            list.innerHTML = `<div class="agents-state">Keine Kündigungsschreiben gefunden.</div>`;
            return;
        }
        list.innerHTML = records.map(record => {
            const p = record.payload || {};
            const url = record.publicToken ? `/?terminationShare=${encodeURIComponent(record.publicToken)}` : "";
            return `<article class="agents-terminated-row">
                <div class="agents-terminated-main">
                    <div class="agents-agent-name">${escapeHtml(p.recipient || "Unbekannte Person")}</div>
                    <div class="agents-agent-rank">${escapeHtml(p.previousRank || "Kein Rang")} · ${escapeHtml(p.departmentUnit || "Keine Abteilung")}</div>
                    <div class="agents-organization-meta"><span>${escapeHtml(p.documentNumber || record.documentNumber || "Ohne Dokumentennummer")}</span><span>${escapeHtml(p.terminationType || "Kündigung / Austritt")}</span><span>${record.createdAt ? escapeHtml(new Date(record.createdAt).toLocaleString("de-DE")) : ""}</span></div>
                </div>
                <div class="agents-terminated-actions">
                    ${url ? `<a class="agents-file-button" href="${escapeHtml(url)}" target="_blank" rel="noopener">Dokument öffnen</a>` : `<span class="agents-terminated-legacy">Dokument erstellt · Link aus älterer Version nicht im Archiv verfügbar</span>`}
                    ${record.userId ? `<button type="button" class="agents-file-button" data-terminated-agent-id="${escapeHtml(record.userId)}">Personalakte</button>` : ""}
                </div>
            </article>`;
        }).join("");
        list.querySelectorAll("[data-terminated-agent-id]").forEach(button => {
            button.addEventListener("click", event => { event.stopPropagation(); openPersonnelFile(button.dataset.terminatedAgentId); });
        });
    }


    function updateAgentsCount() {

        const element =
            $("agentsPageCount");


        if (!element) {
            return;
        }


        const count = state.viewMode === "terminated" ? state.terminatedRecords.length : state.agents.length;


        element.textContent = state.viewMode==="active"?`${state.filteredAgents.length} / ${count} Beamte`:`${count} Kündigungsschreiben`;

    }


    /* =====================================================
       LIST RENDER
    ====================================================== */

    function renderAgentsList() {

        const list =
            $("agentsList");


        if (!list) {
            return;
        }


        if (
            !state.filteredAgents.length
        ) {

            list.innerHTML = `

                <div class="agents-state">

                    Keine Beamten gefunden.

                </div>

            `;

            return;

        }


        list.innerHTML =
            state.filteredAgents
                .map(
                    createAgentRow
                )
                .join("");


        list.onclick=event=>{const target=event.target.closest('[data-agent-id]');if(target&&list.contains(target))openPersonnelFile(target.dataset.agentId);};

    }


    function createAgentRow(
        agent
    ) {

        const id =
            String(
                getValue(
                    agent,
                    [
                        "id",
                        "ID"
                    ],
                    ""
                )
            );


        const name =
            String(
                getValue(
                    agent,
                    [
                        "name",
                        "Name"
                    ],
                    "Unbekannter Beamter"
                )
            );


        const username =
            String(
                getValue(
                    agent,
                    [
                        "username",
                        "Username"
                    ],
                    ""
                )
            );


        const rank =
            String(
                getValue(
                    agent,
                    [
                        "rankName",
                        "rank",
                        "Rank"
                    ],
                    "Kein Rang"
                )
            );


        const serviceNumber =
            String(
                getValue(
                    agent,
                    [
                        "serviceNumber",
                        "ServiceNumber"
                    ],
                    "—"
                )
            );


        const department =
            String(
                getValue(
                    agent,
                    [
                        "department",
                        "Department"
                    ],
                    "—"
                )
            );


        const unit =
            String(
                getValue(
                    agent,
                    [
                        "unit",
                        "Unit"
                    ],
                    ""
                )
            );


        const callSign =
            String(
                getValue(
                    agent,
                    [
                        "callSign",
                        "CallSign"
                    ],
                    ""
                )
            );


        const profileImage =
            String(
                getValue(
                    agent,
                    [
                        "profileImage",
                        "ProfileImage"
                    ],
                    ""
                )
            );


        const initial =
            escapeHtml(
                name
                    .trim()
                    .charAt(0)
                    .toUpperCase() ||
                "?"
            );


        const avatar =
            profileImage

                ? `

                    <img
                        class="agents-avatar" loading="lazy" decoding="async"
                        src="${escapeHtml(profileImage)}"
                        alt=""
                    >

                  `

                : `

                    <div
                        class="
                            agents-avatar
                            agents-avatar-placeholder
                        "
                    >
                        ${initial}
                    </div>

                  `;


        const meta =
            [];


        if (unit) {

            meta.push(
                escapeHtml(
                    unit
                )
            );

        }


        if (callSign) {

            meta.push(
                escapeHtml(
                    callSign
                )
            );

        }


        return `

            <div
                class="agents-list-row"
                data-agent-id="${escapeHtml(id)}"
            >

                <div class="agents-agent-cell">

                    ${avatar}

                    <div class="agents-agent-main">

                        <div class="agents-agent-name">
                            ${escapeHtml(name)}
                        </div>

                        <div class="agents-agent-meta">

                            <span class="agents-agent-rank">
                                ${escapeHtml(rank)}
                            </span>

                            ${
                                username
                                    ? `
                                        <span class="agents-agent-username">
                                            @${escapeHtml(username)}
                                        </span>
                                      `
                                    : ""
                            }

                        </div>

                    </div>

                </div>


                <div class="agents-service-number">
                    ${escapeHtml(serviceNumber)}
                </div>


                <div class="agents-organization">

                    <div class="agents-organization-main">
                        ${escapeHtml(
                            department ||
                            "—"
                        )}
                    </div>

                    ${
                        meta.length
                            ? `
                                <div class="agents-organization-meta">

                                    ${meta
                                        .map(
                                            item =>
                                                `<span>${item}</span>`
                                        )
                                        .join("")}

                                </div>
                              `
                            : ""
                    }

                </div>


                <div class="agents-file-button-wrap">

                    <button
                        type="button"
                        class="agents-file-button"
                        data-agent-id="${escapeHtml(id)}"
                    >
                        Öffnen
                    </button>

                </div>

            </div>

        `;

    }


    function renderAgentsError(
        message
    ) {

        const list =
            $("agentsList");


        if (!list) {
            return;
        }


        list.innerHTML = `

            <div class="agents-state">

                ${escapeHtml(
                    message
                )}

            </div>

        `;

    }


    /* =====================================================
       OPEN PERSONNEL FILE
    ====================================================== */

    function loadFileSection(section) {
        const agent=state.selectedAgent,epoch=fileEpoch;
        if(!agent||!ownModal())return Promise.resolve([]);
        if(sectionRequests.has(section))return sectionRequests.get(section);
        sectionErrors.delete(section);
        const promise=window.runServer("getPersonnelFileBundle",getAgentsSessionToken(),String(agent.id),{section}).then(bundle=>{
            if(epoch!==fileEpoch||!ownModal())return [];
            state[section]=Array.isArray(bundle[section])?bundle[section]:[];
            state[section+"Loaded"]=true;
            if(section==="history"){state.terminations=bundle.terminations||[];state.historyError="";}
            if(state.modalTab===section)renderPersonnelModal(true);
            return state[section];
        }).catch(error=>{
            if(epoch===fileEpoch&&ownModal()){sectionErrors.set(section,error.message||"Aktenbereich konnte nicht geladen werden.");showAgentError(sectionErrors.get(section));if(state.modalTab===section)renderPersonnelModal(true);}
            throw error;
        }).finally(()=>{if(sectionRequests.get(section)===promise)sectionRequests.delete(section);});
        sectionRequests.set(section,promise);return promise;
    }
    function loadPersonnelHistory(){return loadFileSection("history");}

    function openPersonnelFile(
        userIdOrAgent
    ) {

        const requestedId =
            userIdOrAgent && typeof userIdOrAgent === "object"
                ? getValue(userIdOrAgent, ["id", "ID", "userId", "user_id"], "")
                : userIdOrAgent;

        if (!canViewOfficers()) {

            showAgentError(
                "Du besitzt keine Berechtigung zum Einsehen der Personalakten."
            );

            return;

        }

        let agent =
            state.agents.find(
                item =>
                    String(
                        getValue(
                            item,
                            [
                                "id",
                                "ID",
                                "userId",
                                "user_id"
                            ],
                            ""
                        )
                    ) ===
                    String(requestedId)
            );

        // Gekündigte/inaktive Personen sind absichtlich nicht in der aktiven
        // Beamtenliste. Für diese Fälle nehmen wir den archivierten Datensatz
        // als leichten Platzhalter und laden die vollständige Personalakte
        // anschließend über das bestehende Bundle nach.
        if (!agent && state.viewMode === "terminated") {
            const termination = (state.terminatedRecords || []).find(
                record => String(record?.userId || "") === String(requestedId)
            );
            if (termination) {
                const payload = termination.payload || {};
                agent = {
                    id: String(termination.userId || requestedId),
                    userId: String(termination.userId || requestedId),
                    name: payload.recipient || "Unbekannte Person",
                    rank: payload.previousRank || "Kein Rang",
                    rankName: payload.previousRank || "Kein Rang",
                    department: payload.departmentUnit || "",
                    active: false,
                    approved: false,
                    personnelStatus: "Ausgeschieden"
                };
            }
        }

        if (!agent) {
            showAgentError(
                "Der ausgewählte Beamte konnte nicht gefunden werden."
            );
            return;
        }


        const epoch=++fileEpoch;sectionRequests=new Map();sectionErrors=new Map();
        state.selectedAgent = { ...agent };state.academyCache=new Map();
        state.bundleError="";state.historyError="";


        state.modalTab =
            "personal";


        state.bundleLoaded =
            false;


        state.bundleLoading =
            true;


        state.trainings =
            [];


        state.notes =
            [];

        state.sanctions = [];
        state.history = [];
        state.historyLoaded = false;
        state.sanctionsVisible = false;
        state.sanctionsLoaded = false;
        state.terminations = [];


        state.trainingsLoaded =
            false;


        state.notesLoaded =
            false;


        openAgentsModal();


        renderPersonnelModal(
            false
        );


        const token =
            getAgentsSessionToken();


        if (!token) {

            state.bundleLoading =
                false;

            showAgentError(
                "Keine aktive Sitzung."
            );

            return;

        }


        /*
         * Genau EIN Request.
         */

        CloudApi.run

            .withSuccessHandler(
                bundle => {

                    if (epoch!==fileEpoch || !ownModal()) return;
                    if (
                        !state.selectedAgent ||
                        String(
                            state.selectedAgent.id
                        ) !==
                        String(
                            requestedId
                        )
                    ) {

                        return;

                    }


                    bundle =
                        bundle &&
                        typeof bundle ===
                            "object"
                            ? bundle
                            : {};


                    state.selectedAgent = {

                        ...state.selectedAgent,

                        ...(
                            bundle.agent &&
                            typeof bundle.agent ===
                                "object"
                                ? bundle.agent
                                : {}
                        )

                    };


                    /*
                     * Vorhandenes Profilbild aus
                     * der Beamtenliste behalten.
                     */

                    if (
                        !state.selectedAgent.profileImage &&
                        agent.profileImage
                    ) {

                        state.selectedAgent.profileImage =
                            agent.profileImage;

                    }


                    state.rankOptions =
                        Array.isArray(
                            bundle.rankOptions
                        )
                            ? bundle.rankOptions
                            : [];


                    state.trainings =
                        Array.isArray(
                            bundle.trainings
                        )
                            ? bundle.trainings
                            : [];


                    state.notes =
                        Array.isArray(
                            bundle.notes
                        )
                            ? bundle.notes
                            : [];

                    state.sanctions = Array.isArray(bundle.sanctions) ? bundle.sanctions : [];
                    state.terminations = Array.isArray(bundle.terminations) ? bundle.terminations : [];
                    state.history = Array.isArray(bundle.history) ? bundle.history : [];
                    state.historyLoaded = Array.isArray(bundle.history);
                    state.sanctionsVisible = bundle.sanctionsVisible === true;
                    state.sanctionsLoaded = Array.isArray(bundle.sanctions);


                    state.trainingsLoaded = Array.isArray(bundle.trainings);


                    state.notesLoaded = Array.isArray(bundle.notes);


                    state.bundleLoaded =
                        true;


                    state.bundleLoading =
                        false;


                    renderPersonnelModal(
                        true
                    );

                }
            )

            .withFailureHandler(
                error => {
                    if(epoch!==fileEpoch||!ownModal())return;
                    state.bundleError=error?.message||"Die Personalakte konnte nicht geladen werden.";
                    state.bundleLoading = false;
                    console.error(
                        "LSPD MDT – Personalakten-Bundle:",
                        error
                    );


                    showAgentError(
                        error?.message ||
                        String(
                            error ||
                            ""
                        ) ||
                        "Die Personalakte konnte nicht geladen werden."
                    );


                    renderPersonnelModal(
                        true
                    );

                }
            )

            .getPersonnelFileBundle(
                token,
                requestedId,
                {section:"overview"}
            );

    }


    /* =====================================================
       MODAL
    ====================================================== */

    function openAgentsModal() {
        const manager = window.FIB_MDT_MODAL;
        if (!manager || typeof manager.open !== "function") { showAgentError("Das globale MDT-Modal ist nicht verfügbar."); return false; }
        manager.open({ title:"Personalakte", subtitle:"", body:"", modalClass:"agents", cancelText:"Schließen", cancelVisible:true, focus:false, onClose:()=>{fileEpoch++;state.selectedAgent=null;state.academyCache=null;state.bundleLoading=false;state.bundleLoaded=false;if(mounted()&&state.listDirty){state.listDirty=false;loadAgents();}} });
        return true;
    }

    function closePersonnelFile() {
        if (window.FIB_MDT_MODAL && typeof window.FIB_MDT_MODAL.close === "function") window.FIB_MDT_MODAL.close();
        state.selectedAgent=null; state.bundleLoading=false; state.bundleLoaded=false;
    }


    /* =====================================================
       MODAL RENDER
    ====================================================== */

    function canViewAcademyPass82(){return canManageBadges74()||(typeof hasPermission==='function'&&hasPermission('academy.view')&&(hasPermission('academy.manage')||String(state.selectedAgent?.id||'')===String(typeof currentUser!=='undefined'?currentUser?.id||'':'')));}
    function canManageBadges74(){return typeof isMaster!=="undefined" && isMaster===true;}

    async function loadBadgePanel74(panel, uid){
        if(!panel || !canManageBadges74())return;
        const token=getAgentsSessionToken();
        const current=()=>panel.isConnected&&ownModal()&&state.modalTab==="badge74"&&String(state.selectedAgent?.id||state.selectedAgent?.userId||"")===uid;
        const e=escapeHtml;
        const date=value=>value?new Date(value).toLocaleString("de-AT",{timeZone:"Europe/Vienna",dateStyle:"medium",timeStyle:"short"}):"—";
        let d;
        try{d=await window.runServer("getPersonnelBadgeData",token,uid);}catch(error){if(current()){panel.textContent=error.message||"Dienstnummern konnten nicht geladen werden.";showAgentError(panel.textContent);}return;}
        if(!current())return;
        const r=Array.isArray(d.range)?d.range:null;
        const fmt=n=>String(n).padStart(r?.[2]||3,"0");
        const oldIssue=(d.history||[]).find(x=>x.new_number===d.number);
        const enabled=!!(r&&d.active);
        panel.innerHTML=`<div class="agents-section-card" style="padding:16px;display:grid;gap:12px">
          <div class="agents-section-title">Dienstnummer vergeben</div>
          <div class="agents-form-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px">
            <div class="agents-form-group"><label class="agents-form-label">Gespeicherter Dienstgrad</label><input class="agents-form-input" value="${e(d.rankName)}" readonly></div>
            <div class="agents-form-group"><label class="agents-form-label">Nummernkreis</label><input class="agents-form-input" value="${r?e(fmt(r[0])+" – "+fmt(r[1])):"Nicht definiert"}" readonly></div>
            <div class="agents-form-group"><label class="agents-form-label">Aktuelle Dienstnummer</label><input class="agents-form-input" value="${e(d.number||"—")}" readonly></div>
            <div class="agents-form-group"><label class="agents-form-label" for="badgePlayer74">Grand-RP-Spieler-ID</label><input id="badgePlayer74" class="agents-form-input" type="text" inputmode="numeric" maxlength="15" value="${e(d.playerId)}" placeholder="Spieler-ID" ${d.playerId?"readonly":""}><button id="badgeEditPlayer74" type="button" class="agents-small-button" style="margin-top:5px">${d.playerId?"Spieler-ID korrigieren":"Spieler-ID separat speichern"}</button></div>
            ${d.number?`<div class="agents-form-group"><label class="agents-form-label">Bisherige Dienstnummer gültig seit</label>${oldIssue?`<input class="agents-form-input" value="${e(date(oldIssue.issued_at))}" readonly>`:`<input id="badgeOldDate74" class="agents-form-input" type="date"><small>Nur nachtragen, wenn das Datum bekannt ist.</small>`}</div>`:""}
            <div class="agents-form-group"><label class="agents-form-label" for="badgeRequested74">Wunschdienstnummer (optional)</label><input id="badgeRequested74" class="agents-form-input" type="text" inputmode="numeric" maxlength="5" placeholder="Leer = zufällige freie Nummer" ${enabled?"":"disabled"}></div>
          </div>
          <p style="margin:0;color:var(--l89-fg-b4c1d0,#526579);font-size:13px;">${enabled?"Die Nummer wird verbindlich gespeichert. Der aktuelle Dienstgrad und bereits belegte Nummern werden serverseitig geprüft. Rangänderungen bitte vorher in den Personalien speichern.":"Für diesen Dienstgrad oder Benutzer ist keine Vergabe möglich."}</p>
          <div class="agents-inline-actions"><button id="badgeIssue74" type="button" class="agents-small-button primary" ${enabled?"":"disabled"}>Dienstnummer verbindlich vergeben</button></div>
          <div id="badgeMessage74" role="status" aria-live="polite" style="white-space:pre-wrap"></div>
        </div><div class="agents-section-card" style="padding:16px;margin-top:12px;display:grid;gap:10px"><div class="agents-section-title">Discord-Vorlage & Vergabehistorie</div>
          ${(d.history||[]).length?`<label class="agents-form-label" for="badgeHistory74">Vergabe auswählen (letzte 100)</label><select class="agents-form-select fib-modal-select" id="badgeHistory74">${d.history.map(x=>`<option value="${e(x.id)}">${e(x.new_number)} · ${e(x.rank_name)} · ${e(date(x.issued_at))}</option>`).join("")}</select><textarea id="badgeDiscord74" class="agents-form-textarea" readonly rows="8" style="min-height:180px;white-space:pre-wrap;font-family:monospace">${e(d.history[0].discord_text)}</textarea><div class="agents-inline-actions"><button type="button" id="badgeCopy74" class="agents-small-button primary">Discord-Nachricht kopieren</button><span id="badgeCopyStatus74" role="status" aria-live="polite"></span></div>`:"<p>Noch keine dokumentierte Vergabe. Nach der ersten Vergabe erscheint hier die Discord-Vorlage.</p>"}
        </div>`;
        const q=id=>panel.querySelector("#"+id), msg=(value,err=false)=>{const el=q("badgeMessage74");if(el){el.textContent=value;el.style.color=err?"#a32929":"#246044";}if(err)showAgentError(value);};
        let busy=false;
        function setBusy(v){busy=v;for(const b of panel.querySelectorAll("button,input,select"))if(b.id!=="badgeCopy74"&&b.id!=="badgeHistory74"){if(v){b.dataset.badgeWasDisabled=String(b.disabled);b.disabled=true;}else if(b.dataset.badgeWasDisabled!==undefined){b.disabled=b.dataset.badgeWasDisabled==="true";delete b.dataset.badgeWasDisabled;}}}
        const player=q("badgePlayer74");
        q("badgeEditPlayer74").onclick=async()=>{
            if(busy)return;
            if(player.readOnly){player.readOnly=false;player.focus();q("badgeEditPlayer74").textContent="Spieler-ID speichern";return;}
            const playerId=player.value.trim();if(!/^[0-9]{1,15}$/.test(playerId)||!/[1-9]/.test(playerId)){msg("Bitte eine gültige Spieler-ID angeben.",true);return;}
            setBusy(true);try{const result=await window.runServer("savePersonnelPlayerId",token,uid,{playerId,expectedPlayerId:d.playerId});if(!result?.success)throw Error("Speicherung fehlgeschlagen.");if(current()){showAgentSuccess("Spieler-ID gespeichert.");await loadBadgePanel74(panel,uid);}}catch(error){if(current())msg(error.message,true);}finally{if(current())setBusy(false);}
        };
        q("badgeIssue74").onclick=async()=>{
            if(busy||!enabled)return;
            const playerId=player.value.trim();const requestedNumber=q("badgeRequested74")?.value.trim()||"";
            if(!/^[0-9]{1,15}$/.test(playerId)||!/[1-9]/.test(playerId)){msg("Bitte zuerst die Spieler-ID eintragen.",true);return;}
            if(d.playerId&&playerId!==d.playerId){msg("Bitte die geänderte Spieler-ID zuerst speichern.",true);return;}
            if(requestedNumber&&!/^[0-9]{1,5}$/.test(requestedNumber)){msg("Ungültige Wunschdienstnummer.",true);return;}
            if(!window.confirm("Neue Dienstnummer für "+d.rankName+" verbindlich vergeben?"+(d.number?" Die bisherige Dienstnummer "+d.number+" wird ersetzt.":"")))return;
            const oldIssuedOn=q("badgeOldDate74")?.value||null;
            setBusy(true);msg("Dienstnummer wird vergeben …");
            try{const result=await window.runServer("issuePersonnelBadge",token,uid,{playerId,expectedRank:d.rankId,expectedNumber:d.number,oldIssuedOn,requestedNumber});if(!result?.success||!result.issue?.new_number)throw Error("Vergabe konnte nicht bestätigt werden. Bitte aktualisieren.");if(!current())return;
                state.selectedAgent.serviceNumber=result.issue.new_number;const member=state.agents.find(a=>String(a.id)===uid);if(member)member.serviceNumber=result.issue.new_number;state.listDirty=true;
                renderPersonnelModal(true);showAgentSuccess("Dienstnummer "+result.issue.new_number+" vergeben. Die Discord-Vorlage ist jetzt verfügbar.");
            }catch(error){if(current())msg(error.message||"Vergabe fehlgeschlagen.",true);}finally{if(current())setBusy(false);}
        };
        if(q("badgeHistory74")){q("badgeHistory74").onchange=()=>{const item=d.history.find(x=>String(x.id)===q("badgeHistory74").value);q("badgeDiscord74").value=item?.discord_text||"";q("badgeCopyStatus74").textContent="";};}
        if(q("badgeCopy74"))q("badgeCopy74").onclick=async()=>{const area=q("badgeDiscord74");try{await navigator.clipboard.writeText(area.value);q("badgeCopyStatus74").textContent="Kopiert.";}catch(_){area.focus();area.select();q("badgeCopyStatus74").textContent="Bitte Strg + C drücken.";}};
        window.FIB_MDT_SELECTS?.refresh(panel);
    }

    function renderPersonnelModal(
        loaded
    ) {

        const agent =
            state.selectedAgent;


        if (!agent || !ownModal()) return;

        const name =
            String(
                getValue(
                    agent,
                    [
                        "name",
                        "Name"
                    ],
                    "Personalakte"
                )
            );


        const rank =
            String(
                getValue(
                    agent,
                    [
                        "rankName",
                        "rank",
                        "Rank"
                    ],
                    "Kein Rang"
                )
            );


        const title =
            $("fibGlobalModalTitle");


        const description =
            $("fibGlobalModalSubtitle");


        const body =
            $("fibGlobalModalBody");


        if (
            !title ||
            !description ||
            !body
        ) {
            return;
        }


        window.FIB_MDT_MODAL.setFooterButtons([]);
        title.textContent =
            name;


        description.textContent =
            `Personalakte · ${rank}`;


        const overviewHTML=()=>`<div class="agents-file-overview"><div><span class="agents-overview-kicker">PERSONALAKTE</span><strong>${escapeHtml(name)}</strong><span>${escapeHtml(rank)}</span></div><div><span>Dienstnummer</span><strong>${escapeHtml(agent.serviceNumber||"—")}</strong></div><div><span>Callsign</span><strong>${escapeHtml(agent.callSign||"—")}</strong></div><div><span>Abteilung</span><strong>${escapeHtml(agent.department||"—")}</strong></div></div>`;
        const section=state.modalTab;
        const lazy=["trainings","notes","sanctions","history"].includes(section);
        if (state.bundleError && !state.bundleLoaded) {
            body.innerHTML=`<div class="agents-form"><div class="agents-section-card"><p>${escapeHtml(state.bundleError)}</p><button class="agents-system-button" id="agents-retry-file">Erneut versuchen</button></div></div>`;
            body.querySelector("#agents-retry-file").onclick=()=>openPersonnelFile(agent);return;
        }
        if (!loaded && state.bundleLoading) {
            body.innerHTML = overviewHTML()+`<div class="agents-form" role="status"><div class="agents-personnel-loading-strip">Personalien werden geladen …</div></div>`;
            bindPersonnelTabEvents();
            return;
        }

        window.FIB_MDT_SELECTS?.close?.();
        const savedScroll=body.dataset.activePersonnelTab===section?(body.querySelector(".agents-file-pane88")?.scrollTop||0):0;
        body.dataset.activePersonnelTab=section;
        if(lazy&&!state[section+"Loaded"]){
            const error=sectionErrors.get(section);
            body.innerHTML=renderTabs(section)+`<div class="agents-form"><div class="agents-section-card" role="status">${error?escapeHtml(error)+' <button type="button" class="agents-small-button" id="retryPersonnelSection">Erneut versuchen</button>':'Aktenbereich wird geladen …'}</div></div>`;
            if(error)body.querySelector('#retryPersonnelSection').onclick=()=>{sectionErrors.delete(section);renderPersonnelModal(true);};
            else loadFileSection(section).catch(()=>{});
        }
        else if (
            state.modalTab ===
            "department"
        ) {

            body.innerHTML =
                renderDepartmentTab();

        }
        else if (
            state.modalTab ===
            "trainings"
        ) {

            body.innerHTML = renderTrainingsTab();
            const el=body.querySelector("#agentAcademy87");if(el)window.LSPDRankPassports87?.mount(el,{uid:String(agent.id||agent.userId||""),token:getAgentsSessionToken(),cache:state.academyCache});

        }
        else if (
            state.modalTab ===
            "notes"
        ) {

            body.innerHTML =
                renderNotesTab();

        }
        else if (state.modalTab === "sanctions" && state.sanctionsVisible) {
            body.innerHTML = renderSanctionsTab();
        }
        else if (state.modalTab === "duty64" && canViewSelectedDuty64()) {
            body.innerHTML=renderTabs("duty64")+'<div class="agents-form"><div class="agents-section"><div class="agents-section-title">Dienstzeiten</div><div id="agentDuty64">Dienstzeiten werden geladen …</div></div></div>';
            const el=body.querySelector('#agentDuty64'),uid=String(agent.id||agent.userId||'');
            window.runServer('getDutyHistory',sessionStorage.getItem('fib_mdt_session')||'',{userId:uid}).then(d=>{if(!el.isConnected)return;const hours=s=>{const m=Math.floor(Math.max(0,Number(s)||0)/60);return Math.floor(m/60)+' h '+m%60+' min';};el.innerHTML='<p><strong>Diese Woche:</strong> '+hours(d.totals.weekSeconds)+' · <strong>Dieser Monat:</strong> '+hours(d.totals.monthSeconds)+'</p><p>Letzte '+d.items.length+' Dienste</p>'+d.items.map(r=>'<p>'+escapeHtml(new Date(r.started_at).toLocaleString('de-AT'))+' – '+(r.ended_at?escapeHtml(new Date(r.ended_at).toLocaleString('de-AT')):'Im Dienst')+(r.estimated_start?' (ab Migration)':'')+'</p>').join('');}).catch(e=>{if(el.isConnected){el.textContent=e.message||'Dienstzeiten nicht verfügbar.';showAgentError(el.textContent);}});
        }
        else if (state.modalTab === "assistant81" && canManageBadges74()) {
            body.innerHTML=renderTabs("assistant81")+'<div class="agents-form" id="personnelAssistant81"></div>';
            const panel=body.querySelector('#personnelAssistant81');
            window.LSPDPersonnelAssistant81?.mount(panel,{uid:String(agent.id||agent.userId),token:getAgentsSessionToken(),onTerminate:canTerminateSelectedAgent()?()=>{state.modalTab="termination";renderPersonnelModal(true);}:null,onSaved:r=>{
                Object.assign(state.selectedAgent,{rank:r.rank,rankName:r.rank,rankId:r.rankId,rankLevel:r.rankLevel,serviceNumber:r.number,callSign:r.callSign,department:r.department,unit:r.unit,divisionAssignment:r.primaryDivision,primaryDivision:r.rootDivision||""});
                state.listDirty=true;state.historyLoaded=false;
                const overview=body.querySelector('.agents-file-overview');if(overview){const fields=overview.querySelectorAll('div');if(fields[0])fields[0].lastElementChild.textContent=r.rank;if(fields[1])fields[1].lastElementChild.textContent=r.number||'—';if(fields[2])fields[2].lastElementChild.textContent=r.callSign;if(fields[3])fields[3].lastElementChild.textContent=r.department;}
                const subtitle=$("fibGlobalModalSubtitle");if(subtitle)subtitle.textContent='Personalakte · '+r.rank;
            }});
        }
        else if (state.modalTab === "badge74" && canManageBadges74()) {
            body.innerHTML=renderTabs("badge74")+'<div class="agents-form" id="badgePanel74">Dienstnummern werden geladen …</div>';
            loadBadgePanel74(body.querySelector("#badgePanel74"),String(agent.id||agent.userId||""));
        }
        else if (state.modalTab === "history") {
            body.innerHTML = renderHistoryTab();
        }
        else if (state.modalTab === "termination" && canTerminateSelectedAgent()) {
            body.innerHTML = renderTerminationTab();
        }
        else {

            body.innerHTML =
                renderPersonalTab(
                    loaded
                );

        }


        body.insertAdjacentHTML("afterbegin",overviewHTML());
        const tabs=body.querySelector('.agents-personnel-tabs');
        if(tabs){const layout=document.createElement('div');layout.className='agents-file-layout88';const pane=document.createElement('div');pane.className='agents-file-pane88';const rest=[...body.children].filter(x=>x!==tabs&&!x.classList.contains('agents-file-overview'));layout.append(tabs,pane);pane.append(...rest);body.append(layout);}
        if(body.querySelector(".agents-file-pane88"))body.querySelector(".agents-file-pane88").scrollTop=savedScroll;
        bindPersonnelTabEvents();
        if(section==="personal")populateRankSelect();
        window.FIB_MDT_SELECTS?.refresh?.(body);

        if(section==="personal")bindPersonalForm();
        if(section==="trainings")bindTrainingForm();
        if(section==="department")bindDepartmentWorkspace();
        if(section==="notes")bindNoteForm();
        if(section==="termination")bindTerminationForm();
        // Keep the existing save action visible in the global modal footer, even on long forms.
        const saveButton=body.querySelector('#agentSavePersonalButton, #agentDepartmentWorkspaceSave');
        const footer=$("fibGlobalModalFooter");
        if(saveButton&&footer){saveButton.className="fib-modal-button primary";saveButton.dataset.fibModalCustom="true";footer.insertBefore(saveButton,$("fibGlobalModalSave"));}

    }


    function renderTabs(
        activeTab
    ) {

        return `

            <div class="agents-personnel-tabs">

                <button
                    type="button"
                    class="
                        agents-personnel-tab
                        ${
                            activeTab ===
                            "personal"
                                ? "active"
                                : ""
                        }
                    "
                    data-personnel-tab="personal"
                >
                    Personalien
                </button>


                <button
                    type="button"
                    class="
                        agents-personnel-tab
                        ${
                            activeTab ===
                            "department"
                                ? "active"
                                : ""
                        }
                    "
                    data-personnel-tab="department"
                >
                    Abteilung
                </button>


                <button
                    type="button"
                    class="
                        agents-personnel-tab
                        ${
                            activeTab ===
                            "trainings"
                                ? "active"
                                : ""
                        }
                    "
                    data-personnel-tab="trainings"
                >
                    Ausbildung & Schulungen
                </button>


                <button
                    type="button"
                    class="
                        agents-personnel-tab
                        ${
                            activeTab ===
                            "notes"
                                ? "active"
                                : ""
                        }
                    "
                    data-personnel-tab="notes"
                >
                    Vermerke
                </button>

                ${state.sanctionsVisible ? `<button type="button" class="agents-personnel-tab ${activeTab === "sanctions" ? "active" : ""}" data-personnel-tab="sanctions">Verhängte Sanktionen</button>` : ""}

                <button type="button" class="agents-personnel-tab ${activeTab === "history" ? "active" : ""}" data-personnel-tab="history">Historie</button>

                ${canManageBadges74() && state.selectedAgent?.active!==false && String(state.selectedAgent?.id||'')!==String(typeof currentUser!=="undefined"?currentUser?.id||'':'')?`<button type="button" class="agents-personnel-tab ${activeTab === "assistant81" ? "active" : ""}" data-personnel-tab="assistant81">Personalassistent</button>`:""}
                ${canManageBadges74()?`<button type="button" class="agents-personnel-tab ${activeTab === "badge74" ? "active" : ""}" data-personnel-tab="badge74">Dienstnummern</button>`:""}
                ${canViewSelectedDuty64() ? `<button type="button" class="agents-personnel-tab ${activeTab === "duty64" ? "active" : ""}" data-personnel-tab="duty64">Dienstzeiten</button>` : ""}
                ${canTerminateSelectedAgent() ? `<button type="button" class="agents-personnel-tab ${activeTab === "termination" ? "active" : ""}" data-personnel-tab="termination">Kündigung / Austritt</button>` : ""}

            </div>

        `;

    }


    function bindPersonnelTabEvents() {
        const body=$("fibGlobalModalBody");if(!body)return;
        body.querySelectorAll("[data-personnel-tab]").forEach(button=>button.onclick=event=>{
            if(!ownModal()||state.bundleLoading)return;event.preventDefault();
            const tab=button.dataset.personnelTab||"personal";if(tab===state.modalTab)return;
            state.modalTab=tab;renderPersonnelModal(true);
        });
    }


    /* =====================================================
       PERSONAL TAB
    ====================================================== */

    function renderPersonalTab(
        loaded
    ) {

        const agent =
            state.selectedAgent;


        const serviceNumber =
            String(
                getValue(
                    agent,
                    [
                        "serviceNumber",
                        "ServiceNumber"
                    ],
                    ""
                )
            );


        const phone =
            String(
                getValue(
                    agent,
                    [
                        "phone",
                        "Phone"
                    ],
                    ""
                )
            );


        const callSign =
            String(
                getValue(
                    agent,
                    [
                        "callSign",
                        "CallSign"
                    ],
                    ""
                )
            );


        const department =
            String(
                getValue(
                    agent,
                    [
                        "department",
                        "Department"
                    ],
                    ""
                )
            );


        const unit =
            String(
                getValue(
                    agent,
                    [
                        "unit",
                        "Unit"
                    ],
                    ""
                )
            );


        const email =
            String(
                getValue(
                    agent,
                    [
                        "email",
                        "Email"
                    ],
                    ""
                )
            );


        const address =
            String(
                getValue(
                    agent,
                    [
                        "address",
                        "Address"
                    ],
                    ""
                )
            );


        const entryDate =
            getValue(
                agent,
                [
                    "entryDate",
                    "EntryDate"
                ],
                ""
            );


        const personnelStatus =
            String(
                getValue(
                    agent,
                    [
                        "personnelStatus",
                        "PersonnelStatus"
                    ],
                    ""
                )
            );


        const note =
            String(
                getValue(
                    agent,
                    [
                        "personnelNote",
                        "note",
                        "Note"
                    ],
                    ""
                )
            );


        const username =
            String(
                getValue(
                    agent,
                    [
                        "username",
                        "Username"
                    ],
                    ""
                )
            );


        const rankId =
            String(
                getValue(
                    agent,
                    [
                        "rankId",
                        "RankId"
                    ],
                    ""
                )
            );


        const rankName =
            String(
                getValue(
                    agent,
                    [
                        "rankName",
                        "rank",
                        "Rank"
                    ],
                    "Kein Rang"
                )
            );


        const dateValue =
            entryDate
                ? toDateInputValue(
                    entryDate
                  )
                : "";


        const rankLabel =
            getCurrentRankLabel(
                rankId,
                rankName
            );

        const editDisabled =
            canEditOfficers()
                ? ""
                : " disabled";


        return `

            ${renderTabs("personal")}


            ${
                state.bundleLoading &&
                !state.bundleLoaded
                    ? `
                        <div class="agents-personnel-loading-strip">

                            <div class="agents-loading-spinner"></div>

                            Personalakte wird geladen...

                        </div>
                      `
                    : ""
            }


            <div class="agents-form">

                <div class="agents-section">

                    <div class="agents-section-title">
                        Stammdaten
                    </div>


                    <div class="agents-form-grid">

                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Name
                            </label>

                            <input
                                id="agentPersonalName"
                                class="agents-form-input"
                                type="text"
                                value="${escapeHtml(
                                    getValue(
                                        agent,
                                        [
                                            "name",
                                            "Name"
                                        ],
                                        ""
                                    )
                                )}"
                                disabled
                            >

                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Benutzername
                            </label>

                            <input
                                id="agentPersonalUsername"
                                class="agents-form-input"
                                type="text"
                                value="${escapeHtml(username)}"
                                disabled
                            >

                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Dienstnummer
                            </label>

                            <input
                                id="agentServiceNumber"
                                class="agents-form-input" readonly
                                type="text"
                                value="${escapeHtml(serviceNumber)}"
                            >

                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Telefonnummer
                            </label>

                            <input
                                id="agentPhone"
                                class="agents-form-input"${editDisabled}
                                type="text"
                                value="${escapeHtml(phone)}"
                            >

                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Funkrufname
                            </label>

                            <input
                                id="agentCallSign"
                                class="agents-form-input"${editDisabled}
                                type="text"
                                value="${escapeHtml(callSign)}"
                            >

                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Rang
                            </label>


                            <select
                                id="agentRankNativeSelect"
                                class="agents-form-select fib-modal-select"${editDisabled}
                            >
                                <option value="">Rang auswählen...</option>
                            </select>


                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Abteilung
                            </label>

                            <select
                                id="agentDepartment"
                                class="agents-form-select fib-modal-select"${editDisabled}
                            >
                                <option value="">Keine Abteilung</option>
                                ${DEPARTMENTS.map(item => `<option value="${escapeHtml(item)}" ${String(department)===String(item)?"selected":""}>${escapeHtml(item)}</option>`).join("")}
                            </select>

                        </div>


                        <div class="agents-form-group">
                            <label class="agents-form-label" for="agentPrimaryDivision">Zusätzliche Division</label>
                            <select id="agentPrimaryDivision" class="agents-form-select fib-modal-select"${editDisabled}>
                              <option value="">Keine / automatisch bei eindeutiger Zuordnung</option>
                              ${["Central Division","Northern Division","Internal Affairs Division","Central Division – Patrol Division","Northern Division – Patrol Division","Central Division – Investigative Division","Northern Division – Investigative Division","Metropolitan Division","Support Division"].map(item=>`<option value="${escapeHtml(item)}" ${String(agent.divisionAssignment??agent.primaryDivision??"")===item?"selected":""}>${escapeHtml(item)}</option>`).join("")}
                            </select>
                            <div class="agents-form-hint">Frei wählbar, auch identisch mit der Abteilung. Bei Patrol und Investigative Central oder Northern angeben. Die eigentliche Abteilung hat bei Zugriffsrechten Vorrang.</div>
                        </div>

                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Einheit
                            </label>

                            <input
                                id="agentUnit"
                                class="agents-form-input"${editDisabled}
                                type="text"
                                value="${escapeHtml(unit)}"
                            >

                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Eintrittsdatum
                            </label>

                            <input
                                id="agentEntryDate"
                                class="agents-form-input"${editDisabled}
                                type="date"
                                value="${escapeHtml(dateValue)}"
                            >

                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                Dienststatus
                            </label>

                            <input
                                id="agentPersonnelStatus"
                                class="agents-form-input"${editDisabled}
                                type="text"
                                value="${escapeHtml(personnelStatus)}"
                            >

                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                E-Mail
                            </label>

                            <input
                                id="agentEmail"
                                class="agents-form-input"${editDisabled}
                                type="email"
                                value="${escapeHtml(email)}"
                            >

                        </div>


                        <div class="agents-form-group">

                            <label class="agents-form-label">
                                User-ID
                            </label>

                            <input
                                id="agentUserId"
                                class="agents-form-input"
                                type="text"
                                value="${escapeHtml(
                                    getValue(
                                        agent,
                                        [
                                            "id",
                                            "ID"
                                        ],
                                        ""
                                    )
                                )}"
                                disabled
                            >

                        </div>


                        <div class="agents-form-group full">

                            <label class="agents-form-label">
                                Anschrift
                            </label>

                            <input
                                id="agentAddress"
                                class="agents-form-input"${editDisabled}
                                type="text"
                                value="${escapeHtml(address)}"
                            >

                        </div>


                        <div class="agents-form-group full">

                            <label class="agents-form-label">
                                Personalvermerk
                            </label>

                            <textarea
                                id="agentPersonnelNote"
                                class="agents-form-textarea"${editDisabled}
                                placeholder="Optionaler Personalvermerk..."
                            >${escapeHtml(note)}</textarea>

                        </div>

                    </div>

                </div>


                <div class="agents-inline-actions">

                    ${
                        canEditOfficers()
                            ? `
                                <button
                                    type="button"
                                    id="agentSavePersonalButton"
                                    class="agents-small-button primary"
                                >
                                    Personalakte speichern
                                </button>
                              `
                            : `
                                <span class="agents-status">
                                    Nur-Lesezugriff
                                </span>
                              `
                    }

                </div>

            </div>

        `;

    }


    /* =====================================================
       RANK
    ====================================================== */

    function getCurrentRankLabel(rankId, fallback) {
        const found=(state.rankOptions||[]).find(rank=>String(getValue(rank,["id","ID"],""))===String(rankId));
        return found?String(getValue(found,["name","Name"],fallback)):(fallback||"Kein Rang");
    }

    function populateRankSelect() {
        const select=$("agentRankNativeSelect"); if(!select)return;
        const currentRankId=String(getValue(state.selectedAgent,["rankId","RankId"],""));
        const sorted=[...(state.rankOptions||[])].sort((a,b)=>{const level=getRankLevel(b)-getRankLevel(a);if(level!==0)return level;return String(getValue(a,["name","Name"],"")).localeCompare(String(getValue(b,["name","Name"],"")),"de-DE",{sensitivity:"base"});});
        select.innerHTML=`<option value="">Rang auswählen...</option>`+sorted.map(rank=>{const id=String(getValue(rank,["id","ID"],""));const name=String(getValue(rank,["name","Name"],id));return `<option value="${escapeHtml(id)}" ${id===currentRankId?"selected":""}>${escapeHtml(name)}</option>`;}).join("");
        // The selected rank remains a draft until the profile write succeeds.
    }


    /* =====================================================
       PERSONAL SAVE
    ====================================================== */

    function bindPersonalForm() {

        const button =
            $("agentSavePersonalButton");


        if (!button) {
            return;
        }


        button.onclick =
            function() {

                savePersonnelProfile();

            };

    }


    function savePersonnelProfile() {

        if (!canEditOfficers()) {

            showAgentError(
                "Du besitzt keine Berechtigung zum Bearbeiten von Beamten."
            );

            return;

        }

        const agent =
            state.selectedAgent;


        if (!agent) {
            return;
        }


        const token =
            getAgentsSessionToken();


        const userId =
            String(
                getValue(
                    agent,
                    [
                        "id",
                        "ID"
                    ],
                    ""
                )
            );


        if (!token) {

            showAgentError(
                "Keine aktive Sitzung."
            );

            return;

        }


        const data = {

            serviceNumber:
                $("agentServiceNumber")
                    ?.value
                    ?.trim() ||
                "",

            phone:
                $("agentPhone")
                    ?.value
                    ?.trim() ||
                "",

            callSign:
                $("agentCallSign")
                    ?.value
                    ?.trim() ||
                "",

            department:
                $("agentDepartment")
                    ?.value
                    ?.trim() ||
                "",

            primaryDivision: $("agentPrimaryDivision")?.value || "",
            unit:
                $("agentUnit")
                    ?.value
                    ?.trim() ||
                "",

            email:
                $("agentEmail")
                    ?.value
                    ?.trim() ||
                "",

            address:
                $("agentAddress")
                    ?.value
                    ?.trim() ||
                "",

            entryDate:
                $("agentEntryDate")
                    ?.value ||
                "",

            personnelStatus:
                $("agentPersonnelStatus")
                    ?.value
                    ?.trim() ||
                "",

            note:
                $("agentPersonnelNote")
                    ?.value
                    ?.trim() ||
                "",

            rankId:
                $("agentRankNativeSelect")
                    ?.value ||
                getValue(
                    agent,
                    [
                        "rankId",
                        "RankId"
                    ],
                    ""
                )

        };


        const button =
            $("agentSavePersonalButton");


        if (button) {

            button.disabled =
                true;


            button.textContent =
                "Wird gespeichert...";

        }


        const saveEpoch=fileEpoch;
        CloudApi.run

            .withSuccessHandler(
                result => {
                    if(saveEpoch!==fileEpoch||!ownModal())return;

                    state.selectedAgent = {...state.selectedAgent,...data,...(result?.personnel||{}),personnelNote:data.note};


                    const selectedRank =
                        state.rankOptions.find(
                            rank =>
                                String(
                                    getValue(
                                        rank,
                                        [
                                            "id",
                                            "ID"
                                        ],
                                        ""
                                    )
                                ) ===
                                String(
                                    data.rankId
                                )
                        );


                    if (
                        selectedRank
                    ) {

                        state.selectedAgent.rankId =
                            data.rankId;


                        state.selectedAgent.rankName =
                            getValue(
                                selectedRank,
                                [
                                    "name",
                                    "Name"
                                ],
                                "Kein Rang"
                            );


                        state.selectedAgent.rank =
                            state.selectedAgent.rankName;
                        state.selectedAgent.rankLevel=getRankLevel(selectedRank);
                    }


                    const index =
                        state.agents.findIndex(
                            item =>
                                String(
                                    getValue(
                                        item,
                                        [
                                            "id",
                                            "ID"
                                        ],
                                        ""
                                    )
                                ) ===
                                userId
                        );


                    if (
                        index !==
                        -1
                    ) {

                        state.agents[index] = {

                            ...state.agents[index],

                            ...state.selectedAgent

                        };

                    }


                    sortAgentsByRank();
                    filterAgents(
                        $("agentsSearchInput")
                            ?.value ||
                        ""
                    );


                    if (button) {

                        button.disabled =
                            false;


                        button.textContent =
                            "Personalakte speichern";

                    }


                    renderPersonnelModal(true);
                    state.historyLoaded=false;sectionErrors.delete("history");if(state.modalTab==="history")loadPersonnelHistory().catch(()=>{});
                    showAgentSuccess(
                        "Die Personalakte wurde erfolgreich gespeichert."
                    );

                }
            )

            .withFailureHandler(
                error => {

                    if (button) {

                        button.disabled =
                            false;


                        button.textContent =
                            "Personalakte speichern";

                    }


                    showAgentError(
                        error?.message ||
                        String(
                            error ||
                            ""
                        ) ||
                        "Die Personalakte konnte nicht gespeichert werden."
                    );

                }
            )

            .savePersonnelProfile(
                token,
                userId,
                data
            );

    }


    /* =====================================================
       DEPARTMENT WORKSPACE
    ====================================================== */

    function renderDepartmentTab() {
        const agent = state.selectedAgent || {};
        const currentDepartment = String(getValue(agent, ["department", "Department"], "") || "");
        const members = (Array.isArray(state.agents) ? state.agents : [])
            .filter(item => String(getValue(item, ["department", "Department"], "") || "") === currentDepartment && String(item.primaryDivision||"")===String(agent.primaryDivision||""))
            .sort((a,b) => String(a.name||"").localeCompare(String(b.name||""), "de"));
        const departments = DEPARTMENTS.map(item => `<option value="${escapeHtml(item)}" ${currentDepartment===item?"selected":""}>${escapeHtml(item)}</option>`).join("");
        return `${renderTabs("department")}
        <div class="agents-form">
          <div class="agents-section">
            <div class="agents-section-title">Abteilungszuordnung</div>
            <div class="agents-section-card agents-department-workspace">
              <div class="agents-form-group">
                <label class="agents-form-label">Abteilung</label>
                <select id="agentDepartmentWorkspace" class="agents-form-select fib-modal-select" ${canEditOfficers()?"":"disabled"}>
                  <option value="">Keine Abteilung</option>${departments}
                </select>
              </div>
              <div class="agents-form-group"><label class="agents-form-label" for="agentPrimaryDivisionWorkspace">Zusätzliche Division</label><select id="agentPrimaryDivisionWorkspace" class="agents-form-select fib-modal-select" ${canEditOfficers()?"":"disabled"}><option value="">Keine / automatisch</option>${["Central Division","Northern Division","Internal Affairs Division","Central Division – Patrol Division","Northern Division – Patrol Division","Central Division – Investigative Division","Northern Division – Investigative Division","Metropolitan Division","Support Division"].map(item=>`<option value="${escapeHtml(item)}" ${String(agent.divisionAssignment??agent.primaryDivision??"")===item?"selected":""}>${escapeHtml(item)}</option>`).join("")}</select><div class="agents-form-hint">Frei wählbar, auch identisch mit der Abteilung. Für Patrol und Investigative bleibt die Central-/Northern-Zuordnung maßgeblich.</div></div>
              ${canEditOfficers()?`<div class="agents-department-workspace-actions"><button type="button" class="agents-system-button agents-system-button-primary" id="agentDepartmentWorkspaceSave">Abteilung speichern</button></div>`:""}
              <div class="agents-department-workspace-info">Die Abteilung steuert die organisatorische Zuordnung der Personalakte. Die Liste darunter zeigt die aktuell zugeordnete Belegschaft. Die Zuordnung wird ohne zusätzliche Datenbankabfrage aus dem bereits geladenen Personalbestand gefiltert.</div>
            </div>
          </div>
          <div class="agents-section">
            <div class="agents-section-title">${escapeHtml(currentDepartment || "Keine Abteilung")} · ${members.length} ${members.length===1?"Person":"Personen"}</div>
            <div class="agents-department-member-list">
              ${members.length ? members.map(item => `<button type="button" class="agents-department-member" data-department-member-id="${escapeHtml(item.id)}"><span class="agents-department-member-main"><strong>${escapeHtml(item.name || item.username || "Unbekannt")}</strong><span>${escapeHtml(item.rank || "Kein Rang")}${item.callSign ? ` · ${escapeHtml(item.callSign)}` : ""}</span></span><span>${escapeHtml(item.serviceNumber || "—")}</span></button>`).join("") : `<div class="agents-empty-list">Dieser Abteilung sind derzeit keine weiteren geladenen Personalakten zugeordnet.</div>`}
            </div>
          </div>
        </div>`;
    }

    function bindDepartmentWorkspace() {
        const save = $("agentDepartmentWorkspaceSave");
        const select = $("agentDepartmentWorkspace");
        if (save && select) save.onclick = () => saveDepartmentOnly(select.value, $("agentPrimaryDivisionWorkspace")?.value || "");
        document.querySelectorAll("[data-department-member-id]").forEach(button => {
            button.onclick = () => {
                const target = state.agents.find(item => String(item.id) === String(button.dataset.departmentMemberId));
                if (!target) return;
                state.modalTab = "personal";
                openPersonnelFile(target);
            };
        });
    }

    function saveDepartmentOnly(department, primaryDivision) {
        if (!canEditOfficers() || !state.selectedAgent) return;
        const token = getAgentsSessionToken();
        const agent = state.selectedAgent;
        const userId = String(agent.id || "");
        if (!token || !userId) return showAgentError("Keine aktive Personalakte.");
        const data = {
            serviceNumber: String(getValue(agent,["serviceNumber"],"")||""),
            phone: String(getValue(agent,["phone"],"")||""),
            callSign: String(getValue(agent,["callSign"],"")||""),
            department: String(department||""),
            primaryDivision: String(primaryDivision||""),
            unit: String(getValue(agent,["unit"],"")||""),
            email: String(getValue(agent,["email"],"")||""),
            address: String(getValue(agent,["address"],"")||""),
            entryDate: getValue(agent,["entryDate"],"")||"",
            personnelStatus: String(getValue(agent,["personnelStatus"],"")||""),
            note: String(getValue(agent,["personnelNote","note"],"")||""),
            rankId: String(getValue(agent,["rankId"],"")||"")
        };
        const save = $("agentDepartmentWorkspaceSave");
        if (save) { save.disabled=true; save.textContent="Wird gespeichert..."; }
        CloudApi.run.withSuccessHandler(result => {
            if(!ownModal()||String(state.selectedAgent.id)!==userId)return;
            const updated={department:data.department,primaryDivision:result?.primaryDivision||"",divisionAssignment:result?.divisionAssignment||""};
            state.selectedAgent = {...state.selectedAgent,...updated};
            state.agents = state.agents.map(item => String(item.id)===userId ? {...item,...updated} : item);
            filterAgents($("agentsSearchInput")?.value || "");
            if (save) { save.disabled=false; save.textContent="Abteilung gespeichert"; }
            renderPersonnelModal(true);
            showAgentSuccess("Abteilung wurde gespeichert.");
        }).withFailureHandler(error => {
            if (save) { save.disabled=false; save.textContent="Abteilung speichern"; }
            showAgentError(error?.message || "Die Abteilung konnte nicht gespeichert werden.");
        }).savePersonnelDepartment(token,userId,data.department,data.primaryDivision);
    }

    /* =====================================================
       TRAININGS
    ====================================================== */

    function renderTrainingsTab() {

        return `

            ${renderTabs("trainings")}


            ${
                state.bundleLoading &&
                !state.trainingsLoaded
                    ? `
                        <div class="agents-personnel-loading-strip">

                            <div class="agents-loading-spinner"></div>

                            Personalakte wird geladen...

                        </div>
                      `
                    : ""
            }


            <div class="agents-form">
                ${canViewAcademyPass82()?'<div class="agents-section"><div class="agents-section-title">Rangbezogene Ausbildungspässe</div><div id="agentAcademy87">Wird geladen …</div></div>':''}


                ${
                    canEditOfficers()
                        ? `
                            <div class="agents-section">

                                <div class="agents-section-title">
                                    Schulung eintragen
                                </div>


                                <div class="agents-section-card">

                        <div class="agents-training-form">

                            <div class="agents-form-grid">

                                <div class="agents-form-group">

                                    <label class="agents-form-label">
                                        Schulung
                                    </label>

                                    <input
                                        id="trainingName"
                                        class="agents-form-input"
                                        type="text"
                                        placeholder="z. B. FTO-Ausbildung"
                                    >

                                </div>


                                <div class="agents-form-group">

                                    <label class="agents-form-label">
                                        Kategorie
                                    </label>

                                    <input
                                        id="trainingCategory"
                                        class="agents-form-input"
                                        type="text"
                                        placeholder="z. B. Ausbildung"
                                    >

                                </div>


                                <div class="agents-form-group">

                                    <label class="agents-form-label">
                                        Datum
                                    </label>

                                    <input
                                        id="trainingDate"
                                        class="agents-form-input"
                                        type="date"
                                    >

                                </div>


                                <div class="agents-form-group">

                                    <label class="agents-form-label">
                                        Status
                                    </label>

                                    <select
                                        id="trainingStatus"
                                        class="agents-form-select fib-modal-select"
                                    >

                                        <option value="Bestanden">
                                            Bestanden
                                        </option>

                                        <option value="Offen">
                                            Offen
                                        </option>

                                        <option value="Abgelaufen">
                                            Abgelaufen
                                        </option>

                                        <option value="Nicht bestanden">
                                            Nicht bestanden
                                        </option>

                                    </select>

                                </div>


                                <div class="agents-form-group">

                                    <label class="agents-form-label">
                                        Ausbilder
                                    </label>

                                    <input
                                        id="trainingInstructor"
                                        class="agents-form-input"
                                        type="text"
                                        placeholder="Name des Ausbilders"
                                    >

                                </div>


                                <div class="agents-form-group">

                                    <label class="agents-form-label">
                                        Ablaufdatum
                                    </label>

                                    <input
                                        id="trainingExpiryDate"
                                        class="agents-form-input"
                                        type="date"
                                    >

                                </div>


                                <div class="agents-form-group full">

                                    <label class="agents-form-label">
                                        Bemerkungen
                                    </label>

                                    <textarea
                                        id="trainingNotes"
                                        class="agents-form-textarea"
                                        placeholder="Optionale Bemerkungen..."
                                    ></textarea>

                                </div>

                            </div>


                            <div class="agents-inline-actions">

                                <button
                                    type="button"
                                    id="createTrainingButton"
                                    class="agents-small-button primary"
                                >
                                    Schulung eintragen
                                </button>

                            </div>

                        </div>

                                </div>

                            </div>
                          `
                        : ""
                }


                <div class="agents-section">

                    <div class="agents-section-title">
                        Vorhandene Schulungen
                    </div>


                    <div class="agents-training-list">

                        ${
                            renderTrainingEntries()
                        }

                    </div>

                </div>

            </div>

        `;

    }


    function renderTrainingEntries() {

        if (
            !state.trainings.length
        ) {

            return `

                <div class="agents-empty-list">

                    Noch keine Schulungen eingetragen.

                </div>

            `;

        }


        return state.trainings
            .map(
                training => {

                    const id =
                        getValue(
                            training,
                            [
                                "id",
                                "ID"
                            ],
                            ""
                        );


                    const name =
                        getValue(
                            training,
                            [
                                "name",
                                "Name"
                            ],
                            "Unbenannte Schulung"
                        );


                    const category =
                        getValue(
                            training,
                            [
                                "category",
                                "Category"
                            ],
                            ""
                        );


                    const date =
                        getValue(
                            training,
                            [
                                "date",
                                "Date"
                            ],
                            ""
                        );


                    const instructor =
                        getValue(
                            training,
                            [
                                "instructor",
                                "Instructor"
                            ],
                            ""
                        );


                    const status =
                        getValue(
                            training,
                            [
                                "status",
                                "Status"
                            ],
                            ""
                        );


                    const expiryDate =
                        getValue(
                            training,
                            [
                                "expiryDate",
                                "ExpiryDate"
                            ],
                            ""
                        );


                    const notes =
                        getValue(
                            training,
                            [
                                "notes",
                                "Notes"
                            ],
                            ""
                        );


                    let statusClass =
                        "";


                    if (
                        String(
                            status
                        ).toLowerCase() ===
                        "bestanden"
                    ) {

                        statusClass =
                            "success";

                    }


                    if (
                        String(
                            status
                        ).toLowerCase() ===
                        "offen"
                    ) {

                        statusClass =
                            "warning";

                    }


                    if (
                        String(
                            status
                        ).toLowerCase() ===
                            "abgelaufen" ||
                        String(
                            status
                        ).toLowerCase()
                            .includes(
                                "nicht bestanden"
                            )
                    ) {

                        statusClass =
                            "danger";

                    }


                    return `

                        <div class="agents-entry-item">

                            <div class="agents-entry-main">

                                <div class="agents-entry-title">
                                    ${escapeHtml(name)}
                                </div>


                                <div class="agents-entry-meta">

                                    ${
                                        category
                                            ? `
                                                <span>
                                                    ${escapeHtml(category)}
                                                </span>
                                              `
                                            : ""
                                    }


                                    ${
                                        date
                                            ? `
                                                <span>
                                                    ${formatDate(date)}
                                                </span>
                                              `
                                            : ""
                                    }


                                    ${
                                        instructor
                                            ? `
                                                <span>
                                                    Ausbilder:
                                                    ${escapeHtml(instructor)}
                                                </span>
                                              `
                                            : ""
                                    }


                                    ${
                                        status
                                            ? `
                                                <span
                                                    class="
                                                        agents-status
                                                        ${statusClass}
                                                    "
                                                >
                                                    ${escapeHtml(status)}
                                                </span>
                                              `
                                            : ""
                                    }


                                    ${
                                        expiryDate
                                            ? `
                                                <span>
                                                    Ablauf:
                                                    ${formatDate(expiryDate)}
                                                </span>
                                              `
                                            : ""
                                    }

                                </div>


                                ${
                                    notes
                                        ? `
                                            <div class="agents-entry-content">
                                                ${escapeHtml(notes)}
                                            </div>
                                          `
                                        : ""
                                }

                            </div>


                            ${
                                canEditOfficers()
                                    ? `
                                        <button
                                            type="button"
                                            class="agents-entry-delete"
                                            data-training-id="${escapeHtml(id)}"
                                            title="Schulung löschen"
                                        >
                                            ×
                                        </button>
                                      `
                                    : ""
                            }

                        </div>

                    `;

                }
            )
            .join("");

    }


    function bindTrainingForm() {

        if (!canEditOfficers()) {
            return;
        }

        const createButton =
            $("createTrainingButton");


        if (
            createButton
        ) {

            createButton.onclick =
                function() {

                    createTraining();

                };

        }


        document
            .querySelectorAll(
                "[data-training-id]"
            )
            .forEach(
                button => {

                    button.onclick =
                        function() {

                            deleteTraining(
                                button.dataset.trainingId
                            );

                        };

                }
            );

    }


    function createTraining() {

        if (!canEditOfficers()) {

            showAgentError(
                "Du besitzt keine Berechtigung zum Bearbeiten von Beamten."
            );

            return;

        }

        const agent =
            state.selectedAgent;


        if (!agent) {
            return;
        }


        const token =
            getAgentsSessionToken();


        const userId =
            String(
                agent.id
            );


        const name =
            $("trainingName")
                ?.value
                ?.trim() ||
            "";


        if (!name) {

            showAgentError(
                "Bitte einen Namen für die Schulung eingeben."
            );

            return;

        }


        const button =
            $("createTrainingButton");


        if (button) {

            button.disabled =
                true;


            button.textContent =
                "Wird eingetragen...";

        }


        const data = {

            name:
                name,

            category:
                $("trainingCategory")
                    ?.value
                    ?.trim() ||
                "",

            date:
                $("trainingDate")
                    ?.value ||
                "",

            instructor:
                $("trainingInstructor")
                    ?.value
                    ?.trim() ||
                "",

            status:
                $("trainingStatus")
                    ?.value ||
                "Bestanden",

            expiryDate:
                $("trainingExpiryDate")
                    ?.value ||
                "",

            notes:
                $("trainingNotes")
                    ?.value
                    ?.trim() ||
                ""

        };


        const saveEpoch=fileEpoch;
        CloudApi.run

            .withSuccessHandler(
                created => {
                    if(saveEpoch!==fileEpoch||!ownModal())return;

                    state.trainings =
                        [
                            created,
                            ...state.trainings
                        ];


                    state.trainingsLoaded =
                        true;


                    renderPersonnelModal(
                        true
                    );


                    showAgentSuccess(
                        "Die Schulung wurde eingetragen."
                    );

                }
            )

            .withFailureHandler(
                error => {

                    if (button) {

                        button.disabled =
                            false;


                        button.textContent =
                            "Schulung eintragen";

                    }


                    showAgentError(
                        error?.message ||
                        String(
                            error ||
                            ""
                        ) ||
                        "Die Schulung konnte nicht eingetragen werden."
                    );

                }
            )

            .createPersonnelTraining(
                token,
                userId,
                data
            );

    }


    function deleteTraining(
        trainingId
    ) {

        if (!canEditOfficers()) {

            showAgentError(
                "Du besitzt keine Berechtigung zum Bearbeiten von Beamten."
            );

            return;

        }

        const agent =
            state.selectedAgent;


        if (!agent) {
            return;
        }


        const token =
            getAgentsSessionToken();


        const saveEpoch=fileEpoch;
        CloudApi.run

            .withSuccessHandler(
                () => {
                    if(saveEpoch!==fileEpoch||!ownModal())return;

                    state.trainings =
                        state.trainings.filter(
                            item =>
                                String(
                                    getValue(
                                        item,
                                        [
                                            "id",
                                            "ID"
                                        ],
                                        ""
                                    )
                                ) !==
                                String(
                                    trainingId
                                )
                        );


                    renderPersonnelModal(
                        true
                    );


                    state.historyLoaded=false;sectionErrors.delete("history");if(state.modalTab==="history")loadPersonnelHistory().catch(()=>{});
                    showAgentSuccess(
                        "Die Schulung wurde gelöscht."
                    );

                }
            )

            .withFailureHandler(
                error => {

                    showAgentError(
                        error?.message ||
                        String(
                            error ||
                            ""
                        ) ||
                        "Die Schulung konnte nicht gelöscht werden."
                    );

                }
            )

            .deletePersonnelTraining(
                token,
                String(agent.id),
                trainingId
            );

    }


    function renderTerminationTab() {
        const agent = state.selectedAgent || {};
        const currentName = (typeof currentUser !== "undefined" && currentUser) ? (currentUser.name || currentUser.username || "") : "";
        const currentRank = (typeof currentUser !== "undefined" && currentUser) ? (currentUser.rank || "") : "";
        const rank = getValue(agent, ["rankName","rank"], "Kein Rang");
        const department = getValue(agent, ["department"], "");
        const serviceNumber = getValue(agent, ["serviceNumber"], "");
        const now = new Date().toISOString().slice(0,10);
        const docNumber = `LSPD-BE-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
        return `${renderTabs("termination")}
        <div class="agents-form">
          <div class="agents-section">
            <div class="agents-section-title">Kündigung / Austritt aus dem Dienstverhältnis</div>
            <div class="agents-section-card">
              <div class="agents-form-grid">
                ${terminationInput("terminationDocumentNumber","Dokumentennummer",docNumber,true)}
                ${terminationInput("terminationIssueDate","Ausstellungsdatum",now,true,"date")}
                ${terminationInput("terminationIssuingOffice","Ausstellende Stelle",department || "LSPD")}
                ${terminationInput("terminationProcessedBy","Bearbeitet durch",currentName,true)}
                ${terminationInput("terminationRecipient","Empfänger / Betroffener",agent.name || "",true)}
                ${terminationInput("terminationConfidentiality","Vertraulichkeit","Vertraulich – Personal",true)}
                ${terminationInput("terminationPreviousRank","Bisheriger Dienstgrad",rank,true)}
                <div class="agents-form-group"><label class="agents-form-label">Division / Einheit *</label><select id="terminationDepartmentUnit" class="agents-form-select fib-modal-select"><option value="">Keine Abteilung</option>${DEPARTMENTS.map(item => `<option value="${escapeHtml(item)}" ${String(department)===String(item)?"selected":""}>${escapeHtml(item)}</option>`).join("")}</select></div>
                <div class="agents-form-group"><label class="agents-form-label">Art des Austritts / der Kündigung *</label><select id="terminationType" class="agents-form-select fib-modal-select"><option>Entlassung</option><option>Freiwilliger Austritt</option><option>Sonstiger Grund</option></select></div>
                ${terminationInput("terminationEffectiveDate","Wirksam zum",now,false,"date")}
                ${terminationInput("terminationDecidingOffice","Entscheidende Stelle",currentName ? `${currentName}${currentRank ? ` / ${currentRank}` : ""}` : "")}
              </div>
              ${terminationTextarea("terminationReason","Begründung / Anlass","")}
              ${terminationTextarea("terminationApproval","Zustimmung / Genehmigung","Keine zusätzliche Genehmigung erforderlich") }
              ${terminationTextarea("terminationEquipmentReturn","Rückgabe von Dienstmitteln","Keine offenen Dienstmittel") }
              ${terminationInput("terminationUpdatedAt","Personalakte / MDT aktualisiert am",`${new Date().toLocaleDateString("de-DE")} / ${agent.name || ""}`,true)}
              <div class="agents-termination-signature-grid">
                <div><label class="agents-form-label">Ausgestellt durch – Name / Dienstgrad *</label><input id="terminationIssuerNameRank" class="agents-form-input" value="${escapeHtml(currentName ? `${currentName}${currentRank ? ` / ${currentRank}` : ""}` : "")}" placeholder="Name / Dienstgrad"></div>
                <div><label class="agents-form-label">Signatur der kündigenden Person *</label><div class="agents-signature-wrap"><canvas id="terminationSignatureCanvas" class="agents-signature-canvas" width="640" height="160"></canvas><button type="button" class="agents-signature-clear" id="terminationSignatureClear">Signatur löschen</button></div></div>
              </div>
              ${canManageBadges74()?`<div class="pa81-note"><strong>Austrittsassistent</strong><p>Vor Abschluss muss der Mitarbeiter außer Dienst sein. Die Deaktivierung erfolgt sofort, nicht zu einem zukünftigen Datum. Das Dokument, die Accountdeaktivierung und die Beendigung der Sitzungen werden gemeinsam gespeichert. Die Dienstnummer wird freigegeben. Die Vergabehistorie bleibt erhalten.</p><label class="pa81-confirm"><input id="terminationConfirm81" type="checkbox"> Ich bestätige die sofortige Deaktivierung und habe die Rückgabe der Dienstmittel dokumentiert.</label></div>`:""}
              <div class="agents-termination-actions"><button type="button" class="agents-system-button agents-system-button-primary" id="terminationSubmitButton">Kündigung dokumentieren &amp; Person deaktivieren</button></div>
              <div class="agents-termination-hint">Nach der Erstellung ist das Dokument über den erzeugten externen Link dauerhaft einsehbar.</div>
            </div>
          </div>
        </div>`;
    }

    function terminationInput(id,label,value,disabled=false,type="text") { return `<div class="agents-form-group"><label class="agents-form-label">${escapeHtml(label)}${disabled ? "" : " *"}</label><input id="${id}" class="agents-form-input" type="${type}" value="${escapeHtml(value || "")}"${disabled ? " disabled" : ""}></div>`; }
    function terminationTextarea(id,label,value) { return `<div class="agents-form-group agents-form-group-full"><label class="agents-form-label">${escapeHtml(label)} *</label><textarea id="${id}" class="agents-form-textarea" rows="3">${escapeHtml(value || "")}</textarea></div>`; }

    function setupSignatureCanvas(canvas) {
        if (!canvas) return {clear(){},data(){return "";}};
        const ctx = canvas.getContext("2d"); ctx.lineWidth=3; ctx.lineCap="round"; ctx.strokeStyle="#102a43"; ctx.fillStyle="#fff"; ctx.fillRect(0,0,canvas.width,canvas.height);
        let drawing=false,dirty=false;
        const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};};
        const start=e=>{drawing=true;dirty=true;const p=point(e);ctx.beginPath();ctx.moveTo(p.x,p.y);e.preventDefault();};
        const move=e=>{if(!drawing)return;const p=point(e);ctx.lineTo(p.x,p.y);ctx.stroke();e.preventDefault();};
        const end=()=>{drawing=false;};
        canvas.addEventListener("pointerdown",start);canvas.addEventListener("pointermove",move);canvas.addEventListener("pointerup",end);canvas.addEventListener("pointerleave",end);
        return {clear(){ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);dirty=false;},data(){return dirty?canvas.toDataURL("image/png",0.8):"";}};
    }

    function bindTerminationForm() {
        if (state.modalTab !== "termination" || !canTerminateSelectedAgent()) return;
        const issuer=setupSignatureCanvas($("terminationSignatureCanvas"));
                $("terminationSignatureClear")?.addEventListener("click",()=>issuer.clear());
                $("terminationSubmitButton")?.addEventListener("click",()=>{
            const requiredIds=["terminationIssuingOffice","terminationProcessedBy","terminationDecidingOffice","terminationReason","terminationApproval","terminationEquipmentReturn","terminationUpdatedAt","terminationIssuerNameRank","terminationDepartmentUnit"];
            const data={documentNumber:$("terminationDocumentNumber")?.value,issueDate:$("terminationIssueDate")?.value,issuingOffice:$("terminationIssuingOffice")?.value,processedBy:$("terminationProcessedBy")?.value,recipient:$("terminationRecipient")?.value,previousRank:$("terminationPreviousRank")?.value,departmentUnit:$("terminationDepartmentUnit")?.value,terminationType:$("terminationType")?.value,effectiveDate:$("terminationEffectiveDate")?.value,decidingOffice:$("terminationDecidingOffice")?.value,reason:$("terminationReason")?.value,approval:$("terminationApproval")?.value,equipmentReturn:$("terminationEquipmentReturn")?.value,updatedAt:$("terminationUpdatedAt")?.value,issuerNameRank:$("terminationIssuerNameRank")?.value,issuerSignature:issuer.data()};
            if(requiredIds.some(id=>!String($(id)?.value||"").trim())){showAgentError("Bitte fülle alle Pflichtfelder des Kündigungsschreibens aus.");return;}
            if(canManageBadges74()){data.assistant81=true;if(!$("terminationConfirm81")?.checked){showAgentError("Bitte bestätige die sofortige Deaktivierung.");return;}}
            if(!data.issuerSignature){showAgentError("Bitte setze die Signatur der verantwortlichen Person.");return;}
            const button=$("terminationSubmitButton"); if(button)button.disabled=true;
            const targetId=String(state.selectedAgent.id),saveEpoch=fileEpoch;
            CloudApi.run.withSuccessHandler(result=>{
                if(saveEpoch!==fileEpoch||!ownModal())return;
                state.agents=state.agents.filter(item=>String(item.id)!==targetId);
                state.terminatedLoaded=false;updateAgentsCount();
                state.selectedAgent={...state.selectedAgent,active:false,approved:false,personnelStatus:"Ausgeschieden",serviceNumber:""};
                if (result.termination) state.terminations = [result.termination, ...(state.terminations || [])];
                filterAgents($("agentsSearchInput")?.value || "");
                showAgentSuccess("Kündigung dokumentiert. Das dauerhafte externe Dokument wurde geöffnet.");
                if(result.url) { try { window.open(new URL(result.url,window.location.origin).href,"_blank","noopener"); } catch(e) {} if(navigator.clipboard) navigator.clipboard.writeText(new URL(result.url,window.location.origin).href).catch(()=>{}); }
                state.historyLoaded=false;sectionErrors.delete("history");state.modalTab="history"; renderPersonnelModal(true);
            }).withFailureHandler(error=>{if(button)button.disabled=false;showAgentError(error?.message||"Das Kündigungsschreiben konnte nicht erstellt werden.");}).createPersonnelTermination(getAgentsSessionToken(),targetId,data);
        });
    }


    /* =====================================================
       NOTES
    ====================================================== */

    function renderSanctionsTab() {
        const entries = Array.isArray(state.sanctions) ? state.sanctions : [];
        const labels = { fine: "Geldstrafe", hq_rounds: "HQ-Runden", fort_rounds: "Fort-Runden", human_labs: "Human Labs", suspension: "Suspendierung", termination: "Kündigung" };
        const componentsOf = m => Array.isArray(m.sanction_components) && m.sanction_components.length ? m.sanction_components : [{ type: m.sanction_type || (m.amount != null ? "fine" : ""), amount: m.amount, value: m.sanction_value, unit: m.sanction_unit }];
        const componentValue = c => c.type === "fine" ? `${Number(c.amount || 0).toLocaleString("de-DE")} $` : c.type === "termination" ? "Kündigung / Austritt aus dem Dienstverhältnis" : `${Number(c.value ?? c.sanction_value ?? 0).toLocaleString("de-DE")} ${c.unit || c.sanction_unit || ""}`.trim();
        return `${renderTabs("sanctions")}<div class="agents-form"><div class="agents-section"><div class="agents-section-title">Verhängte interne Sanktionen</div><div class="agents-note-list">${!state.sanctionsLoaded ? `<div class="agents-personnel-loading-strip">Sanktionshistorie wird geladen …</div>` : !entries.length ? `<div class="agents-empty-list">Für diesen Agenten sind keine internen Sanktionen dokumentiert.</div>` : entries.map(row => { const m = row.metadata || {}; const date = row.eventDate || row.created_at; const components = componentsOf(m); return `<div class="agents-section-card agents-sanction-card"><div><div class="agents-section-title" style="margin:0">${escapeHtml(m.fine_title || row.title || "Interne Sanktion")}</div><div class="agents-sanction-meta">${date ? escapeHtml(new Date(date).toLocaleString("de-DE")) : "Datum unbekannt"}</div></div><div class="agents-sanction-components">${components.map(c => `<div class="agents-sanction-component"><span>${escapeHtml(labels[c.type] || "Sanktion")}</span><strong>${escapeHtml(componentValue(c))}</strong></div>`).join("")}</div>${m.reason || row.description ? `<div class="agents-sanction-reason">${escapeHtml(m.reason || row.description)}</div>` : ""}<div class="agents-sanction-meta agents-sanction-issued">Festgesetzt durch: ${escapeHtml(m.issued_by_name || row.created_by_name || "Unbekannt")}</div></div>`; }).join("")}</div></div></div>`;
    }


    function renderHistoryTab() {
        const entries = Array.isArray(state.history) ? state.history : [];
        const terminations = Array.isArray(state.terminations) ? state.terminations : [];
        const actionLabels = { badge_released:"Dienstnummer freigegeben",hire_completed:"Einstellung abgeschlossen",promotion_completed:"Beförderung",transfer_completed:"Versetzung",profile_updated: "Stammdaten geändert", rank_changed: "Dienstgrad geändert", training_created: "Schulung hinzugefügt", training_deleted: "Schulung gelöscht", note_created: "Vermerk hinzugefügt", note_deleted: "Vermerk gelöscht", sanction_issued: "Interne Sanktion festgesetzt", termination_created: "Kündigung / Austritt dokumentiert" };
        const terminationCards = terminations.length ? `<div class="agents-section"><div class="agents-section-title">Kündigungsschreiben / Austritte</div><div class="agents-termination-history-list">${terminations.map(t=>{const p=t.payload||{};const url=t.publicToken?`/?terminationShare=${encodeURIComponent(t.publicToken)}`:"";return `<div class="agents-section-card agents-termination-link-card"><div><div class="agents-entry-title">${escapeHtml(p.documentNumber||t.documentNumber||"Kündigungsschreiben")}</div><div class="agents-entry-meta"><span>${escapeHtml(p.terminationType||"Kündigung / Austritt")}</span><span>${escapeHtml(p.effectiveDate||"")}</span><span>${escapeHtml(t.createdByName||"System")}</span></div><div class="agents-history-detail">${escapeHtml(p.reason||"Keine Begründung hinterlegt.")}</div></div>${url?`<a class="agents-system-button agents-system-button-primary agents-termination-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">Dokument öffnen</a>`:`<span class="agents-terminated-legacy">Dokument vorhanden · kein öffentlicher Link im Datensatz</span>`}</div>`}).join("")}</div></div>` : `<div class="agents-section"><div class="agents-section-title">Kündigungsschreiben / Austritte</div><div class="agents-empty-list">Für diese Personalakte wurden noch keine Kündigungsschreiben gespeichert.</div></div>`;
        return `${renderTabs("history")}<div class="agents-form">${terminationCards}<div class="agents-section"><div class="agents-section-title">Änderungshistorie</div><div class="agents-history-list">${state.historyError ? `<div class="agents-empty-list">${escapeHtml(state.historyError)}</div>` : !state.historyLoaded ? `<div class="agents-personnel-loading-strip">Historie wird geladen …</div>` : !entries.length ? `<div class="agents-empty-list">Für diese Personalakte sind noch keine Änderungen protokolliert.</div>` : entries.map(row => { const date = row.created_at || row.createdAt; return `<article class="agents-history-item"><div class="agents-history-dot"></div><div class="agents-history-main"><div class="agents-history-title">${escapeHtml(actionLabels[row.action] || row.action || "Änderung")}</div><div class="agents-history-meta">${date ? escapeHtml(new Date(date).toLocaleString("de-DE")) : "Datum unbekannt"} · ${escapeHtml(row.actor_name || row.actorName || "System")}</div>${row.detail ? `<div class="agents-history-detail">${escapeHtml(row.detail)}</div>` : ""}</div></article>`; }).join("")}</div></div></div>`;
    }


    function renderNotesTab() {

        return `

            ${renderTabs("notes")}


            ${
                state.bundleLoading &&
                !state.notesLoaded
                    ? `
                        <div class="agents-personnel-loading-strip">

                            <div class="agents-loading-spinner"></div>

                            Personalakte wird geladen...

                        </div>
                      `
                    : ""
            }


            <div class="agents-form">

                ${
                    canEditOfficers()
                        ? `
                            <div class="agents-section">

                                <div class="agents-section-title">
                                    Vermerk hinzufügen
                                </div>


                                <div class="agents-section-card">

                        <div class="agents-note-form">

                            <div class="agents-form-grid">

                                <div class="agents-form-group">

                                    <label class="agents-form-label">
                                        Art
                                    </label>

                                    <select
                                        id="noteType"
                                        class="agents-form-select fib-modal-select"
                                    >

                                        <option value="Vermerk">
                                            Vermerk
                                        </option>

                                        <option value="Auszeichnung">
                                            Auszeichnung
                                        </option>

                                        <option value="Disziplinarvermerk">
                                            Disziplinarvermerk
                                        </option>

                                        <option value="Sonstiges">
                                            Sonstiges
                                        </option>

                                    </select>

                                </div>


                                <div class="agents-form-group">

                                    <label class="agents-form-label">
                                        Titel
                                    </label>

                                    <input
                                        id="noteTitle"
                                        class="agents-form-input"
                                        type="text"
                                        placeholder="Titel des Vermerks"
                                    >

                                </div>


                                <div class="agents-form-group full">

                                    <label class="agents-form-label">
                                        Inhalt
                                    </label>

                                    <textarea
                                        id="noteContent"
                                        class="agents-form-textarea"
                                        placeholder="Inhalt des Vermerks..."
                                    ></textarea>

                                </div>

                            </div>


                            <div class="agents-inline-actions">

                                <button
                                    type="button"
                                    id="createNoteButton"
                                    class="agents-small-button primary"
                                >
                                    Vermerk hinzufügen
                                </button>

                            </div>

                        </div>

                                </div>

                            </div>
                          `
                        : ""
                }


                <div class="agents-section">

                    <div class="agents-section-title">
                        Vorhandene Vermerke
                    </div>


                    <div class="agents-note-list">

                        ${
                            renderNoteEntries()
                        }

                    </div>

                </div>

            </div>

        `;

    }


    function renderNoteEntries() {

        if (
            !state.notes.length
        ) {

            return `

                <div class="agents-empty-list">

                    Noch keine Vermerke eingetragen.

                </div>

            `;

        }


        return state.notes
            .map(
                note => {

                    const id =
                        getValue(
                            note,
                            [
                                "id",
                                "ID"
                            ],
                            ""
                        );


                    const type =
                        getValue(
                            note,
                            [
                                "type",
                                "Type"
                            ],
                            "Vermerk"
                        );


                    const title =
                        getValue(
                            note,
                            [
                                "title",
                                "Title"
                            ],
                            "Vermerk"
                        );


                    const content =
                        getValue(
                            note,
                            [
                                "content",
                                "Content"
                            ],
                            ""
                        );


                    const date =
                        getValue(
                            note,
                            [
                                "date",
                                "Date"
                            ],
                            ""
                        );


                    const author =
                        getValue(
                            note,
                            [
                                "author",
                                "Author"
                            ],
                            ""
                        );


                    let statusClass =
                        "";


                    if (
                        String(
                            type
                        ).toLowerCase()
                            .includes(
                                "auszeichnung"
                            )
                    ) {

                        statusClass =
                            "success";

                    }


                    if (
                        String(
                            type
                        ).toLowerCase()
                            .includes(
                                "disziplin"
                            )
                    ) {

                        statusClass =
                            "danger";

                    }


                    return `

                        <div class="agents-entry-item">

                            <div class="agents-entry-main">

                                <div class="agents-entry-title">
                                    ${escapeHtml(title)}
                                </div>


                                <div class="agents-entry-meta">

                                    <span
                                        class="
                                            agents-status
                                            ${statusClass}
                                        "
                                    >
                                        ${escapeHtml(type)}
                                    </span>


                                    ${
                                        date
                                            ? `
                                                <span>
                                                    ${formatDate(date)}
                                                </span>
                                              `
                                            : ""
                                    }


                                    ${
                                        author
                                            ? `
                                                <span>
                                                    Autor:
                                                    ${escapeHtml(author)}
                                                </span>
                                              `
                                            : ""
                                    }

                                </div>


                                ${
                                    content
                                        ? `
                                            <div class="agents-entry-content">
                                                ${escapeHtml(content)}
                                            </div>
                                          `
                                        : ""
                                }

                            </div>


                            ${
                                canEditOfficers()
                                    ? `
                                        <button
                                            type="button"
                                            class="agents-entry-delete"
                                            data-note-id="${escapeHtml(id)}"
                                            title="Vermerk löschen"
                                        >
                                            ×
                                        </button>
                                      `
                                    : ""
                            }

                        </div>

                    `;

                }
            )
            .join("");

    }


    function bindNoteForm() {

        if (!canEditOfficers()) {
            return;
        }

        const createButton =
            $("createNoteButton");


        if (
            createButton
        ) {

            createButton.onclick =
                function() {

                    createNote();

                };

        }


        document
            .querySelectorAll(
                "[data-note-id]"
            )
            .forEach(
                button => {

                    button.onclick =
                        function() {

                            deleteNote(
                                button.dataset.noteId
                            );

                        };

                }
            );

    }


    function createNote() {

        if (!canEditOfficers()) {

            showAgentError(
                "Du besitzt keine Berechtigung zum Bearbeiten von Beamten."
            );

            return;

        }

        const agent =
            state.selectedAgent;


        if (!agent) {
            return;
        }


        const token =
            getAgentsSessionToken();


        const title =
            $("noteTitle")
                ?.value
                ?.trim() ||
            "";


        const content =
            $("noteContent")
                ?.value
                ?.trim() ||
            "";


        if (!title) {

            showAgentError(
                "Bitte einen Titel für den Vermerk eingeben."
            );

            return;

        }


        if (!content) {

            showAgentError(
                "Bitte einen Inhalt für den Vermerk eingeben."
            );

            return;

        }


        const button =
            $("createNoteButton");


        if (button) {

            button.disabled =
                true;


            button.textContent =
                "Wird eingetragen...";

        }


        const data = {

            type:
                $("noteType")
                    ?.value ||
                "Vermerk",

            title:
                title,

            content:
                content

        };


        const saveEpoch=fileEpoch;
        CloudApi.run

            .withSuccessHandler(
                created => {
                    if(saveEpoch!==fileEpoch||!ownModal())return;

                    state.notes =
                        [
                            created,
                            ...state.notes
                        ];


                    renderPersonnelModal(
                        true
                    );


                    state.historyLoaded=false;sectionErrors.delete("history");if(state.modalTab==="history")loadPersonnelHistory().catch(()=>{});
                    showAgentSuccess(
                        "Der Vermerk wurde hinzugefügt."
                    );

                }
            )

            .withFailureHandler(
                error => {

                    if (button) {

                        button.disabled =
                            false;


                        button.textContent =
                            "Vermerk hinzufügen";

                    }


                    showAgentError(
                        error?.message ||
                        String(
                            error ||
                            ""
                        ) ||
                        "Der Vermerk konnte nicht hinzugefügt werden."
                    );

                }
            )

            .createPersonnelNote(
                token,
                String(agent.id),
                data
            );

    }


    function deleteNote(
        noteId
    ) {

        if (!canEditOfficers()) {

            showAgentError(
                "Du besitzt keine Berechtigung zum Bearbeiten von Beamten."
            );

            return;

        }

        const agent =
            state.selectedAgent;


        if (!agent) {
            return;
        }


        const token =
            getAgentsSessionToken();


        const saveEpoch=fileEpoch;
        CloudApi.run

            .withSuccessHandler(
                () => {
                    if(saveEpoch!==fileEpoch||!ownModal())return;

                    state.notes =
                        state.notes.filter(
                            item =>
                                String(
                                    getValue(
                                        item,
                                        [
                                            "id",
                                            "ID"
                                        ],
                                        ""
                                    )
                                ) !==
                                String(
                                    noteId
                                )
                        );


                    renderPersonnelModal(
                        true
                    );


                    state.historyLoaded=false;sectionErrors.delete("history");if(state.modalTab==="history")loadPersonnelHistory().catch(()=>{});
                    showAgentSuccess(
                        "Der Vermerk wurde gelöscht."
                    );

                }
            )

            .withFailureHandler(
                error => {

                    showAgentError(
                        error?.message ||
                        String(
                            error ||
                            ""
                        ) ||
                        "Der Vermerk konnte nicht gelöscht werden."
                    );

                }
            )

            .deletePersonnelNote(
                token,
                String(agent.id),
                noteId
            );

    }


    /* =====================================================
       GLOBAL EVENTS
    ====================================================== */

    /* =====================================================
       NOTIFICATIONS
    ====================================================== */

    function showAgentError(
        message
    ) {
        if(window.FIB_MDT_NOTIFICATIONS){window.FIB_MDT_NOTIFICATIONS.error("Personalverwaltung",message);return;}

        if (
            typeof window.showSystemError ===
            "function"
        ) {

            window.showSystemError(
                message
            );

            return;

        }


        console.error(
            "LSPD MDT – Fehler:",
            message
        );

    }


    function showAgentSuccess(
        message
    ) {
        if(window.FIB_MDT_NOTIFICATIONS){window.FIB_MDT_NOTIFICATIONS.success("Personalverwaltung",message);return;}

        if (
            typeof window.showSystemSuccess ===
            "function"
        ) {

            window.showSystemSuccess(
                message
            );

            return;

        }


        console.log(
            "LSPD MDT – Erfolg:",
            message
        );

    }


    window.__fibPageLifecycle.on(window,"fib-mdt:refresh-request",event=>{
        if(mounted()&&!ownModal()&&event.detail?.source!=="mutation")loadAgents();
    });
    window.__fibPageLifecycle.on(window,"fib-mdt:data-changed",event=>{
        if(!mounted())return;
        const method=String(event.detail?.method||"");
        if(!/Personnel|Agent|Training|Note|Rank|User|Termination|Sanction/i.test(method))return;
        if(/Termination|User/i.test(method))state.terminatedLoaded=false;
        // Local save handlers update the active form. Never replace a draft in response to a mutation event.
        if(ownModal()){state.listDirty=true;state.historyLoaded=false;state.academyCache=new Map();return;}
        loadAgents();
    });

    window.openPersonnelFile =
        openPersonnelFile;


    window.closePersonnelFile =
        closePersonnelFile;


})();

