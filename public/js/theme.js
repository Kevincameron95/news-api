// Runs before the first paint so the page doesn't flash the wrong theme.
try {
  const { theme } = JSON.parse(localStorage.getItem('newsworld') || '{}');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch { /* first visit, or storage is unavailable */ }
