/* ==========================================================================
   Gym Fernando — Interactive Monthly Revenue Canvas Chart
   High-DPI (Retina) responsive bar chart with average reference line,
   hover tooltip, and click-to-filter month interaction.
   ========================================================================== */

(function (global) {
  'use strict';

  const GymApp = (global.GymApp = global.GymApp || {});

  const SHORT_MONTHS = [
    'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
    'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
  ];
  const FULL_MONTHS = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  class MonthlyIncomeChart {
    constructor(canvas, tooltipEl, options) {
      this.canvas = canvas;
      this.tooltip = tooltipEl;
      this.ctx = canvas.getContext('2d');
      this.onSelectMonth = (options && options.onSelectMonth) || function () {};
      this.formatCurrency = (options && options.formatCurrency) || ((n) => '$' + n.toFixed(0));

      this.data = []; // 12 items: { monthIdx, total, count }
      this.selectedMonth = null; // null = all, 0..11 = filtered
      this.hoveredIdx = -1;
      this.bars = [];

      this._bindEvents();
    }

    _bindEvents() {
      const handleMove = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        let found = -1;
        for (let i = 0; i < this.bars.length; i++) {
          const b = this.bars[i];
          if (x >= b.hitX && x <= b.hitX + b.hitW && y >= b.hitY && y <= b.hitY + b.hitH) {
            found = i;
            break;
          }
        }
        if (found !== this.hoveredIdx) {
          this.hoveredIdx = found;
          this.draw();
        }
        if (found >= 0) {
          const item = this.data[found];
          const b = this.bars[found];
          this.tooltip.innerHTML =
            `<span>${FULL_MONTHS[item.monthIdx]}</span>` +
            `<strong>${this.formatCurrency(item.total)}</strong>` +
            `<div style="font-size:0.74rem;color:#B8BFC9;margin-top:2px;">${item.count} ${item.count === 1 ? 'pago registrado' : 'pagos registrados'}</div>`;
          this.tooltip.style.left = `${b.centerX}px`;
          this.tooltip.style.top = `${Math.max(54, b.y - 6)}px`;
          this.tooltip.classList.add('visible');
        } else {
          this.tooltip.classList.remove('visible');
        }
      };

      const handleLeave = () => {
        if (this.hoveredIdx !== -1) {
          this.hoveredIdx = -1;
          this.draw();
        }
        this.tooltip.classList.remove('visible');
      };

      const handleClick = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        for (let i = 0; i < this.bars.length; i++) {
          const b = this.bars[i];
          if (x >= b.hitX && x <= b.hitX + b.hitW) {
            const next = this.selectedMonth === i ? null : i;
            this.onSelectMonth(next);
            break;
          }
        }
      };

      this.canvas.addEventListener('mousemove', handleMove);
      this.canvas.addEventListener('mouseleave', handleLeave);
      this.canvas.addEventListener('click', handleClick);
      global.addEventListener('resize', () => this.draw());
    }

    setData(monthlyTotals, selectedMonth) {
      this.data = monthlyTotals;
      this.selectedMonth = selectedMonth;
      this.draw();
    }

    draw() {
      const canvas = this.canvas;
      const parent = canvas.parentElement;
      if (!parent) return;

      const width = parent.clientWidth;
      const height = parent.clientHeight || 310;
      if (width <= 0 || height <= 0) return;

      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = this.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const pad = { top: 28, right: 18, bottom: 38, left: 66 };
      const plotW = Math.max(40, width - pad.left - pad.right);
      const plotH = Math.max(40, height - pad.top - pad.bottom);

      const maxVal = Math.max(
        1000,
        ...this.data.map((d) => d.total)
      );
      // Clean Y-axis ceiling divisible by 4 ticks (e.g. 2000, 4000, 6000, 8000, 10000)
      const rawStep = (maxVal * 1.15) / 4;
      const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
      const norm = rawStep / mag;
      const niceStepUnit = norm <= 1 ? 1 : norm <= 1.25 ? 1.25 : norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
      const niceMax = niceStepUnit * mag * 4;

      // Horizontal grid lines + Y axis labels
      const ticks = 4;
      ctx.font = '500 11px Inter, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      for (let i = 0; i <= ticks; i++) {
        const ratio = i / ticks;
        const val = niceMax * (1 - ratio);
        const y = pad.top + plotH * ratio;

        ctx.strokeStyle = i === ticks ? '#D4CEC3' : '#ECE8E0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, Math.round(y) + 0.5);
        ctx.lineTo(pad.left + plotW, Math.round(y) + 0.5);
        ctx.stroke();

        ctx.fillStyle = '#7C8492';
        ctx.fillText(this._compactCurrency(val), pad.left - 10, y);
      }

      // Compute average across months with > 0 income
      const activeMonths = this.data.filter((d) => d.total > 0);
      const avg = activeMonths.length
        ? activeMonths.reduce((s, d) => s + d.total, 0) / activeMonths.length
        : 0;

      // Draw average dashed reference line behind bars and labels
      if (avg > 0) {
        const avgY = pad.top + plotH - (avg / niceMax) * plotH;
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = '#6B7280';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pad.left, avgY);
        ctx.lineTo(pad.left + plotW, avgY);
        ctx.stroke();
        ctx.restore();
      }

      // Bars
      const slotW = plotW / 12;
      const barW = Math.min(38, Math.max(12, slotW * 0.54));
      this.bars = [];

      const compactLabels = width < 620;

      this.data.forEach((item, idx) => {
        const centerX = pad.left + slotW * idx + slotW / 2;
        const x = centerX - barW / 2;
        const barH = item.total > 0 ? Math.max(4, (item.total / niceMax) * plotH) : 3;
        const y = pad.top + plotH - barH;

        const isSelected = this.selectedMonth === idx;
        const isHovered = this.hoveredIdx === idx;
        const isDimmed = this.selectedMonth !== null && !isSelected;

        // Bar fill
        if (item.total <= 0) {
          ctx.fillStyle = isHovered ? '#D8D3C9' : '#ECE8E0';
        } else if (isSelected) {
          ctx.fillStyle = '#17191E';
        } else if (isHovered) {
          ctx.fillStyle = '#BA3B1D';
        } else if (isDimmed) {
          ctx.fillStyle = 'rgba(214, 73, 40, 0.32)';
        } else {
          ctx.fillStyle = '#D64928';
        }

        this._roundTopRect(ctx, x, y, barW, barH, Math.min(6, barW / 2));
        ctx.fill();

        // Compact value above bar (with subtle white halo so it's always crisp)
        if (!compactLabels && item.total > 0) {
          const label = this._compactCurrency(item.total);
          ctx.font = '600 10.5px "Plus Jakarta Sans", Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#FFFFFF';
          ctx.strokeText(label, centerX, y - 5);
          ctx.fillStyle = isSelected || isHovered ? '#17191E' : '#535A66';
          ctx.fillText(label, centerX, y - 5);
        }

        // X-axis month label
        ctx.font = (isSelected ? '700' : '500') + ' 11.5px Inter, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isSelected ? '#17191E' : '#6A717E';
        ctx.fillText(SHORT_MONTHS[idx], centerX, pad.top + plotH + 11);

        this.bars.push({
          idx,
          x,
          y,
          w: barW,
          h: barH,
          centerX,
          hitX: pad.left + slotW * idx,
          hitW: slotW,
          hitY: pad.top,
          hitH: plotH + 26
        });
      });
    }

    _roundTopRect(ctx, x, y, w, h, r) {
      const radius = Math.min(r, h);
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
    }

    _compactCurrency(val) {
      if (val >= 1000000) return '$' + (val / 1000000).toFixed(1) + 'M';
      if (val >= 1000) {
        const k = val / 1000;
        return '$' + (Number.isInteger(k) ? k : k.toFixed(1)) + 'k';
      }
      return '$' + Math.round(val);
    }
  }

  GymApp.MonthlyIncomeChart = MonthlyIncomeChart;
  GymApp.FULL_MONTHS = FULL_MONTHS;
})(window);
