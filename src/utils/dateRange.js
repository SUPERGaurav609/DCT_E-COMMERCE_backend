function resolveDateRange({ range = '30d', startDate, endDate } = {}) {
  const now = new Date();
  const key = String(range || '30d').toLowerCase().trim();

  if (key === 'all' && !startDate && !endDate) return null;

  if (key === '7d' || key === 'last_7_days') {
    return { start: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), end: now };
  }
  if (key === '30d' || key === 'last_30_days') {
    return { start: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000), end: now };
  }
  if (key === '3m' || key === 'last_3_months') {
    const start = new Date(now);
    start.setMonth(start.getMonth() - 3);
    return { start, end: now };
  }
  if (key === '6m' || key === 'last_6_months') {
    const start = new Date(now);
    start.setMonth(start.getMonth() - 6);
    return { start, end: now };
  }
  if (key === '1y' || key === 'this_year') {
    return { start: new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0), end: now };
  }
  if (startDate && endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  return { start: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000), end: now };
}

module.exports = { resolveDateRange };
