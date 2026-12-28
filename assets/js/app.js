/* Saiph — MVP estático de diárias por turno.
   Dados fictícios persistidos em localStorage. Sem servidor, login real ou pagamentos. */
(() => {
  'use strict';

  const STORAGE_KEY = 'saiph_mvp_v1';
  const STORAGE_VERSION = 1;

  const SHIFTS = {
    manha: { label: 'Manhã', hours: '09h–13h' },
    tarde: { label: 'Tarde', hours: '14h–18h' },
    noite: { label: 'Noite', hours: '18h–22h' },
    integral: { label: 'Integral', hours: '09h–18h' }
  };

  const ROLE_OPTIONS = [
    'Atendente', 'Barista', 'Estoquista', 'Repositor', 'Vendedor', 'Caixa',
    'Montador de vitrine', 'Auxiliar de cozinha', 'Auxiliar de limpeza', 'Recepcionista'
  ];

  const ROLE_SKILLS = {
    'Atendente': ['Atendimento', 'Vendas'],
    'Barista': ['Café', 'Atendimento'],
    'Estoquista': ['Estoque', 'Organização'],
    'Repositor': ['Reposição', 'Organização'],
    'Vendedor': ['Vendas', 'Atendimento'],
    'Caixa': ['Caixa', 'Organização'],
    'Montador de vitrine': ['Vitrine', 'Criatividade'],
    'Auxiliar de cozinha': ['Cozinha', 'Organização'],
    'Auxiliar de limpeza': ['Limpeza', 'Organização'],
    'Recepcionista': ['Atendimento', 'Organização']
  };

  const SKILLS = ['Atendimento', 'Café', 'Vendas', 'Estoque', 'Reposição', 'Vitrine', 'Criatividade', 'Cozinha', 'Caixa', 'Organização', 'Limpeza'];
  const AVAILABILITIES = ['Manhã', 'Tarde', 'Noite', 'Fins de semana'];
  const RATING_LABELS = { 1: 'Precisa melhorar', 2: 'Deixou a desejar', 3: 'Foi ok', 4: 'Muito bom', 5: 'Excelente' };
  const ROUTE_TITLES = { inicio: 'Início', loja: 'Painel da loja', trabalhador: 'Área do trabalhador' };

  const app = document.getElementById('app');
  const modal = document.getElementById('modal');
  const toastRegion = document.getElementById('toastRegion');
  const crumbCurrent = document.getElementById('crumbCurrent');
  const navWorkerCount = document.getElementById('navWorkerCount');

  let state;
  let currentRoute = 'inicio';
  let storeFilter = 'todas';
  let workerTab = 'vagas';
  let lastFocusedBeforeModal = null;

  /* ------------------------------------------------------------------------
     Utilitários
     ------------------------------------------------------------------------ */

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));

  const icon = (name, className = '') => `<svg class="icon ${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  function money(value) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(Number(value) || 0);
  }

  function formatRating(value) {
    return (Number(value) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  function toISODate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function parseDateOnly(iso) {
    const [year, month, day] = String(iso).split('-').map(Number);
    return new Date(year, (month || 1) - 1, day || 1);
  }

  function todayISO() { return toISODate(new Date()); }

  function addDaysISO(iso, days) {
    const date = parseDateOnly(iso);
    date.setDate(date.getDate() + days);
    return toISODate(date);
  }

  function daysBetween(fromISO, toISO) {
    return Math.round((parseDateOnly(toISO).getTime() - parseDateOnly(fromISO).getTime()) / 86400000);
  }

  function shortDate(iso) {
    return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(parseDateOnly(iso)).replace('.', '');
  }

  function relativeDayLabel(iso) {
    const difference = daysBetween(todayISO(), iso);
    if (difference === 0) return 'Hoje';
    if (difference === 1) return 'Amanhã';
    if (difference === -1) return 'Ontem';
    return shortDate(iso);
  }

  function dateLabel(iso) {
    const relative = relativeDayLabel(iso);
    const short = shortDate(iso);
    return relative === short ? short : `${relative} · ${short}`;
  }

  function formatDateLong(iso) {
    const text = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(parseDateOnly(iso));
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function timeShort(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function stamp(iso) {
    if (!iso) return '';
    return `${new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(iso)).replace('.', '')} · ${timeShort(iso)}`;
  }

  function timeAgo(iso) {
    const difference = Math.max(0, Date.now() - new Date(iso).getTime());
    const minutes = Math.floor(difference / 60000);
    if (minutes < 1) return 'agora mesmo';
    if (minutes < 60) return `há ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `há ${hours} h`;
    const days = Math.floor(hours / 24);
    return `há ${days} ${days === 1 ? 'dia' : 'dias'}`;
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  function firstName(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }

  function stars(rating) {
    const rounded = Math.round(Number(rating) || 0);
    return `<span class="stars" aria-label="${formatRating(rating)} de 5 estrelas">${[1, 2, 3, 4, 5].map((index) => icon('star', index <= rounded ? '' : 'off')).join('')}</span>`;
  }

  function statusChip(status) {
    const labels = { aberta: 'Aberta', preenchida: 'Preenchida', concluida: 'Concluída' };
    return `<span class="status-chip ${status}"><i></i>${labels[status] || status}</span>`;
  }

  /* ------------------------------------------------------------------------
     Dados de demonstração
     ------------------------------------------------------------------------ */

  function createSeedState() {
    const now = Date.now();
    const at = (daysOffset, hour, minute = 0) => {
      const date = parseDateOnly(addDaysISO(todayISO(), daysOffset));
      date.setHours(hour, minute, 0, 0);
      return date.toISOString();
    };
    const today = todayISO();

    const stores = [
      {
        id: 'casa-aurora', name: 'Casa Aurora', segment: 'Casa & decoração',
        neighborhood: 'Vila Madalena', city: 'São Paulo', monogram: 'CA', theme: 'amber',
        rating: 4.8, reviewCount: 127
      },
      {
        id: 'mercado-raiz', name: 'Mercado Raiz', segment: 'Mercado de bairro',
        neighborhood: 'Pinheiros', city: 'São Paulo', monogram: 'MR', theme: 'sage',
        rating: 4.7, reviewCount: 94
      },
      {
        id: 'botanica-studio', name: 'Botânica Studio', segment: 'Flores & paisagismo',
        neighborhood: 'Perdizes', city: 'São Paulo', monogram: 'BS', theme: 'rose',
        rating: 4.9, reviewCount: 61
      }
    ];

    const workers = [
      {
        id: 'worker-marina', name: 'Marina Lopes', city: 'Vila Madalena, São Paulo',
        skills: ['Atendimento', 'Café', 'Vendas', 'Vitrine'], availability: ['Manhã', 'Tarde'],
        selectable: true, demo: true, createdAt: at(-30, 10, 0)
      },
      {
        id: 'worker-lucas', name: 'Lucas Ferreira', city: 'Pinheiros, São Paulo',
        skills: ['Estoque', 'Reposição', 'Cozinha'], availability: ['Manhã', 'Tarde', 'Noite'],
        selectable: false, demo: true, createdAt: at(-40, 10, 0)
      }
    ];

    const jobs = [
      {
        id: 'job-casa-repositor', storeId: 'casa-aurora', role: 'Repositor', date: addDaysISO(today, 1),
        shiftId: 'tarde', slots: 1, rate: 160,
        description: 'Reposição de prateleiras, conferência de etiquetas e apoio na organização do salão no fim do turno.',
        requirements: ['Reposição', 'Organização'], createdAt: at(-1, 16, 20)
      },
      {
        id: 'job-mercado-estoquista', storeId: 'mercado-raiz', role: 'Estoquista', date: addDaysISO(today, 2),
        shiftId: 'manha', slots: 2, rate: 175,
        description: 'Recebimento de hortifruti, montagem de bancas e controle simples de validade. Trabalho em dupla.',
        requirements: ['Estoque', 'Organização'], createdAt: at(-2, 9, 5)
      },
      {
        id: 'job-botanica-montador', storeId: 'botanica-studio', role: 'Montador de vitrine', date: addDaysISO(today, 3),
        shiftId: 'tarde', slots: 1, rate: 190,
        description: 'Montagem da vitrine de fim de ano com vasos, folhagens e etiquetas. A loja fornece o material e a referência.',
        requirements: ['Vitrine', 'Criatividade'], createdAt: at(0, 8, 40)
      },
      {
        id: 'job-casa-barista', storeId: 'casa-aurora', role: 'Barista', date: today,
        shiftId: 'manha', slots: 1, rate: 180,
        description: 'Preparo de cafés coados e espresso, atendimento no balcão e limpeza da estação ao final do turno.',
        requirements: ['Café', 'Atendimento'], createdAt: at(-1, 11, 0)
      },
      {
        id: 'job-botanica-atendente', storeId: 'botanica-studio', role: 'Atendente', date: today,
        shiftId: 'tarde', slots: 1, rate: 165,
        description: 'Recepção dos clientes, apoio na escolha das plantas e organização da entrada da loja.',
        requirements: ['Atendimento', 'Vendas'], createdAt: at(-1, 14, 30)
      },
      {
        id: 'job-casa-vitrine', storeId: 'casa-aurora', role: 'Montadora de vitrine', date: addDaysISO(today, -3),
        shiftId: 'integral', slots: 1, rate: 210,
        description: 'Montagem da vitrine de primavera com louças, tecidos e flores secas, seguindo o conceito passado pela loja.',
        requirements: ['Vitrine', 'Criatividade'], createdAt: at(-6, 10, 0)
      },
      {
        id: 'job-mercado-repositor', storeId: 'mercado-raiz', role: 'Repositor', date: addDaysISO(today, -5),
        shiftId: 'manha', slots: 1, rate: 155,
        description: 'Reposição de embalagens, organização das gôndolas e recolhimento de caixas para a reciclagem.',
        requirements: ['Reposição', 'Organização'], createdAt: at(-7, 8, 30)
      }
    ];

    const assignments = [
      {
        id: 'asg-lucas-barista', jobId: 'job-casa-barista', workerId: 'worker-lucas',
        acceptedAt: at(0, 8, 50), checkinAt: null, checkoutAt: null, rating: null, comment: ''
      },
      {
        id: 'asg-marina-atendente', jobId: 'job-botanica-atendente', workerId: 'worker-marina',
        acceptedAt: at(0, 9, 15), checkinAt: null, checkoutAt: null, rating: null, comment: ''
      },
      {
        id: 'asg-marina-vitrine', jobId: 'job-casa-vitrine', workerId: 'worker-marina',
        acceptedAt: at(-4, 15, 20), checkinAt: at(-3, 9, 3), checkoutAt: at(-3, 18, 6),
        rating: 5, comment: 'Equipe atenciosa e vitrine linda. Voltaria sem dúvida.'
      },
      {
        id: 'asg-lucas-repositor', jobId: 'job-mercado-repositor', workerId: 'worker-lucas',
        acceptedAt: at(-6, 12, 0), checkinAt: at(-5, 8, 1), checkoutAt: at(-5, 17, 55),
        rating: 4, comment: 'Ritmo puxado, mas tudo combinado direitinho.'
      }
    ];

    const events = [
      { id: 'evt-01', type: 'job_created', storeId: 'mercado-raiz', message: 'Mercado Raiz publicou uma vaga de Repositor.', at: at(-7, 8, 30) },
      { id: 'evt-02', type: 'job_created', storeId: 'casa-aurora', message: 'Casa Aurora publicou uma vaga de Montadora de vitrine.', at: at(-6, 10, 0) },
      { id: 'evt-03', type: 'accepted', storeId: 'mercado-raiz', message: 'Lucas Ferreira aceitou a diária de Repositor.', at: at(-6, 12, 0) },
      { id: 'evt-04', type: 'completed', storeId: 'mercado-raiz', message: 'Lucas Ferreira concluiu a diária de Repositor.', at: at(-5, 17, 55) },
      { id: 'evt-05', type: 'review', storeId: 'mercado-raiz', message: 'Lucas Ferreira avaliou Mercado Raiz com 4 estrelas.', at: at(-5, 18, 0) },
      { id: 'evt-06', type: 'job_created', storeId: 'mercado-raiz', message: 'Mercado Raiz publicou uma vaga de Estoquista.', at: at(-2, 9, 5) },
      { id: 'evt-07', type: 'job_created', storeId: 'botanica-studio', message: 'Botânica Studio publicou uma vaga de Atendente.', at: at(-1, 14, 30) },
      { id: 'evt-08', type: 'job_created', storeId: 'casa-aurora', message: 'Casa Aurora publicou uma vaga de Barista.', at: at(-1, 11, 0) },
      { id: 'evt-09', type: 'job_created', storeId: 'casa-aurora', message: 'Casa Aurora publicou uma vaga de Repositor.', at: at(-1, 16, 20) },
      { id: 'evt-11', type: 'completed', storeId: 'casa-aurora', message: 'Marina Lopes concluiu a diária de Montadora de vitrine.', at: at(-3, 18, 6) },
      { id: 'evt-12', type: 'review', storeId: 'casa-aurora', message: 'Marina Lopes avaliou Casa Aurora com 5 estrelas.', at: at(-3, 18, 10) },
      { id: 'evt-13', type: 'job_created', storeId: 'botanica-studio', message: 'Botânica Studio publicou uma vaga de Montador de vitrine.', at: at(0, 8, 40) },
      { id: 'evt-14', type: 'accepted', storeId: 'casa-aurora', message: 'Lucas Ferreira aceitou a diária de Barista.', at: at(0, 8, 50) },
      { id: 'evt-15', type: 'accepted', storeId: 'botanica-studio', message: 'Marina Lopes aceitou a diária de Atendente.', at: at(0, 9, 15) }
    ];

    events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

    return {
      version: STORAGE_VERSION,
      stores,
      workers,
      jobs,
      assignments,
      events,
      activeStoreId: 'casa-aurora',
      activeWorkerId: null,
      pendingJobId: null,
      seededAt: new Date(now).toISOString()
    };
  }

  /* ------------------------------------------------------------------------
     Persistência e leituras
     ------------------------------------------------------------------------ */

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === STORAGE_VERSION && Array.isArray(parsed.stores) && Array.isArray(parsed.workers) && Array.isArray(parsed.jobs) && Array.isArray(parsed.assignments) && Array.isArray(parsed.events)) {
          return parsed;
        }
      }
    } catch (error) {
      // Sem localStorage disponível: segue com os dados em memória.
    }
    const seeded = createSeedState();
    saveState(seeded);
    return seeded;
  }

  function saveState(target = state) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(target)); } catch (error) { /* modo memória */ }
  }

  const getStore = (id) => state.stores.find((store) => store.id === id);
  const getWorker = (id) => state.workers.find((worker) => worker.id === id);
  const getJob = (id) => state.jobs.find((job) => job.id === id);
  const getActiveWorker = () => getWorker(state.activeWorkerId);
  const getAssignments = (jobId) => state.assignments.filter((assignment) => assignment.jobId === jobId);
  const isAssigned = (jobId, workerId) => state.assignments.some((assignment) => assignment.jobId === jobId && assignment.workerId === workerId);
  const remainingSlots = (job) => Math.max(0, Number(job.slots) - getAssignments(job.id).length);

  function getJobStatus(job) {
    const assignments = getAssignments(job.id);
    if (assignments.length < job.slots) return 'aberta';
    if (assignments.some((assignment) => !assignment.checkoutAt)) return 'preenchida';
    return 'concluida';
  }

  function missionStage(assignment) {
    if (assignment.checkoutAt) return 'done';
    if (assignment.checkinAt) return 'progress';
    return 'waiting';
  }

  function addEvent(type, storeId, message) {
    state.events.unshift({ id: uid('evt'), type, storeId, message, at: new Date().toISOString() });
    if (state.events.length > 120) state.events.length = 120;
  }

  /* ------------------------------------------------------------------------
     Roteamento
     ------------------------------------------------------------------------ */

  function parseHash() {
    const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
    return ROUTE_TITLES[raw] ? raw : 'inicio';
  }

  function navigate(route) {
    const target = `#/${route}`;
    if (window.location.hash === target) {
      currentRoute = route;
      renderRoute(true);
    } else {
      window.location.hash = target;
    }
  }

  function updateNavCount() {
    const openJobs = state.jobs.filter((job) => getJobStatus(job) === 'aberta').length;
    if (navWorkerCount) navWorkerCount.textContent = String(openJobs);
  }

  function renderRoute(scrollTop = false) {
    const route = parseHash();
    if (window.location.hash !== `#/${route}`) {
      try { window.history.replaceState(null, '', `#/${route}`); } catch (error) { /* hash apenas */ }
    }
    currentRoute = route;
    document.querySelectorAll('.nav-link').forEach((link) => {
      const active = link.dataset.route === route;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (crumbCurrent) crumbCurrent.textContent = ROUTE_TITLES[route];
    updateNavCount();

    if (route === 'loja') app.innerHTML = renderStore();
    else if (route === 'trabalhador') app.innerHTML = renderWorker();
    else app.innerHTML = renderHome();

    if (scrollTop) window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ------------------------------------------------------------------------
     Página inicial
     ------------------------------------------------------------------------ */

  function getOpenJobs() {
    return state.jobs
      .filter((job) => getJobStatus(job) === 'aberta')
      .sort((a, b) => a.date.localeCompare(b.date) || new Date(a.createdAt) - new Date(b.createdAt));
  }

  function heroSkyMap() {
    const stars = [
      [52, 92, 1.4], [92, 36, 1.1], [148, 64, 1.3], [188, 28, 1], [304, 44, 1.2],
      [438, 62, 1.5], [478, 118, 1.1], [56, 208, 1.2], [88, 288, 1], [38, 354, 1.4],
      [72, 432, 1.1], [122, 484, 1.2], [276, 400, 1], [318, 464, 1.3], [462, 320, 1.2],
      [482, 224, 1], [446, 486, 1.1], [300, 172, 1], [178, 206, 1.1], [430, 178, 1.3],
      [142, 356, 1], [328, 354, 1], [220, 486, 1], [404, 356, 1.1]
    ].map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#f7f3ea" opacity="${0.25 + (r * 0.18)}"/>`).join('');

    return `
      <svg class="sky-map" viewBox="0 0 520 520" role="img" aria-label="Mapa estilizado da constelação de Órion com a estrela Saiph em destaque">
        <defs>
          <radialGradient id="saiphGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#f3b85f" stop-opacity=".75"/>
            <stop offset="45%" stop-color="#f3b85f" stop-opacity=".22"/>
            <stop offset="100%" stop-color="#f3b85f" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="rigelGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#70d6c4" stop-opacity=".65"/>
            <stop offset="45%" stop-color="#70d6c4" stop-opacity=".18"/>
            <stop offset="100%" stop-color="#70d6c4" stop-opacity="0"/>
          </radialGradient>
          <linearGradient id="orionLine" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#f7f3ea" stop-opacity=".42"/>
            <stop offset="100%" stop-color="#f7f3ea" stop-opacity=".14"/>
          </linearGradient>
        </defs>

        <circle cx="262" cy="264" r="226" fill="none" stroke="#f3b85f" stroke-opacity=".1" stroke-width="1" stroke-dasharray="2 8"/>
        <circle cx="262" cy="264" r="170" fill="none" stroke="#70d6c4" stroke-opacity=".08" stroke-width="1"/>

        <g>${stars}</g>

        <text x="260" y="34" text-anchor="middle" fill="#f7f3ea" fill-opacity=".36" font-family="Manrope, sans-serif" font-size="9" font-weight="700" letter-spacing="4.5">ÓRION</text>

        <g fill="none" stroke="url(#orionLine)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
          <path d="M250 78 L134 134 M250 78 L376 114"/>
          <path d="M134 134 L214 266 M376 114 L338 284"/>
          <path d="M214 266 L262 278 L338 284"/>
          <path d="M214 266 L176 434 M338 284 L398 420"/>
          <path d="M262 278 L250 324 L238 360"/>
        </g>

        <circle cx="250" cy="78" r="4.5" fill="#f7f3ea" opacity=".82"/>
        <circle cx="134" cy="134" r="10.5" fill="#e7a071"/>
        <circle cx="134" cy="134" r="18" fill="none" stroke="#e7a071" stroke-opacity=".2" stroke-width="1"/>
        <circle cx="376" cy="114" r="8" fill="#dbe7ef"/>
        <circle cx="214" cy="266" r="6.5" fill="#f7f3ea"/>
        <circle cx="262" cy="278" r="6.5" fill="#f7f3ea"/>
        <circle cx="338" cy="284" r="6.5" fill="#f7f3ea"/>
        <circle cx="250" cy="324" r="3.2" fill="#f7f3ea" opacity=".7"/>
        <circle cx="238" cy="360" r="3.6" fill="#f7f3ea" opacity=".7"/>

        <circle cx="398" cy="420" r="30" fill="url(#rigelGlow)"/>
        <circle cx="398" cy="420" r="20" fill="none" stroke="#70d6c4" stroke-opacity=".38" stroke-width="1" stroke-dasharray="3 5"/>
        <circle cx="398" cy="420" r="10.5" fill="#8be3d4"/>
        <text x="398" y="460" text-anchor="middle" fill="#70d6c4" font-family="Manrope, sans-serif" font-size="8.5" font-weight="800" letter-spacing="1.6">RIGEL</text>
        <text x="398" y="474" text-anchor="middle" fill="#70d6c4" fill-opacity=".55" font-family="Manrope, sans-serif" font-size="7.5" font-weight="600">β Orionis</text>

        <circle cx="176" cy="434" r="38" fill="url(#saiphGlow)"/>
        <circle cx="176" cy="434" r="22" fill="none" stroke="#f3b85f" stroke-opacity=".55" stroke-width="1" stroke-dasharray="2 5"/>
        <circle cx="176" cy="434" r="10.5" fill="#f3b85f"/>
        <path d="M176 399v12M176 457v12M141 434h12M199 434h12" stroke="#f3b85f" stroke-opacity=".6" stroke-width="1" stroke-linecap="round"/>
        <text x="176" y="492" text-anchor="middle" fill="#f3b85f" font-family="Manrope, sans-serif" font-size="9.5" font-weight="800" letter-spacing="1.8">SAIPH</text>
        <text x="176" y="506" text-anchor="middle" fill="#f3b85f" fill-opacity=".58" font-family="Manrope, sans-serif" font-size="7.5" font-weight="600">κ Orionis · o outro pé</text>
      </svg>`;
  }

  function renderEventRow(event) {
    const icons = {
      job_created: 'plus', accepted: 'check-circle', checkin: 'clock',
      completed: 'check', review: 'star', worker_created: 'user'
    };
    return `
      <div class="event-row">
        <span class="event-icon ${esc(event.type)}">${icon(icons[event.type] || 'sparkle')}</span>
        <div class="event-body">
          <p>${esc(event.message)}</p>
          <time>${timeAgo(event.at)}</time>
        </div>
      </div>`;
  }

  function renderHomeJobCard(job) {
    const store = getStore(job.storeId);
    if (!store) return '';
    const shift = SHIFTS[job.shiftId] || SHIFTS.tarde;
    return `
      <article class="home-job-card">
        <div class="home-job-top">
          <span class="store-mark sm ${esc(store.theme)}">${esc(store.monogram)}</span>
          <div>
            <strong>${esc(store.name)}</strong>
            <small>${esc(store.neighborhood)} · ${formatRating(store.rating)} ★</small>
          </div>
          ${statusChip('aberta')}
        </div>
        <h3>${esc(job.role)}</h3>
        <p class="home-job-desc">${esc(job.description)}</p>
        <div class="home-job-meta">
          <span>${icon('calendar')}${esc(dateLabel(job.date))}</span>
          <span>${icon('clock')}${shift.label}, ${shift.hours}</span>
        </div>
        <div class="home-job-foot">
          <div class="price"><small>Diária</small><strong>${money(job.rate)}</strong></div>
          <div class="home-job-actions">
            <button type="button" class="btn btn-quiet btn-sm" data-action="job-details" data-job-id="${esc(job.id)}">Detalhes</button>
            <button type="button" class="btn btn-primary btn-sm" data-action="accept-from-home" data-job-id="${esc(job.id)}">Aceitar ${icon('arrow-right')}</button>
          </div>
        </div>
      </article>`;
  }

  function renderHome() {
    const openJobs = getOpenJobs();
    const openSlots = openJobs.reduce((total, job) => total + remainingSlots(job), 0);
    const averageRate = openJobs.length ? Math.round(openJobs.reduce((total, job) => total + Number(job.rate), 0) / openJobs.length) : 0;
    const latestOpen = openJobs[openJobs.length - 1];
    const latestStore = latestOpen ? getStore(latestOpen.storeId) : null;
    const events = state.events.slice().sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 5);

    const jobsHtml = openJobs.length
      ? openJobs.slice(0, 3).map(renderHomeJobCard).join('')
      : `<div class="empty-state" style="grid-column: 1 / -1">
          <h3>Nenhuma diária aberta agora</h3>
          <p>Publique uma vaga no painel da loja para ver o ciclo completo acontecer.</p>
          <button type="button" class="btn btn-primary" data-action="open-publish">${icon('plus')} Publicar diária</button>
        </div>`;

    return `
      <section class="hero">
        <div class="hero-copy">
          <span class="eyebrow"><span class="pulse-dot"></span>MVP funcional · dados fictícios</span>
          <h1>Diárias que encaixam <em>na órbita</em> certa.</h1>
          <p class="hero-lead">Saiph conecta lojas a trabalhadores autônomos para turnos pontuais. A loja publica a vaga, o profissional aceita a missão, faz check-in e check-out — e avalia no fim.</p>
          <div class="hero-actions">
            <button type="button" class="btn btn-primary btn-lg" data-action="open-publish">${icon('plus')} Publicar uma diária</button>
            <a class="btn btn-ghost btn-lg" href="#/trabalhador">Sou trabalhador ${icon('arrow-right')}</a>
          </div>
          <div class="hero-stats">
            <div class="hero-stat"><strong>${openJobs.length}</strong><span>diárias abertas</span></div>
            <div class="hero-stat"><strong>${openSlots}</strong><span>vagas disponíveis</span></div>
            <div class="hero-stat"><strong>${averageRate ? money(averageRate) : '—'}</strong><span>média por diária</span></div>
          </div>
        </div>
        <div class="hero-visual">
          <div class="hero-orbit" aria-hidden="true"></div>
          ${heroSkyMap()}
          <div class="hero-float float-top">
            <span class="float-icon">${icon('store')}</span>
            <div>
              <small>Última vaga</small>
              <strong>${latestOpen && latestStore ? `${esc(latestStore.name)} · ${esc(latestOpen.role)}` : 'Nenhuma vaga aberta'}</strong>
            </div>
          </div>
          <div class="hero-float float-bottom">
            <span class="float-icon teal">${icon('check-circle')}</span>
            <div>
              <small>Em órbita agora</small>
              <strong>${openJobs.length} ${openJobs.length === 1 ? 'diária aberta' : 'diárias abertas'} · ${openSlots} ${openSlots === 1 ? 'vaga' : 'vagas'}</strong>
            </div>
          </div>
        </div>
      </section>

      <section class="home-section" aria-labelledby="openJobsTitle">
        <div class="section-head">
          <div>
            <span class="eyebrow dark">Oportunidades</span>
            <h2 id="openJobsTitle">Diárias abertas agora</h2>
            <p>Turnos fictícios de lojas de demonstração. Aceite para ver a vaga mudar de status.</p>
          </div>
          <a class="section-link" href="#/loja">Ver painel da loja ${icon('arrow-up-right')}</a>
        </div>
        <div class="home-jobs">${jobsHtml}</div>
      </section>

      <section class="home-section home-split">
        <div class="cycle-card">
          <span class="eyebrow">Como o Saiph funciona</span>
          <h2>Uma diária, quatro órbitas.</h2>
          <p>O ciclo é curto de propósito: publicar, aceitar, registrar o turno e fechar com avaliação. Cada passo muda o status da vaga na hora.</p>
          <div class="cycle-steps">
            <div class="cycle-step"><span class="step-num">1</span><strong>Publicar</strong><span>A loja define função, data, turno, vagas e valor.</span></div>
            <div class="cycle-step"><span class="step-num">2</span><strong>Aceitar</strong><span>O trabalhador escolhe uma diária aberta e reserva a missão.</span></div>
            <div class="cycle-step"><span class="step-num">3</span><strong>Check-in</strong><span>O início do turno fica registrado no navegador.</span></div>
            <div class="cycle-step"><span class="step-num">4</span><strong>Check-out</strong><span>Fim do turno, avaliação simples e status concluída.</span></div>
          </div>
          <div class="cycle-cta">
            <button type="button" class="btn btn-soft" data-action="open-publish">${icon('plus')} Publicar diária</button>
            <a class="btn btn-ghost" href="#/trabalhador">Ver área do trabalhador ${icon('arrow-right')}</a>
          </div>
        </div>
        <aside class="activity-card">
          <div class="activity-head">
            <h3>Acontecendo agora</h3>
            <span class="live-tag"><i></i> Ao vivo</span>
          </div>
          <div class="event-list">${events.length ? events.map(renderEventRow).join('') : '<p class="detail-empty">Nenhuma atividade ainda.</p>'}</div>
          <div class="activity-foot"><p>Tudo neste painel é simulado. As alterações ficam salvas apenas neste navegador, via localStorage.</p></div>
        </aside>
      </section>`;
  }

  /* ------------------------------------------------------------------------
     Painel da loja
     ------------------------------------------------------------------------ */

  function renderStoreJobRow(job) {
    const store = getStore(job.storeId);
    const shift = SHIFTS[job.shiftId] || SHIFTS.tarde;
    const assignments = getAssignments(job.id);
    const status = getJobStatus(job);
    return `
      <article class="store-job-row">
        <div class="job-main">
          <span class="store-mark sm ${esc(store.theme)}">${esc(store.monogram)}</span>
          <div class="job-info">
            <div class="job-title-line">
              <h3>${esc(job.role)}</h3>
              ${statusChip(status)}
            </div>
            <div class="job-meta">
              <span>${icon('calendar')}${esc(dateLabel(job.date))}</span>
              <span>${icon('clock')}${shift.label}, ${shift.hours}</span>
              <span>${icon('users')}${assignments.length} de ${job.slots} ${job.slots === 1 ? 'vaga' : 'vagas'}</span>
            </div>
            <p class="job-desc">${esc(job.description)}</p>
          </div>
        </div>
        <div class="job-side">
          <div class="job-price"><small>Diária</small><strong>${money(job.rate)}</strong></div>
          <button type="button" class="btn btn-quiet btn-sm" data-action="job-details" data-job-id="${esc(job.id)}">Ver detalhes ${icon('arrow-up-right')}</button>
        </div>
      </article>`;
  }

  function renderStore() {
    const store = getStore(state.activeStoreId) || state.stores[0];
    if (!store) return '';
    const jobs = state.jobs
      .filter((job) => job.storeId === store.id)
      .sort((a, b) => b.date.localeCompare(a.date) || new Date(b.createdAt) - new Date(a.createdAt));
    const counts = {
      todas: jobs.length,
      aberta: jobs.filter((job) => getJobStatus(job) === 'aberta').length,
      preenchida: jobs.filter((job) => getJobStatus(job) === 'preenchida').length,
      concluida: jobs.filter((job) => getJobStatus(job) === 'concluida').length
    };
    const visibleJobs = storeFilter === 'todas' ? jobs : jobs.filter((job) => getJobStatus(job) === storeFilter);
    const storeEvents = state.events.filter((event) => event.storeId === store.id).slice(0, 6);
    const filterLabels = { todas: 'Todas', aberta: 'Abertas', preenchida: 'Preenchidas', concluida: 'Concluídas' };
    const options = state.stores.map((item) => (
      `<option value="${esc(item.id)}" ${item.id === store.id ? 'selected' : ''}>${esc(item.name)} · ${esc(item.neighborhood)}</option>`
    )).join('');

    const listHtml = visibleJobs.length
      ? visibleJobs.map(renderStoreJobRow).join('')
      : `<div class="empty-state">
          <h3>${storeFilter === 'todas' ? 'Sua loja ainda não publicou diárias' : 'Nenhuma vaga neste status'}</h3>
          <p>${storeFilter === 'todas' ? 'Publique a primeira vaga para começar a acompanhar aceites, check-ins e avaliações.' : 'Troque o filtro ou publique uma nova diária para movimentar a loja.'}</p>
          <button type="button" class="btn btn-primary" data-action="open-publish">${icon('plus')} Publicar diária</button>
        </div>`;

    return `
      <section class="panel-head">
        <div class="panel-head-copy">
          <span class="eyebrow dark"><span class="pulse-dot"></span>Painel da loja</span>
          <h1>${esc(store.name)}</h1>
          <p class="panel-sub">${esc(store.segment)} · ${esc(store.neighborhood)}, ${esc(store.city)}</p>
        </div>
        <div class="panel-actions">
          <label class="store-select-wrap" aria-label="Trocar loja de demonstração">
            <select id="storeSelect" class="store-select">${options}</select>
            ${icon('chevron-down')}
          </label>
          <button type="button" class="btn btn-primary" data-action="open-publish">${icon('plus')} Publicar diária</button>
        </div>
      </section>

      <section class="stat-grid" aria-label="Resumo da loja">
        <div class="stat-card"><span class="stat-icon teal">${icon('briefcase')}</span><strong>${counts.aberta}</strong><span>Vagas abertas</span></div>
        <div class="stat-card"><span class="stat-icon gold">${icon('clock')}</span><strong>${counts.preenchida}</strong><span>Em andamento</span></div>
        <div class="stat-card"><span class="stat-icon ink">${icon('check-circle')}</span><strong>${counts.concluida}</strong><span>Concluídas</span></div>
        <div class="stat-card"><span class="stat-icon gold">${icon('star')}</span><strong>${formatRating(store.rating)}</strong><span>${store.reviewCount} avaliações</span></div>
      </section>

      <section class="store-profile" aria-label="Perfil da loja">
        <span class="store-mark lg ${esc(store.theme)}">${esc(store.monogram)}</span>
        <div class="store-profile-info">
          <strong>${esc(store.name)}</strong>
          <span>${esc(store.segment)} · ${esc(store.neighborhood)}, ${esc(store.city)}</span>
        </div>
        <div class="store-rating-line">${stars(store.rating)}<strong>${formatRating(store.rating)}</strong><small>${store.reviewCount} avaliações</small></div>
      </section>

      <div class="store-layout">
        <section class="store-main" aria-label="Vagas da loja">
          <div class="filter-tabs" role="group" aria-label="Filtrar vagas por status">
            ${['todas', 'aberta', 'preenchida', 'concluida'].map((filter) => (
              `<button type="button" class="filter-tab ${storeFilter === filter ? 'is-active' : ''}" data-action="store-filter" data-filter="${filter}" aria-pressed="${storeFilter === filter}">${filterLabels[filter]}<span class="filter-count">${counts[filter]}</span></button>`
            )).join('')}
          </div>
          <div class="store-job-list">${listHtml}</div>
        </section>
        <aside class="panel-aside" aria-label="Atividade da loja">
          <div class="aside-title"><h2>Atividade</h2>${icon('sparkle')}</div>
          <div class="event-list">${storeEvents.length ? storeEvents.map(renderEventRow).join('') : '<p class="detail-empty">Sem atividade ainda.</p>'}</div>
          <div class="aside-note">Cada aceite, check-in e check-out atualiza o status da vaga e aparece aqui.</div>
        </aside>
      </div>`;
  }

  /* ------------------------------------------------------------------------
     Área do trabalhador
     ------------------------------------------------------------------------ */

  function onboardMap() {
    return `
      <svg viewBox="0 0 320 150" role="img" aria-label="Rota ilustrada de perfil até avaliação">
        <path d="M28 112 C88 24 150 132 292 48" fill="none" stroke="#d8ccb8" stroke-width="1.4" stroke-dasharray="3 6"/>
        <circle cx="28" cy="112" r="7" fill="#f3b85f"/>
        <circle cx="28" cy="112" r="14" fill="none" stroke="#f3b85f" stroke-opacity=".35"/>
        <circle cx="118" cy="70" r="6" fill="#173349"/>
        <circle cx="210" cy="91" r="6" fill="#70d6c4"/>
        <circle cx="292" cy="48" r="8" fill="#f3b85f"/>
        <circle cx="292" cy="48" r="15" fill="none" stroke="#f3b85f" stroke-opacity=".5" stroke-dasharray="2 4"/>
        <g fill="#6d7a85" font-family="Manrope, sans-serif" font-size="8.5" font-weight="700">
          <text x="28" y="138" text-anchor="middle">perfil</text>
          <text x="118" y="54" text-anchor="middle">vaga</text>
          <text x="210" y="112" text-anchor="middle">missão</text>
          <text x="292" y="76" text-anchor="middle">avaliação</text>
        </g>
      </svg>`;
  }

  function renderOnboarding() {
    const pendingJob = state.pendingJobId ? getJob(state.pendingJobId) : null;
    const pendingStore = pendingJob ? getStore(pendingJob.storeId) : null;
    const demoWorkers = state.workers.filter((worker) => worker.selectable);

    const demoHtml = demoWorkers.map((worker) => `
      <div class="demo-profile-card">
        <div class="demo-profile-head">
          <span class="avatar">${esc(initials(worker.name))}</span>
          <div>
            <strong>${esc(worker.name)}</strong>
            <span>${esc(worker.city)}</span>
          </div>
        </div>
        <div class="chip-list">
          ${(worker.skills || []).slice(0, 4).map((skill) => `<span class="chip">${esc(skill)}</span>`).join('')}
        </div>
        <button type="button" class="btn btn-soft btn-sm btn-block" data-action="continue-worker" data-worker-id="${esc(worker.id)}">
          Entrar como ${esc(firstName(worker.name))} ${icon('arrow-right')}
        </button>
      </div>`).join('');

    return `
      ${pendingJob && pendingStore ? `
        <div class="pending-banner">
          ${icon('briefcase')}
          <p>Você escolheu <strong>${esc(pendingJob.role)}</strong> na <strong>${esc(pendingStore.name)}</strong> (${esc(dateLabel(pendingJob.date))}). Crie seu perfil ou entre com um perfil de demonstração para confirmar a diária.</p>
        </div>` : ''}

      <div class="onboard-layout">
        <section class="onboard-card">
          <span class="eyebrow dark"><span class="pulse-dot"></span>Área do trabalhador</span>
          <h1>Sua próxima diária começa aqui.</h1>
          <p>Crie um perfil rápido para ver as vagas abertas, aceitar uma missão e acompanhar check-in, check-out e avaliação.</p>

          <form id="workerForm" class="onboard-form form-stack" novalidate>
            <div class="form-grid">
              <label class="field">
                <span>Nome completo</span>
                <input type="text" name="name" placeholder="Ex.: Marina Lopes" autocomplete="name" minlength="3" maxlength="60" required>
              </label>
              <label class="field">
                <span>Bairro e cidade</span>
                <input type="text" name="city" placeholder="Ex.: Vila Madalena, São Paulo" autocomplete="address-level2" minlength="3" maxlength="80" required>
              </label>
            </div>
            <fieldset class="chip-field">
              <legend>O que você sabe fazer?</legend>
              <div class="chip-options">${chipOptions('skills', SKILLS)}</div>
            </fieldset>
            <fieldset class="chip-field">
              <legend>Quando pode trabalhar?</legend>
              <div class="chip-options">${chipOptions('availability', AVAILABILITIES)}</div>
            </fieldset>
            <div class="form-error hidden" id="workerError" role="alert"></div>
            <div class="modal-actions" style="justify-content: flex-start; margin-top: 2px">
              <button type="submit" class="btn btn-primary btn-lg">Criar perfil e ver vagas ${icon('arrow-right')}</button>
            </div>
            <p class="form-footnote">Protótipo: os dados ficam salvos só neste navegador. Nada é enviado para uma loja real.</p>
          </form>
        </section>

        <aside class="onboard-side">
          <div class="demo-profiles">
            <span class="eyebrow">Perfis de demonstração</span>
            <p>Entre com um perfil fictício para testar a jornada inteira sem digitar nada.</p>
            ${demoHtml}
          </div>
          <div class="onboard-orbit">
            <span class="eyebrow dark">Sua rota</span>
            ${onboardMap()}
            <strong>Perfil → vaga → missão → avaliação</strong>
            <p>Você cria seu perfil uma vez. Depois é só escolher uma diária aberta, fazer check-in e check-out.</p>
          </div>
        </aside>
      </div>`;
  }

  function renderWorkerJobCard(job, worker) {
    const store = getStore(job.storeId);
    if (!store) return '';
    const shift = SHIFTS[job.shiftId] || SHIFTS.tarde;
    const mine = isAssigned(job.id, worker.id);
    const left = remainingSlots(job);
    return `
      <article class="worker-job-card ${mine ? 'is-mine' : ''}">
        <div class="worker-job-head">
          <span class="store-mark sm ${esc(store.theme)}">${esc(store.monogram)}</span>
          <div>
            <strong>${esc(store.name)}</strong>
            <small>${esc(store.neighborhood)} · ${formatRating(store.rating)} ★</small>
          </div>
          ${statusChip('aberta')}
        </div>
        <h3>${esc(job.role)}</h3>
        <p class="worker-job-desc">${esc(job.description)}</p>
        <div class="worker-job-meta">
          <span>${icon('calendar')}${esc(dateLabel(job.date))}</span>
          <span>${icon('clock')}${shift.label}, ${shift.hours}</span>
          <span>${icon('users')}${left} ${left === 1 ? 'vaga restante' : 'vagas restantes'}</span>
        </div>
        <div class="requirement-list">
          ${(job.requirements || []).map((requirement) => `<span class="req-chip">${esc(requirement)}</span>`).join('')}
        </div>
        <div class="worker-job-foot">
          <div class="price"><small>Diária</small><strong>${money(job.rate)}</strong></div>
          ${mine
            ? `<button type="button" class="btn btn-soft" data-action="view-my-missions">${icon('briefcase')} Ver minha missão</button>`
            : `<button type="button" class="btn btn-primary" data-action="accept-job" data-job-id="${esc(job.id)}">Quero esta diária ${icon('arrow-right')}</button>`}
        </div>
      </article>`;
  }

  function renderAvailableJobs(worker) {
    const openJobs = getOpenJobs();
    if (!openJobs.length) {
      return `
        <div class="empty-state">
          <h3>Nenhuma vaga aberta neste momento</h3>
          <p>Assim que uma loja publicar uma diária, ela aparece aqui. Você também pode acompanhar suas missões atuais.</p>
          <button type="button" class="btn btn-primary" data-action="worker-tab" data-tab="missoes">${icon('briefcase')} Ver minhas missões</button>
        </div>`;
    }
    return `<div class="worker-job-grid">${openJobs.map((job) => renderWorkerJobCard(job, worker)).join('')}</div>`;
  }

  function renderMissionCard(assignment) {
    const job = getJob(assignment.jobId);
    const store = job ? getStore(job.storeId) : null;
    if (!job || !store) return '';
    const shift = SHIFTS[job.shiftId] || SHIFTS.tarde;
    const stage = missionStage(assignment);
    const stageClass = stage === 'done' ? 'concluida' : stage === 'progress' ? 'preenchida' : 'aberta';
    const stageLabel = stage === 'done' ? 'Concluída' : stage === 'progress' ? 'Em andamento' : 'Aceita';

    const steps = [
      { label: 'Aceite', done: true, current: false, number: 1 },
      { label: 'Check-in', done: Boolean(assignment.checkinAt), current: stage === 'waiting', number: 2 },
      { label: 'Check-out', done: Boolean(assignment.checkoutAt), current: stage === 'progress', number: 3 }
    ];
    const stepsHtml = steps.map((step) => (
      `<div class="mission-step ${step.done ? 'is-done' : ''} ${step.current ? 'is-current' : ''}">
        <span class="mission-step-dot">${step.done ? icon('check') : step.number}</span>
        <span>${step.label}</span>
      </div>`
    )).join('');

    let footer = '';
    if (stage === 'waiting') {
      footer = `
        <div class="mission-note"><strong>Próximo passo:</strong> fazer o check-in. No protótipo, o botão já fica liberado para você testar.</div>
        <div class="mission-actions">
          <button type="button" class="btn btn-primary" data-action="checkin" data-assignment-id="${esc(assignment.id)}">${icon('clock')} Fazer check-in</button>
        </div>`;
    } else if (stage === 'progress') {
      footer = `
        <div class="mission-note"><strong>Turno em andamento</strong> desde ${timeShort(assignment.checkinAt)}. Faça o check-out quando terminar e avalie a loja.</div>
        <div class="mission-actions">
          <button type="button" class="btn btn-primary" data-action="checkout" data-assignment-id="${esc(assignment.id)}">${icon('star')} Fazer check-out e avaliar</button>
        </div>`;
    } else {
      footer = `
        <div class="mission-rating">
          ${stars(assignment.rating)}
          <strong>${formatRating(assignment.rating)}</strong>
          <small>sua avaliação da loja</small>
          ${assignment.comment ? `<span class="mission-comment">“${esc(assignment.comment)}”</span>` : ''}
        </div>
        <div class="mission-earned"><small>Recebido</small><strong>${money(job.rate)}</strong></div>`;
    }

    return `
      <article class="mission-card ${stage === 'progress' ? 'is-progress' : stage === 'done' ? 'is-done' : ''}">
        <div class="mission-top">
          <div class="mission-store">
            <span class="store-mark sm ${esc(store.theme)}">${esc(store.monogram)}</span>
            <div>
              <strong>${esc(store.name)}</strong>
              <small>${esc(store.neighborhood)}, ${esc(store.city)}</small>
            </div>
          </div>
          <span class="status-chip ${stageClass}"><i></i>${stageLabel}</span>
        </div>
        <h3>${esc(job.role)}</h3>
        <div class="mission-meta">
          <span>${icon('calendar')}${esc(dateLabel(job.date))}</span>
          <span>${icon('clock')}${shift.label}, ${shift.hours}</span>
          <span>${icon('wallet')}${money(job.rate)}</span>
        </div>
        <div class="mission-steps" aria-label="Etapas da missão">${stepsHtml}</div>
        <div class="mission-footer">${footer}</div>
      </article>`;
  }

  function renderMissions(worker) {
    const items = state.assignments
      .filter((assignment) => assignment.workerId === worker.id)
      .map((assignment) => ({ assignment, job: getJob(assignment.jobId) }))
      .filter((item) => item.job)
      .sort((a, b) => {
        const stageA = missionStage(a.assignment) === 'done' ? 1 : 0;
        const stageB = missionStage(b.assignment) === 'done' ? 1 : 0;
        if (stageA !== stageB) return stageA - stageB;
        return b.job.date.localeCompare(a.job.date);
      });

    if (!items.length) {
      return `
        <div class="empty-state">
          <h3>Você ainda não aceitou nenhuma diária</h3>
          <p>Escolha uma vaga aberta na aba ao lado. O aceite cria sua missão e reserva a diária.</p>
          <button type="button" class="btn btn-primary" data-action="worker-tab" data-tab="vagas">${icon('briefcase')} Ver vagas abertas</button>
        </div>`;
    }
    return `<div class="missions-list">${items.map((item) => renderMissionCard(item.assignment)).join('')}</div>`;
  }

  function renderWorkerDashboard(worker) {
    const assignments = state.assignments.filter((assignment) => assignment.workerId === worker.id);
    const active = assignments.filter((assignment) => !assignment.checkoutAt);
    const completed = assignments.filter((assignment) => assignment.checkoutAt);
    const earnings = completed.reduce((total, assignment) => {
      const job = getJob(assignment.jobId);
      return total + (job ? Number(job.rate) : 0);
    }, 0);
    const openJobs = getOpenJobs();

    return `
      <section class="worker-head">
        <div class="worker-identity">
          <span class="avatar avatar-lg">${esc(initials(worker.name))}</span>
          <div>
            <span class="eyebrow dark"><span class="pulse-dot"></span>Área do trabalhador</span>
            <h1>Olá, ${esc(firstName(worker.name))}.</h1>
            <p class="panel-sub">${esc(worker.city)} · ${esc((worker.availability || []).join(' · '))}</p>
          </div>
        </div>
        <div class="worker-head-actions">
          <button type="button" class="btn btn-quiet" data-action="edit-profile">${icon('edit')} Editar perfil</button>
          <button type="button" class="btn btn-quiet" data-action="switch-worker">${icon('switch')} Trocar perfil</button>
        </div>
      </section>

      <section class="stat-grid" aria-label="Resumo do trabalhador">
        <div class="stat-card"><span class="stat-icon teal">${icon('briefcase')}</span><strong>${assignments.length}</strong><span>Missões aceitas</span></div>
        <div class="stat-card"><span class="stat-icon gold">${icon('clock')}</span><strong>${active.length}</strong><span>Em andamento</span></div>
        <div class="stat-card"><span class="stat-icon ink">${icon('check-circle')}</span><strong>${completed.length}</strong><span>Concluídas</span></div>
        <div class="stat-card"><span class="stat-icon gold">${icon('wallet')}</span><strong>${money(earnings)}</strong><span>Recebido no protótipo</span></div>
      </section>

      <div class="filter-tabs" role="group" aria-label="Seções do trabalhador">
        <button type="button" class="filter-tab ${workerTab === 'vagas' ? 'is-active' : ''}" data-action="worker-tab" data-tab="vagas" aria-pressed="${workerTab === 'vagas'}">Vagas abertas<span class="filter-count">${openJobs.length}</span></button>
        <button type="button" class="filter-tab ${workerTab === 'missoes' ? 'is-active' : ''}" data-action="worker-tab" data-tab="missoes" aria-pressed="${workerTab === 'missoes'}">Minhas missões<span class="filter-count">${assignments.length}</span></button>
      </div>

      ${workerTab === 'missoes' ? renderMissions(worker) : renderAvailableJobs(worker)}`;
  }

  function renderWorker() {
    const worker = getActiveWorker();
    if (!worker) return renderOnboarding();
    return renderWorkerDashboard(worker);
  }

  /* ------------------------------------------------------------------------
     Modais
     ------------------------------------------------------------------------ */

  function modalCloseButton() {
    return `<button type="button" class="modal-close" data-action="close-modal" aria-label="Fechar">${icon('x')}</button>`;
  }

  function chipOptions(name, options, selected = []) {
    return options.map((option) => (
      `<label class="chip-check"><input type="checkbox" name="${name}" value="${esc(option)}" ${selected.includes(option) ? 'checked' : ''}><span>${esc(option)}</span></label>`
    )).join('');
  }

  function openModal(html) {
    if (!modal.open) lastFocusedBeforeModal = document.activeElement;
    modal.innerHTML = html;
    if (!modal.open) modal.showModal();
    document.body.classList.add('modal-open');
    const focusTarget = modal.querySelector('.modal-card input:not([type="hidden"]):not([readonly]), .modal-card select, .modal-card textarea')
      || modal.querySelector('.modal-card .btn-primary');
    if (focusTarget) {
      window.setTimeout(() => {
        if (modal.open) focusTarget.focus({ preventScroll: true });
      }, 40);
    }
  }

  function closeModal() {
    if (modal.querySelector('#acceptForm') && state.pendingJobId) {
      state.pendingJobId = null;
      saveState();
    }
    if (modal.open) modal.close();
  }

  function openPublishModal() {
    const store = getStore(state.activeStoreId) || state.stores[0];
    if (!store) return;
    const today = todayISO();
    const roles = ROLE_OPTIONS.map((role) => `<option value="${esc(role)}">${esc(role)}</option>`).join('');
    const shifts = Object.entries(SHIFTS).map(([id, shift]) => (
      `<option value="${id}" ${id === 'tarde' ? 'selected' : ''}>${shift.label} · ${shift.hours}</option>`
    )).join('');

    openModal(`
      <div class="modal-card">
        ${modalCloseButton()}
        <span class="modal-kicker">${esc(store.name)} · nova diária</span>
        <h2 id="modalTitle">Quem você precisa hoje?</h2>
        <p class="modal-sub">${esc(store.neighborhood)}, ${esc(store.city)} · a vaga aparece na hora para os trabalhadores deste navegador.</p>
        <form id="publishForm" novalidate>
          <div class="form-grid">
            <label class="field span2">
              <span>Função</span>
              <select name="role" required>${roles}</select>
            </label>
            <label class="field">
              <span>Data</span>
              <input type="date" name="date" min="${today}" value="${addDaysISO(today, 1)}" required>
            </label>
            <label class="field">
              <span>Turno</span>
              <select name="shiftId" required>${shifts}</select>
            </label>
            <label class="field">
              <span>Quantidade de vagas</span>
              <div class="stepper">
                <button type="button" data-action="step" data-step="-1" aria-label="Diminuir vagas">−</button>
                <input type="number" name="slots" value="1" min="1" max="5" readonly aria-label="Quantidade de vagas">
                <button type="button" data-action="step" data-step="1" aria-label="Aumentar vagas">+</button>
              </div>
            </label>
            <label class="field">
              <span>Valor da diária</span>
              <div class="money-input">
                <span>R$</span>
                <input type="number" name="rate" value="160" min="60" max="3000" step="1" inputmode="numeric" required aria-label="Valor da diária em reais">
              </div>
            </label>
            <label class="field span2">
              <span>Descrição da diária</span>
              <textarea name="description" required minlength="15" maxlength="360" rows="3" placeholder="Ex.: Reposição de vitrine, atendimento no salão e organização no fechamento."></textarea>
              <small>Diga o essencial: atividades, ritmo e o que não pode faltar.</small>
            </label>
          </div>
          <div class="form-error hidden" id="publishError" role="alert"></div>
          <div class="modal-actions">
            <button type="button" class="btn btn-quiet" data-action="close-modal">Cancelar</button>
            <button type="submit" class="btn btn-primary">Publicar e abrir vaga ${icon('arrow-right')}</button>
          </div>
        </form>
      </div>`);
  }

  function openJobDetails(jobId, origin = 'store') {
    const job = getJob(jobId);
    if (!job) return;
    const store = getStore(job.storeId);
    if (!store) return;
    const status = getJobStatus(job);
    const assignments = getAssignments(job.id);
    const shift = SHIFTS[job.shiftId] || SHIFTS.tarde;

    const teamHtml = assignments.length
      ? assignments.map((assignment) => {
          const worker = getWorker(assignment.workerId);
          const stage = missionStage(assignment);
          const stageChip = stage === 'done'
            ? '<span class="status-chip concluida">Concluída</span>'
            : stage === 'progress'
              ? '<span class="status-chip aberta">Em andamento</span>'
              : '<span class="status-chip preenchida">Aceita</span>';
          let stageText = `Aceita ${timeAgo(assignment.acceptedAt)}`;
          if (stage === 'progress') stageText = `Check-in às ${timeShort(assignment.checkinAt)}`;
          if (stage === 'done') stageText = `Concluída às ${timeShort(assignment.checkoutAt)}${assignment.rating ? ` · avaliação ${formatRating(assignment.rating)}` : ''}`;
          return `
            <div class="detail-person">
              <span class="avatar avatar-sm">${esc(worker ? initials(worker.name) : '?')}</span>
              <span class="detail-person-info">
                <strong>${esc(worker ? worker.name : 'Profissional')}</strong>
                <span>${esc(stageText)}</span>
              </span>
              ${stageChip}
            </div>`;
        }).join('')
      : '<p class="detail-empty">Ninguém aceitou ainda. A vaga está visível para os perfis cadastrados neste navegador.</p>';

    const timeline = [{ at: job.createdAt, text: 'Diária publicada' }];
    assignments.forEach((assignment) => {
      const worker = getWorker(assignment.workerId);
      const name = worker ? worker.name : 'Profissional';
      timeline.push({ at: assignment.acceptedAt, text: `${name} aceitou a diária` });
      if (assignment.checkinAt) timeline.push({ at: assignment.checkinAt, text: `${name} fez check-in` });
      if (assignment.checkoutAt) timeline.push({ at: assignment.checkoutAt, text: `${name} concluiu a diária` });
    });
    timeline.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    const timelineHtml = timeline.map((item) => (
      `<div class="detail-event"><span class="dot"></span><span>${esc(item.text)}</span><time>${stamp(item.at)}</time></div>`
    )).join('');

    let cta = '';
    if (origin === 'home' && status === 'aberta') {
      const activeWorker = getActiveWorker();
      const alreadyMine = activeWorker && isAssigned(job.id, activeWorker.id);
      cta = alreadyMine
        ? `<div class="modal-actions"><button type="button" class="btn btn-soft btn-block" data-action="view-my-missions">${icon('briefcase')} Ver minha missão</button></div>`
        : `<div class="modal-actions"><button type="button" class="btn btn-primary btn-block" data-action="accept-from-details" data-job-id="${esc(job.id)}">Quero esta diária ${icon('arrow-right')}</button></div>`;
    }

    openModal(`
      <div class="modal-card">
        ${modalCloseButton()}
        <div class="modal-kicker"><span>${esc(store.name)}</span>${statusChip(status)}</div>
        <h2 id="modalTitle">${esc(job.role)}</h2>
        <p class="modal-sub">${formatDateLong(job.date)} · ${shift.label}, ${shift.hours}</p>
        <div class="detail-grid">
          <div class="detail-box"><span>Valor da diária</span><strong>${money(job.rate)}</strong></div>
          <div class="detail-box"><span>Vagas</span><strong>${assignments.length} de ${job.slots} ${job.slots === 1 ? 'preenchida' : 'preenchidas'}</strong></div>
          <div class="detail-box"><span>Local</span><strong>${esc(store.neighborhood)}, ${esc(store.city)}</strong></div>
        </div>
        <p class="detail-desc">${esc(job.description)}</p>
        <div class="detail-section">
          <h3>Equipe da diária</h3>
          ${teamHtml}
        </div>
        <div class="detail-section">
          <h3>Linha do tempo</h3>
          ${timelineHtml}
        </div>
        ${cta}
      </div>`);
  }

  function openAcceptModal(jobId) {
    const job = getJob(jobId);
    if (!job) return;
    const worker = getActiveWorker();
    if (!worker) {
      state.pendingJobId = jobId;
      saveState();
      navigate('trabalhador');
      return;
    }
    const store = getStore(job.storeId);
    if (!store || getJobStatus(job) !== 'aberta' || remainingSlots(job) <= 0 || isAssigned(job.id, worker.id)) {
      closeModal();
      toast('Essa diária não está mais disponível para o seu perfil.');
      renderRoute(false);
      return;
    }
    const shift = SHIFTS[job.shiftId] || SHIFTS.tarde;

    openModal(`
      <div class="modal-card">
        ${modalCloseButton()}
        <span class="modal-kicker">Sua próxima diária</span>
        <h2 id="modalTitle">${esc(job.role)}</h2>
        <p class="modal-sub">${esc(store.name)} · ${esc(store.neighborhood)}, ${esc(store.city)}</p>
        <div class="detail-grid accept-summary">
          <div class="detail-box"><span>Data</span><strong>${esc(dateLabel(job.date))}</strong></div>
          <div class="detail-box"><span>Turno</span><strong>${shift.label}, ${shift.hours}</strong></div>
          <div class="detail-box"><span>Valor da diária</span><strong>${money(job.rate)}</strong></div>
        </div>
        <form id="acceptForm" data-job-id="${esc(job.id)}">
          <div class="modal-note">Ao confirmar, a vaga fica reservada para você. O check-in e o check-out ficam na aba “Minhas missões”.</div>
          <div class="modal-actions">
            <button type="button" class="btn btn-quiet" data-action="close-modal">Voltar</button>
            <button type="submit" class="btn btn-primary">Confirmar diária ${icon('check')}</button>
          </div>
        </form>
      </div>`);
  }

  function openCheckinModal(assignmentId) {
    const worker = getActiveWorker();
    const assignment = state.assignments.find((item) => item.id === assignmentId);
    const job = assignment ? getJob(assignment.jobId) : null;
    const store = job ? getStore(job.storeId) : null;
    if (!worker || !assignment || !job || !store || assignment.workerId !== worker.id || assignment.checkinAt || assignment.checkoutAt) {
      closeModal();
      toast('Não foi possível abrir o check-in desta diária.');
      renderRoute(false);
      return;
    }
    const now = new Date().toISOString();

    openModal(`
      <div class="modal-card">
        ${modalCloseButton()}
        <span class="modal-kicker">Check-in</span>
        <div class="confirm-icon">${icon('clock')}</div>
        <h2 id="modalTitle" class="confirm-title">Fazer check-in agora?</h2>
        <p class="confirm-copy">Isso registra o início do seu turno neste navegador, às <strong>${timeShort(now)}</strong>.</p>
        <div class="confirm-line">
          <span>${esc(job.role)} · ${esc(store.name)}</span>
          <strong>${esc(dateLabel(job.date))}</strong>
        </div>
        <div class="modal-note">O check-out poderá ser feito depois, na aba “Minhas missões”.</div>
        <form id="checkinForm" data-assignment-id="${esc(assignment.id)}">
          <div class="modal-actions">
            <button type="button" class="btn btn-quiet" data-action="close-modal">Agora não</button>
            <button type="submit" class="btn btn-primary">Confirmar check-in ${icon('check')}</button>
          </div>
        </form>
      </div>`);
  }

  function openCheckoutModal(assignmentId) {
    const worker = getActiveWorker();
    const assignment = state.assignments.find((item) => item.id === assignmentId);
    const job = assignment ? getJob(assignment.jobId) : null;
    const store = job ? getStore(job.storeId) : null;
    if (!worker || !assignment || !job || !store || assignment.workerId !== worker.id || !assignment.checkinAt || assignment.checkoutAt) {
      closeModal();
      toast('Não foi possível abrir o check-out desta diária.');
      renderRoute(false);
      return;
    }
    const shift = SHIFTS[job.shiftId] || SHIFTS.tarde;
    const starButtons = [1, 2, 3, 4, 5].map((rating) => (
      `<button type="button" class="star-btn" data-action="set-rating" data-rating="${rating}" aria-label="${rating} ${rating === 1 ? 'estrela' : 'estrelas'}">${icon('star')}</button>`
    )).join('');

    openModal(`
      <div class="modal-card">
        ${modalCloseButton()}
        <span class="modal-kicker">Check-out</span>
        <h2 id="modalTitle">Como foi seu turno?</h2>
        <p class="modal-sub">Avalie a loja e conclua a diária. O check-out registra o fim do turno neste navegador.</p>
        <div class="checkout-summary">
          <span class="store-mark ${esc(store.theme)}">${esc(store.monogram)}</span>
          <div>
            <strong>${esc(job.role)} · ${esc(store.name)}</strong>
            <span>${esc(dateLabel(job.date))} · ${shift.label}, ${shift.hours} · ${money(job.rate)}</span>
          </div>
        </div>
        <form id="checkoutForm" data-assignment-id="${esc(assignment.id)}" novalidate>
          <div class="rating-field">
            <span class="rating-label-top">Avalie a loja</span>
            <div class="star-picker" role="group" aria-label="Avaliação de 1 a 5 estrelas">${starButtons}</div>
            <input type="hidden" name="rating" id="ratingInput" value="0">
            <p class="rating-caption" id="ratingCaption">Toque nas estrelas para avaliar</p>
          </div>
          <label class="field">
            <span>Comentário (opcional)</span>
            <textarea name="comment" maxlength="240" rows="3" placeholder="O que foi bom? O que poderia melhorar?"></textarea>
          </label>
          <div class="form-error hidden" id="checkoutError" role="alert">Escolha uma avaliação de 1 a 5 estrelas.</div>
          <div class="modal-actions">
            <button type="button" class="btn btn-quiet" data-action="close-modal">Voltar</button>
            <button type="submit" class="btn btn-primary">Concluir diária ${icon('check')}</button>
          </div>
        </form>
      </div>`);
  }

  function openProfileModal() {
    const worker = getActiveWorker();
    if (!worker) return;

    openModal(`
      <div class="modal-card">
        ${modalCloseButton()}
        <span class="modal-kicker">Seu perfil</span>
        <h2 id="modalTitle">Editar perfil</h2>
        <p class="modal-sub">Atualize seu nome, região ou disponibilidade. As mudanças valem só neste navegador.</p>
        <form id="profileForm" data-worker-id="${esc(worker.id)}" class="form-stack" novalidate>
          <div class="form-grid">
            <label class="field">
              <span>Nome completo</span>
              <input type="text" name="name" value="${esc(worker.name)}" required minlength="3" maxlength="60" autocomplete="off">
            </label>
            <label class="field">
              <span>Bairro e cidade</span>
              <input type="text" name="city" value="${esc(worker.city)}" required minlength="3" maxlength="80" autocomplete="off">
            </label>
          </div>
          <fieldset class="chip-field">
            <legend>O que você sabe fazer?</legend>
            <div class="chip-options">${chipOptions('skills', SKILLS, worker.skills || [])}</div>
          </fieldset>
          <fieldset class="chip-field">
            <legend>Quando pode trabalhar?</legend>
            <div class="chip-options">${chipOptions('availability', AVAILABILITIES, worker.availability || [])}</div>
          </fieldset>
          <div class="form-error hidden" id="profileError" role="alert"></div>
          <div class="modal-actions">
            <button type="button" class="btn btn-quiet" data-action="close-modal">Cancelar</button>
            <button type="submit" class="btn btn-primary">Salvar perfil ${icon('check')}</button>
          </div>
        </form>
      </div>`);
  }

  function openResetModal() {
    openModal(`
      <div class="modal-card">
        ${modalCloseButton()}
        <div class="confirm-icon danger">${icon('refresh')}</div>
        <h2 id="modalTitle" class="confirm-title">Restaurar demonstração?</h2>
        <p class="confirm-copy">Isso apaga as vagas, perfis, missões e avaliações criadas neste navegador e volta aos dados fictícios iniciais.</p>
        <div class="confirm-line">
          <span>Dados atuais</span>
          <strong>serão substituídos</strong>
        </div>
        <form id="resetForm">
          <div class="modal-actions">
            <button type="button" class="btn btn-quiet" data-action="close-modal">Manter meus dados</button>
            <button type="submit" class="btn btn-primary">Restaurar demonstração ${icon('refresh')}</button>
          </div>
        </form>
      </div>`);
  }

  /* ------------------------------------------------------------------------
     Ações e envio de formulários
     ------------------------------------------------------------------------ */

  function toast(message) {
    const element = document.createElement('div');
    element.className = 'toast';
    element.innerHTML = `${icon('check-circle')}<span>${esc(message)}</span>`;
    toastRegion.appendChild(element);
    while (toastRegion.children.length > 3) toastRegion.firstElementChild.remove();
    window.setTimeout(() => {
      element.classList.add('is-leaving');
      window.setTimeout(() => element.remove(), 260);
    }, 4200);
  }

  function showFormError(elementId, message) {
    const element = document.getElementById(elementId);
    if (!element) return;
    element.textContent = message;
    element.classList.remove('hidden');
    element.scrollIntoView({ block: 'nearest' });
  }

  function startAcceptFromHome(jobId) {
    const job = getJob(jobId);
    if (!job) return;
    const worker = getActiveWorker();
    if (!worker) {
      state.pendingJobId = jobId;
      saveState();
      navigate('trabalhador');
      return;
    }
    openAcceptModal(jobId);
  }

  function continueWorker(workerId) {
    const worker = getWorker(workerId);
    if (!worker) return;
    state.activeWorkerId = worker.id;
    saveState();
    workerTab = 'vagas';
    renderRoute(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (state.pendingJobId) {
      openAcceptModal(state.pendingJobId);
    } else {
      toast(`Você entrou como ${firstName(worker.name)}.`);
    }
  }

  function switchWorker() {
    state.activeWorkerId = null;
    state.pendingJobId = null;
    saveState();
    workerTab = 'vagas';
    renderRoute(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
    toast('Escolha um perfil ou crie outro para continuar.');
  }

  function stepValue(trigger) {
    const stepper = trigger.closest('.stepper');
    if (!stepper) return;
    const input = stepper.querySelector('input');
    if (!input) return;
    const min = Number(input.min) || 1;
    const max = Number(input.max) || 5;
    const current = Number(input.value) || min;
    const next = Math.min(max, Math.max(min, current + Number(trigger.dataset.step || 0)));
    input.value = String(next);
  }

  function setModalRating(rating) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return;
    const input = modal.querySelector('#ratingInput');
    if (!input) return;
    input.value = String(rating);
    modal.querySelectorAll('.star-btn').forEach((button) => {
      button.classList.toggle('is-active', Number(button.dataset.rating) <= rating);
    });
    const caption = modal.querySelector('#ratingCaption');
    if (caption) caption.textContent = `${rating} de 5 · ${RATING_LABELS[rating]}`;
    const error = modal.querySelector('#checkoutError');
    if (error) error.classList.add('hidden');
  }

  function handleAction(trigger) {
    const action = trigger.dataset.action;
    switch (action) {
      case 'reset-demo':
        openResetModal();
        break;
      case 'close-modal':
        closeModal();
        break;
      case 'open-publish':
        openPublishModal();
        break;
      case 'job-details':
        openJobDetails(trigger.dataset.jobId, currentRoute === 'inicio' ? 'home' : 'store');
        break;
      case 'accept-from-home':
        startAcceptFromHome(trigger.dataset.jobId);
        break;
      case 'accept-from-details':
        closeModal();
        startAcceptFromHome(trigger.dataset.jobId);
        break;
      case 'accept-job':
        openAcceptModal(trigger.dataset.jobId);
        break;
      case 'view-my-missions':
        closeModal();
        workerTab = 'missoes';
        navigate('trabalhador');
        break;
      case 'worker-tab':
        workerTab = trigger.dataset.tab === 'missoes' ? 'missoes' : 'vagas';
        if (currentRoute !== 'trabalhador') navigate('trabalhador');
        else renderRoute(false);
        break;
      case 'store-filter':
        storeFilter = ['todas', 'aberta', 'preenchida', 'concluida'].includes(trigger.dataset.filter) ? trigger.dataset.filter : 'todas';
        renderRoute(false);
        break;
      case 'edit-profile':
        openProfileModal();
        break;
      case 'switch-worker':
        switchWorker();
        break;
      case 'continue-worker':
        continueWorker(trigger.dataset.workerId);
        break;
      case 'checkin':
        openCheckinModal(trigger.dataset.assignmentId);
        break;
      case 'checkout':
        openCheckoutModal(trigger.dataset.assignmentId);
        break;
      case 'set-rating':
        setModalRating(Number(trigger.dataset.rating));
        break;
      case 'step':
        stepValue(trigger);
        break;
      default:
        break;
    }
  }

  function submitPublish(form) {
    const store = getStore(state.activeStoreId);
    if (!store) return;
    const data = new FormData(form);
    const role = String(data.get('role') || '');
    const date = String(data.get('date') || '');
    const shiftId = String(data.get('shiftId') || '');
    const slots = Number(data.get('slots'));
    const rate = Number(data.get('rate'));
    const description = String(data.get('description') || '').trim();

    if (!ROLE_OPTIONS.includes(role)) return showFormError('publishError', 'Escolha uma função da lista.');
    if (!SHIFTS[shiftId]) return showFormError('publishError', 'Escolha um turno válido.');
    if (!date || date < todayISO()) return showFormError('publishError', 'Escolha uma data a partir de hoje.');
    if (!Number.isInteger(slots) || slots < 1 || slots > 5) return showFormError('publishError', 'Escolha entre 1 e 5 vagas.');
    if (!Number.isFinite(rate) || rate < 60 || rate > 3000) return showFormError('publishError', 'Informe um valor de diária entre R$ 60 e R$ 3.000.');
    if (description.length < 15) return showFormError('publishError', 'Descreva a diária com pelo menos 15 caracteres.');

    const job = {
      id: uid('job'),
      storeId: store.id,
      role,
      date,
      shiftId,
      slots,
      rate,
      description,
      requirements: (ROLE_SKILLS[role] || ['Atendimento']).slice(),
      createdAt: new Date().toISOString()
    };
    state.jobs.push(job);
    addEvent('job_created', store.id, `${store.name} publicou uma vaga de ${role}.`);
    saveState();
    closeModal();
    storeFilter = 'todas';
    renderRoute(false);
    toast('Diária publicada. Ela já está disponível para os trabalhadores deste navegador.');
  }

  function submitWorker(form) {
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const city = String(data.get('city') || '').trim();
    const skills = data.getAll('skills').map(String);
    const availability = data.getAll('availability').map(String);

    if (name.length < 3) return showFormError('workerError', 'Informe seu nome completo (pelo menos 3 letras).');
    if (city.length < 3) return showFormError('workerError', 'Informe seu bairro e cidade.');
    if (!skills.length) return showFormError('workerError', 'Escolha pelo menos uma habilidade.');
    if (!availability.length) return showFormError('workerError', 'Escolha pelo menos um período de disponibilidade.');

    const worker = {
      id: uid('worker'),
      name,
      city,
      skills,
      availability,
      selectable: true,
      demo: false,
      createdAt: new Date().toISOString()
    };
    state.workers.push(worker);
    state.activeWorkerId = worker.id;
    addEvent('worker_created', null, `${name} criou um perfil no Saiph.`);
    saveState();

    const pendingId = state.pendingJobId;
    const pendingJob = pendingId ? getJob(pendingId) : null;
    workerTab = 'vagas';
    renderRoute(false);
    window.scrollTo({ top: 0, behavior: 'auto' });

    if (pendingJob && getJobStatus(pendingJob) === 'aberta' && remainingSlots(pendingJob) > 0) {
      openAcceptModal(pendingJob.id);
      toast('Perfil criado. Confirme a diária que você escolheu.');
    } else {
      state.pendingJobId = null;
      saveState();
      toast('Perfil criado. As vagas abertas já estão na sua tela.');
    }
  }

  function submitAccept(form) {
    const job = getJob(form.dataset.jobId);
    const worker = getActiveWorker();
    if (!job || !worker) {
      closeModal();
      return;
    }
    if (getJobStatus(job) !== 'aberta' || remainingSlots(job) <= 0 || isAssigned(job.id, worker.id)) {
      closeModal();
      toast('Essa diária não está mais disponível.');
      renderRoute(false);
      return;
    }

    state.assignments.push({
      id: uid('asg'),
      jobId: job.id,
      workerId: worker.id,
      acceptedAt: new Date().toISOString(),
      checkinAt: null,
      checkoutAt: null,
      rating: null,
      comment: ''
    });
    addEvent('accepted', job.storeId, `${worker.name} aceitou a diária de ${job.role}.`);
    state.pendingJobId = null;
    saveState();
    closeModal();

    const filledNow = getJobStatus(job) === 'preenchida';
    workerTab = 'missoes';
    if (currentRoute !== 'trabalhador') navigate('trabalhador');
    else renderRoute(false);

    toast(filledNow
      ? 'Missão aceita. A vaga foi preenchida e espera pelo check-in.'
      : 'Missão aceita. A vaga segue aberta para completar as outras posições.');
  }

  function submitCheckin(form) {
    const assignment = state.assignments.find((item) => item.id === form.dataset.assignmentId);
    const worker = getActiveWorker();
    const job = assignment ? getJob(assignment.jobId) : null;
    if (!assignment || !worker || !job || assignment.workerId !== worker.id || assignment.checkinAt) {
      closeModal();
      return;
    }
    const now = new Date().toISOString();
    assignment.checkinAt = now;
    addEvent('checkin', job.storeId, `${worker.name} fez check-in na diária de ${job.role}.`);
    saveState();
    closeModal();
    workerTab = 'missoes';
    renderRoute(false);
    toast(`Check-in registrado às ${timeShort(now)}.`);
  }

  function submitCheckout(form) {
    const assignment = state.assignments.find((item) => item.id === form.dataset.assignmentId);
    const worker = getActiveWorker();
    const job = assignment ? getJob(assignment.jobId) : null;
    const store = job ? getStore(job.storeId) : null;
    const rating = Number(form.querySelector('#ratingInput')?.value || 0);
    if (!assignment || !worker || !job || !store || assignment.workerId !== worker.id || !assignment.checkinAt || assignment.checkoutAt) {
      closeModal();
      return;
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      showFormError('checkoutError', 'Escolha uma avaliação de 1 a 5 estrelas.');
      return;
    }

    const data = new FormData(form);
    const comment = String(data.get('comment') || '').trim().slice(0, 240);
    assignment.checkoutAt = new Date().toISOString();
    assignment.rating = rating;
    assignment.comment = comment;

    const previousCount = Number(store.reviewCount) || 0;
    const previousRating = Number(store.rating) || 0;
    store.rating = Math.round(((previousRating * previousCount + rating) / (previousCount + 1)) * 10) / 10;
    store.reviewCount = previousCount + 1;

    addEvent('completed', job.storeId, `${worker.name} concluiu a diária de ${job.role}.`);
    addEvent('review', job.storeId, `${worker.name} avaliou ${store.name} com ${rating} ${rating === 1 ? 'estrela' : 'estrelas'}.`);
    saveState();
    closeModal();
    workerTab = 'missoes';
    renderRoute(false);
    const status = getJobStatus(job);
    toast(status === 'concluida'
      ? 'Check-out registrado, avaliação enviada e diária concluída.'
      : 'Check-out registrado e avaliação enviada.');
  }

  function submitProfile(form) {
    const worker = getWorker(form.dataset.workerId);
    if (!worker) {
      closeModal();
      return;
    }
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const city = String(data.get('city') || '').trim();
    const skills = data.getAll('skills').map(String);
    const availability = data.getAll('availability').map(String);

    if (name.length < 3) return showFormError('profileError', 'Informe seu nome completo (pelo menos 3 letras).');
    if (city.length < 3) return showFormError('profileError', 'Informe seu bairro e cidade.');
    if (!skills.length) return showFormError('profileError', 'Escolha pelo menos uma habilidade.');
    if (!availability.length) return showFormError('profileError', 'Escolha pelo menos um período de disponibilidade.');

    worker.name = name;
    worker.city = city;
    worker.skills = skills;
    worker.availability = availability;
    saveState();
    closeModal();
    renderRoute(false);
    toast('Perfil atualizado.');
  }

  function submitReset() {
    state = createSeedState();
    saveState();
    storeFilter = 'todas';
    workerTab = 'vagas';
    closeModal();
    if (currentRoute !== 'inicio') {
      navigate('inicio');
    } else {
      renderRoute(false);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    toast('Demonstração restaurada aos dados iniciais.');
  }

  /* ------------------------------------------------------------------------
     Inicialização
     ------------------------------------------------------------------------ */

  function init() {
    document.addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-action]');
      if (!trigger) return;
      if (trigger.dataset.action === 'close-modal') event.preventDefault();
      handleAction(trigger);
    });

    document.addEventListener('submit', (event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const id = form.id;
      if (!['publishForm', 'workerForm', 'acceptForm', 'checkinForm', 'checkoutForm', 'profileForm', 'resetForm'].includes(id)) return;
      event.preventDefault();
      if (id === 'publishForm') submitPublish(form);
      else if (id === 'workerForm') submitWorker(form);
      else if (id === 'acceptForm') submitAccept(form);
      else if (id === 'checkinForm') submitCheckin(form);
      else if (id === 'checkoutForm') submitCheckout(form);
      else if (id === 'profileForm') submitProfile(form);
      else if (id === 'resetForm') submitReset();
    });

    document.addEventListener('change', (event) => {
      if (event.target && event.target.id === 'storeSelect') {
        const value = event.target.value;
        if (getStore(value)) {
          state.activeStoreId = value;
          storeFilter = 'todas';
          saveState();
          renderRoute(false);
        }
      }
    });

    modal.addEventListener('click', (event) => {
      if (event.target === modal) closeModal();
    });

    modal.addEventListener('close', () => {
      if (modal.open) return;
      document.body.classList.remove('modal-open');
      const target = lastFocusedBeforeModal;
      lastFocusedBeforeModal = null;
      if (target && document.contains(target)) {
        window.setTimeout(() => {
          if (!modal.open) target.focus({ preventScroll: true });
        }, 0);
      }
    });

    window.addEventListener('hashchange', () => renderRoute(true));
    state = loadState();
    renderRoute(true);
  }

  init();
})();
