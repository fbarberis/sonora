(() => {
  const grid = document.getElementById('donations-dynamic-grid');
  if (!grid) return;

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

  const renderCopyRow = (label, value) => `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;padding:8px 10px;border-radius:10px;background:var(--bg);border:1px solid var(--border);">
      <div style="min-width:0;overflow:hidden;">
        <div style="font-size:0.72rem;color:var(--text-muted);font-weight:600;">${escapeHtml(label)}</div>
        <code style="display:block;font-family:var(--font-mono);font-size:0.78rem;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(value)}</code>
      </div>
      <button type="button" class="copy-btn" data-copy-value="${escapeHtml(value)}" style="flex-shrink:0;">Copiar</button>
    </div>
  `;

  const renderCard = (key, ch, isPrimary) => {
    const parts = [`<h3>${escapeHtml(ch.label || key)}</h3>`];
    if (ch.description) {
      parts.push(`<p>${escapeHtml(ch.description)}</p>`);
    }

    if (key === 'mercadopago') {
      if (ch.alias) parts.push(renderCopyRow('Alias', ch.alias));
      if (ch.cvu) parts.push(renderCopyRow('CVU', ch.cvu));
    }

    if (key === 'crypto' && Array.isArray(ch.wallets)) {
      const validWallets = ch.wallets.filter((w) => w && w.address && w.address.trim());
      for (const w of validWallets) {
        parts.push(renderCopyRow(w.network || 'Wallet', w.address.trim()));
      }
    }

    if (ch.url && isSafeUrl(ch.url)) {
      const cls = isPrimary ? 'btn btn-primary' : 'btn btn-ghost';
      parts.push(
        `<a class="${cls}" style="margin-top:12px;" href="${escapeHtml(ch.url)}" target="_blank" rel="noreferrer">${escapeHtml(ch.cta || 'Apoyar')}</a>`
      );
    }

    return `<div class="donate-card">${parts.join('')}</div>`;
  };

  const renderFallback = (config) => {
    const projectUrl =
      config?.projectUrl && isSafeUrl(config.projectUrl)
        ? config.projectUrl
        : 'https://github.com/fbarberis/sonora';
    const note =
      config?.fallbackNote ||
      'Estamos terminando de habilitar las cuentas oficiales de donación. Mientras tanto, dejar una estrella en GitHub ayuda muchísimo.';
    grid.innerHTML = `
      <div class="donate-card" style="grid-column: 1 / -1;">
        <h3>Próximamente canales directos</h3>
        <p>${escapeHtml(note)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px;">
          <a class="btn btn-primary" href="${escapeHtml(projectUrl)}" target="_blank" rel="noreferrer">Dejar una estrella en GitHub</a>
          <a class="btn btn-ghost" href="${escapeHtml(projectUrl)}/issues/new" target="_blank" rel="noreferrer">Sugerir una mejora</a>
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
        const prev = btn.textContent;
        btn.textContent = 'Copiado ✓';
        setTimeout(() => {
          btn.textContent = prev;
        }, 1800);
      });
    });
  };

  fetch('./donations-config.json', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then((config) => {
      if (!config || !config.channels) {
        renderFallback(config);
        return;
      }
      const order = ['kofi', 'cafecito', 'mercadopago', 'github_sponsors', 'crypto'];
      const active = order
        .map((key) => [key, config.channels[key]])
        .filter(([, ch]) => ch && ch.enabled === true);

      if (active.length === 0) {
        renderFallback(config);
        return;
      }

      grid.innerHTML = active
        .map(([key, ch], idx) => renderCard(key, ch, idx === 0))
        .join('');
      bindCopyButtons();
    })
    .catch(() => {
      renderFallback(null);
    });
})();
