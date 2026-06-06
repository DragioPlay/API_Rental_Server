// Ratings endpoints. Everything here except the debug erase needs a token.
const express = require("express");
const router = express.Router();

const { authenticate } = require("../middleware/auth");
const { isNonNegativeIntegerString, disallowQueryParams } = require("../helpers/validation");
const { buildPagination } = require("../helpers/pagination");

const RATINGS_PER_PAGE = 20;

// POST /ratings/debugEraseRatings
// Wipes the ratings table. The test harness calls this to reset state beforeits ratings tests 
// it's deliberately open and safe to call repeatedly.
router.post("/debugEraseRatings", async (req, res, next) => {
  try {
    await req.db("ratings").del();
    return res.status(200).json({ message: "All ratings successfully erased." });
  } catch (err) {
    return next(err);
  }
});

// GET /ratings - every rating the logged-in user has left
router.get("/", authenticate({ required: true }), async (req, res, next) => {
  const q = req.query;
  if (q.page !== undefined && q.page !== "") {
    if (!isNonNegativeIntegerString(q.page) || Number(q.page) < 1) {
      return res.status(400).json({
        error: true,
        message: "Invalid page parameter. Must be an integer greater than or equal to 1.",
      });
    }
  }
  const page = q.page ? Number(q.page) : 1;
  const offset = (page - 1) * RATINGS_PER_PAGE;

  try {
    const countRow = await req.db("ratings")
      .where({ userEmail: req.auth.email })
      .count({ total: "id" })
      .first();
    const total = Number(countRow.total) || 0;

    const rows = await req.db("ratings")
      .where({ userEmail: req.auth.email })
      .select("rentalId", "rating", "comment", "dateTime")
      .orderBy("rentalId", "asc")
      .limit(RATINGS_PER_PAGE)
      .offset(offset);

    const data = rows.map((row) => {
      const item = { rentalId: Number(row.rentalId), rating: Number(row.rating) };
      if (row.comment !== null && row.comment !== undefined) item.comment = row.comment;
      item.dateTime = row.dateTime;
      return item;
    });

    return res.status(200).json({
      data,
      pagination: buildPagination(total, page, RATINGS_PER_PAGE),
    });
  } catch (err) {
    return next(err);
  }
});

// GET /ratings/rentals/:id - this user's rating for one rental (404 if none)
router.get("/rentals/:id", authenticate({ required: true }), async (req, res, next) => {
  const queryError = disallowQueryParams(req.query);
  if (queryError) return res.status(400).json({ error: true, message: queryError });

  const rentalId = Number(req.params.id);
  try {
    const rating = await req.db("ratings")
      .where({ userEmail: req.auth.email, rentalId })
      .first();
    if (!rating) {
      return res.status(404).json({
        error: true,
        message: "No rating exists with this rental ID.",
      });
    }
    const response = { rating: Number(rating.rating) };
    if (rating.comment !== null && rating.comment !== undefined) {
      response.comment = rating.comment;
    }
    response.dateTime = rating.dateTime;
    return res.status(200).json(response);
  } catch (err) {
    return next(err);
  }
});

// POST /ratings/rentals/:id - leave a rating
// A user only gets one rating per rental, so posting again just overwrites it
router.post("/rentals/:id", authenticate({ required: true }), async (req, res, next) => {
  const rentalId = Number(req.params.id);
  const { rating, comment } = req.body || {};

  // rating has to be a whole number from 1 to 5
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({
      error: true,
      message: "Invalid rating. Rating must be an integer value between 1 and 5.",
    });
  }

  // comment is optional, but if they send one it has to be a sensible string
  let commentToStore = null;
  if (comment !== undefined) {
    if (typeof comment !== "string" || comment.length < 1 || comment.length > 2000) {
      return res.status(400).json({
        error: true,
        message: "Invalid comment parameter. Comment must be a string 1-2000 characters long.",
      });
    }
    commentToStore = comment;
  }

  try {
    // no point storing a rating against a rental that doesn't exist
    const rental = await req.db("data").where({ id: rentalId }).first();
    if (!rental) {
      return res.status(404).json({ error: true, message: "No rental exists with this ID." });
    }

    const dateTime = new Date().toISOString();

    // update if they've already rated this one, otherwise insert
    const existing = await req.db("ratings")
      .where({ userEmail: req.auth.email, rentalId })
      .first();
    if (existing) {
      await req.db("ratings")
        .where({ id: existing.id })
        .update({ rating, comment: commentToStore, dateTime });
    } else {
      await req.db("ratings").insert({
        userEmail: req.auth.email,
        rentalId,
        rating,
        comment: commentToStore,
        dateTime,
      });
    }

    const response = { rating };
    if (commentToStore !== null) response.comment = commentToStore;
    response.dateTime = dateTime;
    return res.status(201).json(response);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
