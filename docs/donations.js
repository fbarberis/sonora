(() => {
  const grid = document.getElementById('donations-dynamic-grid');
  if (!grid) return;

  let cachedConfig = null;

  const getLang = () => {
    const docLang = (document.documentElement.lang || '').toLowerCase();
    if (docLang.startsWith('en')) return 'en';
    if (docLang.startsWith('es')) return 'es';
    try {
      return localStorage.getItem('sonora-site-lang') === 'en' ? 'en' : 'es';
    } catch {
      return 'es';
    }
  };

  const EN_CHANNEL_TEXT = {
    kofi: {
      label: 'Ko-fi (International)',
      description: 'Global support with PayPal or card and 0% platform fee.',
      cta: 'Buy me a coffee',
    },
    cafecito: {
      label: 'Cafecito (Argentina)',
      description: 'Local option in Argentine pesos with no USD fees.',
      cta: 'Support on Cafecito',
    },
    mercadopago: {
      label: 'Mercado Pago (ARS)',
      description: 'Direct transfer in Argentine pesos from Mercado Pago or your bank.',
      cta: 'Donate with Mercado Pago',
    },
    github_sponsors: {
      label: 'GitHub Sponsors',
      description: 'Monthly or one-time support straight from your GitHub account.',
      cta: 'Sponsor on GitHub',
    },
    crypto: {
      label: 'Crypto (Direct)',
      description: 'Zero middlemen for global supporters. Copy the public address for your network.',
      cta: 'Copy address',
    },
  };

  const escapeHtml = (value) =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const isSafeUrl = (url) => {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const renderCopyRow = (label, value, isEn) => `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;padding:8px 10px;border-radius:10px;background:var(--bg);border:1px solid var(--border);">
      <div style="min-width:0;overflow:hidden;">
        <div style="font-size:0.72rem;color:var(--text-muted);font-weight:600;">${escapeHtml(label)}</div>
        <code style="display:block;font-family:var(--font-mono);font-size:0.78rem;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(value)}</code>
      </div>
      <button type="button" class="copy-btn" data-copy-value="${escapeHtml(value)}" style="flex-shrink:0;">${isEn ? 'Copy' : 'Copiar'}</button>
    </div>
  `;

  const renderCard = (key, ch, isPrimary, isEn) => {
    const enOv = isEn ? EN_CHANNEL_TEXT[key] : null;
    const title = enOv?.label || ch.label || key;
    const desc = enOv?.description || ch.description;
    const cta = enOv?.cta || ch.cta || (isEn ? 'Support' : 'Apoyar');

    const parts = [`<h3>${escapeHtml(title)}</h3>`];
    if (desc) {
      parts.push(`<p>${escapeHtml(desc)}</p>`);
    }

    if (key === 'mercadopago') {
      if (ch.alias) parts.push(renderCopyRow('Alias', ch.alias, isEn));
      if (ch.cvu) parts.push(renderCopyRow('CVU', ch.cvu, isEn));
    }

    if (key === 'crypto' && Array.isArray(ch.wallets)) {
      const validWallets = ch.wallets.filter((w) => w && w.address && w.address.trim());
      for (const w of validWallets) {
        parts.push(renderCopyRow(w.network || 'Wallet', w.address.trim(), isEn));
      }
    }

    if (ch.url && isSafeUrl(ch.url)) {
      const cls = isPrimary ? 'btn btn-primary' : 'btn btn-ghost';
      parts.push(
        `<a class="${cls}" style="margin-top:12px;" href="${escapeHtml(ch.url)}" target="_blank" rel="noreferrer">${escapeHtml(cta)}</a>`
      );
    }

    return `<div class="donate-card">${parts.join('')}</div>`;
  };

  const renderFallback = (config, isEn) => {
    const projectUrl =
      config?.projectUrl && isSafeUrl(config.projectUrl)
        ? config.projectUrl
        : 'https://github.com/fbarberis/sonora';
    const note = isEn
      ? 'We are finishing setup for direct donation channels. Meanwhile, starring the repo on GitHub helps a lot.'
      : config?.fallbackNote ||
        'Estamos terminando de habilitar las cuentas oficiales de donación. Mientras tanto, dejar una estrella en GitHub ayuda muchísimo.';
    grid.innerHTML = `
      <div class="donate-card" style="grid-column: 1 / -1;">
        <h3>${isEn ? 'Direct channels coming soon' : 'Próximamente canales directos'}</h3>
        <p>${escapeHtml(note)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px;">
          <a class="btn btn-primary" href="${escapeHtml(projectUrl)}" target="_blank" rel="noreferrer">${isEn ? 'Star on GitHub' : 'Dejar una estrella en GitHub'}</a>
          <a class="btn btn-ghost" href="${escapeHtml(projectUrl)}/issues/new" target="_blank" rel="noreferrer">${isEn ? 'Suggest an improvement' : 'Sugerir una mejora'}</a>
        </div>
      </div>
    `;
  };

  const bindCopyButtons = () => {
    grid.querySelectorAll('[data-copy-value]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const val = btn.getAttribute('data-copy-value') || '';
        if (!val) return;
        try {
          await navigator.clipboard.writeText(val);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = val;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        const isEn = getLang() === 'en';
        btn.textContent = isEn ? 'Copied ✓' : 'Copiado ✓';
        setTimeout(() => {
          btn.textContent = isEn ? 'Copy' : 'Copiar';
        }, 1800);
      });
    });
  };

  const renderAll = () => {
    const isEn = getLang() === 'en';
    if (!cachedConfig || !cachedConfig.channels) {
      renderFallback(cachedConfig, isEn);
      return;
    }
    const order = ['kofi', 'cafecito', 'mercadopago', 'github_sponsors', 'crypto'];
    const active = order
      .map((key) => [key, cachedConfig.channels[key]])
      .filter(([, ch]) => ch && ch.enabled === true);

    if (active.length === 0) {
      renderFallback(cachedConfig, isEn);
      return;
    }

    grid.innerHTML = active
      .map(([key, ch], idx) => renderCard(key, ch, idx === 0, isEn))
      .join('');
    bindCopyButtons();
  };

  window.addEventListener('sonora-lang-change', () => {
    if (cachedConfig !== null) renderAll();
  });

  fetch('./donations-config.json', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then((config) => {
      cachedConfig = config || {};
      renderAll();
    })
    .catch(() => {
      cachedConfig = {};
      renderAll();
    });
})();
