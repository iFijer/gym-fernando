/* ==========================================================================
   Gym Fernando — Main Application Controller
   ========================================================================== */

(function (global) {
  'use strict';

  const GymApp = (global.GymApp = global.GymApp || {});

  // --------------------------------------------------------------------------
  // State
  // --------------------------------------------------------------------------
  let state = null;
  const ui = {
    activeView: 'clientes',
    memberSearch: '',
    memberFilter: 'all', // all | active | expiring | expired | balance
    memberPlanFilter: 'all', // all | planId
    memberViewMode: 'grid', // grid | table
    alertFilter: 'all', // all | soon | overdue
    birthdayScope: 'month', // month | all
    birthdayMonth: new Date().getMonth(), // 0..11
    selectedYear: new Date().getFullYear(),
    selectedMonth: null, // null | 0..11
    draftPhoto: '',
    draftGymLogo: '',
    cameraStream: null,
    chart: null,
    demoBannerDismissed: false
  };

  // --------------------------------------------------------------------------
  // Date & Formatting Utilities (local noon to avoid UTC/DST drift)
  // --------------------------------------------------------------------------
  function todayISO() {
    const d = new Date();
    return formatDateISO(d);
  }

  function formatDateISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseISODate(iso) {
    if (!iso || typeof iso !== 'string') return null;
    const parts = iso.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  }

  function daysRemaining(expirationISO) {
    const exp = parseISODate(expirationISO);
    if (!exp) return -999;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
    return Math.round((exp.getTime() - today.getTime()) / 86400000);
  }

  function addMonthsISO(baseISO, monthsToAdd) {
    const base = parseISODate(baseISO) || new Date();
    const targetMonth = base.getMonth() + Number(monthsToAdd || 1);
    const targetYear = base.getFullYear() + Math.floor(targetMonth / 12);
    const normalizedMonth = ((targetMonth % 12) + 12) % 12;
    const maxDay = new Date(targetYear, normalizedMonth + 1, 0).getDate();
    const day = Math.min(base.getDate(), maxDay);
    return formatDateISO(new Date(targetYear, normalizedMonth, day, 12, 0, 0, 0));
  }

  function addDaysISO(baseISO, daysToAdd) {
    const base = parseISODate(baseISO) || new Date();
    base.setDate(base.getDate() + Number(daysToAdd || 1));
    return formatDateISO(base);
  }

  const DEFAULT_PLANS = [
    { id: 'visita', name: 'Visita diaria', unit: 'days', duration: 1, price: 80 },
    { id: 'semana', name: 'Semana', unit: 'days', duration: 7, price: 220 },
    { id: 'quincena', name: 'Quincena', unit: 'days', duration: 15, price: 380 },
    { id: 'mensualidad', name: 'Mensualidad', unit: 'months', duration: 1, price: 650 },
    { id: 'estudiante', name: 'Estudiante', unit: 'months', duration: 1, price: 550 },
    { id: 'trimestre', name: 'Trimestre', unit: 'months', duration: 3, price: 1750 },
    { id: 'semestre', name: 'Semestre', unit: 'months', duration: 6, price: 3300 },
    { id: 'anualidad', name: 'Anualidad', unit: 'months', duration: 12, price: 6000 }
  ];

  function getPlans() {
    if (state && state.settings && Array.isArray(state.settings.plans) && state.settings.plans.length > 0) {
      return state.settings.plans;
    }
    const baseMonthly = (state && state.settings && Number(state.settings.defaultMonthlyFee)) || 650;
    return DEFAULT_PLANS.map((p) =>
      p.id === 'mensualidad' ? { ...p, price: baseMonthly } : { ...p }
    );
  }

  function formatPlanDuration(plan) {
    if (!plan) return '1 mes';
    if (plan.unit === 'days') {
      return plan.duration === 1 ? '1 día' : `${plan.duration} días`;
    }
    return plan.duration === 1 ? '1 mes' : `${plan.duration} meses`;
  }

  function applyPlanDurationISO(baseISO, plan) {
    if (!plan) return addMonthsISO(baseISO, 1);
    if (plan.unit === 'days') return addDaysISO(baseISO, plan.duration);
    return addMonthsISO(baseISO, plan.duration);
  }

  function formatDateHuman(iso) {
    const d = parseISODate(iso);
    if (!d) return '—';
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatBirthdayDayMonth(iso) {
    const d = parseISODate(iso);
    if (!d) return '—';
    const fullMonths = GymApp.FULL_MONTHS || [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    return `${d.getDate()} de ${fullMonths[d.getMonth()].toLowerCase()}`;
  }

  function calculateAgeFromBirthDate(iso) {
    const b = parseISODate(iso);
    if (!b) return null;
    const now = new Date();
    let age = now.getFullYear() - b.getFullYear();
    const mDiff = now.getMonth() - b.getMonth();
    if (mDiff < 0 || (mDiff === 0 && now.getDate() < b.getDate())) {
      age -= 1;
    }
    return age >= 0 && age <= 120 ? age : null;
  }

  function formatCurrency(amount) {
    const sym = (state && state.settings && state.settings.currencySymbol) || '$';
    const num = Number(amount) || 0;
    return sym + num.toLocaleString('es-MX', {
      minimumFractionDigits: num % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    });
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const ts = Date.now().toString(36).slice(-4).toUpperCase();
    return `${prefix}-${ts}${rand}`;
  }

  function getAlertThreshold() {
    return Math.max(1, Number(state && state.settings && state.settings.alertDays) || 7);
  }

  function getMemberStatus(member) {
    const days = daysRemaining(member.expirationDate);
    const threshold = getAlertThreshold();
    if (days < 0) return { key: 'expired', days, label: `Vencido hace ${Math.abs(days)} ${Math.abs(days) === 1 ? 'día' : 'días'}`, badgeClass: 'badge-danger', barClass: 'danger' };
    if (days === 0) return { key: 'expiring', days, label: 'Vence hoy', badgeClass: 'badge-danger', barClass: 'danger' };
    if (days <= threshold) return { key: 'expiring', days, label: days === 1 ? 'Falta 1 día' : `Faltan ${days} días`, badgeClass: 'badge-warn', barClass: 'warn' };
    return { key: 'active', days, label: `${days} días restantes`, badgeClass: 'badge-ok', barClass: 'ok' };
  }

  function renderAvatarHtml(member, sizeClass) {
    const cls = sizeClass ? `avatar ${sizeClass}` : 'avatar';
    if (member && member.photo) {
      return `<img class="${cls}" src="${member.photo}" alt="Foto de ${escapeHtml(member.fullName)}" loading="lazy" />`;
    }
    return `<div class="${cls} avatar-initials" aria-hidden="true">${escapeHtml(getInitials(member ? member.fullName : ''))}</div>`;
  }

  // --------------------------------------------------------------------------
  // Toast Notifications
  // --------------------------------------------------------------------------
  function showToast(message, type) {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'toast-error' : 'toast-success'}`;
    el.textContent = message;
    region.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'opacity 180ms ease, transform 180ms ease';
      setTimeout(() => el.remove(), 200);
    }, 3400);
  }

  // --------------------------------------------------------------------------
  // Persistence & Firebase Cloud Real-Time Sync (GYM 2)
  // --------------------------------------------------------------------------
  let authMode = 'login'; // 'login' | 'signup'
  let pendingLocalMigration = null;
  let migrationDismissed = false;
  let authUnsub = null;

  function createEmptyState() {
    return {
      version: 1,
      isDemo: false,
      settings: {
        gymName: 'Gym Fernando',
        gymLogo: '',
        defaultMonthlyFee: 650,
        alertDays: 7,
        currencySymbol: '$',
        whatsappCountryCode: '52',
        plans: DEFAULT_PLANS.map((p) => ({ ...p }))
      },
      members: [],
      payments: []
    };
  }

  function refreshCloudSyncUI(customSubtitle) {
    const status = GymApp.Cloud.getStatus();
    const pill = document.getElementById('sync-status-pill');
    const dot = document.getElementById('sync-dot');
    const titleEl = document.getElementById('sync-title');
    const subEl = document.getElementById('sync-subtitle');

    if (status.isReady) {
      if (pill) pill.classList.add('clickable');
      if (dot) dot.className = 'sync-dot';
      if (titleEl) titleEl.textContent = 'Firebase en vivo';
      if (subEl) subEl.textContent = customSubtitle || status.userEmail || 'Sincronizado';
    } else if (status.configured) {
      if (pill) pill.classList.add('clickable');
      if (dot) dot.className = 'sync-dot warn';
      if (titleEl) titleEl.textContent = 'Sin sesión activa';
      if (subEl) subEl.textContent = 'Clic para iniciar sesión';
    } else {
      if (pill) pill.classList.add('clickable');
      if (dot) dot.className = 'sync-dot missing';
      if (titleEl) titleEl.textContent = 'Configurar Firebase';
      if (subEl) subEl.textContent = 'Conecta tu proyecto';
    }

    refreshBackupModalState();
  }

  function showCloudAuthScreen(pane) {
    const screen = document.getElementById('cloud-auth-screen');
    const setupPane = document.getElementById('cloud-setup-pane');
    const loginPane = document.getElementById('cloud-login-pane');
    const rulesPre = document.getElementById('firebase-rules-preview');
    const cancelSetupBtn = document.getElementById('btn-cancel-firebase-config');
    const setupErr = document.getElementById('cloud-setup-error');
    const authErr = document.getElementById('cloud-auth-error');

    if (!screen) return;
    if (setupErr) setupErr.style.display = 'none';
    if (authErr) authErr.style.display = 'none';
    if (rulesPre && GymApp.FIRESTORE_RULES_SNIPPET) {
      rulesPre.textContent = GymApp.FIRESTORE_RULES_SNIPPET;
    }

    const status = GymApp.Cloud.getStatus();
    const targetPane = pane || (status.configured ? 'login' : 'setup');

    if (targetPane === 'setup') {
      setupPane.style.display = 'block';
      loginPane.style.display = 'none';
      const existingCfg = GymApp.Cloud.getConfig();
      const inputEl = document.getElementById('input-firebase-config');
      if (inputEl && existingCfg && !inputEl.value.trim()) {
        inputEl.value = JSON.stringify(existingCfg, null, 2);
      }
      if (cancelSetupBtn) {
        cancelSetupBtn.style.display = status.configured ? 'inline-flex' : 'none';
      }
    } else {
      setupPane.style.display = 'none';
      loginPane.style.display = 'block';
      const badge = document.getElementById('cloud-project-id-badge');
      if (badge) badge.textContent = status.projectId || '—';
      const editBtn = document.getElementById('btn-edit-firebase-config');
      if (editBtn) editBtn.style.display = status.hardcoded ? 'none' : 'inline-block';
    }

    screen.style.display = 'flex';
  }

  function hideCloudAuthScreen() {
    const screen = document.getElementById('cloud-auth-screen');
    if (screen) screen.style.display = 'none';
  }

  async function ensureExcelLinkedOrPrompt() {
    const status = GymApp.Cloud.getStatus();
    if (status.isReady) return true;
    showCloudAuthScreen(status.configured ? 'login' : 'setup');
    showToast('Inicia sesión en Firebase para guardar cambios en la nube.', 'error');
    return false;
  }

  async function persistState(op) {
    const status = GymApp.Cloud.getStatus();
    if (!status.isReady) {
      refreshCloudSyncUI();
      showCloudAuthScreen(status.configured ? 'login' : 'setup');
      return false;
    }

    try {
      if (op && op.type === 'member' && op.data) {
        await GymApp.Cloud.saveMember(op.data);
      } else if (op && op.type === 'delete-member' && op.id) {
        await GymApp.Cloud.deleteMember(op.id);
      } else if (op && op.type === 'payment' && op.data) {
        await GymApp.Cloud.savePayment(op.data);
      } else if (op && op.type === 'delete-payment' && op.id) {
        await GymApp.Cloud.deletePayment(op.id);
      } else if (op && op.type === 'member-and-payment' && op.member && op.payment) {
        await Promise.all([
          GymApp.Cloud.saveMember(op.member),
          GymApp.Cloud.savePayment(op.payment)
        ]);
      } else if (op && op.type === 'settings' && op.data) {
        await GymApp.Cloud.saveSettings(op.data);
      } else {
        await GymApp.Cloud.replaceAllData(state);
      }

      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      refreshCloudSyncUI(`Sincronizado ${hhmm}`);
      return true;
    } catch (err) {
      console.error('Firebase save error:', err);
      const code = (err && err.code) || '';
      if (code === 'permission-denied') {
        showToast('Firebase rechazó la escritura (permission-denied). Revisa las Reglas de Firestore en tu proyecto.', 'error');
      } else {
        showToast((err && err.message) || 'No se pudo guardar en Firebase. Verifica tu conexión.', 'error');
      }
      return false;
    }
  }

  async function checkLocalMigrationOffer() {
    const banner = document.getElementById('cloud-migration-banner');
    if (!banner) return;
    if (migrationDismissed || state.members.length > 0 || state.payments.length > 0) {
      banner.style.display = 'none';
      return;
    }
    try {
      const localSaved = await GymApp.DB.loadState();
      if (localSaved && !localSaved.isDemo && Array.isArray(localSaved.members) && localSaved.members.length > 0) {
        pendingLocalMigration = localSaved;
        document.getElementById('migration-banner-title').textContent =
          `Se encontraron ${localSaved.members.length} clientes guardados localmente en este navegador`;
        document.getElementById('migration-banner-desc').textContent =
          `Incluye ${localSaved.members.length} clientes y ${(localSaved.payments || []).length} pagos de GYM 1. Súbelos a Firebase para verlos en todos tus dispositivos.`;
        banner.style.display = 'flex';
      } else {
        banner.style.display = 'none';
      }
    } catch (_) {
      banner.style.display = 'none';
    }
  }

  function startCloudSession(user) {
    if (!user) {
      GymApp.Cloud.stopSubscriptions();
      state = createEmptyState();
      renderAll();
      refreshCloudSyncUI();
      showCloudAuthScreen('login');
      return;
    }

    hideCloudAuthScreen();
    refreshCloudSyncUI('Cargando datos...');

    GymApp.Cloud.subscribeGymData(
      user.uid,
      (cloudData) => {
        const base = createEmptyState();
        state = {
          version: 1,
          isDemo: false,
          settings: {
            ...base.settings,
            ...(cloudData.settings || {})
          },
          members: Array.isArray(cloudData.members) ? cloudData.members : [],
          payments: Array.isArray(cloudData.payments) ? cloudData.payments : []
        };
        refreshCloudSyncUI(cloudData.fromCache ? 'Caché offline · En línea' : user.email);
        renderAll();
        checkLocalMigrationOffer();
      },
      (err) => {
        console.error('Firestore listener error:', err);
        const code = (err && err.code) || '';
        if (code === 'permission-denied') {
          showToast('Sin permiso en Firestore. Pega las reglas recomendadas en Firebase Console → Firestore → Reglas.', 'error');
        } else {
          showToast('Error al sincronizar con Firebase. Revisa tu conexión.', 'error');
        }
      }
    );
  }

  // --------------------------------------------------------------------------
  // Navigation & Topbar
  // --------------------------------------------------------------------------
  const VIEW_META = {
    clientes: {
      title: 'Clientes',
      subtitle: 'Registro de miembros, fotografías y días restantes de mensualidad'
    },
    avisos: {
      title: 'Avisos de vencimiento',
      subtitle: 'Clientes con 7 días o menos restantes · Cobra desde aquí para quitarlos del listado'
    },
    cumpleanos: {
      title: 'Cumpleaños',
      subtitle: 'Consulta cumpleaños por mes o la lista completa para felicitar a tus clientes'
    },
    ingresos: {
      title: 'Ingresos mensuales',
      subtitle: 'Totales recaudados, gráficas por mes e historial de pagos'
    }
  };

  function switchView(viewName) {
    ui.activeView = viewName;
    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `view-${viewName}`);
    });

    const meta = VIEW_META[viewName] || VIEW_META.clientes;
    document.getElementById('page-title').textContent = meta.title;
    document.getElementById('page-subtitle').textContent =
      viewName === 'avisos'
        ? `Clientes con ${getAlertThreshold()} días o menos restantes · Cobra desde aquí para quitarlos del listado`
        : meta.subtitle;

    closeMobileSidebar();

    if (viewName === 'ingresos') {
      renderIngresos();
    } else if (viewName === 'avisos') {
      renderAvisos();
    } else if (viewName === 'cumpleanos') {
      renderCumpleanos();
    } else {
      renderClientes();
    }
  }

  function closeMobileSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
  }

  // --------------------------------------------------------------------------
  // Master Render
  // --------------------------------------------------------------------------
  const DEFAULT_BRAND_SVG =
    '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11" />' +
    '</svg>';
  const DEFAULT_FAVICON_HREF =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'%3E%3Crect width='36' height='36' rx='9' fill='%231D63DC'/%3E%3Cpath d='M9 14v8m3-10v12m12-12v12m3-10v8M12 18h12' stroke='%23fff' stroke-width='2.6' stroke-linecap='round'/%3E%3C/svg%3E";

  function renderGymBrand() {
    const gymName = (state.settings && state.settings.gymName) || 'Gym Fernando';
    const gymLogo = (state.settings && state.settings.gymLogo) || '';

    document.getElementById('sidebar-gym-name').textContent = gymName;
    document.title = `${gymName} — Control Local de Clientes, Pagos e Ingresos`;

    const mark = document.getElementById('sidebar-brand-mark');
    if (mark) {
      if (gymLogo) {
        mark.classList.add('has-logo');
        mark.innerHTML = `<img src="${gymLogo}" alt="Logo de ${escapeHtml(gymName)}" />`;
      } else {
        mark.classList.remove('has-logo');
        mark.innerHTML = DEFAULT_BRAND_SVG;
      }
    }

    const favicon = document.getElementById('app-favicon');
    if (favicon) {
      favicon.href = gymLogo || DEFAULT_FAVICON_HREF;
    }
  }

  function renderAll() {
    renderGymBrand();

    // Demo banner visibility
    const demoBanner = document.getElementById('demo-banner');
    demoBanner.style.display = state.isDemo && !ui.demoBannerDismissed ? 'flex' : 'none';

    updateGlobalCounters();
    renderClientes();
    renderAvisos();
    renderCumpleanos();
    renderIngresos();
  }

  function updateGlobalCounters() {
    const threshold = getAlertThreshold();
    const now = new Date();
    const curMonth = now.getMonth();
    const curDay = now.getDate();

    let activeCount = 0;
    let expiringCount = 0;
    let expiredCount = 0;
    let bdaysThisMonth = 0;
    let bdaysToday = 0;
    let totalPending = 0;
    let debtorsCount = 0;

    state.members.forEach((m) => {
      const d = daysRemaining(m.expirationDate);
      if (d < 0) expiredCount++;
      else if (d <= threshold) expiringCount++;
      else activeCount++;

      const b = parseISODate(m.birthDate);
      if (b && b.getMonth() === curMonth) {
        bdaysThisMonth++;
        if (b.getDate() === curDay) bdaysToday++;
      }

      const bal = Math.max(0, Number(m.pendingBalance) || 0);
      if (bal > 0) {
        totalPending += bal;
        debtorsCount++;
      }
    });

    const totalAlerts = expiringCount + expiredCount;
    const badge = document.getElementById('avisos-badge');
    badge.textContent = String(totalAlerts);
    badge.classList.toggle('zero', totalAlerts === 0);

    const bdayBadge = document.getElementById('cumpleanos-badge');
    if (bdayBadge) {
      bdayBadge.textContent = String(bdaysThisMonth);
      bdayBadge.className = 'nav-badge ' + (bdaysToday > 0 ? 'today' : bdaysThisMonth > 0 ? 'soft' : 'zero');
    }

    document.getElementById('kpi-total-members').textContent = String(state.members.length);
    document.getElementById('kpi-active-members').textContent = String(activeCount);
    document.getElementById('kpi-expiring-members').textContent = String(totalAlerts);
    const expFoot = document.getElementById('kpi-expired-foot');
    if (expFoot) {
      expFoot.textContent = `${expiringCount} por vencer · ${expiredCount} vencidos`;
    }

    const pendingEl = document.getElementById('kpi-pending-balance');
    const pendingCntEl = document.getElementById('kpi-pending-count');
    if (pendingEl) {
      pendingEl.textContent = formatCurrency(totalPending);
      pendingEl.className = 'metric-value ' + (totalPending > 0 ? 'danger' : 'ok');
    }
    if (pendingCntEl) {
      pendingCntEl.textContent = debtorsCount === 0
        ? 'Sin saldos pendientes'
        : `${debtorsCount} ${debtorsCount === 1 ? 'cliente' : 'clientes'} con saldo`;
    }
    const balPill = document.getElementById('filter-pill-balance');
    if (balPill) {
      balPill.textContent = debtorsCount > 0 ? `Con saldo (${debtorsCount})` : 'Con saldo';
    }

    document.getElementById('alerts-soon-count').textContent = String(expiringCount);
    document.getElementById('alerts-overdue-count').textContent = String(expiredCount);
  }

  // --------------------------------------------------------------------------
  // View 1: Clientes
  // --------------------------------------------------------------------------
  function resolveMemberPlan(member) {
    const plans = getPlans();
    if (member && member.planId) {
      const byId = plans.find((p) => p.id === member.planId);
      if (byId) return byId;
    }
    if (member && member.planName) {
      const byName = plans.find((p) => p.name.toLowerCase() === member.planName.toLowerCase());
      if (byName) return byName;
    }
    return plans.find((p) => p.id === 'mensualidad') || plans[0];
  }

  function renderPlanFilterMenu() {
    const menu = document.getElementById('plan-dropdown-menu');
    const btn = document.getElementById('btn-plan-filter');
    const lbl = document.getElementById('btn-plan-filter-label');
    if (!menu || !btn || !lbl) return;

    const plans = getPlans();
    const counts = new Map();
    state.members.forEach((m) => {
      const pid = resolveMemberPlan(m).id;
      counts.set(pid, (counts.get(pid) || 0) + 1);
    });

    const selectedPlan = ui.memberPlanFilter !== 'all'
      ? plans.find((p) => p.id === ui.memberPlanFilter)
      : null;

    btn.classList.toggle('active', Boolean(selectedPlan));
    lbl.textContent = selectedPlan
      ? `Membresía: ${selectedPlan.name}`
      : 'Por membresía';

    menu.innerHTML = `
      <button type="button" class="plan-dropdown-item ${ui.memberPlanFilter === 'all' ? 'active' : ''}" data-select-plan="all" role="option" aria-selected="${ui.memberPlanFilter === 'all'}">
        <span>Todas las membresías</span>
        <span class="plan-dropdown-count">${state.members.length}</span>
      </button>
      ${plans.map((p) => {
        const cnt = counts.get(p.id) || 0;
        const active = ui.memberPlanFilter === p.id;
        return `
          <button type="button" class="plan-dropdown-item ${active ? 'active' : ''}" data-select-plan="${escapeHtml(p.id)}" role="option" aria-selected="${active}">
            <span>${escapeHtml(p.name)}</span>
            <span class="plan-dropdown-count">${cnt}</span>
          </button>
        `;
      }).join('')}
    `;
  }

  function getFilteredMembers() {
    const query = ui.memberSearch.trim().toLowerCase();
    return state.members
      .map((m) => ({ member: m, status: getMemberStatus(m), plan: resolveMemberPlan(m) }))
      .filter(({ member, status, plan }) => {
        if (ui.memberFilter === 'balance') {
          if ((Number(member.pendingBalance) || 0) <= 0) return false;
        } else if (ui.memberFilter !== 'all' && status.key !== ui.memberFilter) {
          return false;
        }
        if (ui.memberPlanFilter !== 'all' && plan.id !== ui.memberPlanFilter) {
          return false;
        }
        if (query) {
          const hay = `${member.fullName} ${member.phone || ''} ${member.id} ${plan.name}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => a.status.days - b.status.days);
  }

  function renderClientes() {
    renderPlanFilterMenu();
    const list = getFilteredMembers();
    const gridEl = document.getElementById('members-grid');
    const tableWrap = document.getElementById('members-table-wrap');
    const tbody = document.getElementById('members-table-body');
    const emptyEl = document.getElementById('members-empty');

    if (list.length === 0) {
      gridEl.style.display = 'none';
      tableWrap.style.display = 'none';
      emptyEl.style.display = 'block';
      return;
    }

    emptyEl.style.display = 'none';

    if (ui.memberViewMode === 'grid') {
      gridEl.style.display = 'grid';
      tableWrap.style.display = 'none';
      const nowDate = new Date();
      const todayM = nowDate.getMonth();
      const todayD = nowDate.getDate();
      gridEl.innerHTML = list.map(({ member, status, plan }) => {
        const pct = Math.max(0, Math.min(100, Math.round((Math.max(0, status.days) / 30) * 100)));
        const balance = Math.max(0, Number(member.pendingBalance) || 0);
        const bDate = parseISODate(member.birthDate);
        const isBdayToday = Boolean(bDate && bDate.getMonth() === todayM && bDate.getDate() === todayD);
        return `
          <article class="member-card ${isBdayToday ? 'is-birthday-today' : ''}" data-member-id="${escapeHtml(member.id)}">
            <div class="member-card-top">
              ${renderAvatarHtml(member)}
              <div class="member-identity">
                <div class="member-name">${escapeHtml(member.fullName)}</div>
                <div class="member-meta">
                  <span class="badge ${status.badgeClass}">${status.key === 'active' ? 'Activo' : status.key === 'expiring' ? 'Por vencer' : 'Vencido'}</span>
                  ${isBdayToday ? '<span class="badge badge-birthday-pill">🎂 ¡Cumple hoy!</span>' : ''}
                  <span class="plan-chip">${escapeHtml(plan.name)}</span>
                  <span>${escapeHtml(member.age)} años</span>
                  ${member.phone ? `<span class="member-meta-sep">·</span><span>${escapeHtml(member.phone)}</span>` : ''}
                </div>
              </div>
            </div>

            <div class="membership-meter">
              <div class="meter-row">
                <span class="meter-days">${escapeHtml(status.label)}</span>
                <span class="meter-date">Vence ${formatDateHuman(member.expirationDate)}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${status.barClass}" style="width: ${status.days < 0 ? 100 : Math.max(6, pct)}%;"></div>
              </div>
            </div>

            ${balance > 0 ? `
              <div class="balance-strip">
                <span>Saldo pendiente: <strong>${formatCurrency(balance)}</strong></span>
                <button type="button" class="btn btn-warn btn-sm" data-action="pay-balance" data-id="${escapeHtml(member.id)}">Liquidar / Abonar</button>
              </div>
            ` : ''}

            <div class="member-card-actions">
              <div style="display:flex;align-items:center;gap:6px;">
                <button type="button" class="btn btn-success btn-sm" data-action="pay" data-id="${escapeHtml(member.id)}">
                  Registrar pago
                </button>
                ${(status.key === 'expiring' || status.key === 'expired') ? `
                  <button type="button" class="btn btn-whatsapp-soft btn-icon ${member.phone ? '' : 'no-phone'}" data-action="whatsapp-remind" data-id="${escapeHtml(member.id)}" title="${member.phone ? 'Enviar recordatorio de pago por WhatsApp' : 'Agrega un teléfono para enviar WhatsApp'}" aria-label="Recordatorio por WhatsApp a ${escapeHtml(member.fullName)}">
                    ${WHATSAPP_ICON_SVG}
                  </button>
                ` : ''}
              </div>
              <div class="member-card-actions-right">
                <button type="button" class="btn btn-ghost btn-sm" data-action="detail" data-id="${escapeHtml(member.id)}">Ver ficha</button>
                <button type="button" class="btn btn-ghost btn-icon" data-action="edit" data-id="${escapeHtml(member.id)}" title="Editar cliente" aria-label="Editar ${escapeHtml(member.fullName)}">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
                <button type="button" class="btn btn-danger-ghost btn-icon" data-action="delete" data-id="${escapeHtml(member.id)}" title="Eliminar cliente" aria-label="Eliminar ${escapeHtml(member.fullName)}">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
                </button>
              </div>
            </div>
          </article>
        `;
      }).join('');
    } else {
      gridEl.style.display = 'none';
      tableWrap.style.display = 'block';
      tbody.innerHTML = list.map(({ member, status }) => {
        const balance = Math.max(0, Number(member.pendingBalance) || 0);
        return `
        <tr>
          <td>
            <div class="member-cell">
              ${renderAvatarHtml(member, 'avatar-sm')}
              <div>
                <div class="member-cell-name">${escapeHtml(member.fullName)}</div>
                <div class="member-cell-sub">${escapeHtml(member.phone || member.id)}</div>
              </div>
            </div>
          </td>
          <td class="tabular">${escapeHtml(member.age)} años</td>
          <td><span class="badge ${status.badgeClass}">${status.key === 'active' ? 'Activo' : status.key === 'expiring' ? 'Por vencer' : 'Vencido'}</span></td>
          <td class="tabular" style="font-weight:600;">${escapeHtml(status.label)}</td>
          <td class="tabular">${formatDateHuman(member.expirationDate)}</td>
          <td class="num" style="font-weight:${balance > 0 ? '700' : '500'};color:${balance > 0 ? 'var(--status-danger)' : 'var(--ink-muted)'};">
            ${balance > 0 ? formatCurrency(balance) : '$0'}
          </td>
          <td class="num">
            <div style="display:inline-flex;gap:6px;">
              ${(status.key === 'expiring' || status.key === 'expired') ? `<button type="button" class="btn btn-whatsapp-soft btn-sm" data-action="whatsapp-remind" data-id="${escapeHtml(member.id)}" title="Enviar recordatorio de pago por WhatsApp">WhatsApp</button>` : ''}
              ${balance > 0 ? `<button type="button" class="btn btn-warn btn-sm" data-action="pay-balance" data-id="${escapeHtml(member.id)}">Abonar</button>` : ''}
              <button type="button" class="btn btn-success btn-sm" data-action="pay" data-id="${escapeHtml(member.id)}">Pagar</button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="detail" data-id="${escapeHtml(member.id)}">Ficha</button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(member.id)}">Editar</button>
            </div>
          </td>
        </tr>
      `;
      }).join('');
    }
  }

  // --------------------------------------------------------------------------
  // WhatsApp Payment Reminder Helper (Expiring / Overdue Members)
  // --------------------------------------------------------------------------
  const WHATSAPP_ICON_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';

  function normalizeWhatsappPhone(rawPhone) {
    const digits = String(rawPhone || '').replace(/\D/g, '');
    if (!digits) return '';
    const cc = String((state && state.settings && state.settings.whatsappCountryCode) || '52').replace(/\D/g, '') || '52';
    // Standard 10-digit local number -> prepend country code automatically
    if (digits.length === 10) return `${cc}${digits}`;
    return digits;
  }

  function buildPaymentReminderMessage(member, status) {
    const firstName = String(member.fullName || '').trim().split(/\s+/)[0] || member.fullName || 'cliente';
    const gymName = (state && state.settings && state.settings.gymName) || 'Gym Fernando';
    const plan = resolveMemberPlan(member);
    const expHuman = formatDateHuman(member.expirationDate);
    const feeVal = Number(member.monthlyFee) || Number(plan.price) || 0;
    const balance = Math.max(0, Number(member.pendingBalance) || 0);
    const balanceNote = balance > 0 ? ` Además tienes un saldo pendiente de ${formatCurrency(balance)}.` : '';

    if (status.days > 0) {
      const whenText = status.days === 1 ? 'mañana' : `en ${status.days} días`;
      return `Hola ${firstName}, te saludamos de *${gymName}*. Te recordamos que tu membresía (${plan.name}) vence ${whenText} (${expHuman}). El monto de renovación es de *${formatCurrency(feeVal)}*.${balanceNote} ¡Te esperamos en recepción para pasar a pagar y seguir entrenando!`;
    }
    if (status.days === 0) {
      return `Hola ${firstName}, te saludamos de *${gymName}*. Te recordamos que tu membresía (${plan.name}) vence *hoy* (${expHuman}). El monto de renovación es de *${formatCurrency(feeVal)}*.${balanceNote} ¡Te esperamos en recepción para pasar a pagar!`;
    }
    return `Hola ${firstName}, te saludamos de *${gymName}*. Te recordamos que tu membresía (${plan.name}) venció el ${expHuman}. El monto de renovación es de *${formatCurrency(feeVal)}*.${balanceNote} ¡Te esperamos en recepción para pasar a pagar y continuar entrenando!`;
  }

  async function openWhatsappPaymentReminder(memberId) {
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return;

    const phone = normalizeWhatsappPhone(member.phone);
    if (!phone) {
      showToast(`${member.fullName} no tiene teléfono registrado. Edita su ficha para agregarlo.`, 'error');
      return;
    }

    const status = getMemberStatus(member);
    const msg = buildPaymentReminderMessage(member, status);
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;

    global.open(url, '_blank', 'noopener,noreferrer');

    member.lastWhatsappReminder = todayISO();
    if (GymApp.Cloud.getStatus().isReady) {
      await persistState({ type: 'member', data: member });
    }
    renderAvisos();
    showToast(`WhatsApp abierto para ${member.fullName} · Solo presiona Enviar.`);
  }

  // --------------------------------------------------------------------------
  // View 2: Avisos (<= 7 días o vencidos)
  // --------------------------------------------------------------------------
  function renderAvisos() {
    const threshold = getAlertThreshold();
    const listEl = document.getElementById('alerts-list');
    const emptyEl = document.getElementById('alerts-empty');
    const today = todayISO();

    const alertMembers = state.members
      .map((m) => ({ member: m, status: getMemberStatus(m) }))
      .filter(({ status }) => {
        if (status.days > threshold) return false;
        if (ui.alertFilter === 'soon') return status.days >= 0 && status.days <= threshold;
        if (ui.alertFilter === 'overdue') return status.days < 0;
        return true;
      })
      .sort((a, b) => a.status.days - b.status.days);

    if (alertMembers.length === 0) {
      listEl.innerHTML = '';
      emptyEl.style.display = 'block';
      return;
    }

    emptyEl.style.display = 'none';
    listEl.innerHTML = alertMembers.map(({ member, status }) => {
      const balance = Math.max(0, Number(member.pendingBalance) || 0);
      const hasPhone = Boolean(normalizeWhatsappPhone(member.phone));
      const remindedToday = member.lastWhatsappReminder === today;
      const remindedLabel = remindedToday
        ? '✓ Avisado hoy'
        : member.lastWhatsappReminder
          ? `✓ Avisado ${formatDateHuman(member.lastWhatsappReminder)}`
          : '';
      return `
      <div class="alert-row" data-alert-member-id="${escapeHtml(member.id)}">
        ${renderAvatarHtml(member)}
        <div class="member-identity">
          <div class="member-name">${escapeHtml(member.fullName)}</div>
          <div class="member-meta">
            <span>${escapeHtml(member.age)} años</span>
            ${member.phone ? `<span class="member-meta-sep">·</span><span>${escapeHtml(member.phone)}</span>` : '<span class="member-meta-sep">·</span><span style="color:var(--ink-muted);">Sin teléfono</span>'}
            ${balance > 0 ? `<span class="badge badge-danger" style="margin-left:4px;">Debe ${formatCurrency(balance)}</span>` : ''}
          </div>
        </div>
        <div class="alert-countdown">
          <span class="badge ${status.badgeClass}" style="align-self:flex-start;">${escapeHtml(status.label)}</span>
          <span class="meter-date">Vencimiento: ${formatDateHuman(member.expirationDate)}</span>
          ${remindedLabel ? `<span class="badge-reminded">${escapeHtml(remindedLabel)}</span>` : ''}
        </div>
        <div class="alert-fee">
          ${formatCurrency(member.monthlyFee)}
          <span>mensualidad</span>
        </div>
        <div class="alert-actions">
          <button type="button" class="btn btn-whatsapp ${hasPhone ? '' : 'no-phone'}" data-action="whatsapp-remind" data-id="${escapeHtml(member.id)}" title="${hasPhone ? 'Abrir WhatsApp con recordatorio de pago' : 'Agrega un teléfono en la ficha del cliente'}">
            ${WHATSAPP_ICON_SVG}
            <span>WhatsApp</span>
          </button>
          <button type="button" class="btn btn-success" data-action="pay-alert" data-id="${escapeHtml(member.id)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            <span>Registrar pago</span>
          </button>
        </div>
      </div>
    `;
    }).join('');
  }

  // --------------------------------------------------------------------------
  // View 3: Cumpleaños (Por mes o Todos)
  // --------------------------------------------------------------------------
  function renderBirthdayRowHtml(item, shortMonths, fullMonths) {
    const { member, monthIdx, day, turningAge, isToday, diffDays } = item;
    const itemMonthName = fullMonths[monthIdx] || '';
    let timingBadge = '';
    if (isToday) {
      timingBadge = '<span class="badge badge-birthday" style="align-self:flex-start;">🎉 ¡Hoy es su cumpleaños!</span>';
    } else if (diffDays !== null && diffDays > 0) {
      timingBadge = `<span class="badge badge-ok" style="align-self:flex-start;">${diffDays === 1 ? 'Mañana' : `En ${diffDays} días`}</span>`;
    } else if (diffDays !== null && diffDays < 0) {
      timingBadge = '<span class="badge badge-neutral" style="align-self:flex-start;">Ya celebró este mes</span>';
    } else {
      timingBadge = `<span class="badge badge-neutral" style="align-self:flex-start;">${day} de ${itemMonthName.toLowerCase()}</span>`;
    }

    const ageText = turningAge > 0 && turningAge < 120
      ? `Cumple ${turningAge} años`
      : `${member.age} años`;

    return `
      <div class="birthday-row ${isToday ? 'is-today' : ''}">
        <div class="birthday-date-box">
          <span class="birthday-day-num">${String(day).padStart(2, '0')}</span>
          <span class="birthday-day-mon">${shortMonths[monthIdx]}</span>
        </div>
        ${renderAvatarHtml(member)}
        <div class="member-identity">
          <div class="member-name">${escapeHtml(member.fullName)}</div>
          <div class="member-meta">
            <span>${escapeHtml(ageText)}</span>
            ${member.phone ? `<span class="member-meta-sep">·</span><span>${escapeHtml(member.phone)}</span>` : ''}
          </div>
        </div>
        <div class="alert-countdown">
          ${timingBadge}
          <span class="meter-date">Fecha: ${formatDateHuman(member.birthDate)}</span>
        </div>
        <div class="birthday-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="copy-greeting" data-id="${escapeHtml(member.id)}">
            Copiar saludo
          </button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="detail" data-id="${escapeHtml(member.id)}">
            Ver ficha
          </button>
        </div>
      </div>
    `;
  }

  function renderCumpleanos() {
    const fullMonths = GymApp.FULL_MONTHS || [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];
    const shortMonths = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    const isAll = ui.birthdayScope === 'all';

    // Sync Por mes / Todos pills
    document.querySelectorAll('#birthday-scope-toggle .filter-pill[data-bday-scope]').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.bdayScope === ui.birthdayScope);
    });

    const switcherEl = document.getElementById('birthday-month-switcher');
    if (switcherEl) switcherEl.style.display = isAll ? 'none' : 'inline-flex';

    const selectEl = document.getElementById('birthday-month-select');
    if (selectEl) {
      selectEl.innerHTML = fullMonths
        .map((name, idx) => `<option value="${idx}" ${idx === ui.birthdayMonth ? 'selected' : ''}>${name}</option>`)
        .join('');
    }

    const now = new Date();
    const curMonth = now.getMonth();
    const curDay = now.getDate();
    const curYear = now.getFullYear();

    const monthName = fullMonths[ui.birthdayMonth];
    const backBtn = document.getElementById('btn-bday-current-month');
    if (backBtn) backBtn.style.display = !isAll && ui.birthdayMonth !== curMonth ? 'inline-flex' : 'none';

    document.getElementById('birthdays-panel-title').textContent = isAll
      ? 'Todos los cumpleaños'
      : `Cumpleaños de ${monthName}`;
    const subEl = document.getElementById('birthdays-panel-subtitle');
    if (subEl) {
      subEl.textContent = isAll
        ? 'Listado completo de cumpleaños de tus clientes ordenados de enero a diciembre.'
        : `Consulta quién cumple años en ${monthName.toLowerCase()} para felicitarlos en recepción o enviarles un mensaje.`;
    }
    document.getElementById('birthdays-month-lbl').textContent = isAll
      ? 'Registrados en total'
      : `En ${monthName.toLowerCase()}`;

    const matches = state.members
      .map((m) => {
        const b = parseISODate(m.birthDate);
        if (!b) return null;
        const monthIdx = b.getMonth();
        if (!isAll && monthIdx !== ui.birthdayMonth) return null;
        const day = b.getDate();
        const turningAge = curYear - b.getFullYear();
        const isCurrentMonth = monthIdx === curMonth;
        const isToday = isCurrentMonth && day === curDay;
        const diffDays = isCurrentMonth ? day - curDay : null;
        return { member: m, birthDateObj: b, monthIdx, day, turningAge, isToday, diffDays };
      })
      .filter(Boolean)
      .sort((a, b) => (a.monthIdx - b.monthIdx) || (a.day - b.day));

    const todayTotal = state.members.filter((m) => {
      const b = parseISODate(m.birthDate);
      return b && b.getMonth() === curMonth && b.getDate() === curDay;
    }).length;

    document.getElementById('birthdays-month-count').textContent = String(matches.length);
    document.getElementById('birthdays-today-count').textContent = String(todayTotal);

    const listEl = document.getElementById('birthdays-list');
    const emptyEl = document.getElementById('birthdays-empty');

    if (matches.length === 0) {
      listEl.innerHTML = '';
      document.getElementById('birthdays-empty-title').textContent = isAll
        ? 'Aún no hay cumpleaños registrados'
        : `Sin cumpleaños registrados en ${monthName.toLowerCase()}`;
      emptyEl.style.display = 'block';
      return;
    }

    emptyEl.style.display = 'none';

    if (isAll) {
      let html = '';
      let lastMonth = -1;
      matches.forEach((item) => {
        if (item.monthIdx !== lastMonth) {
          lastMonth = item.monthIdx;
          const countInMonth = matches.filter((x) => x.monthIdx === item.monthIdx).length;
          const isCur = item.monthIdx === curMonth;
          html += `
            <div class="birthday-month-group-header ${isCur ? 'is-current-month' : ''}">
              <span>${fullMonths[item.monthIdx]}${isCur ? ' · Mes actual' : ''}</span>
              <span class="birthday-month-group-count">${countInMonth} cumpleaños</span>
            </div>
          `;
        }
        html += renderBirthdayRowHtml(item, shortMonths, fullMonths);
      });
      const withoutBday = state.members.filter((m) => !parseISODate(m.birthDate)).length;
      if (withoutBday > 0) {
        html += `
          <div class="birthday-missing-note">
            Nota: ${withoutBday} ${withoutBday === 1 ? 'cliente todavía no tiene' : 'clientes todavía no tienen'} fecha de cumpleaños registrada. Puedes agregarla editando su ficha en <strong>Clientes</strong>.
          </div>
        `;
      }
      listEl.innerHTML = html;
    } else {
      listEl.innerHTML = matches.map((item) => renderBirthdayRowHtml(item, shortMonths, fullMonths)).join('');
    }
  }

  // --------------------------------------------------------------------------
  // View 4: Ingresos Mensuales
  // --------------------------------------------------------------------------
  function getAvailableYears() {
    const years = new Set([new Date().getFullYear()]);
    state.payments.forEach((p) => {
      if (p.date && p.date.length >= 4) {
        const y = parseInt(p.date.slice(0, 4), 10);
        if (!Number.isNaN(y)) years.add(y);
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }

  function renderIngresos() {
    const years = getAvailableYears();
    if (!years.includes(ui.selectedYear)) {
      years.push(ui.selectedYear);
      years.sort((a, b) => b - a);
    }

    const selectEl = document.getElementById('income-year-select');
    selectEl.innerHTML = years
      .map((y) => `<option value="${y}" ${y === ui.selectedYear ? 'selected' : ''}>${y}</option>`)
      .join('');

    const yearPayments = state.payments.filter(
      (p) => p.date && p.date.startsWith(`${ui.selectedYear}-`)
    );

    const monthly = Array.from({ length: 12 }, (_, idx) => ({
      monthIdx: idx,
      total: 0,
      count: 0
    }));

    yearPayments.forEach((p) => {
      const m = parseInt(p.date.slice(5, 7), 10) - 1;
      if (m >= 0 && m < 12) {
        monthly[m].total += Number(p.amount) || 0;
        monthly[m].count += 1;
      }
    });

    // KPIs
    const now = new Date();
    const isCurrentYear = ui.selectedYear === now.getFullYear();
    const focusMonthIdx = ui.selectedMonth !== null ? ui.selectedMonth : (isCurrentYear ? now.getMonth() : 11);
    const focusMonth = monthly[focusMonthIdx];
    const yearTotal = monthly.reduce((sum, m) => sum + m.total, 0);
    const activeMonths = monthly.filter((m) => m.total > 0);
    const avgMonth = activeMonths.length ? yearTotal / activeMonths.length : 0;

    let bestMonth = null;
    monthly.forEach((m) => {
      if (m.total > 0 && (!bestMonth || m.total > bestMonth.total)) {
        bestMonth = m;
      }
    });

    document.getElementById('kpi-current-month-label').textContent =
      `Ingresos de ${GymApp.FULL_MONTHS[focusMonthIdx]}`;
    document.getElementById('kpi-month-income').textContent = formatCurrency(focusMonth.total);
    document.getElementById('kpi-month-count').textContent =
      `${focusMonth.count} ${focusMonth.count === 1 ? 'pago registrado' : 'pagos registrados'}`;

    document.getElementById('kpi-year-label').textContent = `Total del año ${ui.selectedYear}`;
    document.getElementById('kpi-year-income').textContent = formatCurrency(yearTotal);
    document.getElementById('kpi-year-count').textContent =
      `${yearPayments.length} ${yearPayments.length === 1 ? 'pago en el año' : 'pagos en el año'}`;

    document.getElementById('kpi-avg-month').textContent = formatCurrency(avgMonth);
    document.getElementById('kpi-best-month').textContent =
      bestMonth ? GymApp.FULL_MONTHS[bestMonth.monthIdx] : '—';
    document.getElementById('kpi-best-month-val').textContent =
      bestMonth ? `${formatCurrency(bestMonth.total)} (${bestMonth.count} pagos)` : 'Sin datos aún';

    // Update Canvas Chart
    if (ui.chart) {
      ui.chart.setData(monthly, ui.selectedMonth);
    }

    // Monthly Breakdown Table
    const breakdownBody = document.getElementById('monthly-breakdown-body');
    breakdownBody.innerHTML = monthly.map((m, idx) => {
      let deltaHtml = '<span class="delta-flat">—</span>';
      if (idx > 0 && monthly[idx - 1].total > 0 && m.total > 0) {
        const pct = Math.round(((m.total - monthly[idx - 1].total) / monthly[idx - 1].total) * 100);
        if (pct > 0) deltaHtml = `<span class="delta-up">+${pct}%</span>`;
        else if (pct < 0) deltaHtml = `<span class="delta-down">${pct}%</span>`;
        else deltaHtml = '<span class="delta-flat">0%</span>';
      }
      const isSelected = ui.selectedMonth === idx;
      return `
        <tr data-month-row="${idx}" style="cursor:pointer;${isSelected ? 'background:#E5EFFD;' : ''}">
          <td style="font-weight:${isSelected ? '700' : '500'};">${GymApp.FULL_MONTHS[idx]}</td>
          <td class="num">${m.count}</td>
          <td class="num" style="font-weight:600;">${formatCurrency(m.total)}</td>
          <td class="num">${deltaHtml}</td>
        </tr>
      `;
    }).join('');

    // Payments History Table
    const filteredPayments = yearPayments
      .filter((p) => {
        if (ui.selectedMonth === null) return true;
        return parseInt(p.date.slice(5, 7), 10) - 1 === ui.selectedMonth;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const clearBtn = document.getElementById('btn-clear-month-filter');
    clearBtn.style.display = ui.selectedMonth !== null ? 'inline-flex' : 'none';
    document.getElementById('payments-history-title').textContent =
      ui.selectedMonth !== null
        ? `Pagos de ${GymApp.FULL_MONTHS[ui.selectedMonth]} ${ui.selectedYear}`
        : `Historial de pagos ${ui.selectedYear}`;
    document.getElementById('payments-history-subtitle').textContent =
      `${filteredPayments.length} ${filteredPayments.length === 1 ? 'registro' : 'registros'}`;

    const historyBody = document.getElementById('payments-history-body');
    if (filteredPayments.length === 0) {
      historyBody.innerHTML = `
        <tr>
          <td colspan="5" style="text-align:center;color:var(--ink-muted);padding:34px 16px;">
            No hay pagos registrados en este periodo.
          </td>
        </tr>
      `;
    } else {
      historyBody.innerHTML = filteredPayments.map((p) => `
        <tr>
          <td class="tabular">${formatDateHuman(p.date)}</td>
          <td>
            <div style="font-weight:600;">${escapeHtml(p.memberName)}</div>
            <div style="font-size:0.75rem;color:var(--ink-muted);">${escapeHtml(p.concept || 'Mensualidad')}${p.months > 1 ? ` · ${p.months} meses` : ''}</div>
          </td>
          <td>${escapeHtml(p.method || 'Efectivo')}</td>
          <td class="num" style="font-weight:700;color:var(--status-ok);">${formatCurrency(p.amount)}</td>
          <td class="num">
            <div style="display:inline-flex;gap:4px;">
              <button type="button" class="btn btn-ghost btn-icon" data-open-receipt="${escapeHtml(p.id)}" title="Ver comprobante / recibo" aria-label="Ver recibo">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 2-1.3V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>
              </button>
              <button type="button" class="btn btn-danger-ghost btn-icon" data-delete-payment="${escapeHtml(p.id)}" title="Eliminar registro de pago" aria-label="Eliminar pago">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `).join('');
    }
  }

  // --------------------------------------------------------------------------
  // Modals Helpers
  // --------------------------------------------------------------------------
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  let memberFormSnapshot = '';

  function getMemberFormSnapshot() {
    return JSON.stringify({
      fullName: (document.getElementById('member-fullname')?.value || '').trim(),
      birthDate: document.getElementById('member-birthday')?.value || '',
      age: (document.getElementById('member-age')?.value || '').trim(),
      phone: (document.getElementById('member-phone')?.value || '').trim(),
      plan: document.getElementById('member-plan')?.value || '',
      fee: document.getElementById('member-fee')?.value || '',
      expiration: document.getElementById('member-expiration')?.value || '',
      initialPaid: document.getElementById('member-initial-paid')?.value || '',
      pendingBalance: document.getElementById('member-pending-balance')?.value || '',
      notes: (document.getElementById('member-notes')?.value || '').trim(),
      photo: ui.draftPhoto || ''
    });
  }

  function isMemberFormDirty() {
    const modal = document.getElementById('modal-member');
    if (!modal || !modal.classList.contains('open')) return false;
    return getMemberFormSnapshot() !== memberFormSnapshot;
  }

  function closeModal(id, force) {
    if (id === 'modal-member' && !force && isMemberFormDirty()) {
      openModal('modal-confirm-close');
      return;
    }
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
    if (id === 'modal-member') {
      stopCamera();
      const confirmEl = document.getElementById('modal-confirm-close');
      if (confirmEl) confirmEl.classList.remove('open');
    }
  }

  // --------------------------------------------------------------------------
  // Member Form Modal (Create / Edit + Photo Upload & Webcam)
  // --------------------------------------------------------------------------
  function updatePhotoPreview(dataUrl) {
    ui.draftPhoto = dataUrl || '';
    const box = document.getElementById('member-photo-preview');
    const removeBtn = document.getElementById('btn-remove-photo');
    if (ui.draftPhoto) {
      box.innerHTML = `<img src="${ui.draftPhoto}" alt="Vista previa de fotografía" />`;
      removeBtn.style.display = 'inline-flex';
    } else {
      box.innerHTML = `
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>`;
      removeBtn.style.display = 'none';
    }
  }

  function compressImageToSquareDataUrl(imgSource, size) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const srcW = imgSource.videoWidth || imgSource.naturalWidth || imgSource.width;
    const srcH = imgSource.videoHeight || imgSource.naturalHeight || imgSource.height;
    const side = Math.min(srcW, srcH);
    const sx = (srcW - side) / 2;
    const sy = (srcH - side) / 2;

    ctx.drawImage(imgSource, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.82);
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Tu navegador no permite acceso a la cámara. Sube una fotografía desde archivo.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false
      });
      ui.cameraStream = stream;
      const video = document.getElementById('camera-video');
      video.srcObject = stream;
      document.getElementById('camera-box').classList.add('open');
    } catch (_) {
      showToast('No se pudo activar la cámara. Verifica permisos o sube una foto desde tu PC.', 'error');
    }
  }

  function stopCamera() {
    if (ui.cameraStream) {
      ui.cameraStream.getTracks().forEach((t) => t.stop());
      ui.cameraStream = null;
    }
    const video = document.getElementById('camera-video');
    if (video) video.srcObject = null;
    const box = document.getElementById('camera-box');
    if (box) box.classList.remove('open');
  }

  function populateMemberPlanSelect(selectedPlanId) {
    const select = document.getElementById('member-plan');
    if (!select) return;
    const plans = getPlans();
    select.innerHTML = plans
      .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === selectedPlanId ? 'selected' : ''}>${escapeHtml(p.name)} · ${formatPlanDuration(p)} (${formatCurrency(p.price)})</option>`)
      .join('');
  }

  function updateMemberDebtAlert() {
    const alertEl = document.getElementById('member-debt-alert');
    const amountEl = document.getElementById('member-debt-alert-amount');
    if (!alertEl || !amountEl) return;

    const isEdit = Boolean(document.getElementById('member-id').value);
    const recordInitial = document.getElementById('member-record-initial-payment').checked;
    if (isEdit || !recordInitial) {
      alertEl.classList.remove('visible');
      return;
    }

    const planFee = Math.max(0, Number(document.getElementById('member-fee').value) || 0);
    const paidToday = Math.max(0, Number(document.getElementById('member-initial-paid').value) || 0);
    const debt = planFee - paidToday;

    if (debt > 0) {
      amountEl.textContent = `Adeudo: ${formatCurrency(debt)}`;
      alertEl.classList.add('visible');
    } else {
      alertEl.classList.remove('visible');
    }
  }

  function openMemberModal(memberId) {
    const isEdit = Boolean(memberId);
    const member = isEdit ? state.members.find((m) => m.id === memberId) : null;

    document.getElementById('modal-member-title').textContent = isEdit ? 'Editar cliente' : 'Registrar nuevo cliente';
    document.getElementById('modal-member-desc').textContent = isEdit
      ? 'Actualiza los datos personales, fotografía o fecha de vencimiento.'
      : 'Captura los datos del miembro y su fotografía para el control de acceso y pagos.';
    document.getElementById('btn-save-member').textContent = isEdit ? 'Guardar cambios' : 'Registrar cliente';

    const plans = getPlans();
    const defaultPlanId = (member && member.planId && plans.some((p) => p.id === member.planId))
      ? member.planId
      : 'mensualidad';
    const selectedPlan = plans.find((p) => p.id === defaultPlanId) || plans[0];
    populateMemberPlanSelect(defaultPlanId);

    document.getElementById('member-id').value = member ? member.id : '';
    document.getElementById('member-fullname').value = member ? member.fullName : '';
    document.getElementById('member-birthday').value = member ? (member.birthDate || '') : '';
    document.getElementById('member-age').value = member ? member.age : '';
    document.getElementById('member-phone').value = member ? (member.phone || '') : '';
    const defaultFee = member ? member.monthlyFee : selectedPlan.price;
    document.getElementById('member-fee').value = defaultFee;
    document.getElementById('member-expiration').value = member
      ? member.expirationDate
      : applyPlanDurationISO(todayISO(), selectedPlan);
    document.getElementById('member-notes').value = member ? (member.notes || '') : '';
    document.getElementById('member-photo-file').value = '';

    // Initial payment & balance fields
    const initPayWrap = document.getElementById('initial-payment-wrap');
    const initPaidWrap = document.getElementById('initial-paid-wrap');
    const initMethodWrap = document.getElementById('initial-method-wrap');
    const editBalWrap = document.getElementById('edit-balance-wrap');
    const initCheckbox = document.getElementById('member-record-initial-payment');

    initPayWrap.style.display = isEdit ? 'none' : 'flex';
    initCheckbox.checked = !isEdit;
    initPaidWrap.style.display = isEdit ? 'none' : 'flex';
    initMethodWrap.style.display = isEdit ? 'none' : 'flex';
    editBalWrap.style.display = isEdit ? 'flex' : 'none';

    document.getElementById('member-initial-paid').value = defaultFee;
    document.getElementById('member-pending-balance').value = member ? (Number(member.pendingBalance) || 0) : 0;

    updatePhotoPreview(member ? member.photo : '');
    updateMemberDebtAlert();
    openModal('modal-member');
    memberFormSnapshot = getMemberFormSnapshot();
    const modalBody = document.querySelector('#modal-member .modal-body');
    if (modalBody) modalBody.scrollTop = 0;
    setTimeout(() => document.getElementById('member-fullname').focus(), 60);
  }

  async function handleSaveMember(e) {
    e.preventDefault();
    if (!(await ensureExcelLinkedOrPrompt())) return;
    const id = document.getElementById('member-id').value;
    const fullName = document.getElementById('member-fullname').value.trim();
    const birthDate = document.getElementById('member-birthday').value || '';
    const age = parseInt(document.getElementById('member-age').value, 10);
    const phone = document.getElementById('member-phone').value.trim();
    const planId = document.getElementById('member-plan').value || 'mensualidad';
    const planObj = getPlans().find((p) => p.id === planId) || { id: 'mensualidad', name: 'Mensualidad', unit: 'months', duration: 1 };
    const monthlyFee = Math.max(0, Number(document.getElementById('member-fee').value) || 0);
    const expirationDate = document.getElementById('member-expiration').value;
    const notes = document.getElementById('member-notes').value.trim();

    if (!fullName || Number.isNaN(age) || !expirationDate) {
      showToast('Completa nombre completo, edad y fecha de vencimiento.', 'error');
      return;
    }

    let initialPaymentRecord = null;
    let savedMemberObj = null;

    if (id) {
      const existing = state.members.find((m) => m.id === id);
      if (existing) {
        existing.fullName = fullName;
        existing.birthDate = birthDate;
        existing.age = age;
        existing.phone = phone;
        existing.planId = planObj.id;
        existing.planName = planObj.name;
        existing.monthlyFee = monthlyFee;
        existing.expirationDate = expirationDate;
        existing.pendingBalance = Math.max(0, Number(document.getElementById('member-pending-balance').value) || 0);
        existing.notes = notes;
        existing.photo = ui.draftPhoto;
        savedMemberObj = existing;
      }
      showToast(`Cliente actualizado: ${fullName}`);
    } else {
      const recordInitial = document.getElementById('member-record-initial-payment').checked;
      const initialPaid = recordInitial
        ? Math.max(0, Number(document.getElementById('member-initial-paid').value) || 0)
        : 0;
      const initialPending = recordInitial ? Math.max(0, monthlyFee - initialPaid) : 0;

      const newMember = {
        id: generateId('CLI'),
        fullName,
        birthDate,
        age,
        phone,
        planId: planObj.id,
        planName: planObj.name,
        photo: ui.draftPhoto,
        joinDate: todayISO(),
        expirationDate,
        monthlyFee,
        pendingBalance: initialPending,
        notes
      };
      state.members.unshift(newMember);
      savedMemberObj = newMember;

      if (recordInitial && initialPaid > 0) {
        const method = document.getElementById('member-initial-method').value || 'Efectivo';
        const planLabel = `${planObj.name} (${formatPlanDuration(planObj)})`;
        initialPaymentRecord = {
          id: generateId('PAG'),
          memberId: newMember.id,
          memberName: newMember.fullName,
          date: todayISO(),
          amount: initialPaid,
          totalCharge: monthlyFee,
          balanceAfter: initialPending,
          months: planObj.unit === 'months' ? planObj.duration : 0,
          method,
          concept: initialPending > 0 ? `Abono · ${planLabel}` : `Inscripción · ${planLabel}`,
          newExpirationDate: expirationDate,
          notes: initialPending > 0 ? `Queda saldo pendiente de ${formatCurrency(initialPending)}` : ''
        };
        state.payments.push(initialPaymentRecord);
      }
      showToast(
        initialPending > 0
          ? `Cliente registrado: ${fullName} · Saldo pendiente: ${formatCurrency(initialPending)}`
          : `Cliente registrado: ${fullName} (${planObj.name})`
      );
    }

    closeModal('modal-member', true);
    if (savedMemberObj && initialPaymentRecord) {
      await persistState({ type: 'member-and-payment', member: savedMemberObj, payment: initialPaymentRecord });
    } else if (savedMemberObj) {
      await persistState({ type: 'member', data: savedMemberObj });
    }
    renderAll();
    if (initialPaymentRecord) {
      openReceiptModal(initialPaymentRecord);
    }
  }

  async function handleDeleteMember(memberId) {
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return;
    const ok = global.confirm(
      `¿Eliminar a "${member.fullName}" del listado de clientes?\n\nNota: Sus pagos históricos en Ingresos Mensuales se conservarán para no alterar tus reportes.`
    );
    if (!ok) return;
    state.members = state.members.filter((m) => m.id !== memberId);
    await persistState({ type: 'delete-member', id: memberId });
    renderAll();
    showToast(`Cliente eliminado: ${member.fullName}`);
  }

  // --------------------------------------------------------------------------
  // Payment / Flexible Plans / Abono / Liquidar Saldo Modal
  // --------------------------------------------------------------------------
  function getSelectedPayPlan(member) {
    const val = document.getElementById('pay-plan').value;
    if (val === '__custom__' && member) {
      return {
        id: '__custom__',
        name: member.planName || 'Tarifa del cliente',
        unit: 'months',
        duration: 1,
        price: Number(member.monthlyFee) || state.settings.defaultMonthlyFee || 650
      };
    }
    const plans = getPlans();
    return plans.find((p) => p.id === val) || plans.find((p) => p.id === 'mensualidad') || plans[0];
  }

  function computeNextExpirationForPlan(member, payDateISO, plan) {
    const remaining = daysRemaining(member.expirationDate);
    // If still active/not expired yet, extend from current expirationDate so member keeps remaining days
    const anchor = remaining >= 0 ? member.expirationDate : payDateISO;
    return applyPlanDurationISO(anchor, plan);
  }

  function populatePayPlanSelect(member) {
    const select = document.getElementById('pay-plan');
    if (!select) return;
    const plans = getPlans();
    const memberFee = Number(member.monthlyFee) || 0;
    const matchingPlan = member.planId
      ? plans.find((p) => p.id === member.planId)
      : plans.find((p) => p.unit === 'months' && p.duration === 1 && p.price === memberFee);

    const hasCustomFee = memberFee > 0 && (!matchingPlan || matchingPlan.price !== memberFee);
    let html = '';
    if (hasCustomFee) {
      html += `<option value="__custom__">Tarifa actual del cliente · 1 mes (${formatCurrency(memberFee)})</option>`;
    }
    html += plans
      .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} · ${formatPlanDuration(p)} (${formatCurrency(p.price)})</option>`)
      .join('');
    select.innerHTML = html;

    if (hasCustomFee) {
      select.value = '__custom__';
    } else if (matchingPlan) {
      select.value = matchingPlan.id;
    } else {
      select.value = 'mensualidad';
    }
  }

  function setPaymentMode(mode) {
    const memberId = document.getElementById('pay-member-id').value;
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return;

    const currentBalance = Math.max(0, Number(member.pendingBalance) || 0);
    const effectiveMode = mode === 'balance' && currentBalance > 0 ? 'balance' : 'renewal';
    document.getElementById('pay-mode').value = effectiveMode;

    document.querySelectorAll('#pay-mode-tabs .pay-mode-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.payMode === effectiveMode);
    });

    const isBalance = effectiveMode === 'balance';
    document.getElementById('pay-plan-field').style.display = isBalance ? 'none' : 'flex';
    document.getElementById('pay-total-charge-field').style.display = isBalance ? 'none' : 'flex';
    document.getElementById('pay-amount-label').textContent = isBalance ? 'Monto del abono / liquidación' : 'Monto que paga hoy';
    document.getElementById('pay-amount-hint').textContent = isBalance
      ? `Adeudo actual: ${formatCurrency(currentBalance)}. Puedes liquidarlo todo o abonar una parte.`
      : 'Si paga menos del costo total, el resto se guarda como saldo pendiente.';
    document.getElementById('btn-confirm-payment').textContent = isBalance ? 'Registrar abono' : 'Confirmar pago';

    if (isBalance) {
      document.getElementById('pay-amount').value = currentBalance;
    } else {
      const plan = getSelectedPayPlan(member);
      document.getElementById('pay-total-charge').value = plan.price;
      document.getElementById('pay-amount').value = plan.price;
    }

    updatePaymentPreview();
  }

  function updatePaymentPreview() {
    const memberId = document.getElementById('pay-member-id').value;
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return;

    const mode = document.getElementById('pay-mode').value || 'renewal';
    const currentBalance = Math.max(0, Number(member.pendingBalance) || 0);
    const paidNow = Math.max(0, Number(document.getElementById('pay-amount').value) || 0);
    const previewBox = document.getElementById('pay-renewal-preview');
    const balBox = document.getElementById('pay-balance-preview');

    if (mode === 'balance') {
      const remainingBal = Math.max(0, currentBalance - paidNow);
      document.getElementById('pay-preview-label').textContent = remainingBal === 0
        ? 'Estado del saldo:'
        : 'Saldo pendiente restante:';
      document.getElementById('pay-new-exp-text').textContent = remainingBal === 0
        ? '$0 · Saldo liquidado por completo'
        : `${formatCurrency(remainingBal)} por cobrar`;
      previewBox.classList.toggle('warn', remainingBal > 0);
      balBox.style.display = 'none';
    } else {
      const plan = getSelectedPayPlan(member);
      const payDate = document.getElementById('pay-date').value || todayISO();
      const totalCharge = Math.max(0, Number(document.getElementById('pay-total-charge').value) || 0);
      const nextExp = computeNextExpirationForPlan(member, payDate, plan);
      const nextDays = daysRemaining(nextExp);

      document.getElementById('pay-preview-label').textContent = `Nuevo vencimiento (${formatPlanDuration(plan)}):`;
      document.getElementById('pay-new-exp-text').textContent = `${formatDateHuman(nextExp)} (${nextDays} días restantes)`;
      previewBox.classList.remove('warn');

      const resultingBalance = Math.max(0, currentBalance + (totalCharge - paidNow));
      if (resultingBalance > 0) {
        balBox.style.display = 'flex';
        const diff = totalCharge - paidNow;
        document.getElementById('pay-balance-preview-label').textContent =
          diff > 0
            ? `Abono parcial (faltan ${formatCurrency(diff)}) · Saldo total:`
            : 'Saldo pendiente acumulado:';
        document.getElementById('pay-balance-preview-val').textContent = formatCurrency(resultingBalance);
      } else {
        balBox.style.display = 'none';
      }
    }
  }

  function openPaymentModal(memberId, initialMode) {
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return;
    const status = getMemberStatus(member);
    const currentBalance = Math.max(0, Number(member.pendingBalance) || 0);

    document.getElementById('pay-member-id').value = member.id;
    populatePayPlanSelect(member);
    document.getElementById('pay-date').value = todayISO();
    document.getElementById('pay-method').value = 'Efectivo';
    document.getElementById('pay-notes').value = '';

    document.getElementById('pay-member-summary').innerHTML = `
      ${renderAvatarHtml(member, 'avatar-sm')}
      <div style="flex:1;min-width:0;">
        <div style="font-weight:700;font-family:var(--font-display);">${escapeHtml(member.fullName)}</div>
        <div style="font-size:0.8rem;color:var(--ink-secondary);">
          Vence: ${formatDateHuman(member.expirationDate)} · ${escapeHtml(status.label)}
          ${currentBalance > 0 ? ` · <strong style="color:var(--status-danger);">Debe ${formatCurrency(currentBalance)}</strong>` : ''}
        </div>
      </div>
      <span class="badge ${status.badgeClass}">${status.key === 'active' ? 'Activo' : status.key === 'expiring' ? 'Por vencer' : 'Vencido'}</span>
    `;

    const modeTabs = document.getElementById('pay-mode-tabs');
    modeTabs.style.display = currentBalance > 0 ? 'grid' : 'none';
    setPaymentMode(initialMode === 'balance' && currentBalance > 0 ? 'balance' : 'renewal');
    openModal('modal-payment');
  }

  async function handleConfirmPayment(e) {
    e.preventDefault();
    if (!(await ensureExcelLinkedOrPrompt())) return;
    const memberId = document.getElementById('pay-member-id').value;
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return;

    const mode = document.getElementById('pay-mode').value || 'renewal';
    const currentBalance = Math.max(0, Number(member.pendingBalance) || 0);
    const amount = Math.max(0, Number(document.getElementById('pay-amount').value) || 0);
    const payDate = document.getElementById('pay-date').value || todayISO();
    const method = document.getElementById('pay-method').value || 'Efectivo';
    const notes = document.getElementById('pay-notes').value.trim();

    if (mode === 'balance') {
      if (amount <= 0) {
        showToast('Ingresa un monto mayor a $0 para registrar el abono.', 'error');
        return;
      }
      const nextBalance = Math.max(0, currentBalance - amount);
      member.pendingBalance = nextBalance;

      const paymentRecord = {
        id: generateId('PAG'),
        memberId: member.id,
        memberName: member.fullName,
        date: payDate,
        amount,
        balanceAfter: nextBalance,
        months: 0,
        method,
        concept: nextBalance === 0 ? 'Liquidación de saldo' : 'Abono a saldo',
        newExpirationDate: member.expirationDate,
        notes
      };
      state.payments.push(paymentRecord);

      closeModal('modal-payment');
      await persistState({ type: 'member-and-payment', member, payment: paymentRecord });
      renderAll();
      showToast(
        nextBalance === 0
          ? `Saldo liquidado (${formatCurrency(amount)}) · ${member.fullName} está al corriente`
          : `Abono de ${formatCurrency(amount)} registrado · Restan ${formatCurrency(nextBalance)}`
      );
      openReceiptModal(paymentRecord);
      return;
    }

    // Renewal / flexible plan payment (full or partial)
    const plan = getSelectedPayPlan(member);
    const totalCharge = Math.max(0, Number(document.getElementById('pay-total-charge').value) || 0);
    const newExp = computeNextExpirationForPlan(member, payDate, plan);
    const nextBalance = Math.max(0, currentBalance + (totalCharge - amount));

    member.expirationDate = newExp;
    member.pendingBalance = nextBalance;
    if (plan.id !== '__custom__') {
      member.planId = plan.id;
      member.planName = plan.name;
      if (plan.unit === 'months' && plan.duration === 1) {
        member.monthlyFee = totalCharge;
      }
    }

    const isPartial = amount < totalCharge;
    const planConcept = `${plan.name} (${formatPlanDuration(plan)})`;
    const paymentRecord = {
      id: generateId('PAG'),
      memberId: member.id,
      memberName: member.fullName,
      date: payDate,
      amount,
      totalCharge,
      balanceAfter: nextBalance,
      months: plan.unit === 'months' ? plan.duration : 0,
      planId: plan.id,
      method,
      concept: isPartial ? `Abono · ${planConcept}` : planConcept,
      newExpirationDate: newExp,
      notes
    };
    state.payments.push(paymentRecord);

    closeModal('modal-payment');
    await persistState({ type: 'member-and-payment', member, payment: paymentRecord });

    // Animate row removal if paying from the Avisos tab
    const alertRow = document.querySelector(`.alert-row[data-alert-member-id="${CSS.escape(member.id)}"]`);
    const nowRemovedFromAlerts = daysRemaining(newExp) > getAlertThreshold();
    if (alertRow && nowRemovedFromAlerts && ui.activeView === 'avisos') {
      alertRow.classList.add('exiting');
      setTimeout(() => {
        renderAll();
      }, 270);
    } else {
      renderAll();
    }

    showToast(
      nextBalance > 0
        ? `Abono de ${formatCurrency(amount)} (${plan.name}) · Saldo: ${formatCurrency(nextBalance)}`
        : `Pago de ${formatCurrency(amount)} (${plan.name}) · Vigente hasta ${formatDateHuman(newExp)}`
    );
    openReceiptModal(paymentRecord);
  }

  // --------------------------------------------------------------------------
  // Payment Receipt Modal (Print / PDF / PNG Image / Copy WhatsApp Text)
  // --------------------------------------------------------------------------
  let activeReceiptPayment = null;

  function resolveReceiptBalance(payment) {
    if (payment && payment.balanceAfter !== undefined && payment.balanceAfter !== null) {
      return Math.max(0, Number(payment.balanceAfter) || 0);
    }
    const member = payment ? state.members.find((m) => m.id === payment.memberId) : null;
    return member ? Math.max(0, Number(member.pendingBalance) || 0) : 0;
  }

  function openReceiptModal(paymentOrId) {
    const payment = typeof paymentOrId === 'string'
      ? state.payments.find((p) => p.id === paymentOrId)
      : paymentOrId;
    if (!payment) return;

    activeReceiptPayment = payment;
    const gymName = (state.settings && state.settings.gymName) || 'Gym Fernando';
    const gymLogo = (state.settings && state.settings.gymLogo) || '';
    const bal = resolveReceiptBalance(payment);

    document.getElementById('receipt-sheet').innerHTML = `
      <div class="receipt-top">
        <div class="receipt-brand">
          <div class="receipt-logo ${gymLogo ? 'has-logo' : ''}">
            ${gymLogo
              ? `<img src="${gymLogo}" alt="Logo de ${escapeHtml(gymName)}" />`
              : DEFAULT_BRAND_SVG}
          </div>
          <div>
            <div class="receipt-gym-name">${escapeHtml(gymName)}</div>
            <div class="receipt-doc-label">Comprobante de pago</div>
          </div>
        </div>
        <div class="receipt-folio">
          <strong>Folio ${escapeHtml(payment.id)}</strong>
          <span>${formatDateHuman(payment.date)}</span>
        </div>
      </div>

      <div class="receipt-rows">
        <div class="receipt-row">
          <span>Cliente</span>
          <strong>${escapeHtml(payment.memberName)}</strong>
        </div>
        <div class="receipt-row">
          <span>Concepto</span>
          <strong>${escapeHtml(payment.concept || 'Mensualidad')}</strong>
        </div>
        <div class="receipt-row">
          <span>Método de pago</span>
          <strong>${escapeHtml(payment.method || 'Efectivo')}</strong>
        </div>
        ${payment.newExpirationDate ? `
          <div class="receipt-row">
            <span>Vigencia hasta</span>
            <strong class="tabular">${formatDateHuman(payment.newExpirationDate)}</strong>
          </div>
        ` : ''}
        ${payment.notes ? `
          <div class="receipt-row">
            <span>Nota</span>
            <strong>${escapeHtml(payment.notes)}</strong>
          </div>
        ` : ''}
      </div>

      <div class="receipt-totals">
        <div class="receipt-paid-row">
          <span>Monto pagado</span>
          <strong>${formatCurrency(payment.amount)}</strong>
        </div>
        <div class="receipt-balance-row">
          <span>Saldo pendiente</span>
          <strong style="color:${bal > 0 ? 'var(--status-danger)' : 'var(--status-ok)'};">
            ${bal > 0 ? `${formatCurrency(bal)} por cobrar` : '$0 · Al corriente'}
          </strong>
        </div>
      </div>

      <div class="receipt-footer-note">
        ¡Gracias por entrenar en ${escapeHtml(gymName)}! · Conserva este comprobante.
      </div>
    `;

    openModal('modal-receipt');
  }

  function findMemberForPayment(payment) {
    if (!payment) return null;
    if (payment.memberId) {
      const byId = state.members.find((m) => m.id === payment.memberId);
      if (byId) return byId;
    }
    if (payment.memberName) {
      const lower = String(payment.memberName).trim().toLowerCase();
      return state.members.find((m) => String(m.fullName || '').trim().toLowerCase() === lower) || null;
    }
    return null;
  }

  function buildReceiptPlainText(payment) {
    const gymName = (state.settings && state.settings.gymName) || 'Gym Fernando';
    const bal = resolveReceiptBalance(payment);
    const lines = [
      `✅ *Confirmación de Pago — ${gymName}*`,
      `Folio: ${payment.id}`,
      `Fecha: ${formatDateHuman(payment.date)}`,
      `Cliente: ${payment.memberName}`,
      `Concepto: ${payment.concept || 'Mensualidad'}`,
      `Método: ${payment.method || 'Efectivo'}`,
      `Monto pagado: *${formatCurrency(payment.amount)}*`,
      `Saldo pendiente: ${bal > 0 ? formatCurrency(bal) : '$0 (Al corriente)'}`
    ];
    if (payment.newExpirationDate) {
      lines.push(`Vigencia hasta: *${formatDateHuman(payment.newExpirationDate)}*`);
    }
    if (payment.notes) {
      lines.push(`Nota: ${payment.notes}`);
    }
    lines.push('', `¡Gracias por tu pago y por entrenar en ${gymName}! 💪`);
    return lines.join('\n');
  }

  function sendReceiptByWhatsapp(payment) {
    if (!payment) return;
    const text = buildReceiptPlainText(payment);
    const member = findMemberForPayment(payment);
    const phone = normalizeWhatsappPhone(member ? member.phone : '');

    if (!phone) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
      showToast(
        `${payment.memberName || 'Este cliente'} no tiene teléfono registrado. Copiamos el comprobante para que puedas pegarlo en WhatsApp.`,
        'error'
      );
      return;
    }

    const url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
    global.open(url, '_blank', 'noopener,noreferrer');
    showToast(`WhatsApp abierto con la confirmación de pago para ${payment.memberName} · Solo presiona Enviar.`);
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  async function downloadReceiptAsPng(payment) {
    if (!payment) return;
    const gymName = (state.settings && state.settings.gymName) || 'Gym Fernando';
    const gymLogo = (state.settings && state.settings.gymLogo) || '';
    const bal = resolveReceiptBalance(payment);

    const W = 720;
    const rows = [
      ['Cliente', payment.memberName || '—'],
      ['Concepto', payment.concept || 'Mensualidad'],
      ['Método de pago', payment.method || 'Efectivo']
    ];
    if (payment.newExpirationDate) rows.push(['Vigencia hasta', formatDateHuman(payment.newExpirationDate)]);
    if (payment.notes) rows.push(['Nota', payment.notes]);

    const H = 490 + rows.length * 46;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Outer light-blue frame & crisp white card
    ctx.fillStyle = '#E6F1FC';
    ctx.fillRect(0, 0, W, H);
    drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#CFE0F2';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header band (dark navy accent strip at top of card)
    ctx.save();
    drawRoundedRect(ctx, 28, 28, W - 56, 128, 20);
    ctx.clip();
    ctx.fillStyle = '#0D2240';
    ctx.fillRect(28, 28, W - 56, 128);
    ctx.restore();

    // Logo box
    drawRoundedRect(ctx, 56, 56, 72, 72, 14);
    ctx.fillStyle = gymLogo ? '#FFFFFF' : '#1D63DC';
    ctx.fill();

    if (gymLogo) {
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const pad = 6;
          const box = 72 - pad * 2;
          const sc = Math.min(box / img.naturalWidth, box / img.naturalHeight);
          const dw = img.naturalWidth * sc;
          const dh = img.naturalHeight * sc;
          ctx.drawImage(img, 56 + pad + (box - dw) / 2, 56 + pad + (box - dh) / 2, dw, dh);
          resolve();
        };
        img.onerror = resolve;
        img.src = gymLogo;
      });
    } else {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(76, 80); ctx.lineTo(76, 104);
      ctx.moveTo(108, 80); ctx.lineTo(108, 104);
      ctx.moveTo(76, 92); ctx.lineTo(108, 92);
      ctx.stroke();
    }

    // Gym name & folio
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 28px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(gymName, 146, 62);
    ctx.fillStyle = '#93ACC9';
    ctx.font = '500 17px Inter, sans-serif';
    ctx.fillText('Comprobante de pago', 146, 98);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText(`Folio ${payment.id}`, W - 56, 68);
    ctx.fillStyle = '#93ACC9';
    ctx.font = '500 16px Inter, sans-serif';
    ctx.fillText(formatDateHuman(payment.date), W - 56, 96);

    // Detail rows
    let y = 192;
    rows.forEach(([label, value]) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#475A75';
      ctx.font = '500 19px Inter, sans-serif';
      ctx.fillText(label, 58, y);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F1E36';
      ctx.font = '600 19px Inter, sans-serif';
      const clipped = String(value).length > 34 ? String(value).slice(0, 33) + '…' : String(value);
      ctx.fillText(clipped, W - 58, y);

      y += 46;
    });

    // Totals box
    y += 10;
    drawRoundedRect(ctx, 56, y, W - 112, 136, 14);
    ctx.fillStyle = '#F4F8FD';
    ctx.fill();
    ctx.strokeStyle = '#CFE0F2';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#475A75';
    ctx.font = '600 20px Inter, sans-serif';
    ctx.fillText('Monto pagado', 80, y + 28);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#137850';
    ctx.font = '800 34px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText(formatCurrency(payment.amount), W - 80, y + 20);

    ctx.strokeStyle = '#CFE0F2';
    ctx.beginPath();
    ctx.moveTo(80, y + 78);
    ctx.lineTo(W - 80, y + 78);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#475A75';
    ctx.font = '500 18px Inter, sans-serif';
    ctx.fillText('Saldo pendiente', 80, y + 95);

    ctx.textAlign = 'right';
    ctx.fillStyle = bal > 0 ? '#C52B2B' : '#137850';
    ctx.font = '700 19px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText(bal > 0 ? `${formatCurrency(bal)} por cobrar` : '$0 · Al corriente', W - 80, y + 94);

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6C809C';
    ctx.font = '500 16px Inter, sans-serif';
    ctx.fillText(`¡Gracias por entrenar en ${gymName}! · Conserva este comprobante.`, W / 2, H - 64);

    canvas.toBlob((blob) => {
      if (!blob) return;
      triggerBlobDownload(blob, `Recibo_${payment.id}_${payment.date || todayISO()}.png`);
      showToast(`Comprobante descargado: Recibo_${payment.id}.png`);
    }, 'image/png');
  }

  // --------------------------------------------------------------------------
  // Member Detail Modal
  // --------------------------------------------------------------------------
  function openDetailModal(memberId) {
    const member = state.members.find((m) => m.id === memberId);
    if (!member) return;
    const status = getMemberStatus(member);
    const balance = Math.max(0, Number(member.pendingBalance) || 0);
    const history = state.payments
      .filter((p) => p.memberId === member.id)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const totalPaid = history.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    document.getElementById('modal-detail-body').innerHTML = `
      <div class="detail-hero">
        ${renderAvatarHtml(member, 'avatar-lg')}
        <div style="min-width:0;flex:1;">
          <h3 style="font-size:1.25rem;margin-bottom:4px;">${escapeHtml(member.fullName)}</h3>
          <div style="font-size:0.86rem;color:var(--ink-secondary);margin-bottom:8px;">
            ${escapeHtml(member.age)} años ${member.birthDate ? `· Cumpleaños: ${escapeHtml(formatBirthdayDayMonth(member.birthDate))}` : ''} ${member.phone ? `· Tel. ${escapeHtml(member.phone)}` : ''} · ID ${escapeHtml(member.id)}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <span class="badge ${status.badgeClass}">${escapeHtml(status.label)}</span>
            ${balance > 0 ? `<span class="badge badge-danger">Saldo pendiente: ${formatCurrency(balance)}</span>` : '<span class="badge badge-ok">Sin adeudo</span>'}
          </div>
        </div>
      </div>

      <div class="detail-info-grid">
        <div class="detail-kv">
          <span>Vencimiento actual</span>
          <strong class="tabular">${formatDateHuman(member.expirationDate)}</strong>
        </div>
        <div class="detail-kv">
          <span>Saldo pendiente</span>
          <strong class="tabular" style="color:${balance > 0 ? 'var(--status-danger)' : 'var(--status-ok)'};">${formatCurrency(balance)}</strong>
        </div>
        <div class="detail-kv">
          <span>Total pagado histórico</span>
          <strong class="tabular">${formatCurrency(totalPaid)} (${history.length})</strong>
        </div>
      </div>

      ${member.notes ? `<p style="font-size:0.86rem;color:var(--ink-secondary);margin-bottom:18px;padding:10px 13px;background:var(--bg-surface-subtle);border-radius:8px;border:1px solid var(--border-subtle);"><strong>Notas:</strong> ${escapeHtml(member.notes)}</p>` : ''}

      <h4 style="font-size:0.9rem;margin-bottom:10px;">Historial de pagos y abonos</h4>
      <div class="panel">
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Concepto</th>
                <th>Método</th>
                <th class="num">Monto</th>
                <th class="num">Recibo</th>
              </tr>
            </thead>
            <tbody>
              ${history.length === 0
                ? '<tr><td colspan="5" style="text-align:center;color:var(--ink-muted);padding:20px;">Sin pagos registrados aún.</td></tr>'
                : history.map((p) => `
                  <tr>
                    <td class="tabular">${formatDateHuman(p.date)}</td>
                    <td>${escapeHtml(p.concept || 'Mensualidad')}</td>
                    <td>${escapeHtml(p.method || 'Efectivo')}</td>
                    <td class="num" style="font-weight:700;color:var(--status-ok);">${formatCurrency(p.amount)}</td>
                    <td class="num">
                      <button type="button" class="btn btn-ghost btn-sm" data-open-receipt="${escapeHtml(p.id)}">Ver</button>
                    </td>
                  </tr>
                `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('modal-detail-footer').innerHTML = `
      <button type="button" class="btn btn-secondary" data-close-modal="modal-detail">Cerrar</button>
      <button type="button" class="btn btn-secondary" id="detail-btn-edit">Editar datos</button>
      ${balance > 0 ? '<button type="button" class="btn btn-warn" id="detail-btn-balance">Abonar saldo</button>' : ''}
      <button type="button" class="btn btn-success" id="detail-btn-pay">Registrar pago</button>
    `;

    document.getElementById('detail-btn-edit').onclick = async () => {
      closeModal('modal-detail');
      if (await ensureExcelLinkedOrPrompt(() => openMemberModal(member.id))) {
        openMemberModal(member.id);
      }
    };
    const balBtn = document.getElementById('detail-btn-balance');
    if (balBtn) {
      balBtn.onclick = async () => {
        closeModal('modal-detail');
        if (await ensureExcelLinkedOrPrompt(() => openPaymentModal(member.id, 'balance'))) {
          openPaymentModal(member.id, 'balance');
        }
      };
    }
    document.getElementById('detail-btn-pay').onclick = async () => {
      closeModal('modal-detail');
      if (await ensureExcelLinkedOrPrompt(() => openPaymentModal(member.id, 'renewal'))) {
        openPaymentModal(member.id, 'renewal');
      }
    };

    openModal('modal-detail');
  }

  // --------------------------------------------------------------------------
  // Export, Backup, Restore & Local/Drive File Sync
  // --------------------------------------------------------------------------
  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 300);
  }

  function safeGymFilenamePrefix() {
    const name = (state.settings && state.settings.gymName) || 'Gym_Fernando';
    return name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Gym_Fernando';
  }

  function downloadExcelWorkbook() {
    const blob = GymApp.XLSX.buildGymWorkbookBlob(state, { daysRemaining });
    const filename = `${safeGymFilenamePrefix()}_${todayISO()}.xlsx`;
    triggerBlobDownload(blob, filename);
    showToast(`Excel descargado: ${filename}`);
  }

  function downloadFullJsonBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'GymFernandoCloud',
      ...state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const filename = `${safeGymFilenamePrefix()}_Respaldo_Completo_${todayISO()}.json`;
    triggerBlobDownload(blob, filename);
    showToast(`Respaldo completo descargado: ${filename}`);
  }

  function refreshBackupModalState() {
    const status = GymApp.Cloud.getStatus();
    const desc = document.getElementById('cloud-account-desc');
    const signoutBtn = document.getElementById('btn-cloud-signout');
    const configBtn = document.getElementById('btn-change-firebase-config');
    if (!desc) return;

    if (status.isReady) {
      desc.innerHTML = `Conectado a <strong>${escapeHtml(status.projectId)}</strong> como <strong>${escapeHtml(status.userEmail)}</strong>. Todos tus cambios se sincronizan en tiempo real entre dispositivos.`;
      if (signoutBtn) signoutBtn.style.display = 'inline-flex';
      if (configBtn) configBtn.style.display = status.hardcoded ? 'none' : 'inline-flex';
    } else if (status.configured) {
      desc.innerHTML = `Proyecto configurado: <strong>${escapeHtml(status.projectId)}</strong>. Inicia sesión para sincronizar tus datos.`;
      if (signoutBtn) signoutBtn.style.display = 'none';
      if (configBtn) configBtn.style.display = status.hardcoded ? 'none' : 'inline-flex';
    } else {
      desc.innerHTML = 'Firebase aún no está configurado. Haz clic en <strong>Configurar Firebase</strong> para pegar las credenciales de tu proyecto.';
      if (signoutBtn) signoutBtn.style.display = 'none';
      if (configBtn) configBtn.style.display = 'inline-flex';
    }
  }

  async function handleImportExcelToCloud(file) {
    if (!file) return;
    if (!(await ensureExcelLinkedOrPrompt())) return;
    try {
      const parsed = await GymApp.XLSX.parseGymWorkbookFile(file);
      if (!parsed || (parsed.members.length === 0 && parsed.payments.length === 0)) {
        throw new Error('No se encontraron clientes ni pagos en ese archivo Excel.');
      }
      const ok = global.confirm(
        `¿Importar este Excel a tu nube de Firebase?\n\nContiene ${parsed.members.length} clientes y ${parsed.payments.length} pagos.\nEsto reemplazará los clientes y pagos actuales en Firebase.`
      );
      if (!ok) return;

      state.members = parsed.members;
      state.payments = parsed.payments;
      state.isDemo = false;

      await persistState({ type: 'replace-all' });
      closeModal('modal-backup');
      renderAll();
      showToast(`Importado a Firebase: ${state.members.length} clientes y ${state.payments.length} pagos.`);
    } catch (err) {
      showToast((err && err.message) || 'No se pudo leer el archivo Excel.', 'error');
    }
  }

  async function handleRestoreJson(file) {
    if (!file) return;
    if (!(await ensureExcelLinkedOrPrompt())) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed.members) || !Array.isArray(parsed.payments)) {
        throw new Error('El archivo no tiene el formato de respaldo válido.');
      }
      const ok = global.confirm(
        `¿Restaurar este respaldo?\n\nContiene ${parsed.members.length} clientes y ${parsed.payments.length} pagos.\nEsto reemplazará los datos actuales en tu navegador.`
      );
      if (!ok) return;

      state = {
        version: 1,
        isDemo: false,
        settings: {
          gymName: (parsed.settings && parsed.settings.gymName) || 'Gym Fernando',
          gymLogo: (parsed.settings && parsed.settings.gymLogo) || '',
          defaultMonthlyFee: Number(parsed.settings && parsed.settings.defaultMonthlyFee) || 650,
          alertDays: Number(parsed.settings && parsed.settings.alertDays) || 7,
          currencySymbol: (parsed.settings && parsed.settings.currencySymbol) || '$',
          plans: Array.isArray(parsed.settings && parsed.settings.plans) ? parsed.settings.plans : undefined
        },
        members: parsed.members,
        payments: parsed.payments
      };

      await persistState();
      closeModal('modal-backup');
      renderAll();
      showToast(`Respaldo restaurado: ${state.members.length} clientes y ${state.payments.length} pagos.`);
    } catch (err) {
      showToast(err.message || 'Error al leer el archivo de respaldo.', 'error');
    }
  }

  // --------------------------------------------------------------------------
  // Settings Modal
  // --------------------------------------------------------------------------
  function compressLogoToDataUrl(imgSource, maxDim) {
    const srcW = imgSource.naturalWidth || imgSource.width || 1;
    const srcH = imgSource.naturalHeight || imgSource.height || 1;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imgSource, 0, 0, w, h);
    // Use PNG so transparent gym logos stay crisp with zero background box
    return canvas.toDataURL('image/png');
  }

  function updateSettingsLogoPreview(dataUrl) {
    ui.draftGymLogo = dataUrl || '';
    const box = document.getElementById('settings-logo-preview');
    const removeBtn = document.getElementById('btn-remove-gym-logo');
    if (!box) return;
    if (ui.draftGymLogo) {
      box.style.background = '#FFFFFF';
      box.style.padding = '4px';
      box.innerHTML = `<img src="${ui.draftGymLogo}" alt="Vista previa del logo" style="width:100%;height:100%;object-fit:contain;" />`;
      if (removeBtn) removeBtn.style.display = 'inline-flex';
    } else {
      box.style.background = 'var(--accent)';
      box.style.color = '#FFFFFF';
      box.style.padding = '0';
      box.innerHTML = DEFAULT_BRAND_SVG;
      if (removeBtn) removeBtn.style.display = 'none';
    }
  }

  function openSettingsModal() {
    document.getElementById('set-gym-name').value = state.settings.gymName || 'Gym Fernando';
    document.getElementById('set-default-fee').value = state.settings.defaultMonthlyFee || 650;
    document.getElementById('set-alert-days').value = state.settings.alertDays || 7;
    document.getElementById('set-currency').value = state.settings.currencySymbol || '$';
    const waInput = document.getElementById('set-whatsapp-country');
    if (waInput) waInput.value = state.settings.whatsappCountryCode || '52';
    const fileInput = document.getElementById('set-gym-logo-file');
    if (fileInput) fileInput.value = '';
    updateSettingsLogoPreview(state.settings.gymLogo || '');

    const plansGrid = document.getElementById('settings-plans-grid');
    if (plansGrid) {
      const plans = getPlans();
      plansGrid.innerHTML = plans.map((p) => `
        <div class="plan-price-item">
          <div class="plan-price-meta">
            <strong>${escapeHtml(p.name)}</strong>
            <span>${escapeHtml(formatPlanDuration(p))}</span>
          </div>
          <input type="number" min="0" step="1" data-plan-price="${escapeHtml(p.id)}" value="${Number(p.price) || 0}" aria-label="Precio ${escapeHtml(p.name)}" />
        </div>
      `).join('');
    }

    openModal('modal-settings');
  }

  async function handleSaveSettings(e) {
    e.preventDefault();
    state.settings.gymName = document.getElementById('set-gym-name').value.trim() || 'Gym Fernando';
    state.settings.gymLogo = ui.draftGymLogo || '';
    const defaultFeeInput = Math.max(0, Number(document.getElementById('set-default-fee').value) || 0);
    state.settings.defaultMonthlyFee = defaultFeeInput;
    state.settings.alertDays = Math.max(1, Math.min(30, parseInt(document.getElementById('set-alert-days').value, 10) || 7));
    state.settings.currencySymbol = document.getElementById('set-currency').value.trim() || '$';
    const waInput = document.getElementById('set-whatsapp-country');
    state.settings.whatsappCountryCode = ((waInput && waInput.value) || '52').replace(/\D/g, '') || '52';

    const updatedPlans = getPlans().map((p) => {
      const inp = document.querySelector(`[data-plan-price="${CSS.escape(p.id)}"]`);
      const nextPrice = inp ? Math.max(0, Number(inp.value) || 0) : p.price;
      return { ...p, price: nextPrice };
    });
    const monthlyPlan = updatedPlans.find((p) => p.id === 'mensualidad');
    if (monthlyPlan && monthlyPlan.price > 0) {
      state.settings.defaultMonthlyFee = monthlyPlan.price;
    }
    state.settings.plans = updatedPlans;

    closeModal('modal-settings');
    await persistState({ type: 'settings', data: state.settings });
    renderAll();
    showToast('Ajustes y precios de planes guardados en Firebase.');
  }

  // --------------------------------------------------------------------------
  // Event Binding
  // --------------------------------------------------------------------------
  function bindEvents() {
    // Sidebar view navigation
    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Mobile menu
    document.getElementById('btn-mobile-menu').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebar-overlay').classList.toggle('open');
    });
    document.getElementById('sidebar-overlay').addEventListener('click', closeMobileSidebar);

    // Topbar & Sidebar actions (require active Firebase session)
    document.getElementById('btn-new-member').addEventListener('click', async () => {
      if (await ensureExcelLinkedOrPrompt()) openMemberModal(null);
    });
    document.getElementById('btn-empty-add-member').addEventListener('click', async () => {
      if (await ensureExcelLinkedOrPrompt()) openMemberModal(null);
    });
    document.getElementById('sync-status-pill').addEventListener('click', () => {
      const st = GymApp.Cloud.getStatus();
      if (st.isReady) {
        refreshBackupModalState();
        openModal('modal-backup');
      } else {
        showCloudAuthScreen(st.configured ? 'login' : 'setup');
      }
    });

    // Local GYM 1 -> Firebase migration banner buttons
    document.getElementById('btn-migrate-local-to-cloud').addEventListener('click', async () => {
      if (!pendingLocalMigration) return;
      if (!(await ensureExcelLinkedOrPrompt())) return;
      const btn = document.getElementById('btn-migrate-local-to-cloud');
      btn.disabled = true;
      btn.textContent = 'Subiendo...';
      try {
        state = {
          ...createEmptyState(),
          ...pendingLocalMigration,
          isDemo: false
        };
        const ok = await persistState({ type: 'replace-all' });
        if (ok) {
          pendingLocalMigration = null;
          migrationDismissed = true;
          document.getElementById('cloud-migration-banner').style.display = 'none';
          renderAll();
          showToast(`¡Listo! Se subieron ${state.members.length} clientes y ${state.payments.length} pagos a Firebase.`);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Subir a Firebase';
      }
    });
    document.getElementById('btn-dismiss-migration').addEventListener('click', () => {
      migrationDismissed = true;
      pendingLocalMigration = null;
      document.getElementById('cloud-migration-banner').style.display = 'none';
    });

    document.getElementById('btn-quick-backup').addEventListener('click', () => {
      refreshBackupModalState();
      openModal('modal-backup');
    });
    document.getElementById('btn-open-backup-sidebar').addEventListener('click', () => {
      closeMobileSidebar();
      refreshBackupModalState();
      openModal('modal-backup');
    });
    document.getElementById('btn-open-settings').addEventListener('click', () => {
      closeMobileSidebar();
      openSettingsModal();
    });

    // Demo banner buttons
    document.getElementById('btn-clear-demo').addEventListener('click', async () => {
      if (!(await ensureExcelLinkedOrPrompt())) return;
      const ok = global.confirm('¿Limpiar los clientes y pagos de ejemplo para empezar con tu gimnasio en blanco?');
      if (!ok) return;
      state.members = [];
      state.payments = [];
      state.isDemo = false;
      await persistState();
      renderAll();
      showToast('Listo: sistema en blanco para registrar tus clientes.');
    });
    document.getElementById('btn-dismiss-demo').addEventListener('click', () => {
      ui.demoBannerDismissed = true;
      document.getElementById('demo-banner').style.display = 'none';
    });

    // Search & Filters (Clientes)
    document.getElementById('member-search').addEventListener('input', (e) => {
      ui.memberSearch = e.target.value;
      renderClientes();
    });
    document.getElementById('member-status-filters').addEventListener('click', (e) => {
      const pill = e.target.closest('.filter-pill[data-filter]');
      if (!pill) return;
      ui.memberFilter = pill.dataset.filter;
      document.querySelectorAll('#member-status-filters .filter-pill').forEach((p) =>
        p.classList.toggle('active', p === pill)
      );
      renderClientes();
    });
    // Por membresía dropdown toggle & selection
    const planFilterWrap = document.getElementById('plan-filter-wrap');
    const btnPlanFilter = document.getElementById('btn-plan-filter');
    btnPlanFilter.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !planFilterWrap.classList.contains('open');
      planFilterWrap.classList.toggle('open', willOpen);
      btnPlanFilter.setAttribute('aria-expanded', String(willOpen));
    });
    document.getElementById('plan-dropdown-menu').addEventListener('click', (e) => {
      const item = e.target.closest('[data-select-plan]');
      if (!item) return;
      ui.memberPlanFilter = item.dataset.selectPlan;
      planFilterWrap.classList.remove('open');
      btnPlanFilter.setAttribute('aria-expanded', 'false');
      renderClientes();
    });
    document.addEventListener('click', (e) => {
      if (planFilterWrap.classList.contains('open') && !planFilterWrap.contains(e.target)) {
        planFilterWrap.classList.remove('open');
        btnPlanFilter.setAttribute('aria-expanded', 'false');
      }
    });

    document.getElementById('member-view-toggle').addEventListener('click', (e) => {
      const pill = e.target.closest('.filter-pill[data-mode]');
      if (!pill) return;
      ui.memberViewMode = pill.dataset.mode;
      document.querySelectorAll('#member-view-toggle .filter-pill').forEach((p) =>
        p.classList.toggle('active', p === pill)
      );
      renderClientes();
    });

    // Delegated member card / table / alerts / birthdays actions
    const handleMemberAction = async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      if (action === 'pay' || action === 'pay-alert') {
        if (await ensureExcelLinkedOrPrompt(() => openPaymentModal(id, 'renewal'))) openPaymentModal(id, 'renewal');
      } else if (action === 'whatsapp-remind') {
        openWhatsappPaymentReminder(id);
      } else if (action === 'pay-balance') {
        if (await ensureExcelLinkedOrPrompt(() => openPaymentModal(id, 'balance'))) openPaymentModal(id, 'balance');
      } else if (action === 'edit') {
        if (await ensureExcelLinkedOrPrompt(() => openMemberModal(id))) openMemberModal(id);
      } else if (action === 'detail') {
        openDetailModal(id);
      } else if (action === 'delete') {
        if (await ensureExcelLinkedOrPrompt(() => handleDeleteMember(id))) handleDeleteMember(id);
      } else if (action === 'copy-greeting') {
        const member = state.members.find((m) => m.id === id);
        if (!member) return;
        const firstName = member.fullName.trim().split(/\s+/)[0] || member.fullName;
        const gymName = (state.settings && state.settings.gymName) || 'Gym Fernando';
        const msg = `¡Feliz cumpleaños, ${firstName}! Todo el equipo de ${gymName} te desea un excelente día lleno de salud, energía y grandes metas.`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(msg)
            .then(() => showToast(`Saludo copiado para ${firstName}`))
            .catch(() => showToast(msg));
        } else {
          showToast(`Saludo listo: ${msg}`);
        }
      }
    };
    document.getElementById('members-grid').addEventListener('click', handleMemberAction);
    document.getElementById('members-table-body').addEventListener('click', handleMemberAction);
    document.getElementById('alerts-list').addEventListener('click', handleMemberAction);
    document.getElementById('birthdays-list').addEventListener('click', handleMemberAction);

    // Cumpleaños scope toggle & month switcher
    document.getElementById('birthday-scope-toggle').addEventListener('click', (e) => {
      const pill = e.target.closest('.filter-pill[data-bday-scope]');
      if (!pill) return;
      ui.birthdayScope = pill.dataset.bdayScope;
      renderCumpleanos();
    });
    document.getElementById('birthday-month-select').addEventListener('change', (e) => {
      ui.birthdayScope = 'month';
      ui.birthdayMonth = parseInt(e.target.value, 10);
      renderCumpleanos();
    });
    document.getElementById('btn-bday-prev-month').addEventListener('click', () => {
      ui.birthdayMonth = (ui.birthdayMonth + 11) % 12;
      renderCumpleanos();
    });
    document.getElementById('btn-bday-next-month').addEventListener('click', () => {
      ui.birthdayMonth = (ui.birthdayMonth + 1) % 12;
      renderCumpleanos();
    });
    document.getElementById('btn-bday-current-month').addEventListener('click', () => {
      ui.birthdayMonth = new Date().getMonth();
      renderCumpleanos();
    });

    // Avisos filter
    document.getElementById('alerts-filter-group').addEventListener('click', (e) => {
      const pill = e.target.closest('.filter-pill[data-alert-filter]');
      if (!pill) return;
      ui.alertFilter = pill.dataset.alertFilter;
      document.querySelectorAll('#alerts-filter-group .filter-pill').forEach((p) =>
        p.classList.toggle('active', p === pill)
      );
      renderAvisos();
    });

    // Ingresos controls
    document.getElementById('income-year-select').addEventListener('change', (e) => {
      ui.selectedYear = parseInt(e.target.value, 10);
      ui.selectedMonth = null;
      renderIngresos();
    });
    document.getElementById('btn-year-prev').addEventListener('click', () => {
      ui.selectedYear -= 1;
      ui.selectedMonth = null;
      renderIngresos();
    });
    document.getElementById('btn-year-next').addEventListener('click', () => {
      ui.selectedYear += 1;
      ui.selectedMonth = null;
      renderIngresos();
    });
    document.getElementById('btn-export-excel-inline').addEventListener('click', downloadExcelWorkbook);
    document.getElementById('btn-clear-month-filter').addEventListener('click', () => {
      ui.selectedMonth = null;
      renderIngresos();
    });
    document.getElementById('monthly-breakdown-body').addEventListener('click', (e) => {
      const row = e.target.closest('tr[data-month-row]');
      if (!row) return;
      const idx = parseInt(row.dataset.monthRow, 10);
      ui.selectedMonth = ui.selectedMonth === idx ? null : idx;
      renderIngresos();
    });
    document.getElementById('payments-history-body').addEventListener('click', async (e) => {
      const receiptBtn = e.target.closest('[data-open-receipt]');
      if (receiptBtn) {
        openReceiptModal(receiptBtn.dataset.openReceipt);
        return;
      }
      const btn = e.target.closest('[data-delete-payment]');
      if (!btn) return;
      if (!(await ensureExcelLinkedOrPrompt())) return;
      const payId = btn.dataset.deletePayment;
      const ok = global.confirm('¿Eliminar este registro de pago del historial de ingresos?');
      if (!ok) return;
      state.payments = state.payments.filter((p) => p.id !== payId);
      await persistState({ type: 'delete-payment', id: payId });
      renderIngresos();
      showToast('Registro de pago eliminado.');
    });

    // Receipt actions (open from detail modal, send via WhatsApp, print/PDF, PNG download, copy text)
    document.getElementById('modal-detail-body').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-receipt]');
      if (!btn) return;
      closeModal('modal-detail');
      openReceiptModal(btn.dataset.openReceipt);
    });
    document.getElementById('btn-send-receipt-whatsapp').addEventListener('click', () => {
      if (activeReceiptPayment) sendReceiptByWhatsapp(activeReceiptPayment);
    });
    document.getElementById('btn-print-receipt').addEventListener('click', () => {
      global.print();
    });
    document.getElementById('btn-download-receipt-png').addEventListener('click', () => {
      if (activeReceiptPayment) downloadReceiptAsPng(activeReceiptPayment);
    });
    document.getElementById('btn-copy-receipt-text').addEventListener('click', () => {
      if (!activeReceiptPayment) return;
      const text = buildReceiptPlainText(activeReceiptPayment);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => showToast('Comprobante copiado listo para pegar en WhatsApp.'))
          .catch(() => showToast('No se pudo copiar automáticamente.', 'error'));
      } else {
        showToast('Comprobante listo para copiar.');
      }
    });

    // Member form & photo controls
    document.getElementById('form-member').addEventListener('submit', handleSaveMember);
    document.getElementById('member-birthday').addEventListener('change', (e) => {
      const calcAge = calculateAgeFromBirthDate(e.target.value);
      if (calcAge !== null) {
        document.getElementById('member-age').value = String(calcAge);
      }
    });
    document.getElementById('member-record-initial-payment').addEventListener('change', (e) => {
      const show = e.target.checked ? 'flex' : 'none';
      document.getElementById('initial-paid-wrap').style.display = show;
      document.getElementById('initial-method-wrap').style.display = show;
      updateMemberDebtAlert();
    });
    document.getElementById('member-plan').addEventListener('change', (e) => {
      const plan = getPlans().find((p) => p.id === e.target.value);
      if (!plan) return;
      document.getElementById('member-fee').value = plan.price;
      if (!document.getElementById('member-id').value) {
        document.getElementById('member-initial-paid').value = plan.price;
        document.getElementById('member-expiration').value = applyPlanDurationISO(todayISO(), plan);
      }
      updateMemberDebtAlert();
    });
    document.getElementById('member-fee').addEventListener('input', (e) => {
      if (!document.getElementById('member-id').value) {
        document.getElementById('member-initial-paid').value = e.target.value;
      }
      updateMemberDebtAlert();
    });
    document.getElementById('member-initial-paid').addEventListener('input', updateMemberDebtAlert);
    document.getElementById('member-photo-file').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const compressed = compressImageToSquareDataUrl(img, 280);
          updatePhotoPreview(compressed);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    document.getElementById('btn-remove-photo').addEventListener('click', () => {
      document.getElementById('member-photo-file').value = '';
      updatePhotoPreview('');
    });
    document.getElementById('btn-start-camera').addEventListener('click', startCamera);
    document.getElementById('btn-cancel-camera').addEventListener('click', stopCamera);
    document.getElementById('btn-capture-photo').addEventListener('click', () => {
      const video = document.getElementById('camera-video');
      if (!video || !video.videoWidth) return;
      const dataUrl = compressImageToSquareDataUrl(video, 280);
      updatePhotoPreview(dataUrl);
      stopCamera();
      showToast('Fotografía capturada.');
    });

    // Payment modal events
    document.getElementById('form-payment').addEventListener('submit', handleConfirmPayment);
    document.getElementById('pay-mode-tabs').addEventListener('click', (e) => {
      const tab = e.target.closest('.pay-mode-tab[data-pay-mode]');
      if (!tab) return;
      setPaymentMode(tab.dataset.payMode);
    });
    document.getElementById('pay-plan').addEventListener('change', () => {
      const memberId = document.getElementById('pay-member-id').value;
      const member = state.members.find((m) => m.id === memberId);
      const plan = getSelectedPayPlan(member);
      document.getElementById('pay-total-charge').value = plan.price;
      document.getElementById('pay-amount').value = plan.price;
      updatePaymentPreview();
    });
    document.getElementById('pay-total-charge').addEventListener('input', updatePaymentPreview);
    document.getElementById('pay-amount').addEventListener('input', updatePaymentPreview);
    document.getElementById('pay-date').addEventListener('change', updatePaymentPreview);

    // Backup, Import & Firebase Account modal events
    document.getElementById('btn-download-xlsx').addEventListener('click', downloadExcelWorkbook);
    document.getElementById('btn-download-json').addEventListener('click', downloadFullJsonBackup);
    document.getElementById('btn-change-firebase-config').addEventListener('click', () => {
      closeModal('modal-backup');
      showCloudAuthScreen('setup');
    });
    document.getElementById('btn-cloud-signout').addEventListener('click', async () => {
      const ok = global.confirm('¿Cerrar sesión de tu cuenta de Firebase en este dispositivo?');
      if (!ok) return;
      closeModal('modal-backup');
      await GymApp.Cloud.signOut();
      showToast('Sesión cerrada.');
    });
    document.getElementById('input-import-xlsx').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      handleImportExcelToCloud(file);
    });
    document.getElementById('input-restore-json').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      handleRestoreJson(file);
    });

    // Firebase Setup & Auth Screen events
    document.getElementById('btn-copy-firestore-rules').addEventListener('click', () => {
      const text = GymApp.FIRESTORE_RULES_SNIPPET || '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
          .then(() => showToast('Reglas de Firestore copiadas al portapapeles.'))
          .catch(() => showToast('Selecciona y copia las reglas manualmente.', 'error'));
      }
    });
    document.getElementById('btn-edit-firebase-config').addEventListener('click', () => {
      showCloudAuthScreen('setup');
    });
    document.getElementById('btn-cancel-firebase-config').addEventListener('click', () => {
      const st = GymApp.Cloud.getStatus();
      if (st.isReady) hideCloudAuthScreen();
      else showCloudAuthScreen('login');
    });
    document.getElementById('form-firebase-config').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('cloud-setup-error');
      errEl.style.display = 'none';
      try {
        const raw = document.getElementById('input-firebase-config').value;
        const cfg = GymApp.Cloud.parseConfigInput(raw);
        GymApp.Cloud.saveCustomConfig(cfg);
        await connectFirebaseAndWatchAuth();
        showToast(`Proyecto Firebase conectado: ${cfg.projectId}`);
      } catch (err) {
        errEl.textContent = (err && err.message) || 'Configuración inválida.';
        errEl.style.display = 'block';
      }
    });
    document.getElementById('auth-mode-tabs').addEventListener('click', (e) => {
      const tab = e.target.closest('.pay-mode-tab[data-auth-mode]');
      if (!tab) return;
      authMode = tab.dataset.authMode;
      document.querySelectorAll('#auth-mode-tabs .pay-mode-tab').forEach((t) =>
        t.classList.toggle('active', t === tab)
      );
      document.getElementById('btn-cloud-auth-submit').textContent =
        authMode === 'signup' ? 'Crear cuenta y entrar' : 'Iniciar sesión';
      document.getElementById('cloud-auth-error').style.display = 'none';
    });
    document.getElementById('form-cloud-auth').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('cloud-auth-error');
      const submitBtn = document.getElementById('btn-cloud-auth-submit');
      errEl.style.display = 'none';
      const email = document.getElementById('auth-email').value.trim();
      const password = document.getElementById('auth-password').value;

      submitBtn.disabled = true;
      const prevLabel = submitBtn.textContent;
      submitBtn.textContent = 'Conectando...';
      try {
        if (authMode === 'signup') {
          await GymApp.Cloud.signUp(email, password);
          showToast('¡Cuenta creada! Bienvenido a Gym Fernando en la nube.');
        } else {
          await GymApp.Cloud.signIn(email, password);
          showToast('Sesión iniciada · Sincronizando datos...');
        }
      } catch (err) {
        errEl.textContent = (err && err.message) || 'No se pudo iniciar sesión.';
        errEl.style.display = 'block';
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = prevLabel;
      }
    });
    document.getElementById('btn-forgot-password').addEventListener('click', async () => {
      const errEl = document.getElementById('cloud-auth-error');
      errEl.style.display = 'none';
      try {
        const email = document.getElementById('auth-email').value.trim();
        await GymApp.Cloud.resetPassword(email);
        showToast(`Te enviamos un enlace para restablecer tu contraseña a ${email}.`);
      } catch (err) {
        errEl.textContent = (err && err.message) || 'Escribe tu correo primero.';
        errEl.style.display = 'block';
      }
    });

    // Settings modal events
    document.getElementById('form-settings').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!(await ensureExcelLinkedOrPrompt())) return;
      handleSaveSettings(e);
    });
    document.getElementById('set-gym-logo-file').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const optimized = compressLogoToDataUrl(img, 192);
          updateSettingsLogoPreview(optimized);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    document.getElementById('btn-remove-gym-logo').addEventListener('click', () => {
      document.getElementById('set-gym-logo-file').value = '';
      updateSettingsLogoPreview('');
    });
    document.getElementById('btn-load-demo').addEventListener('click', async () => {
      if (!(await ensureExcelLinkedOrPrompt())) return;
      const ok = global.confirm('¿Cargar los datos de demostración en tu cuenta de Firebase? Esto reemplazará los clientes y pagos actuales.');
      if (!ok) return;
      state = GymApp.createDemoState();
      ui.demoBannerDismissed = false;
      closeModal('modal-settings');
      await persistState({ type: 'replace-all' });
      renderAll();
      showToast('Datos de ejemplo cargados y guardados en Firebase.');
    });
    document.getElementById('btn-wipe-all').addEventListener('click', async () => {
      if (!(await ensureExcelLinkedOrPrompt())) return;
      const ok = global.confirm('¿Seguro que deseas borrar TODOS los clientes y pagos de tu cuenta de Firebase?\nTe recomendamos descargar un respaldo primero.');
      if (!ok) return;
      state.members = [];
      state.payments = [];
      state.isDemo = false;
      closeModal('modal-settings');
      await persistState({ type: 'replace-all' });
      renderAll();
      showToast('Todos los datos en Firebase fueron borrados.');
    });

    // Unsaved-changes confirm dialog buttons
    document.getElementById('btn-confirm-keep-editing').addEventListener('click', () => {
      closeModal('modal-confirm-close', true);
    });
    document.getElementById('btn-confirm-discard-close').addEventListener('click', () => {
      closeModal('modal-confirm-close', true);
      closeModal('modal-member', true);
    });

    // Close modals via close buttons, backdrop click, or Escape key
    document.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) {
        closeModal(closeBtn.dataset.closeModal);
        return;
      }
      if (e.target.classList.contains('modal-backdrop')) {
        if (e.target.id === 'modal-confirm-close') {
          closeModal('modal-confirm-close', true);
          return;
        }
        closeModal(e.target.id);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const confirmOpen = document.getElementById('modal-confirm-close');
        if (confirmOpen && confirmOpen.classList.contains('open')) {
          closeModal('modal-confirm-close', true);
          return;
        }
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => closeModal(m.id));
      }
    });
  }

  async function connectFirebaseAndWatchAuth() {
    if (authUnsub) {
      try { authUnsub(); } catch (_) {}
      authUnsub = null;
    }
    const ok = await GymApp.Cloud.initFirebase();
    if (!ok) {
      refreshCloudSyncUI();
      showCloudAuthScreen('setup');
      return;
    }
    refreshCloudSyncUI('Verificando sesión...');
    authUnsub = GymApp.Cloud.onAuthStateChanged((user) => {
      startCloudSession(user);
    });
  }

  // --------------------------------------------------------------------------
  // Bootstrap
  // --------------------------------------------------------------------------
  async function init() {
    state = createEmptyState();

    ui.chart = new GymApp.MonthlyIncomeChart(
      document.getElementById('income-chart-canvas'),
      document.getElementById('chart-tooltip'),
      {
        formatCurrency,
        onSelectMonth: (monthIdx) => {
          ui.selectedMonth = monthIdx;
          renderIngresos();
        }
      }
    );

    bindEvents();
    renderAll();

    try {
      await connectFirebaseAndWatchAuth();
    } catch (err) {
      refreshCloudSyncUI('Error de conexión');
      showCloudAuthScreen('setup');
      showToast((err && err.message) || 'No se pudo inicializar Firebase.', 'error');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
