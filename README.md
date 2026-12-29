# Poente — Plataforma de Gestão de Casas de Férias & Home Care

Plataforma web completa para a **Poente** (*Marisol · Aroeira · Charneca de Caparica*), ligada a **PostgreSQL no Supabase** (`eu-west-3`, Paris — UE/RGPD) com **segurança máxima via Row Level Security (RLS)** e pronta para alojamento **HTTPS no Netlify** (`netlify.toml`).

---

## Páginas Disponíveis

| Página | Ficheiro / URL | Acesso |
| --- | --- | --- |
| Site Público (Bilingue PT/EN) | `index.html` (`/`) | Público — lê as **6 moradias** publicadas e grava pedidos (`inquiries`) |
| Login & Backoffice da Equipa | `admin.html` (`/admin.html`) | Login / Criar Conta inicial + CRUD completo (Clientes, Pedidos, Moradias, Vistorias, Calendário) |
| Portal do Proprietário | `portal.html` (`/portal.html`) | Privado — cada proprietário vê apenas as suas moradias e bloqueia datas de uso próprio |

---

## Login Inicial & Ativação do Primeiro Admin (100% no Site)

1. Aceda a **`/admin.html`** (ou clique em **Entrar** no cabeçalho de `index.html`).
2. No separador **Criar Conta**, crie o seu login com o seu e-mail e palavra-passe forte (mínimo 8 caracteres).
3. Após iniciar sessão pela primeira vez, surge automaticamente o cartão **"Ativar Administrador Principal"** (`claim_initial_admin`).
4. Introduza o seu nome e clique em **Ativar Conta como Admin**.
   * **Segurança garantida:** esta função só funciona enquanto `public.team_members` tiver `0` registos (com `pg_advisory_xact_lock`). Assim que o primeiro administrador é ativado, fica **permanentemente desativada** para qualquer outra pessoa.
5. Dentro do Backoffice ou do Portal, pode alterar a palavra-passe a qualquer momento no botão **Alterar Password** (mínimo 10 caracteres).

---

## Dados de Teste Realistas Pré-carregados

A migração `003_bootstrap_and_realistic_seed.sql` já populou a base de dados com:
* **5 clientes realistas** (3 proprietários e 2 hóspedes recorrentes).
* **6 moradias da zona** (Aroeira, Marisol, Charneca e Fonte da Telha) publicadas e visíveis em `index.html`.
* **5 pedidos no CRM** (em vários estados: *Novo*, *Contactado*, *Visita agendada*, *Convertido*).
* **8 vistorias & manutenções** com datas, custos e fotos.
* **28 entradas de calendário** (reservas, limpezas e bloqueios de uso próprio no mês atual).

---

## Alojamento HTTPS Seguro no Netlify

O ficheiro `netlify.toml` já está pronto com:
* **HTTPS forçado + HSTS (`preload`)**
* **Content-Security-Policy (CSP)** estrita (apenas `'self'`, SDK Supabase, Google Fonts e o projeto `biegtjkjydcaealrgfmr.supabase.co`)
* **`X-Content-Type-Options: nosniff`**, **`X-Frame-Options: DENY`**, **`Referrer-Policy`**, **`Permissions-Policy`**
* **`Cache-Control: no-store`** e **`X-Robots-Tag: noindex, nofollow`** em `/admin.html` e `/portal.html`
* **Bloqueio `404`** para `/supabase/*`, `/server.js`, `/README.md`, `/netlify.toml` e `/.git/*`

### Como publicar em 1 minuto:
* **Via Plugin Netlify no chat:** ative o plugin oficial da Netlify, faça login e peça para publicar esta pasta.
* **Ou manualmente (Netlify Drop):** arraste a pasta `AluguerLocal` para `https://app.netlify.com/drop` — o Netlify lê automaticamente o `netlify.toml` e emite certificado HTTPS grátis.

> Depois de publicar, vá ao **Dashboard Supabase → Authentication → URL Configuration** e adicione o seu URL HTTPS do Netlify em **Site URL** e **Redirect URLs**.

---

## Como Executar Localmente

```bash
node server.js
```
Abra `http://localhost:3000` (ou `/admin.html` e `/portal.html`).

---

## Arquitetura de Segurança

* **Zero chaves secretas no frontend:** `js/supabase-config.js` contém apenas o `URL` e a chave pública moderna (`sb_publishable_...`).
* **RLS ativo em todas as 6 tabelas** (`team_members`, `clients`, `properties`, `inquiries`, `calendar_entries`, `inspections`).
* **Anti-XSS:** toda a renderização dinâmica de dados da base de dados em `admin.js` e `portal.js` usa `textContent`.
