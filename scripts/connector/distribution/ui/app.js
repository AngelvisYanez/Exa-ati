(() => {
  const chrome = window.chrome;
  const post = (payload) => {
    try {
      chrome?.webview?.postMessage(payload);
    } catch (_) {
      /* host aún no listo */
    }
  };

  const els = {
    loginView: document.getElementById('view-login'),
    installView: document.getElementById('view-install'),
    form: document.getElementById('login-form'),
    email: document.getElementById('email'),
    password: document.getElementById('password'),
    primaryBtn: document.getElementById('primary-btn'),
    statusDot: document.getElementById('status-dot'),
    statusText: document.getElementById('status-text'),
    errorBox: document.getElementById('login-error'),
    errorText: document.getElementById('login-error-text'),
    installTitle: document.getElementById('install-title'),
    installHint: document.getElementById('install-hint'),
    installProgress: document.getElementById('install-progress'),
    retryBtn: document.getElementById('retry-btn'),
    togglePass: document.getElementById('toggle-pass'),
  };

  let running = false;

  function setError(message) {
    if (!message) {
      els.errorBox.classList.add('hidden');
      els.errorText.textContent = '';
      return;
    }
    els.errorText.textContent = message;
    els.errorBox.classList.remove('hidden');
  }

  function setStatus(text, kind = 'idle') {
    els.statusText.textContent = text;
    els.statusDot.className = 'status-dot' + (kind && kind !== 'idle' ? ` ${kind}` : '');
  }

  function showLogin() {
    els.installView.classList.add('hidden');
    els.loginView.classList.remove('hidden');
  }

  function showInstall() {
    els.loginView.classList.add('hidden');
    els.installView.classList.remove('hidden');
  }

  function applyState(state) {
    if (!state || typeof state !== 'object') return;

    if (state.view === 'install') {
      showInstall();
      els.installTitle.textContent = state.title || 'Instalando el conector SRI';
      els.installHint.textContent = state.hint || '';
      els.installProgress.classList.toggle('hidden', state.canRetry === true);
      els.retryBtn.classList.toggle('hidden', state.canRetry !== true);
      return;
    }

    showLogin();
    running = state.running === true;
    els.email.disabled = running;
    els.password.disabled = running;
    els.primaryBtn.disabled = state.busy === true;
    els.primaryBtn.textContent = running ? 'Apagar conector' : 'Encender conector';
    els.primaryBtn.classList.toggle('btn-secondary', running);
    els.primaryBtn.classList.toggle('btn-primary', !running);

    if (typeof state.status === 'string') {
      setStatus(state.status, state.statusKind || (running ? 'ok' : 'idle'));
    }
    if (state.error) setError(state.error);
    else if (state.clearError) setError('');
  }

  els.form.addEventListener('submit', (event) => {
    event.preventDefault();
    setError('');
    if (running) {
      els.primaryBtn.disabled = true;
      setStatus('Apagando al finalizar el trabajo actual...', 'warn');
      post({ action: 'stop' });
      return;
    }
    const email = els.email.value.trim();
    const password = els.password.value;
    if (!email || !password) {
      setError('Indica tu correo/RUC y contraseña de EXA-ATI.');
      return;
    }
    els.primaryBtn.disabled = true;
    setStatus('Autorizando equipo en producción...', 'busy');
    post({ action: 'start', email, password });
  });

  els.retryBtn.addEventListener('click', () => {
    els.retryBtn.classList.add('hidden');
    els.installProgress.classList.remove('hidden');
    els.installTitle.textContent = 'Instalando el conector SRI';
    els.installHint.textContent = 'Espera mientras se instalan los componentes. Luego ingresa con tu cuenta de EXA-ATI.';
    post({ action: 'install' });
  });

  els.togglePass.addEventListener('click', () => {
    const show = els.password.type === 'password';
    els.password.type = show ? 'text' : 'password';
    els.togglePass.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
  });

  if (chrome?.webview) {
    chrome.webview.addEventListener('message', (event) => {
      applyState(event.data);
    });
  }

  post({ action: 'ready' });
})();
