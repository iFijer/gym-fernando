/* ==========================================================================
   Gym Fernando — Initial Demo Dataset Builder
   Dates are generated relative to "today" so Avisos (<=7 días) and
   Ingresos Mensuales always reflect realistic, immediately testable data.
   ========================================================================== */

(function (global) {
  'use strict';

  const GymApp = (global.GymApp = global.GymApp || {});

  function isoOffset(daysFromToday) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + daysFromToday);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function isoMonthDay(year, monthIndex0, day) {
    const clampedDay = Math.min(day, new Date(year, monthIndex0 + 1, 0).getDate());
    return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  }

  function createDemoState() {
    const photos = GymApp.DEMO_PHOTOS || {};
    const today = new Date();
    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth(); // 0..11

    const todayDay = today.getDate();
    const bdayInMonth = (age, monthIdx0, day) =>
      isoMonthDay(currentYear - age, monthIdx0, Math.max(1, day));
    const nextMonthIdx = (currentMonth + 1) % 12;
    const prevMonthIdx = (currentMonth + 11) % 12;

    const members = [
      {
        id: 'CLI-101',
        fullName: 'Carlos Mendoza Ríos',
        age: 28,
        birthDate: bdayInMonth(28, currentMonth, todayDay), // Cumple hoy
        phone: '55 4128 9034',
        photo: photos.carlos || '',
        joinDate: isoOffset(-152),
        expirationDate: isoOffset(2), // En 2 días -> aparece en Avisos
        planId: 'mensualidad',
        planName: 'Mensualidad',
        monthlyFee: 650,
        pendingBalance: 0,
        notes: 'Entrena por las mañanas (7:00 AM). Plan pesas + cardio.'
      },
      {
        id: 'CLI-102',
        fullName: 'Valeria Soto Delgado',
        age: 32,
        birthDate: bdayInMonth(32, currentMonth, Math.min(28, todayDay + 6)), // Este mes
        phone: '55 3891 4412',
        photo: photos.valeria || '',
        joinDate: isoOffset(-210),
        expirationDate: isoOffset(21), // Activa
        planId: 'mensualidad',
        planName: 'Mensualidad',
        monthlyFee: 650,
        pendingBalance: 0,
        notes: 'Clases grupales y zona funcional.'
      },
      {
        id: 'CLI-103',
        fullName: 'Diego Ramírez Vega',
        age: 41,
        birthDate: bdayInMonth(41, nextMonthIdx, 14),
        phone: '55 7720 1189',
        photo: photos.diego || '',
        joinDate: isoOffset(-124),
        expirationDate: isoOffset(0), // Vence hoy -> aparece en Avisos
        planId: 'mensualidad',
        planName: 'Mensualidad',
        monthlyFee: 700,
        pendingBalance: 250, // Ejemplo de saldo pendiente
        notes: 'Incluye locker personal #14. Quedó a deber $250 del mes pasado.'
      },
      {
        id: 'CLI-104',
        fullName: 'Sofía Herrera Luna',
        age: 24,
        birthDate: bdayInMonth(24, currentMonth, Math.min(28, todayDay + 15)), // Este mes
        phone: '55 6190 3305',
        photo: photos.sofia || '',
        joinDate: isoOffset(-95),
        expirationDate: isoOffset(5), // En 5 días -> aparece en Avisos
        planId: 'estudiante',
        planName: 'Estudiante',
        monthlyFee: 550,
        pendingBalance: 150, // Ejemplo de saldo pendiente
        notes: 'Tarifa estudiante vigente.'
      },
      {
        id: 'CLI-105',
        fullName: 'Roberto Castro Morales',
        age: 54,
        birthDate: bdayInMonth(54, prevMonthIdx, 22),
        phone: '55 2904 7761',
        photo: photos.roberto || '',
        joinDate: isoOffset(-185),
        expirationDate: isoOffset(-2), // Vencido hace 2 días -> aparece en Avisos
        planId: 'mensualidad',
        planName: 'Mensualidad',
        monthlyFee: 650,
        pendingBalance: 0,
        notes: 'Entrenamiento de fuerza y movilidad.'
      },
      {
        id: 'CLI-106',
        fullName: 'Andrea Morales Cruz',
        age: 21,
        birthDate: bdayInMonth(21, currentMonth, Math.max(1, todayDay - 1)), // Este mes (ayer o día 1)
        phone: '55 8832 5419',
        photo: photos.andrea || '',
        joinDate: isoOffset(-64),
        expirationDate: isoOffset(26), // Activa
        planId: 'estudiante',
        planName: 'Estudiante',
        monthlyFee: 550,
        pendingBalance: 0,
        notes: 'Tarifa estudiante. Horario vespertino.'
      }
    ];

    // Generate realistic payment history across the current year up to currentMonth
    const payments = [];
    let paySeq = 1001;
    const methods = ['Efectivo', 'Transferencia', 'Tarjeta'];

    const startMonth = Math.max(0, currentMonth - 7);
    for (let m = startMonth; m <= currentMonth; m++) {
      // Determine how many members paid in month m (natural growth curve)
      const countForMonth = m === currentMonth
        ? 4
        : Math.min(members.length, 3 + Math.floor(((m - startMonth) * 3) / 6));

      for (let i = 0; i < countForMonth; i++) {
        const member = members[(i + m) % members.length];
        const payDay = Math.min(
          m === currentMonth ? Math.max(1, today.getDate() - (countForMonth - i)) : 4 + i * 4,
          28
        );
        const payDate = isoMonthDay(currentYear, m, Math.max(1, payDay));
        const nextMonthDate = isoMonthDay(
          m === 11 ? currentYear + 1 : currentYear,
          (m + 1) % 12,
          Math.max(1, payDay)
        );
        payments.push({
          id: `PAG-${paySeq++}`,
          memberId: member.id,
          memberName: member.fullName,
          date: payDate,
          amount: member.monthlyFee,
          months: 1,
          method: methods[(i + m) % methods.length],
          concept: 'Mensualidad',
          newExpirationDate: nextMonthDate,
          notes: ''
        });
      }
    }

    return {
      version: 1,
      isDemo: true,
      settings: {
        gymName: 'Gym Fernando',
        defaultMonthlyFee: 650,
        alertDays: 7,
        currencySymbol: '$'
      },
      members,
      payments
    };
  }

  GymApp.createDemoState = createDemoState;
})(window);
