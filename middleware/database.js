// Hangs the shared db connection off req so the route handlers can just
// use req.db instead of importing knex everywhere.
const db = require("../db/knex");

module.exports = function attachDatabase(req, res, next) {
  req.db = db;
  next();
};
