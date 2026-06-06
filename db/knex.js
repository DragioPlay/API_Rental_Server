// One Knex instance shared across the app. Everything imports this same
// pool rather than creating its own connection.
const knex = require("knex");
const config = require("../knexfile");

const environment = process.env.NODE_ENV || "development";
const db = knex(config[environment]);

module.exports = db;
