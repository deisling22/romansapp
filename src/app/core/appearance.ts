export type Theme = 'system' | 'light' | 'dark';

export function restoreAppearance(): void {
  try {
    const theme = localStorage.getItem('speiseplan.theme');
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset['theme'] = theme;
    document.documentElement.toggleAttribute('data-contrast', localStorage.getItem('speiseplan.contrast') === 'true');
  } catch {
    return;
  }
}

export function setAppearance(theme: Theme, contrast: boolean): void {
  document.documentElement.dataset['theme'] = theme;
  document.documentElement.toggleAttribute('data-contrast', contrast);
  try {
    localStorage.setItem('speiseplan.theme', theme);
    localStorage.setItem('speiseplan.contrast', String(contrast));
  } catch {
    return;
  }
}