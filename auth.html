<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Морское племя — Вход и регистрация</title>
  <link rel="stylesheet" href="./style.css" />
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
  <script src="./app.js"></script>
</head>
<body>
  <header id="site-header"></header>
  <main>
    <div class="card">
      <h2>Вход и регистрация</h2>
      <div class="notice">
        Пароль на этом сайте <strong>не должен совпадать</strong> с паролем от вашего аккаунта на CatWar.
      </div>
      <form id="auth-form" class="grid-2">
        <div>
          <label for="auth-email">Почта (Email)</label>
          <input id="auth-email" type="email" required placeholder="name@example.com" />
          <label for="auth-cw-id">ID игрока на CatWar</label>
          <input id="auth-cw-id" type="text" placeholder="Например, 1715172" />
        </div>
        <div>
          <label for="auth-password">Пароль для портала</label>
          <input id="auth-password" type="password" required placeholder="Придумайте отдельный пароль" />
          <div style="margin-top: 28px; display:flex; gap:10px; flex-wrap:wrap;">
            <button type="submit" class="btn">Зарегистрироваться</button>
            <button type="button" class="subtab-btn" id="login-btn">Войти</button>
          </div>
        </div>
      </form>
      <p id="auth-status" class="muted"></p>
    </div>
  </main>
  <footer id="site-footer"></footer>
  <script>
    document.addEventListener("DOMContentLoaded", async () => {
      await initPortalPage("auth");
      const sb = window.portal.supabase;
      if (!sb) return;

      if (window.portal.user) {
        window.location.href = "./profile.html";
        return;
      }

      document.getElementById("auth-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = document.getElementById("auth-email").value.trim();
        const password = document.getElementById("auth-password").value;
        const cwId = document.getElementById("auth-cw-id").value.trim();
        const { error } = await sb.auth.signUp({
          email,
          password,
          options: { data: { catwar_id: cwId } }
        });
        document.getElementById("auth-status").textContent = error
          ? `Ошибка: ${error.message}`
          : "Готово! Проверьте почту для подтверждения.";
      });

      document.getElementById("login-btn").addEventListener("click", async () => {
        const email = document.getElementById("auth-email").value.trim();
        const password = document.getElementById("auth-password").value;
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) {
          document.getElementById("auth-status").textContent = `Ошибка входа: ${error.message}`;
        } else {
          window.location.href = "./profile.html";
        }
      });
    });
  </script>
</body>
</html>
