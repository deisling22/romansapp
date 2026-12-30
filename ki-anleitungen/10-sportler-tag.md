# Sportler-Tag: Mahlzeiten abhaken, Snacks eintragen, Tagesziel sehen

> Umgesetzt am 30.12.2026. Lies zuerst `00-projekt-uebersicht.md`.
> Gestaltungsvorlage: [`design/sportler.html`](../design/sportler.html)

## Ziel

Wer auf Protein und Kalorien achtet, isst vier- bis sechsmal am Tag, oft dasselbe und oft
etwas Kleines. Beispiel: morgens Overnight Oats, mittags Protein-Shake **oder** Quark mit
Obst, abends Hähnchen mit Reis. "Heute" beantwortet ohne Scrollen drei Fragen:

1. Was esse ich als Nächstes? Ein Tipp hakt es ab.
2. Was hatte ich schon?
3. Reicht der Rest des Plans für mein Ziel?

Die dritte Frage können reine Kalorienzähler nicht beantworten, weil sie nur Gegessenes
kennen. Diese App kennt den Plan.

**Kein Sportler-Modus:** Der Schalter "Mahlzeiten und Snacks einzeln abhaken" in den
Einstellungen (`nutritionTrackingEnabled`) entscheidet. Ohne ihn bleibt "Heute", wie es war.

## So funktioniert der Bildschirm

- **Der Tag ist eine Checkliste.** Erledigtes ist kompakt, die nächste Mahlzeit groß,
  Kommendes klein. Ab fünf erledigten Mahlzeiten klappen die ältesten zu einer Zeile
  zusammen, damit "Gegessen" im sichtbaren Bereich bleibt.
- **"Gegessen" ist ein Tipp ohne Rückfrage.** Der Hinweis nennt den Zuwachs und bietet
  "Rückgängig"; später geht es über den Kreis. Nach jeder Änderung reagiert die Liste eine
  halbe Sekunde nicht, weil sonst ein Doppeltipp die nachrückende Mahlzeit treffen würde.
  Bottom Sheets schützen sich beim Öffnen und Schließen genauso.
- **Als Nächstes** kommt die erste offene Mahlzeit, deren Zeitfenster noch läuft
  (`SLOT_ENDS` in `day.ts`). Eine vergessene bleibt als "noch offen" stehen, ohne Rot, und hält
  den Tag nicht auf.
- **Shake oder Quark:** Stehen in einem Slot mehrere kleine Gerichte, zeigt die Karte die
  nächsten zwei als Umschalter. Das nicht gewählte bleibt vorn im Plan und kommt morgen.
- **Snack eintragen sind zwei Tipps**, auch über das +-Menü von jedem Tab. Oben steht, was
  die Lücke füllt. Neues braucht nur Name, Protein und Kalorien und wird gemerkt. "Für später"
  plant ihn für heute ein.
- **Der Balken besteht aus den Mahlzeiten:** gegessen (Bernstein), geplant (Yuzu), fehlt
  (grau). Die drei Zahlen darunter ergeben das Ziel. Darüber hinaus markiert ein Strich das
  Ziel, eine Warnfarbe gibt es nicht. Ohne Ziel steht dort "Ziel festlegen".
- **Tipp auf eine Zeile** öffnet halbe Portionen, "Stattdessen heute" und "Im Plan ersetzen"
  (beide mit Unterschied in Gramm), fehlende Zutaten auf die Liste und "Heute auslassen".
- **Nach der letzten Mahlzeit** (oder ab 20 Uhr) zeigt eine Karte die Vorbereitung für morgen
  (`advancePrepNote`), zum Beispiel Overnight Oats ansetzen.
- **Die nächsten Tage** haben eine Zeile je Tag mit Fotos, Protein und Lücke.

## Regeln

**Buchen.** Jede Mahlzeit hat eine ID, die der Browser vergibt.
`PUT /api/meal-log/{id}` bucht sie genau einmal; bei bekannter ID ändern sich nur die
Portionen. `DELETE` nimmt sie zurück und stellt Vorrat, Planposition und Werte wieder her.
Das Kochprotokoll merkt sich dafür, was tatsächlich abgebucht wurde (`cook_log_stock`) und wie
der Planeintrag vorher stand. Haken zwei Geräte dieselbe geplante Mahlzeit oder dieselben Reste
ab, zählt sie einmal.

**Tageszeiten.** Zu Frühstück, Mittag- und Abendessen kommen `MORNING_SNACK`,
`AFTERNOON_SNACK` und `EVENING_SNACK`. Ein Slot erscheint nur, wenn ein aktiver Plan ihn füllt.
Ein ungeplanter Snack verdrängt nichts. Ein Snack zählt für eine Person, das Abendessen für den
Haushalt.

**Snacks sind normale Gerichte** mit dem Tag `snack`; so laufen sie durch Einkaufsliste und
Vorrat, und Proteinpulver steht auf der Liste, bevor es leer ist. Die Tags `snack` und
`frühstück` bestimmen den üblichen Slot. Solche Gerichte erscheinen nicht in Startplan,
Empfehlungen und "Bald verbrauchen", geplante Snacks nicht in Abstimmungen. Eigene Snacks
reisen im `PUT` mit (`snack: { name, calories, protein }`): Derselbe Name ist derselbe Snack,
die zuletzt eingegebenen Werte gelten. Kalorien und Protein am Gericht zählen nur, solange es keine
Zutaten hat.

**Zahlen.** Mengen rechnet `IngredientMatcher.baseFactor` in Gramm um ("4 Stk." Brötchen =
240 g). Angezeigt wird überall aufgerundet (`core/round-up.ts`), damit ein Gericht auf jedem
Bildschirm dieselben Werte hat. Ohne eigenes Ziel gelten 2 g Protein je kg Körpergewicht.

**Nur auf diesem Gerät und nur heute** (`DayNotes`): ausgelassen, "Für später", die Wahl
zwischen Shake und Quark, Portionen offener Mahlzeiten, erledigte Vorbereitung. Der Dienst
dafür überlebt die Seite, weil "Rückgängig" auch nach einem Tab-Wechsel noch wirken muss.

**Ohne Empfang** wird erst gespeichert, dann gesendet, siehe `04-pwa-offline.md`.

## Wo steht was

| Aufgabe | Datei |
|---|---|
| Tag berechnen: offene Häkchen und Notizen über dem Serverstand (reine Funktionen) | `features/dashboard/day.ts` |
| Checkliste und alle Aktionen | `features/dashboard/day-view.component.*`, `day-notes.service.ts` |
| Laden, Tageswechsel, alte Antworten erkennen | `features/dashboard/dashboard.component.ts` |
| Balken, nächste Tage | `day-goal.component.ts`, `days-ahead.component.ts` |
| Bottom Sheets (werden nach dem Start geladen) | `meal-sheet.component.*`, `snack-sheet.component.*`, `shared/bottom-sheet.component.ts` |
| Warteschlange für Häkchen | `core/meal-log.service.ts` |
| Buchen, Zurücknehmen, Snacks | Backend `meallog/`, `schedule/CookingService.java` |
| Tests | `MealLogTest.java`, `day.spec.ts`, `meal-log.service.spec.ts`, `dashboard.component.spec.ts`, `e2e/day-view.spec.ts` |

## Annahmen

- **Zahlen über dem Plan** und **"Gegessen" statt "Jetzt kochen" als Hauptaktion** weichen von
  den Leitlinien 1 und 2 ab, aber nur bei eingeschalteten Nährwerten.
- **Eine Person je Haushalt trackt.** Profil und Kochprotokoll gelten für den Haushalt,
  "gegessen" ist aber persönlich. Ein eigenes Protokoll je Konto wäre ein späterer Schritt.
- **Eine Änderung am Gericht ändert auch vergangene Tage**, weil Werte aus dem Gericht
  berechnet und nicht je Mahlzeit gespeichert werden.

## Bewusst weggelassen

- **Eigener Tagebuch-Tab:** Dieselbe Mahlzeit stünde an zwei Orten.
- **Große Ringe ganz oben:** Sie schieben das Abhaken nach unten.
- **Feste Uhrzeiten:** Die App plant absichtlich ohne Termine.
- **Barcode-Scanner und Lebensmitteldatenbank:** erst, wenn die eigenen Snacks nicht reichen.
- **Serien und Abzeichen für Kalorien:** Das belohnt schnell das falsche Verhalten.

## Offen

- **Dauerhafte Datenbank in Produktion.** Render Free verliert mit H2 im Speicher beim
  Einschlafen alle Häkchen, siehe `05-deployment.md`. Fürs Tracken ist das zu wenig.
- Ein Gericht lässt sich noch nicht wieder aus einem Plan entfernen, nur ersetzen.
