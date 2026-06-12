import { Chart, registerables } from 'chart.js'
Chart.register(...registerables)

let lineChart  = null
let donutChart = null

function gradient(ctx, color, height = 220) {
  const g = ctx.createLinearGradient(0, 0, 0, height)
  g.addColorStop(0, color + '55')
  g.addColorStop(1, color + '00')
  return g
}

function fmt(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'K'
  return String(n)
}

function formatLabel(dateStr) {
  if (dateStr.includes('T')) {
    // Hourly: "YYYY-MM-DDTHH" → "12 AM", "1 PM" etc.
    const h = parseInt(dateStr.split('T')[1], 10)
    const ampm = h >= 12 ? 'PM' : 'AM'
    return `${h % 12 || 12}${ampm}`
  }
  // Daily: parse as local date to avoid UTC-offset off-by-one
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function initLineChart(canvas, dailyData, colors) {
  const ctx     = canvas.getContext('2d')
  const accent  = colors.chartColors?.[0] || '#f97316'
  const grid    = colors.chartGrid  || '#27272a'
  const text    = colors.chartText  || '#71717a'
  const tooltip = colors.bgCard     || '#18181b'

  const labels = dailyData.map(d => formatLabel(d.date))
  const values = dailyData.map(d => d.tokens)

  if (lineChart) { lineChart.destroy(); lineChart = null }

  lineChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Tokens',
        data: values,
        borderColor: accent,
        backgroundColor: gradient(ctx, accent),
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: accent,
        pointHoverBorderColor: tooltip,
        pointHoverBorderWidth: 2,
        tension: 0.4,
        fill: true
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: tooltip,
          borderColor: grid,
          borderWidth: 1,
          titleColor: colors.textPrimary  || '#fafafa',
          bodyColor:  colors.textSecondary || text,
          padding: 10,
          callbacks: { label: c => ` ${fmt(c.parsed.y)} tokens` }
        }
      },
      scales: {
        x: {
          grid: { color: grid, drawBorder: false },
          ticks: { color: text, font: { size: 10 }, maxTicksLimit: 7, maxRotation: 0 },
          border: { display: false }
        },
        y: {
          grid: { color: grid, drawBorder: false },
          ticks: { color: text, font: { size: 10 }, callback: v => fmt(v) },
          border: { display: false }
        }
      }
    }
  })
  return lineChart
}

export function updateLineChart(data, colors) {
  if (!lineChart) return
  const accent = colors.chartColors?.[0] || '#f97316'
  const ctx    = lineChart.canvas.getContext('2d')
  lineChart.data.labels                      = data.map(d => formatLabel(d.date))
  lineChart.data.datasets[0].data            = data.map(d => d.tokens)
  lineChart.data.datasets[0].borderColor     = accent
  lineChart.data.datasets[0].backgroundColor = gradient(ctx, accent)
  lineChart.update('none')
}

export function initDonutChart(canvas, distribution, colors) {
  const ctx    = canvas.getContext('2d')
  const cColors = colors.chartColors || ['#f97316','#3b82f6','#a855f7','#22c55e','#ec4899','#eab308','#06b6d4','#ef4444']
  const grid   = colors.chartGrid  || '#27272a'
  const text   = colors.chartText  || '#71717a'
  const bg     = colors.bgCard     || '#18181b'

  const entries = Object.entries(distribution).sort((a, b) => b[1] - a[1])

  if (donutChart) { donutChart.destroy(); donutChart = null }

  donutChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: entries.map(([k]) => k),
      datasets: [{
        data: entries.map(([, v]) => v),
        backgroundColor: cColors.slice(0, entries.length),
        borderWidth: 2,
        borderColor: bg,
        hoverBorderColor: bg,
        hoverOffset: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: bg,
          borderColor: grid,
          borderWidth: 1,
          titleColor: colors.textPrimary   || '#fafafa',
          bodyColor:  colors.textSecondary || text,
          padding: 10,
          callbacks: {
            label: c => {
              const total = c.dataset.data.reduce((a, b) => a + b, 0)
              const pct   = total > 0 ? ((c.parsed / total) * 100).toFixed(1) : '0.0'
              return ` ${fmt(c.parsed)} tokens (${pct}%)`
            }
          }
        }
      }
    }
  })
  return donutChart
}

export function updateDonutChart(distribution, colors) {
  if (!donutChart) return
  const cColors = colors.chartColors || ['#f97316','#3b82f6','#a855f7','#22c55e']
  const bg      = colors.bgCard || '#18181b'
  const entries = Object.entries(distribution).sort((a, b) => b[1] - a[1])
  donutChart.data.datasets[0].data            = entries.map(([, v]) => v)
  donutChart.data.datasets[0].backgroundColor = cColors.slice(0, entries.length)
  donutChart.data.datasets[0].borderColor     = bg
  donutChart.data.datasets[0].hoverBorderColor = bg
  donutChart.update('none')
}

export function reinitCharts(dailyData, distribution, colors) {
  const lc = document.getElementById('line-chart')
  const dc = document.getElementById('donut-chart')
  if (lc) initLineChart(lc, dailyData, colors)
  if (dc) initDonutChart(dc, distribution, colors)
}
