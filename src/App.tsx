import { t } from './i18n';

// Placeholder screen; the board (Studio) replaces it next.
export function App() {
  return (
    <main class="min-h-dvh grid place-content-center gap-2 p-4 text-center">
      <h1 class="text-3xl font-bold">{t('app.name')}</h1>
      <p class="text-muted">{t('app.tagline')}</p>
    </main>
  );
}
