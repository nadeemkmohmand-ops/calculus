/*
 * data.js — Curriculum skeleton for the Math Learning Platform.
 *
 * This file contains ONLY structure: courses → topics → subtopics.
 * Every node has a unique kebab-case `id`. These ids are used for:
 *   - hash routes        (#/course/algebra/topic/algebra-basics/subtopic/algebra-basics-variables)
 *   - lesson storage     (localStorage key = lesson id → raw HTML string)
 *
 * No real lesson content lives here. Descriptions are placeholders.
 */
(function () {
  "use strict";

  /** Generic placeholder text. Nothing here is real lesson content. */
  function placeholder(kind, title) {
    return (
      "Placeholder " + kind + " description for \"" + title +
      "\". Real lesson content is added through Admin Mode."
    );
  }

  /** Small builders keep the data below compact and consistent. */
  function subtopic(id, title) {
    return { id: id, title: title, description: placeholder("subtopic", title) };
  }

  function topic(id, title, subtopics) {
    return { id: id, title: title, description: placeholder("topic", title), subtopics: subtopics };
  }

  function course(id, title, description, topics) {
    return { id: id, title: title, description: description, topics: topics };
  }

  const courses = [
    course("algebra", "Algebra", "Placeholder description: Algebra covers expressions, linear and quadratic equations, polynomials, and inequalities.", [
      topic("algebra-basics", "Basics", [
        subtopic("algebra-basics-variables", "Variables and Expressions"),
        subtopic("algebra-basics-order-of-operations", "Order of Operations"),
        subtopic("algebra-basics-real-number-properties", "Properties of Real Numbers")
      ]),
      topic("algebra-linear-equations", "Linear Equations", [
        subtopic("algebra-linear-one-step", "Solving One-Step Equations"),
        subtopic("algebra-linear-two-step", "Solving Two-Step Equations"),
        subtopic("algebra-linear-multi-step", "Solving Multi-Step Equations"),
        subtopic("algebra-linear-word-problems", "Word Problems")
      ]),
      topic("algebra-quadratic-equations", "Quadratic Equations", [
        subtopic("algebra-quadratic-factoring", "Factoring"),
        subtopic("algebra-quadratic-completing-the-square", "Completing the Square"),
        subtopic("algebra-quadratic-formula", "Quadratic Formula"),
        subtopic("algebra-quadratic-graphing-parabolas", "Graphing Parabolas")
      ]),
      topic("algebra-polynomials", "Polynomials", [
        subtopic("algebra-polynomials-add-subtract", "Adding and Subtracting"),
        subtopic("algebra-polynomials-multiplying", "Multiplying Polynomials"),
        subtopic("algebra-polynomials-dividing", "Dividing Polynomials"),
        subtopic("algebra-polynomials-identities", "Polynomial Identities")
      ]),
      topic("algebra-inequalities", "Inequalities", [
        subtopic("algebra-inequalities-linear", "Linear Inequalities"),
        subtopic("algebra-inequalities-compound", "Compound Inequalities"),
        subtopic("algebra-inequalities-absolute-value", "Absolute Value Inequalities"),
        subtopic("algebra-inequalities-systems", "Systems of Inequalities")
      ])
    ]),

    course("trigonometry", "Trigonometry", "Placeholder description: Trigonometry covers angles, the unit circle, sine and cosine waves, identities, and inverse functions.", [
      topic("trigonometry-angles", "Angles", [
        subtopic("trigonometry-angles-basics", "Angle Basics"),
        subtopic("trigonometry-angles-radians-degrees", "Radians and Degrees"),
        subtopic("trigonometry-angles-coterminal", "Coterminal Angles"),
        subtopic("trigonometry-angles-reference", "Reference Angles")
      ]),
      topic("trigonometry-unit-circle", "Unit Circle", [
        subtopic("trigonometry-unit-circle-coordinates", "Unit Circle Coordinates"),
        subtopic("trigonometry-unit-circle-special-angles", "Special Angles"),
        subtopic("trigonometry-unit-circle-quadrant-signs", "Quadrant Signs"),
        subtopic("trigonometry-unit-circle-applications", "Unit Circle Applications")
      ]),
      topic("trigonometry-sine-cosine-waves", "Sine and Cosine Waves", [
        subtopic("trigonometry-waves-sine-graph", "Sine Graph"),
        subtopic("trigonometry-waves-cosine-graph", "Cosine Graph"),
        subtopic("trigonometry-waves-amplitude-period", "Amplitude and Period"),
        subtopic("trigonometry-waves-phase-shift", "Phase Shift")
      ]),
      topic("trigonometry-identities", "Identities", [
        subtopic("trigonometry-identities-pythagorean", "Pythagorean Identities"),
        subtopic("trigonometry-identities-sum-difference", "Sum and Difference Identities"),
        subtopic("trigonometry-identities-double-angle", "Double-Angle Identities"),
        subtopic("trigonometry-identities-half-angle", "Half-Angle Identities")
      ]),
      topic("trigonometry-inverse-functions", "Inverse Functions", [
        subtopic("trigonometry-inverse-sine", "Inverse Sine"),
        subtopic("trigonometry-inverse-cosine", "Inverse Cosine"),
        subtopic("trigonometry-inverse-tangent", "Inverse Tangent"),
        subtopic("trigonometry-inverse-solving-equations", "Solving Trigonometric Equations")
      ])
    ]),

    course("calculus", "Calculus", "Placeholder description: Calculus covers limits, derivatives, integrals, differential equations, and multivariable calculus.", [
      topic("calculus-limits", "Limits", [
        subtopic("calculus-limits-basics", "Limit Basics"),
        subtopic("calculus-limits-one-sided", "One-Sided Limits"),
        subtopic("calculus-limits-laws", "Limit Laws"),
        subtopic("calculus-limits-at-infinity", "Limits at Infinity")
      ]),
      topic("calculus-derivatives", "Derivatives", [
        subtopic("calculus-derivatives-definition", "Definition of Derivative"),
        subtopic("calculus-derivatives-power-rule", "Power Rule"),
        subtopic("calculus-derivatives-product-quotient", "Product and Quotient Rules"),
        subtopic("calculus-derivatives-chain-rule", "Chain Rule")
      ]),
      topic("calculus-integrals", "Integrals", [
        subtopic("calculus-integrals-antiderivatives", "Antiderivatives"),
        subtopic("calculus-integrals-definite", "Definite Integrals"),
        subtopic("calculus-integrals-fundamental-theorem", "Fundamental Theorem of Calculus"),
        subtopic("calculus-integrals-substitution", "Substitution Method")
      ]),
      topic("calculus-differential-equations", "Differential Equations", [
        subtopic("calculus-differential-introduction", "Introduction to Differential Equations"),
        subtopic("calculus-differential-separable", "Separable Equations"),
        subtopic("calculus-differential-first-order-linear", "First-Order Linear Equations"),
        subtopic("calculus-differential-applications", "Applications")
      ]),
      topic("calculus-multivariable", "Multivariable Calculus", [
        subtopic("calculus-multivariable-partial-derivatives", "Partial Derivatives"),
        subtopic("calculus-multivariable-double-integrals", "Double Integrals"),
        subtopic("calculus-multivariable-triple-integrals", "Triple Integrals"),
        subtopic("calculus-multivariable-vector-basics", "Vector Calculus Basics")
      ])
    ]),

    course("geometry", "Geometry", "Placeholder description: Geometry covers 2D and 3D shapes, coordinate geometry, and classic theorems.", [
      topic("geometry-2d-shapes", "2D Shapes", [
        subtopic("geometry-2d-triangles", "Triangles"),
        subtopic("geometry-2d-quadrilaterals", "Quadrilaterals"),
        subtopic("geometry-2d-circles", "Circles"),
        subtopic("geometry-2d-polygons", "Polygons")
      ]),
      topic("geometry-3d-shapes", "3D Shapes", [
        subtopic("geometry-3d-prisms", "Prisms"),
        subtopic("geometry-3d-pyramids", "Pyramids"),
        subtopic("geometry-3d-cylinders", "Cylinders"),
        subtopic("geometry-3d-spheres", "Spheres")
      ]),
      topic("geometry-coordinate", "Coordinate Geometry", [
        subtopic("geometry-coordinate-distance-formula", "Distance Formula"),
        subtopic("geometry-coordinate-midpoint-formula", "Midpoint Formula"),
        subtopic("geometry-coordinate-slope", "Slope"),
        subtopic("geometry-coordinate-equations-of-lines", "Equations of Lines")
      ]),
      topic("geometry-theorems", "Theorems", [
        subtopic("geometry-theorems-pythagorean", "Pythagorean Theorem"),
        subtopic("geometry-theorems-similarity", "Similarity Theorems"),
        subtopic("geometry-theorems-circle", "Circle Theorems"),
        subtopic("geometry-theorems-triangle-congruence", "Triangle Congruence")
      ])
    ]),

    course("statistics", "Statistics", "Placeholder description: Statistics covers probability, central tendency, distributions, and hypothesis testing.", [
      topic("statistics-probability", "Probability", [
        subtopic("statistics-probability-basics", "Basic Probability"),
        subtopic("statistics-probability-conditional", "Conditional Probability"),
        subtopic("statistics-probability-independent-events", "Independent Events"),
        subtopic("statistics-probability-bayes", "Bayes Theorem")
      ]),
      topic("statistics-mean-median-mode", "Mean Median Mode", [
        subtopic("statistics-central-tendency-mean", "Mean"),
        subtopic("statistics-central-tendency-median", "Median"),
        subtopic("statistics-central-tendency-mode", "Mode"),
        subtopic("statistics-central-tendency-range-spread", "Range and Spread")
      ]),
      topic("statistics-distributions", "Distributions", [
        subtopic("statistics-distributions-normal", "Normal Distribution"),
        subtopic("statistics-distributions-binomial", "Binomial Distribution"),
        subtopic("statistics-distributions-uniform", "Uniform Distribution"),
        subtopic("statistics-distributions-sampling", "Sampling Distributions")
      ]),
      topic("statistics-hypothesis-testing", "Hypothesis Testing", [
        subtopic("statistics-hypothesis-null-alternative", "Null and Alternative Hypotheses"),
        subtopic("statistics-hypothesis-p-values", "p-Values"),
        subtopic("statistics-hypothesis-confidence-intervals", "Confidence Intervals"),
        subtopic("statistics-hypothesis-type-errors", "Type I and Type II Errors")
      ])
    ])
  ];

  // Expose the curriculum for script.js (plain global, no module system needed).
  window.MATH_CURRICULUM = {
    version: 1,
    courses: courses
  };
})();
