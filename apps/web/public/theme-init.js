/* Runs before styles and React; only validated theme IDs are accepted. No inline script. */
(() => {
  let theme = 'aventurien';
  const parse = (text) => { try { return JSON.parse(text || 'null'); } catch { return null; } };
  let activeText = null;
  try { activeText = sessionStorage.getItem('wuerfelchronist.appearance.active'); } catch { /* browser fallback */ }
  try {
    const active = parse(activeText || localStorage.getItem('wuerfelchronist.appearance.active'));
    if (active && typeof active === 'object') {
      let own = typeof active.accountId === 'string'
        ? parse(localStorage.getItem(`wuerfelchronist.${active.accountId}.appearance`)) : null;
      if (typeof active.accountId === 'string') {
        own = own && typeof own === 'object' ? own : {};
        for (const field of ['themeId', 'allowAdventureTheme']) {
          const prefix = `wuerfelchronist.${active.accountId}.appearance`;
          const intent = parse(localStorage.getItem(`${prefix}.intent.${field}`));
          if (intent && typeof intent.id === 'string' && localStorage.getItem(`${prefix}.ack.${field}`) !== intent.id
            && (field === 'themeId' ? ['aventurien', 'duester'].includes(intent.value) : typeof intent.value === 'boolean')) own[field] = intent.value;
        }
      }
      const id = active.source === 'adventure' && own?.allowAdventureTheme === true && active.route === location.href
        ? active.themeId : own?.themeId ?? (active.accountId === undefined ? active.themeId : undefined);
      if (id === 'duester' || id === 'aventurien') theme = id;
    }
  } catch { /* Blocked or corrupt storage uses the light default without breaking login. */ }
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme === 'duester' ? 'dark' : 'light';
})();
