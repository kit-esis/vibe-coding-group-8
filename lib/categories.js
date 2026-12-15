// Kategorien (nur lesen; die Standardkategorien legt lib/store.js an)
const express = require("express");
const store = require("./store");

const router = express.Router();

router.get("/", (req, res) => {
  res.json(store.data().categories);
});

module.exports = router;
