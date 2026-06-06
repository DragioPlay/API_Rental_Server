// Entry point. Sets up middleware, mounts the routers, serves the Swagger
// docs at /docs, and starts the server over HTTPS.
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");

const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const swaggerUi = require("swagger-ui-express");

const attachDatabase = require("./middleware/database");
const rentalsRouter = require("./routes/rentals");
const ratingsRouter = require("./routes/ratings");
const userRouter = require("./routes/user");

const swaggerDocument = require("./swagger.json");

const app = express();

// helmet adds a bunch of sensible security headers. CSP is turned off because
// it blocks Swagger UI's inline scripts/styles, and the docs page is the only
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(morgan("common")); // request logging

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// makes req.db available to every handler
app.use(attachDatabase);

// Swagger docs live at /docs, and the root just sends you there.
app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));
app.get("/", (req, res) => res.redirect("/docs"));

app.use("/rentals", rentalsRouter);
app.use("/ratings", ratingsRouter);
app.use("/user", userRouter);

// anything that didn't match a route
app.use((req, res) => {
  res.status(404).json({ error: true, message: "Not found" });
});

// Catch-all error handler. A bad JSON body throws here, which we turn into a
// 400, everything else is an unexpected 500. (next is unused but Express needs all four args to recognise this as the error handler.)
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({ error: true, message: "Invalid JSON in request body" });
  }
  console.error(err);
  return res.status(500).json({ error: true, message: "Internal server error" });
});

const PORT = Number(process.env.PORT) || 3000;
const USE_HTTPS = String(process.env.USE_HTTPS).toLowerCase() === "true";

const keyPath = path.join(__dirname, "certificates", "selfsigned.key");
const certPath = path.join(__dirname, "certificates", "selfsigned.crt");

// Run HTTPS when it's switched on and the cert is actually there; otherwise fall back to plain HTTP so the app still boots during local testing.
if (USE_HTTPS && fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  const options = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  };
  https.createServer(options, app).listen(PORT, () => {
    console.log(`HTTPS server listening on https://localhost:${PORT} (docs at /docs)`);
  });
} else {
  if (USE_HTTPS) {
    console.warn(
      "USE_HTTPS is true but no certificate was found in ./certificates. Falling back to HTTP."
    );
  }
  http.createServer(app).listen(PORT, () => {
    console.log(`HTTP server listening on http://localhost:${PORT} (docs at /docs)`);
  });
}

module.exports = app;
