# Hofzeit

Unser gemeinsamer Plan für Familie, Haus und Grundstück. Für **Béla, Petra, Ric, Nadine, Tayler und Faye**.

Das Design basiert auf dem bestätigten „Abendlicht“-Entwurf: dunkler Kopfbereich mit einem dezenten warmen Verlauf, heller Hintergrund, deutlich abgesetzte Karten, große Schrift und beschriftete Navigation.

## Erste Version

- Übersicht mit offenen Einladungen, heutigen Terminen und Schichten, nächsten Aktionen, Aufgaben und Abholterminen.
- Aktionen mit ausgewählten Eingeladenen, Zusagen / Vielleicht / Absagen, Kommentaren und ausdrücklich markiertem „Gesehen“. Der Ersteller bestätigt oder verwirft den Termin.
- Kindertermine: Tayler und Faye schlagen eigene Termine vor. Vor Freigabe sehen sie nur das jeweilige Kind, Ric und Nadine. Kinderänderungen brauchen erneut Freigabe. Die Eltern können selbst Termine für die Kinder eintragen.
- Monatskalender mit Personenfilter und ausführlicher Tagesliste; Urlaub, Abwesenheiten, Ferien und einzelne schulfreie Tage.
- Persönliche Schichtvorlagen, wochenweises Eintragen und einzelne Zusatzschichten. Ric: Früh 05:45–13:45, Spät 13:45–21:45, Nacht 21:45–05:45. Nachtwoche beginnt Sonntag, wahlweise 18:45, 19:45 oder 21:45. Hinfahrt eine Stunde vorher. Reguläres Ende auch bei frühem Sonntagbeginn 05:45, im einzelnen Termin änderbar.
- Nadine kann eigene Dienste mit beliebigen Uhrzeiten als Vorlagen anlegen und für ausgewählte Tage übernehmen.
- Offene Aufgaben übernehmen und erledigen; gemeinsame Einkaufsliste.
- Abfallkalender aus `.ics`-Dateien, inklusive Wiederholungen und Duplikaterkennung.
- Installationsmanifest für Android und iPhone, lokale App-Symbole, JSON-Export des sichtbaren Stands.

## Wichtig: Demo und Familienbetrieb

Ohne Supabase-Konfiguration startet die App mit **„Demo ausprobieren“**. Dieser Modus nutzt Beispieldaten und speichert nur im jeweiligen Browser. Der Personenwechsel ist eine Demo-Funktion, **kein Login und keine gemeinsame Datenbank**.

GitHub Pages stellt die Oberfläche öffentlich bereit. Echte Kalenderdaten liegen ausschließlich im getrennten Supabase-Projekt und sind nur über freigeschaltete Konten zugänglich. Ein öffentlicher App-Link allein gibt keinen Zugriff auf die Familie. Im Familienbetrieb gibt es keinen Personenwechsel.

**Die Veröffentlichung auf Pages allein reicht deshalb noch nicht für die gemeinsame Nutzung auf mehreren Handys.** Für echte Familienzugänge den Abschnitt „Familienbetrieb einrichten“ ausführen.

## Auf GitHub Pages veröffentlichen

1. Im Repository **Settings → Pages → Build and deployment → Source: GitHub Actions** wählen.
2. Unter **Actions** den Workflow „Prüfen und auf GitHub Pages veröffentlichen“ starten (Run workflow), Die Veröffentlichung startet bewusst erst mit diesem manuellen Aufruf. Pushes auf `main` prüfen und bauen zunächst nur die App.
3. Nach erfolgreicher Ausführung lautet die Adresse: **https://ricfritzsche89.github.io/Hofzeit/**.

Auch spätere Änderungen werden durch einen erneuten manuellen Workflow-Aufruf veröffentlicht. Der Workflow installiert die festgeschriebenen Abhängigkeiten, führt die Tests aus, baut die App und veröffentlicht ausschließlich `dist/`. Relative Pfade und Hash-Navigation funktionieren auch unter dem Unterverzeichnis `/Hofzeit/`.

## Familienbetrieb einrichten

Eine einmalige Einrichtung; danach nutzt jeder einfach den App-Link und seinen eigenen Zugang.

1. Ein Supabase-Projekt erstellen, bevorzugt in einer EU-Region. Projektpasswort privat aufbewahren. Eventuelle Kosten und Tarifgrenzen im Anbieter-Dashboard prüfen.
2. Im **SQL Editor** die Datei [`supabase/001_hofzeit.sql`](supabase/001_hofzeit.sql) ausführen. Sie erstellt eine leere Familienablage, die sechs Mitglieder sowie die Berechtigungen. Die SQL-Datei enthält keine echten Termine oder Zugangsdaten. Wiederholtes Ausführen überschreibt vorhandene Familiendaten nicht.
3. Unter **Authentication → Providers / Sign In** E-Mail/Passwort verwenden und öffentliche Neuregistrierungen deaktivieren. Unter **Authentication → Users → Add user → Create user** die sechs Konten anlegen, jeweils mit eigener E-Mail-Adresse und sicherem Passwort. „Auto Confirm User“ aktivieren. Kindern kann ein von den Eltern verwalteter E-Mail-Zugang zugeordnet werden. Zugangsdaten privat übergeben.
4. Im privaten SQL Editor die Vorlage [`supabase/002_accounts.example.sql`](supabase/002_accounts.example.sql) öffnen und die Platzhalter durch die angelegten E-Mail-Adressen ersetzen. Ausführen. Die abschließende Abfrage muss für alle sechs Personen eine `user_id` zeigen. **Ausgefüllte Kontenzuordnung niemals ins öffentliche Repository übernehmen.**
5. Unter **Authentication → URL Configuration** als Site URL `https://ricfritzsche89.github.io/Hofzeit/` und dieselbe URL als erlaubte Redirect URL hinterlegen. Für zuverlässig zugestellte Passwort-E-Mails den E-Mail-Versand/SMTP des Projekts konfigurieren.
6. Im Supabase-Dashboard die **Project URL** und den **Publishable Key** (alternativ den älteren öffentlichen `anon`-Key) kopieren. Der Schlüssel ist für Browser bestimmt. **Niemals den Secret-/`service_role`-Key verwenden.**
7. Auf GitHub unter **Settings → Secrets and variables → Actions → Variables** zwei Repository-Variablen anlegen:
   - `VITE_SUPABASE_URL`: die Projekt-URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: der öffentliche Publishable Key
8. Den Pages-Workflow erneut ausführen. Die Startseite bietet jetzt zusätzlich die echte Anmeldung an.
9. Mit zwei unterschiedlichen Konten auf zwei Geräten testen: Aktion erstellen, beim anderen antworten, Stand aktualisieren. Anschließend Kindervorschlag und Freigabe testen. Erst danach echte Familientermine eintragen.

Die SQL-Tests führen die echten Datenbankfunktionen in lokalem PostgreSQL (PGlite) aus. Ein Live-Test gegen das eigene Supabase-Projekt ist trotzdem nötig: Projektkonfiguration, Konto-Zuordnung, E-Mail-Versand und Netzverbindung können lokal nicht geprüft werden.

## Berechtigungen und Speicherung

- Konten sind über die unveränderliche Supabase-User-ID zugeordnet; der Browser kann seine Rolle nicht wählen.
- Tabellen liegen im nicht öffentlichen Schema `hofzeit_private`, ohne Leserechte für Browserrollen und mit aktiviertem RLS. Ausschließlich `hofzeit_snapshot` und `hofzeit_command` sind für angemeldete Konten ausführbar; beide prüfen die Mitgliedschaft serverseitig.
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

Für lokale echte Anmeldung `.env.example` nach `.env.local` kopieren und dort die zwei öffentlichen Supabase-Werte eintragen. Ohne diese Datei funktioniert die Demo. Lokale URL zusätzlich in Supabase als Redirect freigeben, falls Passwort-Reset getestet wird.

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
