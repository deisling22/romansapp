import { Page, test as baseTest } from '@playwright/test';
import { STARTER_DISHES } from '../src/app/features/onboarding/starter-dishes';
import { API_URL, expect, openTab, test } from './fixtures';

test.describe('Hauptanwendungsfälle', () => {
  test('Creator: lokale Bilder und reduzierte Bewegung beim Profilwechsel', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/#/creators');
    await page.getByRole('button', { name: 'Lea Winter' }).click();
    await expect(page.locator('.reel-feed video')).toHaveCount(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.reel-feed video')).toHaveCount(0);
    const roman = page.getByRole('link', { name: 'Profil von Giga Roman öffnen' });
    await page.getByRole('button', { name: 'Giga Roman' }).click();
    await expect(roman).toBeInViewport();
    await expect(roman.locator('.reel-content')).toHaveCSS('animation-name', 'none');
    await roman.click();
    await expect(page.locator('.profile-header img')).toHaveAttribute('src', 'assets/creators/gigaroman.webp');
    await page.locator('.profile-cover, .profile-header img').first().waitFor();
    await expect(page.locator('.profile-cover')).toBeVisible();
    await page.locator('.profile-cover, .profile-header img').evaluateAll(images => Promise.all(images.map(image => (image as HTMLImageElement).decode())));
  });

  test('Darstellung bleibt auf diesem Gerät gespeichert', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/#/settings');
    await page.getByRole('combobox', { name: 'Darstellung' }).selectOption('dark');
    await page.getByLabel('Kontrast erhöhen').check();
    await page.reload();
    await expect(page.getByLabel('Kontrast erhöhen')).toBeChecked();
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(23, 37, 31)');
    await page.locator('#theme').selectOption('system');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 254, 248)');
  });

  test('Heute-Ansicht zeigt die nächsten Gerichte', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Heute' })).toBeVisible();
    await expect(page.locator('#meal-schedule-title')).toBeVisible();
    // One primary action per meal; everything else sits behind "Mehr"
    const firstCard = page.locator('article.meal-card.featured');
    await expect(firstCard).toHaveCount(1);
    await expect(firstCard.locator('.meta')).toContainText('Portion');
    await expect(firstCard.getByRole('link', { name: 'Jetzt kochen' })).toBeVisible();
    await expect(firstCard.getByRole('button', { name: /Weitere Aktionen/ })).toBeVisible();
    await expect(firstCard.getByRole('button', { name: 'Als gekocht markieren' })).toHaveCount(0);
  });

  test('Heute: nach links wischen setzt ein Gericht ans Ende, Rückgängig holt es zurück', async ({ page }) => {
    await page.goto('/');
    const rows = page.locator('.later-row');
    const names = rows.locator('strong');
    await expect(rows.first()).toBeVisible();
    const before = await names.allInnerTexts();

    await rows.first().evaluate((row) => {
      const { left, top, width, height } = row.getBoundingClientRect();
      const send = (type: string, x: number) => row.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x, clientY: top + height / 2,
      }));
      const start = left + width * 0.8;
      send('pointerdown', start);
      for (let step = 1; step <= 6; step++) {
        send('pointermove', start - step * 30);
      }
      send('pointerup', start - 180);
    });
    await expect(page.getByRole('status').filter({ hasText: `${before[0]} wurde ans Ende verschoben.` })).toBeVisible();
    await expect(names.first()).toHaveText(before[1]);

    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(names).toHaveText(before);
    await page.reload();
    await expect(names).toHaveText(before);
  });

  test('Heute zeigt zuerst den Plan, dann die Zahlen', async ({ page }) => {
    await page.goto('/');
    const schedule = page.locator('#meal-schedule-title');
    const figures = page.locator('#figures-title');
    await expect(schedule).toBeVisible();
    await expect(figures).toBeVisible();
    const scheduleTop = (await schedule.boundingBox())!.y;
    const figuresTop = (await figures.boundingBox())!.y;
    expect(scheduleTop).toBeLessThan(figuresTop);
  });

  test('Navigation über die Tab-Leiste', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Meine Pläne', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Speisepläne' })).toBeVisible();
    await openTab(page, 'Gerichte');
    await expect(page.getByRole('heading', { level: 1, name: 'Gerichte' })).toBeVisible();
    await openTab(page, 'Einkauf');
    await expect(page.getByRole('heading', { level: 1, name: 'Einkaufsliste' })).toBeVisible();
    await openTab(page, 'Vorrat');
    await expect(page.getByRole('heading', { level: 1, name: 'Vorratsschrank' })).toBeVisible();
    await openTab(page, 'Heute');
    await expect(page.getByRole('heading', { level: 1, name: 'Heute' })).toBeVisible();
  });

  test('Speiseplan öffnen und Gerichte sehen', async ({ page }) => {
    await page.goto('/#/plans');
    const firstPlan = page.locator('a.plan-row[href*="/plans/"]').first();
    const planName = (await firstPlan.locator('strong').innerText()).trim();
    await firstPlan.click();
    await expect(page.getByRole('heading', { level: 1, name: planName })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Gerichte im Plan' }).locator('.dish-card').first()).toBeVisible();
  });

  test('Gericht suchen und Details öffnen', async ({ page }) => {
    await page.goto('/#/dishes');
    const cards = page.locator('a.dish-card');
    await expect(cards.first()).toBeVisible();
    const dishName = (await cards.first().locator('h2, strong').first().innerText()).trim();

    await page.getByRole('searchbox', { name: 'Suche nach Name' }).fill(dishName.slice(0, 5));
    await expect(cards.first()).toContainText(dishName.slice(0, 5));
    await cards.first().click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Zutaten' })).toBeVisible();
  });

  test('Gericht als gekocht markieren', async ({ page }) => {
    await page.goto('/');
    const card = page.locator('article.meal-card:not(.done)').first();
    await card.getByRole('button', { name: /Weitere Aktionen/ }).click();
    await card.getByRole('button', { name: 'Als gekocht markieren' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'ist als gekocht gespeichert' })).toBeVisible();
  });

  test('Jetzt kochen: Kochmodus endet mit „gekocht“ und passt den Vorrat an', async ({ page, request }) => {
    const dishes: { id: number }[] = await (await request.get(`${API_URL}/dishes`)).json();
    let dishId = 0;
    for (const dish of dishes) {
      const detail = await (await request.get(`${API_URL}/dishes/${dish.id}`)).json();
      if (detail.steps.length > 0 && detail.ingredients.length > 0) {
        dishId = dish.id;
        break;
      }
    }
    expect(dishId, 'Gericht mit Schritten und Zutaten').toBeGreaterThan(0);

    await page.goto(`/#/dishes/${dishId}?cook=1`);
    const cookingMode = page.getByRole('dialog');
    await expect(cookingMode).toBeVisible();
    while (await cookingMode.getByRole('button', { name: 'Weiter' }).isVisible()) {
      await cookingMode.getByRole('button', { name: 'Weiter' }).click();
    }
    const cooked = page.waitForResponse((response) => /\/dishes\/\d+\/cook$/.test(response.url()));
    await cookingMode.getByRole('button', { name: 'Fertig – gekocht' }).click();
    expect((await cooked).ok()).toBeTruthy();
    await expect(cookingMode).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'ist als gekocht gespeichert' })).toBeVisible();
  });

  test('Katalog: Filter und Position bleiben erhalten, ein neuer Tab beginnt oben', async ({ page }) => {
    await page.goto('/#/dishes');
    const filter = page.getByRole('group', { name: 'Nach Art filtern' }).getByRole('button').first();
    const searched = page.waitForResponse((response) => /\/dishes\?.*tag=\w/.test(response.url()));
    await filter.click();
    await searched;
    await page.evaluate(() => window.scrollTo(0, 1500));
    const card = page.locator('a.dish-card').nth(12);
    await card.scrollIntoViewIfNeeded();
    const position = await page.evaluate(() => window.scrollY);
    const name = await card.locator('h2').innerText();
    await card.click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await page.getByRole('button', { name: 'Zurück' }).click();
    await expect(filter).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - position)).toBeLessThan(60);

    await openTab(page, 'Vorrat');
    await expect(page.getByRole('heading', { level: 1, name: 'Vorratsschrank' })).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('Kochmodus: ein Timer läuft im nächsten Schritt und auf anderen Seiten weiter', async ({ page, request }) => {
    const dishes: { id: number }[] = await (await request.get(`${API_URL}/dishes`)).json();
    let dishId = 0;
    for (const dish of dishes) {
      const { steps } = await (await request.get(`${API_URL}/dishes/${dish.id}`)).json();
      if (steps.length > 1 && steps[0].timerSeconds > 60) {
        dishId = dish.id;
        break;
      }
    }
    expect(dishId, 'Gericht mit Timer im ersten Schritt').toBeGreaterThan(0);

    await page.goto(`/#/dishes/${dishId}?cook=1`);
    const cookingMode = page.getByRole('dialog');
    await cookingMode.getByRole('button', { name: /^Timer starten/ }).click();
    await cookingMode.getByRole('button', { name: 'Weiter' }).click();
    await expect(cookingMode.getByRole('button', { name: /Schritt 1 läuft noch \d+:\d\d/ })).toBeVisible();

    await cookingMode.getByRole('button', { name: 'Kochmodus schließen' }).click();
    await expect(cookingMode).toHaveCount(0);
    await openTab(page, 'Einkauf');
    await expect(page.getByRole('heading', { level: 1, name: 'Einkaufsliste' })).toBeVisible();
    await page.goBack();
    await expect(page.locator('.steps').getByRole('timer')).toContainText(/\d+:\d\d/);
  });

  test('Katalog-Gericht in einen Plan übernehmen', async ({ page, request }) => {
    const created = await request.post(`${API_URL}/plans`, { data: { name: `E2E-Plan-${Date.now()}` } });
    const plan = await created.json();
    try {
      await page.goto(`/#/plans/${plan.id}`);
      await page.getByRole('link', { name: 'Aus Gerichten wählen' }).click();
      await expect(page.getByText('Zum Plan hinzufügen')).toBeVisible();
      const card = page.locator('a.dish-card').first();
      const dishName = (await card.locator('h2').innerText()).trim();
      await card.click();
      await expect(page.locator('#planSelect')).toHaveValue(new RegExp(`${plan.id}$`));
      await page.locator('.plan-picker').getByRole('button', { name: 'Hinzufügen' }).click();
      await expect(page.getByRole('status').filter({ hasText: plan.name })).toBeVisible();

      await page.goto(`/#/plans/${plan.id}`);
      await expect(page.getByRole('region', { name: 'Gerichte im Plan' })).toContainText(dishName);
    } finally {
      await request.delete(`${API_URL}/plans/${plan.id}`);
    }
  });

  test('Einkaufsliste: ergänzen, abhaken und Einkauf abschließen', async ({ page }, testInfo) => {
    const itemName = `E2E-Milch-${testInfo.project.name}-${Date.now()}`;
    await page.goto('/#/shopping-list');
    await expect(page.getByRole('heading', { level: 1, name: 'Einkaufsliste' })).toBeVisible();

    await page.getByRole('button', { name: 'Aus Plan ergänzen' }).click();
    await expect(page.getByRole('button', { name: 'Aus Plan ergänzen' })).toBeEnabled();

    // One field understands quantity, unit and name
    await page.locator('#quickAdd').fill(`2 l ${itemName}`);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByRole('status')).toContainText(`${itemName} wurde hinzugefügt.`);

    const row = page.locator('li.item-row', { hasText: itemName });
    await expect(row).toContainText('2 l');
    await expect(page.getByRole('region', { name: 'Kühlregal' })).toContainText(itemName);
    await row.getByRole('checkbox').check();
    await expect(page.getByRole('progressbar', { name: 'Artikel im Wagen' })).toHaveJSProperty('value', await page.locator('li.item-row.checked').count());
    await expect(page.locator('li.item-row.checked', { hasText: itemName })).toBeVisible();

    // Leaving the list must not book anything; only the explicit button does.
    await openTab(page, 'Heute');
    await openTab(page, 'Einkauf');
    await expect(page.locator('li.item-row.checked', { hasText: itemName })).toBeVisible();

    await page.getByRole('button', { name: /Einkauf abschließen/ }).click();
    await expect(page.getByRole('status')).toContainText('in den Vorratsschrank gebucht');
    await expect(page.getByRole('region', { name: 'Einkaufsabschluss' })).toContainText(itemName);
    await expect(page.locator('li.item-row', { hasText: itemName })).toHaveCount(0);

    await openTab(page, 'Vorrat');
    await expect(page.getByRole('heading', { level: 1, name: 'Vorratsschrank' })).toBeVisible();
    await expect(page.locator('.item-list li', { hasText: itemName })).toBeVisible();
  });

  test('Schnellmenü führt zu Einstellungen, Vorrat ist ein eigener Tab', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Hinzufügen und weitere Bereiche' }).click();
    await page.getByRole('menuitem', { name: /Einstellungen/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();

    await openTab(page, 'Vorrat');
    await expect(page.getByRole('heading', { level: 1, name: 'Vorratsschrank' })).toBeVisible();
  });

  test('Vorrat: von Hand ergänzen, Menge korrigieren, als weggeworfen vermerken', async ({ page }, testInfo) => {
    const name = `E2E-Vorrat-${testInfo.project.name}-${Date.now()}`;
    await page.goto('/#/pantry');
    await page.locator('#pantryAdd').fill(`${name} 500 g`);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    const row = page.locator('.item-list li', { hasText: name });
    await expect(row).toBeVisible();
    const quantity = row.getByRole('spinbutton');
    await row.locator('summary').click();
    await expect(quantity).toHaveValue('500');

    await row.getByRole('button', { name: /aufgebraucht/ }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(row).toBeVisible();
    await row.locator('summary').click();

    const saved = page.waitForResponse((response) => /\/pantry\/\d+\/quantity$/.test(response.url()));
    await quantity.fill('200');
    await quantity.blur();
    expect((await saved).ok()).toBeTruthy();
    await page.reload();
    await row.locator('summary').click();
    await expect(page.locator('.item-list li', { hasText: name }).getByRole('spinbutton')).toHaveValue('200');

    await page.locator('.item-list li', { hasText: name }).getByRole('button', { name: /weggeworfen/ }).click();
    await expect(page.locator('.item-list li', { hasText: name })).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'als weggeworfen vermerkt' })).toBeVisible();
  });

  test('Bald ablaufend: Vorschlag erscheint auf Heute und lässt sich einplanen', async ({ page, request }) => {
    const isoTomorrow = (() => {
      const date = new Date();
      date.setDate(date.getDate() + 1);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    })();
    const suffix = `${Date.now()}`;
    const ingredientName = `E2E-Ablaufzutat-${suffix}`;
    const plan = await (await request.post(`${API_URL}/plans`, { data: { name: `E2E-Sammlung-${suffix}` } })).json();
    const dish = await (await request.post(`${API_URL}/plans/${plan.id}/dishes`, {
      multipart: {
        name: `E2E-Restegericht-${suffix}`,
        image: { name: 'dish.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') },
      },
    })).json();
    const ingredient = await (await request.post(`${API_URL}/ingredients`, {
      data: { name: ingredientName, kcalPer100: 100, proteinPer100: 5, unit: 'g' },
    })).json();
    await request.post(`${API_URL}/dishes/${dish.id}/ingredients`, { data: { ingredientId: ingredient.id, quantityGrams: 100 } });
    const [pantryItem] = await (await request.post(`${API_URL}/pantry/batches`, {
      // Less than one meal needs, so planning the dish uses it up completely
      data: { items: [{ ingredientName, quantity: 50, unit: 'g', expiresOn: isoTomorrow }] },
    })).json();

    try {
      await page.goto('/');
      const card = page.getByTestId('use-soon');
      await expect(card).toContainText(ingredientName);
      const suggestion = card.getByTestId('use-soon-dish').filter({ hasText: dish.name });
      await expect(suggestion).toContainText(`verbraucht ${ingredientName}`);
      await expect(suggestion).toContainText('1 Zutat fehlt');

      // "Heute einplanen", or the next open day if today's meal is already cooked
      await suggestion.getByRole('button', { name: /einplanen$/ }).click();
      await expect(card.getByRole('status')).toContainText(`${dish.name} ersetzt`);
      await expect(page.locator('article.meal-card', { hasText: dish.name })).toBeVisible();
      // Planned now, so the stock no longer needs a suggestion
      await expect(card.locator('.expiring-items li', { hasText: ingredientName })).toContainText('eingeplant');
      await expect(card.getByTestId('use-soon-dish').filter({ hasText: dish.name })).toHaveCount(0);
    } finally {
      await request.delete(`${API_URL}/pantry/${pantryItem.id}`);
      await request.delete(`${API_URL}/plans/${plan.id}`);
    }
  });

  test('Kosten: Anzeige einschalten, Beleg manuell erfassen, Übersicht zeigt Ausgaben', async ({ page }) => {
    await page.goto('/#/settings');
    const toggle = page.locator('#costTrackingEnabled');
    await expect(toggle).toBeVisible();
    await toggle.check();
    await page.locator('#weeklyBudgetEur').fill('100');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByText('Profil gespeichert.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Haushalt' })).toBeVisible();

    await page.goto('/#/receipts');
    await expect(page.getByRole('heading', { level: 1, name: 'Belege & Ausgaben' })).toBeVisible();
    await page.getByTestId('receipt-total').fill('12.34');
    await page.locator('input[name=store]').fill('E2E-Markt');
    await page.getByRole('button', { name: 'Ausgabe speichern' }).click();
    await expect(page.locator('.receipt-list li', { hasText: 'E2E-Markt' }).first()).toContainText(/12[.,]34/);

    await page.goto('/');
    await expect(page.getByTestId('cost-card')).toContainText('Ausgaben diese Woche');
  });

  test('Vorrat: Ablaufdatum setzen, bald ablaufende Zutaten werden hervorgehoben', async ({ page, request }) => {
    const isoDate = (offset: number) => {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    };
    const name = `E2E-Ablauf-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const created = await request.post(`${API_URL}/pantry/batches`, {
      data: { items: [{ ingredientName: name, quantity: 1, unit: 'Stk.', expiresOn: isoDate(1) }] },
    });
    expect(created.ok()).toBeTruthy();
    const [item] = await created.json();

    try {
      await page.goto('/#/pantry');
      await expect(page.getByTestId('use-soon')).toContainText(name);
      const row = page.locator('.item-list li', { hasText: name });
      await expect(row).toContainText('Läuft morgen ab');
      await row.locator('summary').click();
      await row.locator('input[type=date]').fill(isoDate(10));
      await expect(row).toContainText('Noch 10 Tage haltbar');
      await expect(page.getByTestId('use-soon').filter({ hasText: name })).toHaveCount(0);
    } finally {
      await request.delete(`${API_URL}/pantry/${item.id}`);
    }
  });

  test('Nährwerte: Wochenübersicht erscheint bei aktivierter Nährwert-Anzeige', async ({ page }) => {
    await page.goto('/#/settings');
    const toggle = page.locator('#nutritionTrackingEnabled');
    await expect(toggle).toBeVisible();
    await toggle.check();
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByText('Profil gespeichert.')).toBeVisible();

    await page.goto('/');
    const week = page.getByTestId('week-nutrition');
    await expect(week).toContainText('Diese Woche');
    await expect(week.locator('.bar')).toHaveCount(7);
  });
});

baseTest.describe('Einrichtung beim ersten Start', () => {
  const answer = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name }).click();
  const firstDish = (page: Page) => page.getByRole('dialog').locator('.week strong').first();
  let restore: () => Promise<void>;

  baseTest.beforeEach(async ({ request }) => {
    const read = async (path: string) => (await request.get(`${API_URL}/${path}`)).json();
    const [profile, taste, plans, items] = await Promise.all(['profile', 'taste', 'plans', 'shopping-list'].map(read));
    const added = (now: { id: number }[], before: { id: number }[]) =>
      now.filter(({ id }) => !before.some((known) => known.id === id));
    restore = async () => {
      for (const plan of added(await read('plans'), plans)) {
        await request.delete(`${API_URL}/plans/${plan.id}`);
      }
      for (const plan of plans.filter((entry: { active: boolean }) => entry.active)) {
        await request.put(`${API_URL}/plans/${plan.id}/settings`, { data: { active: true } });
      }
      for (const item of added(await read('shopping-list'), items)) {
        await request.delete(`${API_URL}/shopping-list/${item.id}`);
      }
      await request.put(`${API_URL}/profile`, { data: profile });
      await request.put(`${API_URL}/taste`, { data: { likedTags: taste.likedTags } });
    };
  });

  baseTest.afterEach(() => restore());

  baseTest('Zwei Antworten, ein fertiger Plan, ein Gericht tauschen; erst am Ende wird gespeichert', async ({ page, request }) => {
    const writes: string[] = [];
    page.on('request', (sent) => {
      if (sent.url().startsWith(API_URL) && !['GET', 'OPTIONS'].includes(sent.method())) {
        writes.push(sent.url());
      }
    });
    await page.goto('/');
    const dialog = page.getByRole('dialog');
    await answer(page, 'Familie');
    await expect(dialog.getByRole('heading', { name: 'Was isst du?' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Zurück' }).click();
    await expect(dialog.getByRole('button', { name: 'Familie' })).toHaveAttribute('aria-pressed', 'true');
    await answer(page, 'Zeit sparen');
    await answer(page, 'Vegan');

    await expect(dialog.getByRole('heading', { name: 'Dein Plan steht' })).toBeVisible();
    await expect(dialog.locator('.week li')).toHaveCount(7);
    const rejected = await firstDish(page).innerText();
    await dialog.getByRole('button', { name: `${rejected} tauschen` }).click();
    await expect(firstDish(page)).not.toHaveText(rejected);
    await dialog.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(firstDish(page)).toHaveText(rejected);
    await dialog.getByRole('button', { name: `${rejected} tauschen` }).click();
    await expect(firstDish(page)).not.toHaveText(rejected);
    const accepted = await firstDish(page).innerText();
    await expect(dialog.getByText('2 Personen')).toBeVisible();
    await dialog.getByRole('button', { name: 'Eine Person mehr' }).click();
    expect(writes).toEqual([]);

    await dialog.getByRole('button', { name: 'Plan starten' }).click();
    await expect(dialog).toBeHidden();
    const next = page.locator('article.meal-card.featured');
    await expect(next).toContainText(accepted);
    await expect(next).toContainText(/Alles da|Auf der Liste/);
    expect(writes).toHaveLength(1);

    const profile = await (await request.get(`${API_URL}/profile`)).json();
    expect(profile.householdSize).toBe(3);
    const taste = await (await request.get(`${API_URL}/taste`)).json();
    expect(taste.likedTags).toEqual(expect.arrayContaining(['schnell', 'vegan']));

    // Not shown again
    await page.reload();
    await expect(page.locator('#meal-schedule-title')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  baseTest('Der Plan steht sofort, auch wenn der Server noch aufwacht', async ({ page }) => {
    let wakeUp!: () => void;
    const awake = new Promise<void>((resolve) => (wakeUp = resolve));
    await page.route('**/api/starter-plans', async (route) => {
      if (route.request().method() === 'GET') {
        await awake;
      }
      await route.continue();
    });
    await page.goto('/');
    const dialog = page.getByRole('dialog');
    await answer(page, 'Viel Eiweiß');
    await answer(page, 'Alles');
    const today = await firstDish(page).innerText();
    await dialog.getByRole('button', { name: 'Plan starten' }).click();
    await expect(dialog.getByText('Der Server startet gerade.')).toBeVisible({ timeout: 10_000 });
    wakeUp();
    await expect(dialog).toBeHidden();
    await expect(page.locator('article.meal-card.featured')).toContainText(today);
  });

  baseTest('Neu wählen in den Einstellungen: Personen bleiben, die Einkaufsliste auch', async ({ page, request }) => {
    const read = async (path: string) => (await request.get(`${API_URL}/${path}`)).json();
    const profile = await read('profile');
    await request.put(`${API_URL}/profile`, { data: { ...profile, householdSize: 5 } });
    const items = await read('shopping-list');
    await page.addInitScript(() => localStorage.setItem('speiseplan_onboarding_completed', 'true'));
    await page.goto('/#/settings');
    const reopen = page.getByRole('button', { name: 'Ziel und Ernährung neu wählen' });
    const dialog = page.getByRole('dialog');
    await reopen.click();
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog).toHaveCount(0);

    await reopen.click();
    await answer(page, 'Familie');
    await answer(page, 'Vegetarisch');
    await expect(dialog.getByText('5 Personen')).toBeVisible();
    const today = await firstDish(page).innerText();
    await dialog.getByRole('button', { name: 'Plan starten' }).click();
    await expect(page.locator('article.meal-card.featured')).toContainText(today);
    expect((await read('profile')).householdSize).toBe(5);
    expect(await read('shopping-list')).toEqual(items);
  });

  baseTest('Überspringen speichert nichts; wer später beginnt, bekommt trotzdem passende Vorgaben', async ({ page }) => {
    await page.goto('/');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Überspringen' }).click();
    await expect(dialog).toHaveCount(0);
    await page.goto('/#/settings');
    await page.reload();
    const open = page.getByRole('button', { name: 'Ziel und Ernährung neu wählen' });
    await expect(open).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await open.click();
    await answer(page, 'Familie');
    await answer(page, 'Alles');
    await expect(dialog.getByText('4 Personen')).toBeVisible();
  });

  baseTest('Die mitgelieferten Gerichte entsprechen denen des Servers', async ({ request }) => {
    const { dishes } = await (await request.get(`${API_URL}/starter-plans`)).json();
    const server = new Map(dishes.map(({ id, ...dish }: { id: number; name: string }) => [dish.name, dish]));
    for (const dish of STARTER_DISHES) {
      expect(server.get(dish.name), dish.name).toEqual(dish);
    }
  });
});
