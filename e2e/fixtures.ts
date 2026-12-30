import { APIRequestContext, test as base, expect, Page } from '@playwright/test';

export const API_URL = 'http://localhost:8080/api';

type Fixtures = {
  serverErrors: string[];
  apiRequests: { method: string; url: string }[];
};

/**
 * Skips onboarding and records every API request and every 5xx response.
 * A test fails automatically if the backend answered with a server error.
 */
export const test = base.extend<Fixtures>({
  serverErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('response', (response) => {
        if (response.url().startsWith(API_URL) && response.status() >= 500) {
          errors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
        }
      });
      await use(errors);
      expect(errors, 'Backend hat mit 5xx geantwortet').toEqual([]);
    },
    { auto: true },
  ],
  apiRequests: async ({ page }, use) => {
    const requests: { method: string; url: string }[] = [];
    page.on('request', (request) => {
      if (request.url().startsWith(API_URL)) {
        requests.push({ method: request.method(), url: request.url() });
      }
    });
    await use(requests);
  },
  page: async ({ page }, use) => {
    await page.addInitScript(() => localStorage.setItem('speiseplan_onboarding_completed', 'true'));
    await use(page);
  },
});

export { expect };

/** The tests share one household: the returned function takes back what a test changes about it. */
export async function rememberHousehold(request: APIRequestContext): Promise<() => Promise<void>> {
  const read = async (path: string) => (await request.get(`${API_URL}/${path}`)).json();
  const eatenToday = async () => (await read('home')).schedule.days[0].meals
    .filter(({ logId }: { logId: string | null }) => logId)
    .map(({ logId }: { logId: string }) => ({ id: logId }));
  const [profile, taste, plans, items, meals] = await Promise.all(
    [read('profile'), read('taste'), read('plans'), read('shopping-list'), eatenToday()]);
  const added = <T extends { id: number | string }>(now: T[], before: T[]) =>
    now.filter(({ id }) => !before.some((known) => known.id === id));
  return async () => {
    for (const meal of added(await eatenToday(), meals)) {
      await request.delete(`${API_URL}/meal-log/${meal.id}`);
    }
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
}

export type TabName = 'Heute' | 'Gerichte' | 'Einkauf' | 'Vorrat';

export function tabLink(page: Page, name: TabName) {
  return page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name, exact: true });
}

export async function openTab(page: Page, name: TabName): Promise<void> {
  await tabLink(page, name).click();
}

export function countRequests(
  requests: { method: string; url: string }[],
  method: string,
  pattern: RegExp,
): number {
  return requests.filter((request) => request.method === method && pattern.test(request.url)).length;
}
