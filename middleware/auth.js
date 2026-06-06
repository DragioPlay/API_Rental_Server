const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "insecure-development-secret";
const DEFAULT_EXPIRES_IN = Number(process.env.JWT_EXPIRES_IN) || 86400;

// Make a token for a user. expiresIn lets debugLogin ask for a 1s token.
function signToken(email, expiresIn = DEFAULT_EXPIRES_IN) {
  return jwt.sign({ email }, JWT_SECRET, { expiresIn });
}

// Returns a middleware that checks the Bearer token. Pass required:false for routes where being logged in is optional
// request just carries on without req.auth set if there's no header.
function authenticate({ required = true } = {}) {
  return function (req, res, next) {
    const header = req.headers["authorization"];

    if (!header) {
      if (required) {
        return res.status(401).json({
          error: true,
          message: "Authorization header ('Bearer token') not found",
        });
      }
      req.auth = null;
      return next();
    }

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({
        error: true,
        message: "Authorization header is malformed",
      });
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      return res.status(401).json({
        error: true,
        message: "Authorization header is malformed",
      });
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      req.auth = { email: decoded.email };
      return next();
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        return res.status(401).json({
          error: true,
          message: "JWT token has expired",
        });
      }
      return res.status(401).json({
        error: true,
        message: "Invalid JWT token",
      });
    }
  };
}

module.exports = { authenticate, signToken, DEFAULT_EXPIRES_IN };
