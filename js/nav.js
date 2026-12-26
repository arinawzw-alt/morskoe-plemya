import { getSessionUser, canAccessMod, canAccessEditor, clearSessionUser } from './config.js';

export function mountChrome(activeKey = '') {
  const user = getSessionUser();
  const header = document.createElement('header');
  header.className = 'topbar';

  const links = [
    ['index.html', 'Вход', 'index'],
    ['profile.html', 'Профиль', 'profile'],
    ['players.html', 'Игроки', 'players'],
    ['medals.html', 'Медали', 'medals'],
    ['shop.html', 'Магазин', 'shop'],
  ];
  if (canAccessMod(user)) links.push(['mod.html', 'Модерка', 'mod']);
  if (canAccessEditor(user)) links.push(['editor.html', 'Редакторка', 'editor']);

  header.innerHTML = `
    <a class="brand" href="index.html">Морское племя</a>
    <nav class="nav-links">
      ${links.map(([href, label, key]) =>
        `<a href="${href}" class="${key === activeKey ? 'active' : ''}">${label}</a>`
      ).join('')}
      ${user ? `<button class="btn" id="logout-btn" type="button">Выйти</button>` : ''}
    </nav>
  `;
  document.body.prepend(header);

  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      clearSessionUser();
      location.href = 'index.html';
    });
  }

  const footer = document.createElement('footer');
  footer.className = 'site-footer';
  footer.textContent = 'ОКЕАН, ПОМОГИ · создано Лавиной';
  document.body.append(footer);
}
