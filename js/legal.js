/* ==========================================================================
   POENTE — Bilingual Legal Center Controller (PT / EN)
   Zero innerHTML — pure textContent & class toggles.
   ========================================================================== */

(function () {
  'use strict';

  var COPY = {
    pt: {
      sub: 'Centro Legal UE',
      accountBtn: 'Conta & Direitos RGPD',
      bookBtn: 'Reservar Estadia',
      eyebrow: 'Conformidade União Europeia & Portugal · Versão 2026.1',
      title: 'Privacidade (RGPD), Termos de Conta, Cookies & Direitos do Consumidor',
      lead: 'Informação transparente redigida em linguagem clara nos termos do Regulamento (UE) 2016/679 (RGPD), Lei n.º 58/2019, Diretiva ePrivacy (Lei n.º 41/2004), Decreto-Lei n.º 24/2014, Lei n.º 144/2015 (RAL) e Regulamento dos Serviços Digitais (DSA).',
      n1: '1. Privacidade & RGPD',
      n2: '2. Termos de Conta & Reservas',
      n3: '3. Cookies & Armazenamento',
      n4: '4. Exercício de Direitos',
      n5: '5. RAL & Livro de Reclamações'
    },
    en: {
      sub: 'EU Legal Center',
      accountBtn: 'Account & GDPR Rights',
      bookBtn: 'Book a Stay',
      eyebrow: 'European Union & Portugal Compliance · Version 2026.1',
      title: 'Privacy (GDPR), Account Terms, Cookies & Consumer Rights',
      lead: 'Transparent legal disclosures under Regulation (EU) 2016/679 (GDPR), Portuguese Law 58/2019, ePrivacy Directive (Law 41/2004), Consumer Rights Directive 2011/83/EU, ADR Law 144/2015, and the EU Digital Services Act (DSA).',
      n1: '1. Privacy & GDPR',
      n2: '2. Account & Booking Terms',
      n3: '3. Cookies & Storage',
      n4: '4. Exercise Your Rights',
      n5: '5. ADR & Complaints Book'
    }
  };

  function qs(s) { return document.querySelector(s); }
  function qsa(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function setText(s, v) { var n = qs(s); if (n) n.textContent = v; }

  function setLang(lang) {
    var t = COPY[lang] || COPY.pt;
    document.documentElement.lang = lang;
    setText('#lg-brand-sub', t.sub);
    setText('#lg-account-btn', t.accountBtn);
    setText('#lg-book-btn', t.bookBtn);
    setText('#lg-eyebrow', t.eyebrow);
    setText('#lg-title', t.title);
    setText('#lg-lead', t.lead);
    setText('#nav-lg-priv', t.n1);
    setText('#nav-lg-terms', t.n2);
    setText('#nav-lg-cookies', t.n3);
    setText('#nav-lg-rights', t.n4);
    setText('#nav-lg-ral', t.n5);

    var ptBox = qs('#legal-content-pt');
    var enBox = qs('#legal-content-en');
    if (ptBox && enBox) {
      ptBox.classList.toggle('is-hidden', lang !== 'pt');
      enBox.classList.toggle('is-hidden', lang !== 'en');
    }

    qsa('[data-llang]').forEach(function (b) {
      var act = b.getAttribute('data-llang') === lang;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    qsa('[data-llang]').forEach(function (b) {
      b.addEventListener('click', function () {
        setLang(b.getAttribute('data-llang'));
      });
    });
  });
})();
