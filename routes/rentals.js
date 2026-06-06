// The public rental endpoints: states, property-types, search and the
// single-rental lookup. None of these need a login.
const express = require("express");
const router = express.Router();

const {
  isNonNegativeIntegerString,
  isNonNegativeNumberString,
  disallowQueryParams,
} = require("../helpers/validation");
const { buildPagination } = require("../helpers/pagination");

const SEARCH_PER_PAGE = 10;

// Which sortBy values are allowed, and the actual column each maps to.
// averageRating/numRatings come from the ratings subquery aliased as "r".
const SORTABLE_COLUMNS = {
  id: "data.id",
  title: "data.title",
  rent: "data.rent",
  propertyType: "data.propertyType",
  latitude: "data.latitude",
  longitude: "data.longitude",
  postcode: "data.postcode",
  state: "data.state",
  suburb: "data.suburb",
  bathrooms: "data.bathrooms",
  bedrooms: "data.bedrooms",
  parkingSpaces: "data.parkingSpaces",
  averageRating: "r.avgRating",
  numRatings: "r.numRatings",
};

function round2(value) {
  if (value === null || value === undefined) return null;
  return Math.round(Number(value) * 100) / 100;
}

// Rolls the ratings table up to one row per rental (count + average), which we
// then left-join onto data so rentals with no ratings still come through.
function ratingsSubquery(db) {
  return db("ratings")
    .select("rentalId")
    .count({ numRatings: "id" })
    .avg({ avgRating: "rating" })
    .groupBy("rentalId")
    .as("r");
}

// Adds the WHERE clauses for whatever filters were supplied. Anything left
// undefined is just skipped.
function applySearchFilters(query, f) {
  if (f.suburb !== undefined) query.where("data.suburb", "like", `%${f.suburb}%`);
  if (f.state !== undefined) query.where("data.state", f.state);
  if (f.postcode !== undefined) query.where("data.postcode", f.postcode);
  if (f.minimumRent !== undefined) query.where("data.rent", ">=", f.minimumRent);
  if (f.maximumRent !== undefined) query.where("data.rent", "<=", f.maximumRent);
  if (f.minimumBathrooms !== undefined) query.where("data.bathrooms", ">=", f.minimumBathrooms);
  if (f.maximumBathrooms !== undefined) query.where("data.bathrooms", "<=", f.maximumBathrooms);
  if (f.minimumBedrooms !== undefined) query.where("data.bedrooms", ">=", f.minimumBedrooms);
  if (f.maximumBedrooms !== undefined) query.where("data.bedrooms", "<=", f.maximumBedrooms);
  if (f.minimumParking !== undefined) query.where("data.parkingSpaces", ">=", f.minimumParking);
  if (f.maximumParking !== undefined) query.where("data.parkingSpaces", "<=", f.maximumParking);
  if (f.propertyTypes !== undefined && f.propertyTypes.length) {
    query.whereIn("data.propertyType", f.propertyTypes);
  }
  if (f.minimumRating !== undefined) query.where("r.avgRating", ">=", f.minimumRating);
  if (f.maximumRating !== undefined) query.where("r.avgRating", "<=", f.maximumRating);
  return query;
}

// GET /rentals/states - distinct states, sorted
router.get("/states", async (req, res, next) => {
  const queryError = disallowQueryParams(req.query);
  if (queryError) return res.status(400).json({ error: true, message: queryError });
  try {
    const rows = await req.db("data").distinct("state").orderBy("state", "asc");
    return res.status(200).json(rows.map((r) => r.state));
  } catch (err) {
    return next(err);
  }
});

// GET /rentals/property-types - distinct property types, sorted
router.get("/property-types", async (req, res, next) => {
  const queryError = disallowQueryParams(req.query);
  if (queryError) return res.status(400).json({ error: true, message: queryError });
  try {
    const rows = await req.db("data")
      .distinct("propertyType")
      .orderBy("propertyType", "asc");
    return res.status(200).json(rows.map((r) => r.propertyType));
  } catch (err) {
    return next(err);
  }
});

// GET /rentals/search - the main filtered/sorted/paginated listing
router.get("/search", async (req, res, next) => {
  const q = req.query;

  // Validate everything first. The order here follows the Swagger docs so the first bad param reported matches what the tests expect.
  if (q.postcode !== undefined && q.postcode !== "") {
    if (!isNonNegativeIntegerString(q.postcode) || Number(q.postcode) > 9999) {
      return res.status(400).json({
        error: true,
        message: "Invalid postcode parameter. Must be an integer in the range of 0000-9999.",
      });
    }
  }

  const integerParams = [
    "minimumRent",
    "maximumRent",
    "minimumBathrooms",
    "maximumBathrooms",
    "minimumBedrooms",
    "maximumBedrooms",
    "minimumParking",
    "maximumParking",
  ];
  for (const p of integerParams) {
    if (q[p] !== undefined && q[p] !== "" && !isNonNegativeIntegerString(q[p])) {
      return res.status(400).json({
        error: true,
        message: `Invalid ${p} parameter. Must be a non-negative integer.`,
      });
    }
  }

  for (const p of ["minimumRating", "maximumRating"]) {
    if (q[p] !== undefined && q[p] !== "" && !isNonNegativeNumberString(q[p])) {
      return res.status(400).json({
        error: true,
        message: `Invalid ${p} parameter. Must be a non-negative number.`,
      });
    }
  }

  if (q.sortBy !== undefined && q.sortBy !== "" && !SORTABLE_COLUMNS[q.sortBy]) {
    return res.status(400).json({
      error: true,
      message: "Invalid sortBy parameter. Must refer to a valid sortable property.",
    });
  }

  if (q.sortOrder !== undefined && q.sortOrder !== "") {
    if (q.sortOrder !== "asc" && q.sortOrder !== "desc") {
      return res.status(400).json({
        error: true,
        message: "Invalid sortOrder parameter. Must be 'asc' or 'desc'.",
      });
    }
    // sortOrder on its own is meaningless without something to sort by
    if (q.sortBy === undefined || q.sortBy === "") {
      return res.status(400).json({
        error: true,
        message: "Invalid sortOrder parameter. sortBy must be specified.",
      });
    }
  }

  if (q.page !== undefined && q.page !== "") {
    if (!isNonNegativeIntegerString(q.page) || Number(q.page) < 1) {
      return res.status(400).json({
        error: true,
        message: "Invalid page parameter. Must be an integer greater than or equal to 1.",
      });
    }
  }

  // propertyTypes can arrive as a repeated param or a comma-separated string;
  // normalise both to an array.
  let propertyTypes;
  if (q.propertyTypes !== undefined) {
    const raw = Array.isArray(q.propertyTypes)
      ? q.propertyTypes
      : String(q.propertyTypes).split(",");
    propertyTypes = raw.map((s) => s.trim()).filter(Boolean);
  }

  // small helpers to turn "" / missing into undefined so filters skip them
  const num = (v) => (v !== undefined && v !== "" ? Number(v) : undefined);
  const str = (v) => (v !== undefined && v !== "" ? v : undefined);

  const filters = {
    suburb: str(q.suburb),
    state: str(q.state),
    postcode: num(q.postcode),
    minimumRent: num(q.minimumRent),
    maximumRent: num(q.maximumRent),
    minimumBathrooms: num(q.minimumBathrooms),
    maximumBathrooms: num(q.maximumBathrooms),
    minimumBedrooms: num(q.minimumBedrooms),
    maximumBedrooms: num(q.maximumBedrooms),
    minimumParking: num(q.minimumParking),
    maximumParking: num(q.maximumParking),
    propertyTypes,
    minimumRating: num(q.minimumRating),
    maximumRating: num(q.maximumRating),
  };

  const page = num(q.page) || 1;
  const offset = (page - 1) * SEARCH_PER_PAGE;

  try {
    // Count the matches first so we can build the pagination block.
    const countQuery = req.db("data").leftJoin(
      ratingsSubquery(req.db),
      "data.id",
      "r.rentalId"
    );
    applySearchFilters(countQuery, filters);
    const countRow = await countQuery.count({ total: "data.id" }).first();
    const total = Number(countRow.total) || 0;

    // Then grab just this page.
    const dataQuery = req.db("data")
      .leftJoin(ratingsSubquery(req.db), "data.id", "r.rentalId")
      .select(
        "data.id",
        "data.title",
        "data.rent",
        "data.propertyType",
        "data.latitude",
        "data.longitude",
        "data.postcode",
        "data.state",
        "data.suburb",
        "data.bathrooms",
        "data.bedrooms",
        "data.parkingSpaces",
        "r.avgRating",
        "r.numRatings"
      );
    applySearchFilters(dataQuery, filters);

    // Secondary sort on id keeps the order stable when the sort column ties.
    if (q.sortBy) {
      dataQuery
        .orderBy(SORTABLE_COLUMNS[q.sortBy], q.sortOrder || "asc")
        .orderBy("data.id", "asc");
    } else {
      dataQuery.orderBy("data.id", "asc");
    }

    const rows = await dataQuery.limit(SEARCH_PER_PAGE).offset(offset);

    // Coerce the numeric columns - MySQL hands some of them back as strings.
    const data = rows.map((row) => ({
      id: Number(row.id),
      title: row.title,
      rent: Number(row.rent),
      propertyType: row.propertyType,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      postcode: Number(row.postcode),
      state: row.state,
      suburb: row.suburb,
      bathrooms: Number(row.bathrooms),
      bedrooms: Number(row.bedrooms),
      parkingSpaces: Number(row.parkingSpaces),
      averageRating: row.avgRating === null || row.avgRating === undefined ? null : round2(row.avgRating),
      numRatings: Number(row.numRatings) || 0,
    }));

    return res.status(200).json({
      data,
      pagination: buildPagination(total, page, SEARCH_PER_PAGE),
    });
  } catch (err) {
    return next(err);
  }
});

// GET /rentals/:id - one rental plus its reviews
router.get("/:id", async (req, res, next) => {
  const queryError = disallowQueryParams(req.query);
  if (queryError) return res.status(400).json({ error: true, message: queryError });

  const { id } = req.params;
  // A non-numeric id can't match anything, so treat it as not found.
  if (!/^\d+$/.test(id)) {
    return res.status(404).json({ error: true, message: "No rental exists with this ID." });
  }
  const rentalId = Number(id);

  try {
    const rental = await req.db("data").where({ id: rentalId }).first();
    if (!rental) {
      return res.status(404).json({ error: true, message: "No rental exists with this ID." });
    }

    const agg = await req.db("ratings")
      .where({ rentalId })
      .count({ n: "id" })
      .avg({ a: "rating" })
      .first();
    const numRatings = Number(agg.n) || 0;
    const averageRating = agg.a === null || agg.a === undefined ? null : round2(agg.a);

    const reviewRows = await req.db("ratings")
      .where({ rentalId })
      .select("rating", "userEmail", "comment", "dateTime")
      .orderBy("id", "asc");

    // Only include comment when there is one, so the shape stays clean.
    const reviews = reviewRows.map((row) => {
      const review = {
        rating: Number(row.rating),
        user: row.userEmail,
      };
      if (row.comment !== null && row.comment !== undefined) {
        review.comment = row.comment;
      }
      review.dateTime = row.dateTime;
      return review;
    });

    return res.status(200).json({
      title: rental.title,
      rent: Number(rental.rent),
      description: rental.description,
      propertyType: rental.propertyType,
      locality: rental.locality,
      latitude: Number(rental.latitude),
      longitude: Number(rental.longitude),
      postcode: Number(rental.postcode),
      state: rental.state,
      streetAddress: rental.streetAddress,
      suburb: rental.suburb,
      bathrooms: Number(rental.bathrooms),
      bedrooms: Number(rental.bedrooms),
      parkingSpaces: Number(rental.parkingSpaces),
      agencyName: rental.agencyName,
      amenities: rental.amenities === undefined ? null : rental.amenities,
      averageRating,
      numRatings,
      reviews,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
