/* LSPD MDT v69: local, account-specific first-visit help. No network calls. */
(function () {
  'use strict';
  const guides = {
    dashboard: ['Dein Einstieg in den Dienstbetrieb.', [
      ['Lageüberblick', 'Die Kennzahlen zeigen den aktuellen Stand der für dich freigegebenen Bereiche. Klicke auf eine Kennzahl, um zum jeweiligen Modul zu gelangen.'],
      ['Schnellzugriffe', 'Öffne häufig benötigte Funktionen direkt über die Kacheln oder die linke Seitenleiste.'],
      ['Globaler Dienststatus', 'In der oberen Leiste kannst du deine Dienstauswahl treffen. Über die Glocke erreichst du deine Benachrichtigungen.']]],
    patrols: ['Hier siehst du die aktuell besetzten Streifeneinheiten.', [
      ['Dienst antreten', 'Wähle oben Status, Ten Code, Einsatzort und Fahrzeug aus und gehe in Dienst.'],
      ['Streifenübersicht', 'Gruppiere die Streifen nach Callsign oder Status. Die Liste synchronisiert sich automatisch.'],
      ['Besatzung', 'Über den Plus-Button kannst du einer verfügbaren Streife beitreten. Zum Ändern deiner Dienstangaben nutzt du die obere Leiste.']],
      [['dispatch.briefing.manage', 'Leitstellenbriefing', 'Über Bearbeiten kannst du die wichtigen Informationen rechts formatieren und speichern.']]],
    announcements: ['Hier findest du dienstliche Mitteilungen.', [
      ['Lesen', 'Öffne die veröffentlichten Bekanntmachungen. Wichtige Mitteilungen werden hervorgehoben.'],
      ['Suchen', 'Nutze die Suche und die verfügbaren Statusfilter, um relevante Einträge zu finden.']],
      [['announcements.manage', 'Veröffentlichen', 'Erstelle oder bearbeite Mitteilungen im Editor und prüfe die Vorschau vor der Veröffentlichung.']]],
    calendar: ['Der gemeinsame Kalender des Departments.', [
      ['Zeitraum', 'Wechsle den angezeigten Kalenderzeitraum und öffne die vorhandenen Termine.'],
      ['Urlaub', 'Genehmigte Urlaubszeiträume werden automatisch angezeigt. Private Antragsbegründungen bleiben im Urlaubsmodul.']],
      [['calendar.manage', 'Termine verwalten', 'Berechtigte Kalenderverwalter können eigene Termine erstellen und bearbeiten. Urlaubszeiten werden im Urlaubsantrag geändert.']]],
    vacations: ['Beantrage Urlaub und verfolge deine Anträge.', [
      ['Antrag stellen', 'Wähle Beginn und Ende des Urlaubs und ergänze bei Bedarf eine Begründung.'],
      ['Status prüfen', 'Sieh nach, ob dein Antrag aussteht, genehmigt oder abgelehnt wurde. Genehmigte Zeiträume erscheinen im Kalender.'],
      ['Änderungen', 'Nutze die vorgesehenen Aktionen am Antrag, wenn du ihn zurückziehen möchtest.']]],
    'duty-history': ['Deine automatisch erfassten Dienstzeiten.', [
      ['Erfassung', 'Dienstzeiten entstehen durch Dienstantritt und Streifenmitgliedschaft. Beende den Dienst im MDT ausdrücklich, wenn du fertig bist.'],
      ['Auswertung', 'Prüfe deine Dienststunden und die gespeicherten Dienstzeiträume.']],
      [['duty.manage', 'Mitarbeiter', 'Mit entsprechender Freigabe kannst du auch Dienstzeiten anderer Mitarbeiter einsehen.']]],
    workspace: ['Der Arbeitsbereich deiner Organisationseinheit.', [
      ['Organisation', 'Der Zugriff richtet sich nach Abteilung und Einheit in deiner Personalakte.'],
      ['Inhalte', 'Wechsle über die Register zwischen Personal, internen Bekanntmachungen, Aufgaben, Dokumenten, internen Vorschriften und Terminen. Die Übersicht zeigt Streifendienst und genehmigte Urlaubszeiträume deiner Organisation.']],
      [['workspace.manage', 'Verwaltung', 'Verwalte Abteilungsinhalte, Zuständigkeiten und Fristen im jeweiligen Bereich.'],['applications.manage','Anträge','Bearbeite eingehende Anträge deiner ausgewählten Organisation, sofern das Antragszentrum für dich freigegeben ist.'],['workspace.development','Personalentwicklung','Dokumentiere vertrauliche Personalgespräche, Entwicklungsziele und Wiedervorlagen im freigegebenen Führungsbereich.']]],
    applications: ['Reiche dienstliche Anträge zentral ein.', [
      ['Antragsart wählen', 'Wähle den passenden Antrag, zum Beispiel Versetzung, Abteilungsbewerbung oder FTO-Bewerbung.'],
      ['Einreichen', 'Fülle die vorgesehenen Angaben aus und sende den Antrag an die zuständige Stelle.'],
      ['Entscheidung', 'Verfolge den Bearbeitungsstatus. Entscheidungen werden über die Benachrichtigungszentrale mitgeteilt.']],
      [['applications.manage', 'Bearbeitung', 'Prüfe die Anträge deiner zuständigen Organisation und dokumentiere die Entscheidung.']]],
    officers: ['Personalakten und dienstliche Informationen.', [
      ['Mitarbeiter finden', 'Nutze die Suche, um den gewünschten Mitarbeiter auszuwählen und seine Personalakte zu öffnen.'],
      ['Aktenbereiche', 'Wechsle zwischen Personalien, Abteilung, Schulungen, Vermerken, Historie und weiteren freigegebenen Registerkarten.'],
      ['Zugriffsrechte', 'Die sichtbaren Informationen und Aktionen richten sich nach deinen Berechtigungen.']],
      [['officers.edit', 'Bearbeiten', 'Speichere Änderungen im jeweiligen Aktenbereich. Prüfe Rang und Organisationszuordnung. Dienstnummern werden ausschließlich von Mastern über den Tab Dienstnummern vergeben.']]],
    'uniform-catalog': ['Deine freigegebene Dienstkleidung auf einen Blick.', [
      ['Zuordnung', 'Uniformen werden anhand von Dienstgrad, Abteilung und Einheit aus der Personalakte zugeordnet.'],
      ['Uniformklasse', 'Nutze Suche und Klassenfilter, um die passende Dienstkleidung zu finden.'],
      ['Fehlende Einträge', 'Wenn die erwartete Uniform fehlt, lasse deine Organisationszuordnung und die Katalogfreigaben prüfen.']]],
    armory: ['Deine persönliche Ausrüstungscheckliste für den Rollenspiel-Dienst.', [
      ['Meine Ausrüstung', 'Die Checkliste zeigt die Einträge, die für deinen Rang und deine Organisation freigegeben sind.'],
      ['Kategorien', 'Gegenstände, Waffenunterkategorien und Westen sind getrennt aufgeführt. Die hinterlegten Mengen stehen in den Tabellenspalten.'],
      ['Checkliste', 'Hake die Einträge für deine Dienstvorbereitung ab. Eine erforderliche persönliche Spezialfreigabe wird zusätzlich berücksichtigt.']],
      [['armory.manage', 'Katalog', 'Verwalte die Katalogeinträge und ihre Rang- und Organisationsfreigaben im Verwaltungstab.'], ['armory.special.manage', 'Spezialfreigaben', 'Persönliche Spezialfreigaben lassen sich im entsprechenden Verwaltungstab dokumentieren oder widerrufen.']]],
    organization: ['So ist das LSPD organisatorisch aufgebaut.', [
      ['Führungsebenen', 'Das Organigramm zeigt High Command, primäre und sekundäre Divisionen sowie die unterstellten Einheiten.'],
      ['Leitungsfunktionen', 'Commander, Captain II und Lieutenant II sind den vorgesehenen Leitungsebenen zugeordnet.'],
      ['Laufbahnen', 'Unterhalb des Organigramms findest du die Karrierepfade und die vollständige Rangrichtlinie.']]],
    regulations: ['Die zentrale Bibliothek für Dienstvorschriften.', [
      ['Vorschrift finden', 'Durchsuche die Bibliothek oder nutze die Kategorien und öffne die benötigte Vorschrift.'],
      ['Aktuelle Fassung', 'Achte auf den Veröffentlichungsstand der Vorschrift. Entwürfe und archivierte Fassungen dienen der Verwaltung.']],
      [['regulations.manage', 'Versionierung', 'Erstelle und bearbeite Vorschriften, veröffentliche die gültige Fassung und nutze die Versionshistorie.']]],
    academy: ['Der Einstieg in die Police Academy.', [
      ['Schulungsunterlagen', 'Öffne die für deinen Rang oder persönlich freigegebenen Ausbildungsdokumente.'],
      ['Prüfungen', 'Wechsle zu Prüfungen & Eignungstests, um die verfügbaren Prüfungen einzusehen.'],
      ['Ergebnisse', 'Unter Ergebnisse findest du deine eigenen gespeicherten Prüfungsergebnisse.']]],
    'academy-documents': ['Ausbildungsunterlagen und Lernmaterialien.', [
      ['Unterlagen auswählen', 'Öffne die für dich verfügbaren Schulungsunterlagen anhand ihres Titels und ihrer Kategorie.'],
      ['PDF-Dokumente', 'Hinterlegte PDF-Dateien werden über die jeweilige Dokumentaktion geöffnet.'],
      ['Verwaltung', 'Ausbilder können im Ausbilderbereich Unterlagen erstellen, importieren und ausdrücklich für Dienstgrade oder Mitarbeiter veröffentlichen.']]],
    'academy-tests': ['Prüfungen und Eignungstests der Police Academy.', [
      ['Prüfung auswählen', 'Lies die Angaben zur gewünschten Prüfung und öffne sie über die verfügbare Aktion.'],
      ['Prüfungsfenster', 'Die Prüfung öffnet sich in einem eigenen Fenster. Falls es blockiert wird, erlaube das Öffnen des Fensters.'],
      ['Abschluss', 'Beantworte die Fragen und reiche die Prüfung ein. Ergebnisse findest du im eigenen Modul.']]],
    'academy-pass': ['Dein persönlicher Ausbildungsfortschritt.', [['Ausbildung','Öffne deinen zugewiesenen Pass. Bestandene zugewiesene Prüfungen werden automatisch übernommen.'],['Praxis','Dein zugewiesener FTO bestätigt praktische Ausbildungsschritte.']]],
    'command-center': ['Führungsübersicht mit berechtigungsabhängigen Kennzahlen.', [['Kennzahlen','Öffne die zugrunde liegenden Module über die Schnellzugriffe.'],['Aktualisieren','Die Werte werden auf Anfrage geladen. Nicht verfügbare Werte sind keine Nullwerte.']]],
    'ai-assistant': ['Wissensassistent für freigegebene Rollenspiel-Unterlagen.', [['Quellen','Wähle bis zu drei freigegebene Texte.'],['Fragen','Sende nur RP-Inhalte ohne echte personenbezogene Daten. KI-Antworten sind keine verbindlichen Dienstanweisungen.']]],
    'academy-results': ['Deine gespeicherten Academy-Ergebnisse.', [
      ['Übersicht', 'Hier findest du die abgeschlossenen Prüfungen mit Punktzahl, Status und Datum.'],
      ['Rückfragen', 'Wende dich bei Unklarheiten zu deinem Ergebnis an die zuständige Police Academy.']]],
    wanted: ['BOLO – kurzfristige dienstliche Fahndungshinweise.', [
      ['Aktive Hinweise', 'Prüfe die vorhandenen Personen- und Fahrzeughinweise und öffne die Details.'],
      ['Ablauf', 'Abgelaufene oder geschlossene Einträge findest du im Archiv. BOLO ersetzt keinen offiziellen Haftbefehl.']],
      [['wanted.manage', 'Verwaltung', 'Erstelle und aktualisiere Hinweise mit den erforderlichen Beschreibungen und gegebenenfalls einem Ablaufdatum.']]],
    warrants: ['Übersicht der vorhandenen Haftbefehle.', [
      ['Haftbefehl finden', 'Nutze die Suche, um den benötigten Eintrag zu finden und seine Angaben zu prüfen.'],
      ['Aktueller Stand', 'Mit Aktualisieren rufst du die Liste erneut ab. Beachte den jeweils angezeigten Status.'],
      ['Übernehmen', 'Verwende die vorhandene Kopierfunktion, wenn du Angaben für die Dokumentation benötigst.']]],
    records: ['Ermittlungsakten, Berichte und interne Akten.', [
      ['Aktenart auswählen', 'Die Registerkarten zeigen nur die Aktenarten, für die du freigeschaltet bist.'],
      ['Akten finden', 'Suche nach Titel, Betreff oder Aktenzeichen und nutze die Seitennavigation.'],
      ['Bearbeitung', 'Öffne eine Akte. Verfügbare Bearbeitungs-, Archivierungs- und Freigabeaktionen richten sich nach deinen Rechten.']]],
    fines: ['Tatbestände, Geldstrafen und Wanteds nachschlagen.', [
      ['Tatbestand finden', 'Suche nach Paragraph, Vergehen, Gesetzbuch oder weiteren Angaben. Prüfe Geldstrafe, Wanteds und Hinweise.'],
      ['Tatbestand kopieren', 'Öffne Kopieren am rechten Tabellenrand, ergänze erforderliche Zusätze und kontrolliere die Vorschau.'],
      ['Miranda Warning', 'Die Rechtsbelehrung befindet sich oberhalb der Suche. Du kannst sie ausklappen oder direkt kopieren.']]],
    ifines: ['Interne Sanktionen und dienstliche Tatbestände.', [
      ['Katalog prüfen', 'Suche die einschlägige interne Vorschrift und prüfe die vorgesehenen Sanktionsarten.'],
      ['Berechtigungen', 'Die Festsetzung von Sanktionen und die Katalogverwaltung sind auf die dafür berechtigten Konten beschränkt.']],
      [['ifines.manage', 'Sanktion festsetzen', 'Wähle den betroffenen Mitarbeiter und die Sanktion aus und dokumentiere den Sachverhalt im vorgesehenen Formular.']]],
    'vehicle-catalog': ['Übersicht des dienstlichen Fahrzeugkatalogs.', [
      ['Fahrzeug finden', 'Suche nach Fahrzeugname oder Beschreibung und verwende die Klassenfilter.'],
      ['Hinweise', 'Beachte die hinterlegten Einsatzbereiche und fahrzeugbezogenen Informationen.']],
      [['vehicles.manage', 'Katalogpflege', 'Berechtigte Verwalter können Fahrzeuge anlegen, bearbeiten oder entfernen.']]],
    lawyers: ['Verzeichnis der Anwaltskammer.', [
      ['Person suchen', 'Durchsuche die Anwaltskammer anhand der angezeigten Personendaten.'],
      ['Einordnung', 'Rechtsanwälte und Anwärter sind getrennt aufgeführt. Prüfe Lizenz- und Erreichbarkeitsangaben.']]],
    gangs: ['Geschützter Aktenbereich des Gang Enforcement Detail.', [
      ['Beweisakten finden', 'Suche nach Aktenzeichen, Gruppierung oder Akteninhalt und nutze die Statusfilter.'],
      ['Details', 'Öffne eine Beweisakte, um Beschreibung, Tathergang und dokumentierte Beweismittel einzusehen.'],
      ['Vertraulichkeit', 'Zugriff und Bearbeitung sind an die vorgesehenen Rang- und Abteilungsfreigaben gebunden.']],
      [['gangs.evidence.manage', 'Bearbeiten', 'Berechtigte Mitarbeiter können Beweisakten erstellen, aktualisieren oder entfernen.']]],
    bonuses: ['Bonus-Einreichungen und freigegebene Finanzfunktionen.', [
      ['Einreichungen', 'Wenn dir der Bonusbereich freigegeben ist, findest du dort deine Einreichungen und deren Bearbeitungsstatus.'],
      ['Nachweise', 'Dokumentiere deine Tätigkeit und füge bei einer neuen Einreichung die erforderlichen Nachweise hinzu.']],
      [['bonuses.manage', 'Bonusverwaltung', 'Prüfe Einreichungen und verwalte Vormerkungen sowie Auszahlungen im vorgesehenen Verwaltungsbereich.'], ['accounting.view', 'Buchhaltung', 'Die Buchhaltung besitzt eine separate Freigabe. Dort findest du die freigegebenen Kontostands- und Buchungsinformationen.']]],
    system: ['Zentrale Systemverwaltung für Master-Konten.', [
      ['Benutzer', 'Prüfe ausstehende Registrierungen und verwalte Benutzerkonten sowie ihre Rangzuordnungen.'],
      ['Rangberechtigungen', 'Wähle einen Rang, suche nach Modulen und speichere die beabsichtigten Änderungen. Filter blenden andere Freigaben nur aus.'],
      ['Abteilungsberechtigungen', 'Prüfe die Auswirkungen zusätzlicher Abteilungsfreigaben. Die erste oder letzte Zuordnung kann den Geltungsbereich einer Permission verändern.'],
      ['Berechtigungskatalog', 'Die Nutzungsspalte hilft bei der Prüfung der Schlüssel. Eine fehlende statische Referenz ist kein sicherer Grund zum Löschen.']]],
    logs: ['Nachvollziehbarkeit dienstlicher Systemvorgänge.', [
      ['Einträge prüfen', 'Hier findest du die für dich freigegebenen Systemprotokolle.'],
      ['Einordnung', 'Beachte Zeitpunkt, ausführenden Benutzer und dokumentierte Aktion.']]]
  };
  const seenMemory = new Map();
  const prefix = 'lspd.pageGuide.v1.';
  const button = document.getElementById('lspdPageHelp');
  const dialog = document.getElementById('lspdPageGuide');
  if (!button || !dialog || typeof dialog.showModal !== 'function') return;
  const title = document.getElementById('lspdGuideTitle');
  const intro = document.getElementById('lspdGuideIntro');
  const list = document.getElementById('lspdGuideSteps');
  const optional = document.getElementById('lspdGuideOptional');
  const done = document.getElementById('lspdGuideDone');
  let context = null;
  let previousFocus = null;
  let shown = null;
  function seen(account) {
    // Merge acknowledgements made in another open browser tab before writing.
    if (!seenMemory.has(account)) seenMemory.set(account, new Set());
    const items = seenMemory.get(account);
    try {
      const value = JSON.parse(localStorage.getItem(prefix + account) || '[]');
      if (Array.isArray(value)) value.forEach(id => {
        if (typeof id === 'string' && Object.hasOwn(guides, id)) items.add(id);
      });
    } catch (_) {}
    return items;
  }
  function remember(ctx) {
    const items = seen(ctx.account);
    items.add(ctx.pageId);
    try { localStorage.setItem(prefix + ctx.account, JSON.stringify([...items])); } catch (_) {}
  }
  function appendStep(parent, heading, body) {
    const li = document.createElement('li');
    const strong = document.createElement('strong'); strong.textContent = heading;
    const p = document.createElement('p'); p.textContent = body;
    li.append(strong, p); parent.append(li);
  }
  function valid(ctx) {
    return !!ctx && window.__fibSessionReady === true && ctx.isCurrent();
  }
  function open() {
    if (!valid(context) || dialog.open) return;
    const guide = guides[context.pageId];
    if (!guide) return;
    const globalModal = document.getElementById('fibGlobalModalOverlay');
    if (globalModal?.classList.contains('open')) return;
    title.textContent = context.title;
    intro.textContent = guide[0];
    list.replaceChildren(); optional.replaceChildren();
    guide[1].forEach(([heading, body]) => appendStep(list, heading, body));
    const extras = (guide[2] || []).filter(([permission]) => context.hasPermission(permission));
    extras.forEach(([,heading,body]) => appendStep(optional, heading, body));
    document.getElementById('lspdGuideAdmin').hidden = !extras.length;
    previousFocus = document.activeElement;
    shown = context;
    dialog.showModal();
    done.focus();
  }
  function dismiss() {
    if (!dialog.open) return;
    if (valid(shown)) remember(shown);
    const focus = previousFocus;
    shown = null; previousFocus = null;
    dialog.close();
    if (focus?.isConnected && focus !== document.body) focus.focus({preventScroll:true});
  }
  function reset() {
    context = null; shown = null; previousFocus = null;
    if (dialog.open) dialog.close();
    button.hidden = true;
  }
  function pageReady(ctx) {
    reset();
    if (!ctx.account || !Object.hasOwn(guides, ctx.pageId) || !valid(ctx)) return;
    context = ctx;
    button.hidden = false;
    button.title = 'Kurzanleitung: ' + ctx.title;
    if (!seen(ctx.account).has(ctx.pageId)) open();
  }
  button.addEventListener('click', open);
  done.addEventListener('click', dismiss);
  document.getElementById('lspdGuideClose').addEventListener('click', dismiss);
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  window.addEventListener('fib-mdt:navigated', reset);
  window.addEventListener('fib-mdt:session-cleared', reset);
  window.LSPDPageGuide = { pageReady, reset };
})();
