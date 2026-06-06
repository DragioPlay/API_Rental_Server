// Knex config. Connection details come from .env so nothing sensitive
// is committed. Same settings for dev and production - the VM only runs one.
require("dotenv").config();

const config = {
  client: "mysql2",
  connection: {
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "rentalapp",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "rentals",
    // get latitude/longitude back as numbers instead of strings
    decimalNumbers: true,
  },
  pool: { min: 0, max: 10 },
  migrations: {
    directory: "./migrations",
  },
};

module.exports = {
  development: config,
  production: config,
};
