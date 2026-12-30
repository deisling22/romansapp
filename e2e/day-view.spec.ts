import { APIRequestContext, Page } from '@playwright/test';
import { API_URL, countRequests, expect, openTab, rememberHousehold, test } from './fixtures';

/** The day of somebody who trains: a small breakfast, a shake or curd in between, a warm dinner. */
const PLAN: [dish: string, slot: string][] = [
  ['Overnight Oats', 'BREAKFAST'],
  ['Protein-Shake', 'LUNCH'],
  ['Quark mit Obst', 'LUNCH'],
  ['Hähnchen-Gemüse-Pfanne', 'DINNER'],
  ['Puten-Mango-Curry', 'DINNER'],
];

/** The clock goes on from there; a fixed one would keep the snack search waiting forever. */
const setClock = (page: Page, hours: number, minutes: number) =>
  page.clock.setSystemTime(new Date(new Date().setHours(hours, minutes, 0, 0)));
const nextMeal = (page: Page) => page.getByTestId('next-meal');
const eat = (page: Page) => page.getByRole('button', { name: /^Gegessen: / });
const ticked = (page: Page, dish: RegExp | string = /gegessen$/) =>
  page.getByRole('button', { name: typeof dish === 'string' ? `${dish} gegessen` : dish, pressed: true });
const openSnacks = async (page: Page) => {
  await page.getByRole('button', { name: /Snack eintragen/ }).click();
  return page.getByRole('dialog', { name: 'Snack eintragen' });
};

async function mealsOnServer(request: APIRequestContext): Promise<string[]> {
  const { schedule } = await (await request.get(`${API_URL}/home`)).json();
  return schedule.days[0].meals.map((meal: { mealSlot: string; status: string; dishName: string }) =>
    `${meal.mealSlot} ${meal.status} ${meal.dishName}`);
}

test.describe('Heute für alle, die ihr Essen tracken', () => {
  let restore: () => Promise<void>;

  test.beforeEach(async ({ page, request }) => {
    restore = await rememberHousehold(request);
    const read = async (path: string) => (await request.get(`${API_URL}/${path}`)).json();
    // Other tests have eaten today as well; this day starts from scratch
    for (const { logId } of (await read('home')).schedule.days[0].meals) {
      if (logId) {
        await request.delete(`${API_URL}/meal-log/${logId}`);
      }
    }
    for (const plan of (await read('plans')).filter(({ active }: { active: boolean }) => active)) {
      await request.put(`${API_URL}/plans/${plan.id}/settings`, { data: { active: false } });
    }
    const { id } = await (await request.post(`${API_URL}/plans`, { data: { name: 'Sporttag' } })).json();
    await request.put(`${API_URL}/plans/${id}/settings`, { data: { active: true } });
    for (const [name, mealSlot] of PLAN) {
      const dish = (await read(`dishes?search=${encodeURIComponent(name)}`))
        .find((candidate: { name: string }) => candidate.name === name);
      await request.post(`${API_URL}/plans/${id}/entries`, { data: { dishId: dish.id, mealSlot } });
    }
    await request.put(`${API_URL}/profile`, {
      data: {
        ...await read('profile'),
        householdSize: 1, defaultPortionSize: 1, nutritionTrackingEnabled: true, proteinGoal: 160, calorieGoal: 2400,
      },
    });
    await setClock(page, 7, 30);
  });

  test.afterEach(() => restore());

  test('Einstellungen: Der Schalter bringt Tagesziel und Woche auf Heute', async ({ page, request }) => {
    const profile = await (await request.get(`${API_URL}/profile`)).json();
    await request.put(`${API_URL}/profile`, { data: { ...profile, nutritionTrackingEnabled: false } });
    await page.goto('/');
    await expect(page.locator('#meal-schedule-title')).toBeVisible();

    await page.goto('/#/settings');
    await page.locator('#nutritionTrackingEnabled').check();
    await page.getByLabel(/Proteinziel/).fill('140');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByText('Profil gespeichert.')).toBeVisible();

    await openTab(page, 'Heute');
    await expect(nextMeal(page)).toContainText('Overnight Oats');
    await expect(page.getByText('Ziel 140 g')).toBeVisible();
    const week = page.getByTestId('week-nutrition');
    await expect(week).toContainText('Diese Woche');
    await expect(week.locator('.bar')).toHaveCount(7);
  });

  test('Ein ganzer Tag: vier Mahlzeiten, je ein Tipp', async ({ page, request }) => {
    await page.goto('/');
    await expect(nextMeal(page)).toContainText('Overnight Oats');
    await eat(page).click();

    // Shake or curd: the choice is made where it is eaten
    await setClock(page, 12, 30);
    await expect(nextMeal(page)).toContainText('Protein-Shake');
    await nextMeal(page).getByRole('button', { name: 'Quark mit Obst', exact: true }).click();
    await expect(nextMeal(page).locator('strong')).toHaveText('Quark mit Obst');
    await eat(page).click();

    // A snack nobody planned leaves dinner where it is
    await setClock(page, 16, 0);
    await expect(nextMeal(page)).toContainText('Hähnchen-Gemüse-Pfanne');
    await (await openSnacks(page)).getByRole('button', { name: /Proteinriegel/ }).click();
    await expect(ticked(page, 'Proteinriegel')).toBeVisible();
    await expect(nextMeal(page)).toContainText('Hähnchen-Gemüse-Pfanne');
    await setClock(page, 19, 0);
    await eat(page).click();

    await expect(ticked(page)).toHaveCount(4);
    await expect(nextMeal(page)).toHaveCount(0);
    await expect(page.getByTestId('preparation')).toContainText('Overnight Oats');
    await expect.poll(() => mealsOnServer(request)).toEqual([
      'BREAKFAST COOKED Overnight Oats', 'LUNCH COOKED Quark mit Obst', 'AFTERNOON_SNACK COOKED Proteinriegel',
      'DINNER COOKED Hähnchen-Gemüse-Pfanne',
    ]);

    await page.reload();
    await expect(ticked(page)).toHaveCount(4);
    await expect(page.locator('app-days-ahead details').first()).toContainText('Morgen');
  });

  test('„Gegessen“ ist auf dem Handy ohne Scrollen erreichbar', async ({ page }) => {
    for (const [width, height] of [[393, 852], [375, 667]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await expect(eat(page)).toBeVisible();
      const button = (await eat(page).boundingBox())!;
      const tabs = (await page.getByRole('navigation', { name: 'Hauptnavigation' }).boundingBox())!;
      expect(button.y + button.height, `${width}×${height}`).toBeLessThanOrEqual(tabs.y);
      expect(button.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('Doppelt getippt trifft nie eine zweite Mahlzeit', async ({ page, request, apiRequests }) => {
    await page.goto('/');
    await eat(page).dblclick();
    await expect(ticked(page)).toHaveCount(1);
    const sheet = await openSnacks(page);
    await sheet.getByRole('button', { name: /Zwei gekochte Eier/ }).dblclick();
    await expect(ticked(page, 'Zwei gekochte Eier')).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await expect(ticked(page)).toHaveCount(2);

    // Both rows close up when the first one is opened again
    await ticked(page, 'Zwei gekochte Eier').dblclick();
    await expect(ticked(page)).toHaveCount(1);
    await expect.poll(() => mealsOnServer(request)).toEqual([
      'BREAKFAST COOKED Overnight Oats', 'LUNCH PLANNED Protein-Shake', 'DINNER PLANNED Hähnchen-Gemüse-Pfanne',
    ]);
    expect(countRequests(apiRequests, 'PUT', /\/meal-log\//)).toBe(2);
    expect(countRequests(apiRequests, 'DELETE', /\/meal-log\//)).toBe(1);
  });

  test('Rückgängig wirkt auch, wenn man schon weitergegangen ist', async ({ page, request }) => {
    await page.goto('/');
    const before = await mealsOnServer(request);
    await eat(page).click();
    await expect.poll(async () => (await mealsOnServer(request))[0]).toBe('BREAKFAST COOKED Overnight Oats');
    await openTab(page, 'Einkauf');
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(() => mealsOnServer(request)).toEqual(before);
    await openTab(page, 'Heute');
    await expect(nextMeal(page)).toContainText('Overnight Oats');

    // Skipping a meal is only known to this device
    await page.getByRole('button', { name: /Mittagessen.*Protein-Shake/ }).click();
    await page.getByRole('dialog', { name: 'Protein-Shake' }).getByRole('button', { name: 'Heute auslassen' }).click();
    await expect(page.getByText('ausgelassen', { exact: false }).first()).toBeVisible();
    await openTab(page, 'Vorrat');
    await openTab(page, 'Heute');
    await expect(page.locator('li.skipped')).toHaveCount(1);
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(page.locator('li.skipped')).toHaveCount(0);
  });

  test('Ohne Verbindung abgehakt: bleibt nach dem Neuladen und wird genau einmal gebucht', async ({ page, request }) => {
    let reachable = false;
    await page.route('**/api/meal-log/**', (route) => (reachable ? route.continue() : route.abort()));
    await page.goto('/');
    await eat(page).click();
    await expect(page.getByText('wird noch übertragen')).toBeVisible();

    await page.reload();
    await expect(ticked(page, 'Overnight Oats')).toBeVisible();
    await expect(page.getByText('wird noch übertragen')).toBeVisible();
    expect(await mealsOnServer(request)).toContain('BREAKFAST PLANNED Overnight Oats');

    reachable = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText('wird noch übertragen')).toBeHidden();
    expect((await mealsOnServer(request)).filter((meal) => meal.includes('Overnight Oats')))
      .toEqual(['BREAKFAST COOKED Overnight Oats']);
  });

  test('Neuer Snack aus dem Menü: Name, Protein, Kalorien; beim nächsten Mal reicht ein Tipp', async ({ page }, testInfo) => {
    const name = `Käsebrot ${testInfo.project.name} ${Date.now()}`;
    await page.goto('/');
    await expect(nextMeal(page)).toBeVisible();
    await openTab(page, 'Einkauf');
    await page.getByRole('button', { name: 'Hinzufügen und weitere Bereiche' }).click();
    await page.getByRole('menuitem', { name: 'Snack eintragen' }).click();
    const sheet = page.getByRole('dialog', { name: 'Snack eintragen' });
    await sheet.getByRole('searchbox').fill(name);
    await sheet.getByLabel('Protein in g').fill('14.5');
    await sheet.getByLabel('Kalorien').fill('310');
    await sheet.getByRole('button', { name: 'Eintragen und merken' }).click();
    await expect(ticked(page, name)).toBeVisible();
    await expect(page.locator('app-day-goal')).toContainText('15 g gegessen', { useInnerText: true });

    // One and a half slices after all
    await page.getByRole('button', { name: new RegExp(`Snack vormittags.*${name}`) }).click();
    await page.getByRole('dialog', { name }).getByRole('button', { name: 'Halbe Portion mehr' }).click();
    await page.getByRole('dialog', { name }).getByRole('button', { name: 'Schließen' }).click();
    await expect(page.locator('app-day-goal')).toContainText('22 g gegessen', { useInnerText: true });

    await ticked(page, name).click();
    await expect(ticked(page, name)).toHaveCount(0);
    await (await openSnacks(page)).getByRole('searchbox').fill(name);
    await sheet.getByRole('button', { name: new RegExp(name) }).click();
    await expect(ticked(page, name)).toBeVisible();
  });
});
