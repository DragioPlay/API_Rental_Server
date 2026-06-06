// Builds the pagination block that search and ratings both return.
// from/to are the row offsets for the current page. to is capped at total so that it doesn't return a value greater than total when the last page is not full.
function buildPagination(total, currentPage, perPage) {
  const lastPage = Math.ceil(total / perPage);
  const from = (currentPage - 1) * perPage;
  const to = Math.max(from, Math.min(from + perPage, total));
  return {
    total,
    lastPage,
    prevPage: currentPage > 1 ? currentPage - 1 : null,
    nextPage: currentPage < lastPage ? currentPage + 1 : null,
    perPage,
    currentPage,
    from,
    to,
  };
}

module.exports = { buildPagination };