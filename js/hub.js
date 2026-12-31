(() => {
  'use strict';
  const R = window.RRA, $ = R.$;
  const hub = $('hub-overlay'), menu = $('menu-overlay');
  if (!hub || !menu) return;

  function showHub() {
    menu.hidden = true;
    hub.hidden = false;
    if (location.hash !== '#hub') history.replaceState(null, '', '#hub');
  }

  function showRraMenu() {
    hub.hidden = true;
    menu.hidden = false;
    if (location.hash !== '#rra') history.replaceState(null, '', '#rra');
    const start = $('start-offline-btn');
    if (start) start.focus({ preventScroll: true });
  }

  // Глубокая ссылка ?game=boom-tanks сразу ведёт в танки, а #rra — в меню RRA.
  const params = new URLSearchParams(location.search);
  const gameParam = params.get('game');
  if (gameParam === 'boom-tanks' || gameParam === 'tanks') {
    location.replace('boom-tanks.html');
    return;
  }
  if (location.hash === '#rra') showRraMenu(); else showHub();

  window.addEventListener('hashchange', () => {
    if (location.hash === '#rra') {
      // Не перехватываем экран, если игрок уже в самой игре RRA.
      if (document.body.classList.contains('is-playing')) return;
      hub.hidden = true;
      menu.hidden = false;
    } else if (location.hash === '#hub' && !document.body.classList.contains('is-playing')) showHub();
  });

  $('choose-rra-btn').addEventListener('click', showRraMenu);
  $('open-hub-btn').addEventListener('click', showHub);
  $('go-hub-btn').addEventListener('click', () => {
    if (R.game && R.game.toMenu) R.game.toMenu();
    showHub();
  });
})();
