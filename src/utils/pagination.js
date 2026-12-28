function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 100, defaultSort = '-createdAt' } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  const skip = (page - 1) * limit;

  let sort = defaultSort;
  if (query.sortBy) {
    const dir = String(query.sortOrder || 'desc').toLowerCase() === 'asc' ? '' : '-';
    sort = `${dir}${String(query.sortBy).trim()}`;
  }

  return { page, limit, skip, sort };
}

function buildPagination(total, page, limit) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

module.exports = { parsePagination, buildPagination };
