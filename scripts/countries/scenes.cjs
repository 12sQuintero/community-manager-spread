/**
 * Ilustraciones propias de una ciudad por país. Solo formas planas: ni texto ni personas. Cada país: código ISO, país, ciudad, qué se dibuja,
 * cielo y `draw()` (SVG del monumento, con las piezas de kit.cjs). La bandera la pone build.cjs con el SVG oficial.
 */
const { SKY, W, B } = require("./kit.cjs");

const COUNTRIES = [
  ...require("./scenes-america-norte.cjs"),
  ...require("./scenes-america-sur-1.cjs"),
  ...require("./scenes-america-sur-2.cjs"),
  ...require("./scenes-europa-oeste.cjs"),
  ...require("./scenes-europa-este.cjs"),
  ...require("./scenes-asia.cjs")
];

module.exports = { COUNTRIES, SKY, W, B };
