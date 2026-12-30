# KI-Anweisung: Mobilitaet, PWA und Offline

> Lies zuerst `00-projekt-uebersicht.md`. Die Sperre wurde aufgehoben; PWA und
> Offline-Speicherung fuer die Einkaufsliste sind aktiv umzusetzen.

## Umgang mit Smartphone-Fotos

Der Minimal-Use-Case nutzt den nativen Dateiauswahldialog des mobilen Browsers:

```html
<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment">
```

Das erlaubt auf vielen Android- und iOS-Geraeten Kamera oder Galerie. Die Funktion muss
auch ohne installierbare PWA im mobilen Browser funktionieren.

## Umsetzung

- `ng add @angular/pwa`: Manifest, iOS-Metadaten und Service Worker.
- Cache-Strategie fuer statische App-Ressourcen und lesbare API-Daten (`ngsw-config.json`).
- IndexedDB/Dexie mit Outbox-Pattern fuer offline abhakbare Einkaufslisten-Eintraege;
  beim Wiederverbinden werden ausstehende Aenderungen an das Backend gesendet.
- "Einkauf abschliessen" wird offline (oder bei gestoerter Verbindung) als ein Eintrag in
  `checkoutOutbox` vorgemerkt und automatisch nachgebucht (`ShoppingListOutboxService`,
  Wiederholung alle 30 s, beim App-Start und beim `online`-Ereignis). Der Request enthaelt
  die Artikel-IDs und ist damit wiederholbar.
- Mahlzeiten abhaken (`MealLogService`): Jedes Haekchen liegt zuerst in `localStorage`
  (Schluessel `meal-log`), hoechstens ein Eintrag je Mahlzeit, der letzte Stand gilt. Gesendet
  wird der Reihe nach, beim App-Start, beim `online`-Ereignis, beim Zurueckkehren in die App
  und sonst alle 30 s. Die Mahlzeit-ID kommt vom Browser, eine Wiederholung bucht deshalb nicht
  doppelt; `eatenAt` sorgt dafuer, dass ein Haekchen von 23:50 Uhr zum richtigen Tag zaehlt.
  Lehnt der Server einen Eintrag ab (4xx ausser 409), wird er mit Hinweis verworfen, damit er
  die anderen nicht aufhaelt. "Heute" legt offene Eintraege ueber den Serverstand (`day.ts`).
- Am naechsten Morgen zeigt "Heute" sofort den richtigen Tag, auch wenn der Server noch
  schlaeft: Der letzte Stand enthaelt die Mahlzeiten der naechsten Tage (`carryOver`).
- Der Service Worker antwortet nach 5 s ohne Netz-Antwort aus seinem Zwischenspeicher, morgens
  also mit dem Stand von gestern Abend. "Heute" erkennt das an `asOf` (nicht neuer als der
  angezeigte Stand), behaelt den Tag und fragt alle 30 s erneut, bis der Server antwortet.
- Letzter bekannter Stand je Screen in `localStorage` (`SnapshotCacheService`), damit die
  App auch bei schlafendem Backend sofort Inhalte zeigt.
- Offline-Indikator in der App-Leiste und Update-Hinweis via `SwUpdate`.
- Installation auf Android und iOS auf echten Geraeten testen.

## Akzeptanzkriterien

- [ ] Die App laesst sich als PWA installieren (Manifest + Service Worker aktiv).
- [ ] Bereits geladene Plaene, Gerichte und Einkaufslisten sind offline sichtbar.
- [ ] Ein Abhaken der Einkaufsliste offline wird per Outbox nachtraeglich synchronisiert.
- [ ] Ein offline abgeschlossener Einkauf landet nach dem Wiederverbinden ohne weiteres
  Zutun im Vorrat.
- [ ] Ein offline gesetztes Haekchen bei einer Mahlzeit uebersteht den Neustart der App und wird
  danach genau einmal gebucht.
- [ ] Ein Offline-Indikator und ein Update-Hinweis sind sichtbar.
