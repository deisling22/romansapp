# KI-Anweisung: Frontend (Angular)

> Lies zuerst `00-projekt-uebersicht.md`. Die Sperre wurde aufgehoben; das
> Frontend deckt Dashboard, Planverwaltung, Gerichtskatalog, Einkaufsliste,
> Einstellungen und PWA-Offline ab.

## Ziel

Mobile-first UI fuer den kompletten Funktionsumfang: Dashboard, Planliste (inkl.
Erstellen/Kopieren/Loeschen), Plan-Detail mit Gerichtsliste und "gekocht"-Status,
Gerichtskatalog mit Suche/Filter/Galerie/Zutaten/Zubereitungsschritten mit Timer,
Einkaufsliste je Plan und Einstellungen.

## Struktur

Bereiche unter `src/app/`:

```
core/                  # API-Basis-URL, TypeScript-Models, API-Services
features/dashboard/    # Tageswerte, naechstes Gericht
features/plans/        # Planliste, Plan-Detail mit Gerichtsliste
features/dishes/       # Anlegen, Katalog, Detail mit Galerie/Zutaten/Schritten
features/shopping-list/# Einkaufsliste je Plan
features/settings/     # Profil-Einstellungen
```

Keine Auth-Guard-Features erstellen; die vorhandenen leeren Auth-Dateien bleiben
unveraendert.

## Routen und API

- `/plans`: laedt `GET /api/plans`; jede Planzeile fuehrt zu `/plans/:planId`.
- `/plans/:planId`: laedt `GET /api/plans/{planId}/dishes` und zeigt Name und Bild jedes
  Gerichts als mobile Kartenliste. Der Button "Gericht hinzufuegen" fuehrt zu
  `/plans/:planId/dishes/new`.
- `/plans/:planId/dishes/new`: reaktives Formular mit Feld "Name" und Pflicht-Bildfeld.
  Das Bild ueber `<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment">`
  aufnehmen oder aus der Galerie waehlen. Vor dem Absenden lokale Bildvorschau zeigen.
- Submit per `FormData` (`name`, `image`) an `POST /api/plans/{planId}/dishes`.
  Bei `201` zurueck zum Plan navigieren und das neue Gericht sichtbar anzeigen.

`environment.ts` enthaelt `apiUrl: 'http://localhost:8080/api'`. Das Bild-`src` wird aus
der Backend-Origin plus der relativen `imageUrl` gebildet; niemals eine lokale Dateipfad-URL
in HTML verwenden.

## Kern-Workflows (Stand 22.12.2026)

Massgeblich sind die "Leitlinien fuer den Kreislauf" in `00-projekt-uebersicht.md`.

- **Heute (`/`):** Reihenfolge "Als Naechstes" -> "Bald verbrauchen" -> Einkauf/Vorrat ->
  "Heute gegessen" (Naehrwerte, Kosten) -> "Fuer dich". Der Plan laedt unabhaengig von den
  Zahlen. Mahlzeit-Karte: "Jetzt kochen" (fuehrt mit `?cook=1` in den Kochmodus des Gerichts),
  bei fehlenden Zutaten "N Zutaten auf die Liste", sonst nur "Mehr" (Als gekocht markieren,
  Als Naechstes, Ans Ende, Tauschen, Ersetzen). Gekochte Karten sind kompakt.
  Wischen nach links = ans Ende, nach rechts = als Naechstes
  (`shared/swipe-actions.directive.ts`), jeweils sofort sichtbar und mit "Rueckgaengig".
  "Naechster Einkauf fuer": Stepper mit der zuletzt genutzten Anzahl Tage; die Linie
  "Einkauf bis hier" zeigt in der Liste, welche Gerichte dazugehoeren.
- **Heute mit Naehrwerten:** Wer in den Einstellungen das Abhaken einschaltet, bekommt statt
  der Mahlzeit-Karten das Tagesziel und eine Checkliste (`day-view.component.ts`), siehe
  `10-sportler-tag.md`. Vollstaendige Daten entscheiden mit (`tracksMeals`): Ein gespeicherter
  Stand einer aelteren Version zeigt bis zur ersten Antwort die bisherige Ansicht.
- **Gericht (`/dishes/:id`):** "Jetzt kochen" / "Als gekocht markieren", "Zum Plan hinzufuegen"
  (Planauswahl; `?plan=<id>` waehlt vor), Vorratsabgleich vom Server
  (`/availability`), Kochmodus endet mit "Fertig – gekocht". Timer laufen im naechsten Schritt
  und auf anderen Seiten weiter und melden sich mit Ton und Hinweis
  (`features/dishes/cooking-timers.service.ts`); im Kochmodus bleibt der Bildschirm an.
- **Gerichte (`/dishes`):** Suche und antippbare Arten filtern sofort aus dem letzten Stand,
  der Server bestaetigt. Filter und Scrollposition bleiben beim Zurueckgehen erhalten.
- **Einkauf (`/shopping-list`):** ein Eingabefeld ("2 Zwiebeln", "500 g Hackfleisch",
  `core/quick-add.ts`) mit Vorschlaegen aus dem Zutatenkatalog; Liste nach Warengruppen;
  Antippen = im Wagen, Wischen nach links oder "×" = entfernen
  (`shared/swipe-actions.directive.ts`); angehefteter Knopf "Einkauf abschliessen";
  Packungshinweis ("1 × 250 g"), wenn mehr im Vorrat landet als das Rezept braucht.
  Kein automatisches Buchen beim Verlassen, keine Erinnerungs-Toasts.
- **Vorrat (`/pantry`):** eigenes Tab. Ein Eingabefeld zum Ergaenzen, Menge und Ablaufdatum
  direkt aenderbar, "Aufgebraucht" / "Weggeworfen" statt "Entfernen". Wischen nach links =
  aufgebraucht; gespeichert wird erst nach Ablauf von "Rueckgaengig" oder beim Verlassen.
- **Bald verbrauchen (`features/pantry/use-soon-card`):** gemeinsame Karte fuer Heute und
  Vorrat mit Begruendung ("verbraucht Haehnchen + Sahne · 1 Zutat fehlt") und den Aktionen
  "Heute einplanen" (bzw. naechster offener Tag), "Fehlendes auf Liste", "Weniger davon".
- **Plaene:** Im Plan fuehrt "Aus Gerichten waehlen" in den Katalog (`/dishes?plan=<id>`).
- **Einrichtung beim ersten Start (`features/onboarding`, wird erst bei Bedarf geladen):**
  drei Antippen bis zum laufenden Plan: Ziel (Zeit, Familie, Eiweiss) -> Ernaehrung ->
  "Plan starten". Jede Antwort fuehrt von selbst weiter; die Fotos oben zeigen immer den
  Plan, wie er gerade steht. Getauscht wird nur, was nicht passt (Knopf oder Wischen nach
  links, mit "Rueckgaengig"). Gespeichert wird erst mit "Plan starten", in einer Anfrage;
  deren Antwort ist der fertige Startbildschirm.
  Die Auswahl (`starter-plan.ts`) laeuft im Browser: Ernaehrung filtert streng, das Ziel
  sortiert, aehnliche Gerichte liegen nie an zwei Tagen hintereinander. 14 Gerichte, bei
  kleiner Auswahl 7. `starter-dishes.ts` ist eine Kopie der Server-Gerichte, damit der Plan
  auch bei schlafendem Server sofort steht; ein e2e-Test vergleicht beide.
  Personenzahl beim ersten Start nach Ziel (2, 4 oder 1), spaeter der gespeicherte Wert; nur
  beim ersten Start wird auch die Einkaufsliste gefuellt. Wer ueberspringt, bekommt diese
  Vorgaben beim naechsten Mal. Erneut waehlen: Einstellungen.
- **Bewegung (`shared/motion.ts`):** Listenzeilen mit `data-flip` gleiten an ihren neuen Platz
  (`injectGlide()` vor der Aenderung aufrufen). Seiten blenden ineinander, das Foto eines
  angetippten Gerichts waechst in seine Seite (`appGrowPhoto` am Link). `<details>` oeffnet
  ueberall weich. Ausblenden (`animate.leave`) braucht eigene Keyframes, sonst laeuft es nicht.
  Bewegung zeigt immer, was sich geaendert hat; bei `prefers-reduced-motion` entfaellt sie.

## Reaktivitaet

- Jeder Screen zeigt zuerst den letzten Stand aus `SnapshotCacheService` (localStorage) und
  aktualisiert im Hintergrund ("Wird aktualisiert ...").
- Schreibende Listenaktionen (hinzufuegen, abhaken, entfernen, Einkauf abschliessen, gekocht)
  wirken sofort und werden bei Fehlern zurueckgerollt bzw. in die Outbox gelegt.
- Daten nur laden, wenn sie gebraucht werden (Zutatenkatalog erst beim Fokus bzw. beim
  Bearbeiten, Plaene erst beim Oeffnen der Planauswahl).
- "Heute" braucht genau zwei Requests: `GET /api/home` (Plan, Zahlen, "Bald verbrauchen")
  und `GET /api/recommendations`. Nach jeder Aktion auf dem Screen wird nur `/home` neu
  geladen; `MealScheduleComponent` bekommt den Plan als Input. "Als gekocht markieren"
  bekommt den neuen Zustand direkt mit der Antwort (`?view=home`), also ein Roundtrip.
- Wer Naehrwerte trackt: "Gegessen" wirkt sofort und wird ueber `MealLogService` gesendet; die
  Antwort ist der frische Startscreen. Nach 5 Minuten im Hintergrund oder an einem neuen Tag
  laedt "Heute" beim Zurueckkehren neu.
- Planliste, Gerichtkatalog (ungefiltert), Einkaufsliste, Vorrat und Zutatenvorschlaege
  haben ebenfalls einen Snapshot; die Anmeldung wird pro Sitzung nur einmal abgefragt.
- Aufwachendes Backend (ca. 100 s, siehe `05-deployment.md`): `ResilienceInterceptor`
  wiederholt lesende Requests nach Timeout (90 s) oder Gateway-Fehler bis zu dreimal,
  schreibende nie. Wartet ein Request laenger als 5 s, zeigt die App "Der Server startet
  gerade ..." (`BackendStatusService`).

## UX-Vorgaben

- Sichtbare UI-Texte auf Deutsch, Code auf Englisch.
- Mobile-first ab 375 px, grosse Touch-Ziele (mindestens 44 px).
- Lade-, Leer- und Fehlerzustand fuer Plan- und Gerichtsliste darstellen.
- Waehrend Upload: Submit deaktivieren und Fortschritts-/Ladetext zeigen.
- Fehlermeldungen des Backends nahe am Formular anzeigen, ohne die Eingabe zu verlieren.

- Naehrwerte eines Gerichts als ganze Zahl und immer aufgerundet anzeigen (`core/round-up.ts`).
- Bottom Sheets: `shared/bottom-sheet.component.ts` (natives `<dialog>`, bleibt ueber der
  Bildschirmtastatur). Klick-Ausdruecke im Template duerfen nie `false` ergeben, sonst bricht
  Angular die Standardaktion ab (Links, `<details>`, Formulare).

## Designsystem (Stand 22.10.2026, angelehnt an iOS 27)

- Vorbilder: Apple-Design-Award-2026-Apps (Tide Guide: klare Datendarstellung,
  Moonlitt: native Bedienelemente, Structured: scanbarer Tagesablauf, Guitar Wiz:
  Dynamic Type/Kontrast/nicht nur Farbe, The Outsiders: Fortschrittsringe) und
  Apple-Systemapps (Erinnerungen, Einstellungen, Health).
- iOS 27 erlaubt Liquid Glass "voll eingefaerbt": wir nutzen **nur opake Flaechen**,
  keine Transparenz/Blur. Tab-Bar, Menues und Toasts sind immer voll sichtbar.
- Tokens in `src/styles.scss` (Farben, Schriftstufen, Radien, Schatten) mit Hell-/Dunkel-
  und Hochkontrast-Varianten; wiederverwendbare Mixins in `src/styles/_ios.scss`
  (`card`, `grouped-list`, `grouped-row`, `button-filled|tinted|gray|small|plain`, `chip`).
  Komponenten nutzen `@use '../../../styles/ios';` und nur `var(--...)`-Farben,
  keine Hex-Werte ausser bewusst feste Farben (z. B. Icon-Kacheln, Reels).
- Schrift: Systemschrift (`-apple-system`/SF Pro), Groessen in rem nach iOS-Textstilen
  (Large Title 34, Title 1-3, Headline/Body 17, Subhead 15, Footnote 13, Caption 12).
- Akzentfarbe "Basilikum" `#1a7a43` (dunkel `#30d158`), Status immer mit Text/Symbol
  zusaetzlich zur Farbe (✓, ≡, !, ↺).
- Navigation: schwebende, opake Tab-Bar (Heute, Plaene, Gerichte, Einkauf, Vorrat) plus runder
  Aktionsknopf fuer Scannen und weitere Bereiche. Schalter (`input.switch`) statt Checkboxen
  fuer Einstellungen, abgerundete Abhak-Kreise in der Einkaufsliste.
- Globale Formularstile stehen in `:where(...)` (Spezifitaet 0), damit Komponenten sie
  ohne `!important` ueberschreiben koennen.
## Akzeptanzkriterien

- [ ] `npm run start` zeigt das Dashboard sowie unter `/plans` die Daten des Backends.
- [ ] Ein Plan oeffnet seine Gerichtsliste samt Bildern und kann Gerichte als gekocht markieren.
- [ ] Auf einem Smartphone kann ein Foto aufgenommen, mit Namen abgesendet und danach
  in der Gerichtsliste gesehen werden.
- [ ] Der Gerichtskatalog unterstuetzt Suche/Filter und zeigt Galerie, Zutaten und
  Zubereitungsschritte mit Timer.
- [ ] Die Einkaufsliste eines Plans laesst sich generieren und abhaken.
- [ ] Vom Oeffnen der App bis "gekocht" ist jeder Schritt des Kreislaufs ohne Umweg moeglich:
  fehlende Zutaten auf die Liste, Einkauf abschliessen, Vorrat stimmt, Kochmodus bucht ab.
- [ ] Ein bald ablaufender Artikel erscheint auf "Heute" mit einem einplanbaren Vorschlag.
- [ ] `ng build` laeuft fehlerfrei.
