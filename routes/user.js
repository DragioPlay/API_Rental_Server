// User accounts: register, login, and the profile get/update.
const express = require("express");
const router = express.Router();
const bcrypt = require("bcryptjs");

const { authenticate, signToken, DEFAULT_EXPIRES_IN } = require("../middleware/auth");
const { isRealDate, isDateInPast } = require("../helpers/validation");

const INCOMPLETE_CREDENTIALS = "Request body incomplete, both email and password are required";

// POST /user/register
router.post("/register", async (req, res, next) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: true, message: INCOMPLETE_CREDENTIALS });
  }
  try {
    const existing = await req.db("users").where({ email }).first();
    if (existing) {
      return res.status(409).json({ error: true, message: "User already exists" });
    }
    // never store the raw password - bcrypt hash only
    const passwordHash = bcrypt.hashSync(password, 10);
    await req.db("users").insert({ email, passwordHash });
    return res.status(201).json({ message: "User created" });
  } catch (err) {
    return next(err);
  }
});

// Login and debugLogin do the same thing apart from token lifetime, so they
// share this. expiresIn is the only difference.
async function performLogin(req, res, next, expiresIn) {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: true, message: INCOMPLETE_CREDENTIALS });
  }
  try {
    const user = await req.db("users").where({ email }).first();
    if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
      return res.status(401).json({ error: true, message: "Incorrect email or password" });
    }
    const token = signToken(email, expiresIn);
    return res.status(200).json({ token, tokenType: "Bearer", expiresIn });
  } catch (err) {
    return next(err);
  }
}

// POST /user/login
router.post("/login", (req, res, next) => performLogin(req, res, next, DEFAULT_EXPIRES_IN));

// POST /user/debugLogin - same as login but the token dies after 1 second
// the tests use to check expired-token handling.
router.post("/debugLogin", (req, res, next) => performLogin(req, res, next, 1));

// GET /user/:email/profile
// Login is optional here. If you're the owner (valid token, matching email)
// you also get dob and address; otherwise you just get the public bits.
router.get("/:email/profile", authenticate({ required: false }), async (req, res, next) => {
  const { email } = req.params;
  try {
    const user = await req.db("users").where({ email }).first();
    if (!user) {
      return res.status(404).json({ error: true, message: "User not found" });
    }

    const isOwner = req.auth && req.auth.email === email;
    const profile = {
      email: user.email,
      firstName: user.firstName ?? null,
      lastName: user.lastName ?? null,
    };
    if (isOwner) {
      profile.dob = user.dob ?? null;
      profile.address = user.address ?? null;
    }
    return res.status(200).json(profile);
  } catch (err) {
    return next(err);
  }
});

// PUT /user/:email/profile - update your own profile.
// Checks run in this order on purpose: does the user exist (404), is it actually you (403), then is the body any good (400). That way the 404 isn't
// hidden behind the auth check.
router.put("/:email/profile", authenticate({ required: true }), async (req, res, next) => {
  const { email } = req.params;
  try {
    const user = await req.db("users").where({ email }).first();
    if (!user) {
      return res.status(404).json({ error: true, message: "User not found" });
    }
    if (req.auth.email !== email) {
      return res.status(403).json({ error: true, message: "Forbidden" });
    }

    const { firstName, lastName, dob, address } = req.body || {};

    if (
      firstName === undefined ||
      lastName === undefined ||
      dob === undefined ||
      address === undefined
    ) {
      return res.status(400).json({
        error: true,
        message: "Request body incomplete: firstName, lastName, dob and address are required.",
      });
    }

    if (
      typeof firstName !== "string" ||
      typeof lastName !== "string" ||
      typeof address !== "string"
    ) {
      return res.status(400).json({
        error: true,
        message: "Request body invalid: firstName, lastName and address must be strings only.",
      });
    }

    if (!isRealDate(dob)) {
      return res.status(400).json({
        error: true,
        message: "Invalid input: dob must be a real date in format YYYY-MM-DD.",
      });
    }
    if (!isDateInPast(dob)) {
      return res.status(400).json({
        error: true,
        message: "Invalid input: dob must be a date in the past.",
      });
    }

    await req.db("users").where({ email }).update({ firstName, lastName, dob, address });

    return res.status(200).json({ email, firstName, lastName, dob, address });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
