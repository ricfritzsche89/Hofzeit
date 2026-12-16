# Hofzeit

Unser gemeinsamer Plan für Familie, Haus und Grundstück. Für **Béla, Petra, Ric, Nadine, Tayler und Fee**.

Das Design basiert auf dem bestätigten „Abendlicht“-Entwurf: dunkler Kopfbereich mit einem dezenten warmen Verlauf, heller Hintergrund, deutlich abgesetzte Karten, große Schrift und beschriftete Navigation.

## Erste Version

- Wochenplan direkt auf der Startseite: sechs Personen als Zeilen, Montag bis Sonntag als Spalten, kompakter Header und Wechsel zur vorigen/nächsten Woche. Schichten, Abwesenheiten und Schule sind direkt sichtbar; Antippen zeigt alle Uhrzeiten und Tagesdetails. Offene Rückfragen erscheinen nur bei Bedarf kompakt oberhalb. Zusätzliche Wochentermine stehen gesammelt darunter.
- Aktionen mit ausgewählten Eingeladenen, Zusagen / Vielleicht / Absagen, Kommentaren und ausdrücklich markiertem „Gesehen“. Der Ersteller bestätigt oder verwirft den Termin.
- Kindertermine: Tayler und Fee schlagen eigene Termine vor. Vor Freigabe sehen sie nur das jeweilige Kind, Ric und Nadine. Kinderänderungen brauchen erneut Freigabe. Die Eltern können selbst Termine für die Kinder eintragen.
- Kalender startet als Wochenübersicht; die Monatsansicht bleibt auswählbar. Personenfilter sowie Urlaub, Abwesenheiten, Ferien und einzelne schulfreie Tage. Für Kinder gilt die offen erklärte Grundregel Mo–Fr Schule / Wochenende schulfrei, die eingetragene schulfreie Tage überschreiben. Ein leeres Erwachsenenfeld bedeutet unbekannten Stand, keine Zusage oder bestätigte Anwesenheit.
- Persönliche Schichtvorlagen, wochenweises Eintragen und einzelne Zusatzschichten. Ric: Früh 05:45–13:45, Spät 13:45–21:45, Nacht 21:45–05:45. Nachtwoche beginnt Sonntag, wahlweise 18:45, 19:45 oder 21:45. Hinfahrt eine Stunde vorher. Reguläres Ende auch bei frühem Sonntagbeginn 05:45, im einzelnen Termin änderbar.
- Nadine kann eigene Dienste mit beliebigen Uhrzeiten als Vorlagen anlegen und für ausgewählte Tage übernehmen.
- Offene Aufgaben übernehmen und erledigen; gemeinsame Einkaufsliste.
- Abfallkalender aus `.ics`-Dateien, inklusive Wiederholungen und Duplikaterkennung.
- Installationsmanifest für Android und iPhone, lokale App-Symbole, JSON-Export des sichtbaren Stands.

## Anmeldung

Die Familie meldet sich mit **Name und PIN** an. Beim allerersten Login gilt für jede Person die **Start-PIN `1234`**. Danach muss sofort eine eigene PIN mit **4 bis 12 Ziffern** zweimal eingegeben werden. Vor diesem Wechsel gibt die Datenbank keine Familiendaten frei. Nach dem Wechsel funktioniert `1234` für dieses Konto nicht mehr.

Die Start-PIN ist absichtlich einfach und allen bekannt. Deshalb sollen alle sechs Personen ihren Erstlogin selbst zeitnah abschließen. Die eigene PIN bitte niemandem mitteilen. PINs und das Supabase-Verwaltungspasswort gehören niemals ins Repository.

E-Mail-Adressen müssen in der App nicht eingegeben werden. Intern verwendet der Server fest zugeordnete Supabase-Auth-Konten mit technischen Adressen. Die eingegebene PIN wird serverseitig mit einem privaten Kontoschlüssel in ein Auth-Passwort abgeleitet; Supabase Auth speichert dessen Hash. Der private Schlüssel verlässt die Edge Function / Datenbank nicht. Nach fünf Anmeldeversuchen pro Konto gilt eine 15-minütige Sperre; eine erfolgreiche Anmeldung setzt den Zähler zurück.

## Projektstatus und Veröffentlichung

Das Supabase-Projekt ist eingerichtet, alle sechs Konten sind angelegt, und die App enthält dessen **öffentliche** Projektadresse und Publishable Key in `src/config.js`. Ein Publishable Key darf in einer Browser-App stehen und verleiht keinen Verwaltungszugriff. `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` können die Werte optional überschreiben.

1. Im Repository **Settings → Pages → Build and deployment → Source: GitHub Actions** wählen.
2. Unter **Actions** den Workflow „Prüfen und auf GitHub Pages veröffentlichen“ manuell starten (**Run workflow**).
3. Nach erfolgreicher Ausführung: **https://ricfritzsche89.github.io/Hofzeit/**.

Pushes auf `main` prüfen und bauen zunächst nur die App. Auch spätere Änderungen werden durch einen erneuten manuellen Workflow-Aufruf veröffentlicht. Der Workflow führt Tests aus und veröffentlicht ausschließlich `dist/`. Relative Pfade und Hash-Navigation funktionieren unter `/Hofzeit/`.

**„Demo ausprobieren“** ist weiterhin verfügbar. Dieser Modus verwendet ausschließlich lokale Beispieldaten, keine Familiendaten. Der Personenwechsel existiert nur dort und ist kein Login.

## Supabase-Einrichtung reproduzieren (Administration)

Für ein neues Projekt:

1. `supabase/001_hofzeit.sql` und danach `supabase/003_name_pin.sql` im SQL Editor ausführen oder als Migrationen anwenden. `002_accounts.example.sql` gehört zum früheren E-Mail-Login und wird nicht mehr benötigt.
2. Die Edge Function `hofzeit-access` aus `supabase/functions/hofzeit-access/index.ts` mit `verify_jwt=false` bereitstellen. Sie prüft Login, Sitzungen und PIN-Wechsel selbst. Die Supabase-Runtime stellt `SUPABASE_URL`, `SUPABASE_ANON_KEY` und den ausschließlich serverseitigen `SUPABASE_SERVICE_ROLE_KEY` bereit. Keine Verwaltungs-Keys in Browsercode eintragen.
3. Die sechs Konten einmalig über die serverseitige Provisionierungsaktion anlegen. Diese Aktion benötigt entweder den Service-Role-Zugang oder einen zufälligen, zeitlich begrenzten Einmal-Token, dessen Hash privat in `hofzeit_private.provision_access` liegt. Der Einmalzugang wird nach Abschluss gesperrt. Die sechs realen Konten im aktuellen Projekt sind bereits provisioniert. Eine erneute Bereitstellung setzt bestehende PINs nicht zurück.
4. Projektadresse und öffentlichen Key in `src/config.js` oder den GitHub-Variablen konfigurieren und die App erneut bauen.
5. Erstlogin mit Name/`1234`, erzwungenen Wechsel und Anmeldung mit eigener PIN prüfen. Tatsächliche eigene PINs legen die Familienmitglieder selbst fest.

Ein Supabase-Account-Passwort ist weder der App-PIN noch ein öffentlicher Projektschlüssel. Eine PIN kann nicht angezeigt werden. Das spätere Zurücksetzen vergessener PINs erfordert eine administrative Rücksetzung des Auth-Passworts mit derselben serverseitigen Ableitung sowie `hofzeit_pin_ready=false` und die Abmeldung alter Sitzungen. Es ist noch keine Selbstbedienungsfunktion für PIN-Rücksetzungen vorhanden.

## Berechtigungen und Speicherung

- Konten sind über die unveränderliche Supabase-User-ID zugeordnet; der Browser kann seine Rolle nicht wählen.
- Tabellen liegen im nicht öffentlichen Schema `hofzeit_private`, ohne Leserechte für Browserrollen und mit aktiviertem RLS. Ausschließlich `hofzeit_snapshot` und `hofzeit_command` sind für angemeldete Konten ausführbar; beide prüfen die Mitgliedschaft, eine aktive Sitzung und den abgeschlossenen Erst-PIN-Wechsel serverseitig.
- Die Datenbank prüft jede Änderung: eigene Rückmeldungen, eigene Schichten/Vorlagen, Kinderfreigaben nur durch Ric/Nadine, Terminbestätigung nur durch den Ersteller.
- Für diese kleine Familie wird der Zustand als JSON-Dokument gespeichert. Ein Datenbank-Zeilenlock serialisiert Änderungen. Gleichzeitige Antworten und Aufgabenübernahmen überschreiben sich deshalb nicht.
- Kinderentwürfe werden **vor** der Rückgabe aus der Datenbank herausgefiltert. Eltern sehen alle Kinderentwürfe, andere Personen nur freigegebene Termine.
- Im Familienbetrieb wird kein Kalenderzustand dauerhaft im Browser gespeichert. Die Auth-Sitzung wird vom Supabase-Client verwaltet. Die Anmeldung bleibt auf dem Gerät erhalten; auf gemeinsam genutzten Geräten abmelden.
- Sichtbare Familieninformationen stehen allen sechs freigeschalteten Personen zur Verfügung. Zusätzliche private Kalender / Haushaltssichtbarkeit sind noch nicht umgesetzt.
- Synchronisierung: nach jedem Speichern sofort, sonst im sichtbaren Fenster ungefähr alle 30 Sekunden, außerdem manuell über „Aktualisieren“. Während Formulare bearbeitet werden, erfolgt kein automatischer Austausch der Oberfläche.
- Keine stillen Offline-Schreibvorgänge: ohne Netz wird eine Fehlermeldung angezeigt. Gleichzeitige Bearbeitungen desselben Termins überschreiben aktuell den vorherigen Terminstand; Rückmeldungen werden bei Terminänderungen bewusst zurückgesetzt.
- Sicherung: Supabase-Backups gemäß gewähltem Tarif einrichten. Der JSON-Export ist eine zusätzliche lesbare Momentaufnahme, kein automatisches Wiederherstellungssystem.

## Lokal entwickeln

Voraussetzung: Node.js 22 oder neuer.

```sh
npm ci
npm run dev
```

Die öffentliche Projektkonfiguration ist bereits in `src/config.js` hinterlegt. `.env.local` kann sie für ein anderes Testprojekt überschreiben. Die Edge Function erlaubt CORS für die GitHub-Pages-Domain und `localhost:5173` / `127.0.0.1:5173`.

```sh
npm test
npm run build
npm run preview
```

## Grenzen dieser Version

- Noch keine Push-Erinnerungen, kein Offline-Cache und kein Hintergrundabgleich. Installation auf dem Startbildschirm ist vorbereitet; echte Geräte müssen vor Familienstart geprüft werden.
- Noch keine Serienregeln für normale Termine, keine Terminabstimmung über mehrere Alternativdaten und keine automatischen Schichtzyklen.
- Schulferien werden manuell als Zeiträume eingetragen. Beim Abfallkalender werden `.ics`-Dateien importiert, nicht dauerhaft abonniert; bei Änderungen erneut importieren. Stornierungen bereits importierter Abholtermine müssen manuell gelöscht werden.
- Schichtwochen werden nach dem Montag benannt. Das Ersetzen einer Woche umfasst Sonntag davor bis Samstag; nachfolgende Zusatzschichten anschließend ergänzen. Pro Person und Schichtbeginn-Datum ist ein Diensteintrag vorgesehen.
- Keine automatische Rückfahrt oder Schlafzeit nach Nachtschicht; Hinfahrt wird bei Kollisionen berücksichtigt.
- Feiertags-/Schulfrei-Einträge sind Informationen, keine automatische Zusage zu Grundstücksarbeiten.

## Quellen für die Einrichtung

- [GitHub Pages mit Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Supabase Zugriffsschutz](https://supabase.com/docs/guides/database/postgres/row-level-security)
