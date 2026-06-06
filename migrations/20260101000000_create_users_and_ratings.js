// Creates the two tables the app owns: users and ratings. The rentals `data`
// table comes from the supplied dump, so it's not touched here.

exports.up = async function (knex) {
  const hasUsers = await knex.schema.hasTable("users");
  if (!hasUsers) {
    await knex.schema.createTable("users", (table) => {
      table.increments("id").primary();
      table.string("email", 255).notNullable().unique();
      table.string("passwordHash", 255).notNullable();
      table.string("firstName", 255).nullable();
      table.string("lastName", 255).nullable();
      table.string("dob", 10).nullable(); // YYYY-MM-DD
      table.string("address", 1024).nullable();
    });
  }

  const hasRatings = await knex.schema.hasTable("ratings");
  if (!hasRatings) {
    await knex.schema.createTable("ratings", (table) => {
      table.increments("id").primary();
      table.string("userEmail", 255).notNullable();
      table.integer("rentalId").notNullable();
      table.integer("rating").notNullable();
      table.text("comment").nullable();
      table.string("dateTime", 30).notNullable(); // ISO string
      // one rating per user per rental
      table.unique(["userEmail", "rentalId"]);
      table.index("rentalId");
    });
  }
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists("ratings");
  await knex.schema.dropTableIfExists("users");
};
